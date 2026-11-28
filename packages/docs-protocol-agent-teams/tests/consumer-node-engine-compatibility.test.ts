import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { projectManagedGenerationRuntime } from "../dist/consumer-integration/adapters/managed-generation-projectors.js";
import { projectConsumerUpgradeFiles } from "../dist/consumer-integration/adapters/consumer-upgrade-file-projectors.js";
import {
  execute,
  installCohort,
  repositoryInventory,
} from "../dist/consumer-integration/adapters/consumer-upgrade-sandbox-support.js";
import { desired } from "./consumer-plan-v3-fixture.ts";
import { manifest, selected, target } from "./consumer-upgrade-generation3-fixture.ts";

const dualRange = ">=24.21.0 <25 || >=26.10.0 <27";
const manifestFor = (node: string): string =>
  `${JSON.stringify({ name: "TEST-engine-compatibility", private: true, packageManager: "pnpm@11.20.0", engines: { node } }, null, 2)}\n`;

void test("forward managed projection preserves declared Node engine spelling and unrelated bytes", () => {
  for (const eol of ["\n", "\r\n"]) {
    const before = [
      "{",
      '\t"name": "TEST-consumer",',
      '\t"packageManager": "pnpm@11.18.0",',
      '\t"engines": { "node": ">=\\u00324.21.0 <25 || >=26.10.0 <27", "pnpm": "11.18.0" },',
      '\t"custom": { "spacing":  true }',
      "}",
      "",
    ].join(eol);
    const actual = Buffer.from(
      projectManagedGenerationRuntime(Buffer.from(before), "26.12.1", true),
    ).toString("utf8");
    assert.equal(
      actual,
      before
        .replace("pnpm@11.18.0", "pnpm@11.20.0")
        .replace('"pnpm": "11.18.0"', '"pnpm": "11.20.0"'),
    );
  }
});

void test("profile3 to cohort3 preserves the consumer range through the real file projector", async () => {
  const current = desired();
  const sourceManifest = { ...manifest(current), engines: { node: dualRange, pnpm: "11.18.0" } };
  const projection = await projectConsumerUpgradeFiles({
    current,
    authority: selected(target()),
    manifest: Buffer.from(JSON.stringify(sourceManifest)),
    profile: Buffer.from(JSON.stringify(current)),
  });
  const projected: unknown = JSON.parse(Buffer.from(projection.manifest).toString("utf8"));
  assert.ok(typeof projected === "object" && projected !== null && "engines" in projected);
  assert.deepEqual(projected.engines, { node: dualRange, pnpm: "11.20.0" });
  assert.equal(Buffer.from(projection.nodeVersion!).toString("utf8"), "26.12.1\n");
});

void test("absent Node declarations retain the selected-runtime fallback", () => {
  for (const fields of [{}, { engines: { npm: ">=11" } }]) {
    const before = JSON.stringify({ packageManager: "pnpm@11.18.0", ...fields });
    const actual: unknown = JSON.parse(
      Buffer.from(projectManagedGenerationRuntime(Buffer.from(before), "26.12.1", true)).toString(
        "utf8",
      ),
    );
    assert.deepEqual(actual, {
      packageManager: "pnpm@11.20.0",
      engines: { ...("engines" in fields ? fields.engines : {}), node: "26.12.1" },
    });
  }
});

void test("invalid declared Node engine shapes refuse before producing managed files", () => {
  const invalid = [
    ...[null, [], "24", 24].map((engines) => ({ engines })),
    ...[null, [], false, 24, "", "  \t"].map((node) => ({ engines: { node } })),
  ];
  for (const fields of invalid) {
    const before = Buffer.from(JSON.stringify({ packageManager: "pnpm@11.18.0", ...fields }));
    assert.throws(() => projectManagedGenerationRuntime(before, "26.12.1", true), TypeError);
  }
});

void test("managed strict installation enforces actual Node compatibility despite permissive Host settings", async (t) => {
  const major = process.versions.node.split(".")[0];
  assert.ok(major === "24" || major === "26", `Actual supported test Node: ${process.version}`);
  const incompatibleRange = major === "24" ? ">=26.10.0 <27" : ">=24.21.0 <25";
  const pnpmPackage = join(import.meta.dirname, "../../../node_modules/pnpm/package.json");
  const pnpm: unknown = JSON.parse(await readFile(pnpmPackage, "utf8"));
  assert.ok(typeof pnpm === "object" && pnpm !== null && "version" in pnpm);
  assert.equal(pnpm.version, "11.20.0");
  const pnpmEntry = join(dirname(pnpmPackage), "bin", "pnpm.cjs");
  const parent = await mkdtemp(join(tmpdir(), "TEST-managed-node-engines-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, "consumer");
  await mkdir(root);
  const environment = (): NodeJS.ProcessEnv => ({
    ...process.env,
    npm_config_engine_strict: "false",
    npm_config_store_dir: join(parent, "store"),
  });
  // Exercise the installed pnpm with this actual interpreter; no Corepack/version simulation.
  const run: typeof execute = (executable, args, cwd, codes, env) => {
    assert.equal(executable, "corepack");
    assert.equal(args[0], "pnpm");
    return execute(process.execPath, [pnpmEntry, ...args.slice(1)], cwd, codes, env);
  };
  await writeFile(join(root, "package.json"), manifestFor(dualRange));
  await writeFile(join(root, "pnpm-workspace.yaml"), "packages:\n  - .\nengineStrict: false\n");
  await writeFile(join(root, ".npmrc"), "engine-strict=false\n");
  await execute(
    process.execPath,
    [pnpmEntry, "install", "--offline", "--lockfile-only", "--ignore-scripts", "--ignore-pnpmfile"],
    root,
    [0],
    environment(),
  );
  const source = await repositoryInventory(root);
  await installCohort(root, true, environment, true, { run, strictEngines: true });
  assert.deepEqual(await repositoryInventory(root), source);

  await writeFile(join(root, "package.json"), manifestFor(incompatibleRange));
  // The legacy default remains permissive; the managed strict option must override it.
  await installCohort(root, true, environment, true, { run });
  await mkdir(join(root, "node_modules"), { recursive: true });
  await writeFile(join(root, "node_modules", "TEST-prior-installation"), "retained modules\n");
  const rejectedSource = await repositoryInventory(root);
  await assert.rejects(installCohort(root, true, environment, true, { run, strictEngines: true }), {
    code: "DOCS_CONSUMER_UPGRADE_PROCESS_FAILED",
    message: /ERR_PNPM_UNSUPPORTED_ENGINE/u,
  });
  assert.deepEqual(await repositoryInventory(root), rejectedSource);
  assert.equal(
    await readFile(join(root, "node_modules", "TEST-prior-installation"), "utf8"),
    "retained modules\n",
  );
  t.diagnostic(
    `Actual Node ${process.versions.node}, pnpm ${pnpm.version}: dual range accepted; incompatible range refused and prior modules restored.`,
  );
});
