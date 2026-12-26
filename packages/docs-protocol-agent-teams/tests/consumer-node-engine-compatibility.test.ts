import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import test, { type TestContext } from "node:test";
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
const manifestFor = (node: string, pnpmVersion: string = "11.20.0"): string =>
  `${JSON.stringify({ name: "TEST-engine-compatibility", private: true, packageManager: `pnpm@${pnpmVersion}`, engines: { node } }, null, 2)}\n`;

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
      projectManagedGenerationRuntime(Buffer.from(before), "26.15.1", "12.31.0", true),
    ).toString("utf8");
    assert.equal(
      actual,
      before
        .replace("pnpm@11.18.0", "pnpm@12.31.0")
        .replace('"pnpm": "11.18.0"', '"pnpm": "12.31.0"'),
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
  assert.deepEqual(projected.engines, { node: dualRange, pnpm: "12.31.0" });
  assert.equal(Buffer.from(projection.nodeVersion!).toString("utf8"), "26.15.1\n");
});

void test("absent Node declarations retain the selected-runtime fallback", () => {
  for (const fields of [{}, { engines: { npm: ">=11" } }]) {
    const before = JSON.stringify({ packageManager: "pnpm@11.18.0", ...fields });
    const actual: unknown = JSON.parse(
      Buffer.from(
        projectManagedGenerationRuntime(Buffer.from(before), "26.15.1", "12.31.0", true),
      ).toString("utf8"),
    );
    assert.deepEqual(actual, {
      packageManager: "pnpm@12.31.0",
      engines: { ...("engines" in fields ? fields.engines : {}), node: "26.15.1" },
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
    assert.throws(
      () => projectManagedGenerationRuntime(before, "26.15.1", "12.31.0", true),
      TypeError,
    );
  }
});

async function assertStrictManagedInstall(
  t: TestContext,
  runtime: {
    node: string;
    nodeVersion: string;
    pnpmRoot: string;
    pnpmVersion: "11.20.0" | "12.31.0";
    entry: "pnpm.cjs" | "pnpm.mjs";
  },
): Promise<void> {
  const observed = await execute(runtime.node, ["--version"], tmpdir());
  assert.equal(observed.stdout.trim(), `v${runtime.nodeVersion}`);
  assert.equal(observed.stderr, "");
  const major = runtime.nodeVersion.split(".")[0];
  assert.ok(major === "24" || major === "26", `Actual supported test Node: ${runtime.nodeVersion}`);
  const incompatibleRange = major === "24" ? ">=26.10.0 <27" : ">=24.21.0 <25";
  const pnpmPackage = join(runtime.pnpmRoot, "package.json");
  const pnpm: unknown = JSON.parse(await readFile(pnpmPackage, "utf8"));
  assert.ok(typeof pnpm === "object" && pnpm !== null && "version" in pnpm);
  assert.equal(pnpm.version, runtime.pnpmVersion);
  const pnpmEntry = join(dirname(pnpmPackage), "bin", runtime.entry);
  const parent = await mkdtemp(join(tmpdir(), "TEST-managed-node-engines-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, "consumer");
  await mkdir(root);
  const environment = (): NodeJS.ProcessEnv => ({
    ...process.env,
    // Native pnpm 12 reads the Node version from PATH, which production also pins first.
    PATH: [dirname(runtime.node), process.env.PATH ?? ""].join(delimiter),
    pnpm_config_engine_strict: "false",
    // Offline pnpm 12 cannot resolve its own lock document; the engine gate is under test here.
    pnpm_config_pm_on_fail: "ignore",
    pnpm_config_store_dir: join(parent, "store"),
  });
  // Exercise the installed pnpm with this actual interpreter; no Corepack/version simulation.
  const run: typeof execute = (executable, args, cwd, codes, env) => {
    assert.equal(executable, "corepack");
    assert.equal(args[0], "pnpm");
    return execute(runtime.node, [pnpmEntry, ...args.slice(1)], cwd, codes, env);
  };
  await writeFile(join(root, "package.json"), manifestFor(dualRange, runtime.pnpmVersion));
  await writeFile(join(root, "pnpm-workspace.yaml"), "packages:\n  - .\nengineStrict: false\n");
  await writeFile(join(root, ".npmrc"), "engine-strict=false\n");
  await execute(
    runtime.node,
    [pnpmEntry, "install", "--offline", "--lockfile-only", "--ignore-scripts", "--ignore-pnpmfile"],
    root,
    [0],
    environment(),
  );
  const source = await repositoryInventory(root);
  await installCohort(root, true, environment, true, { run, strictEngines: true });
  assert.deepEqual(await repositoryInventory(root), source);

  await writeFile(join(root, "package.json"), manifestFor(incompatibleRange, runtime.pnpmVersion));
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
    `Actual Node ${runtime.nodeVersion}, pnpm ${pnpm.version}: dual range accepted; incompatible range refused and prior modules restored.`,
  );
}

void test("managed strict installation enforces actual Node compatibility despite permissive Host settings", async (t) => {
  const pnpmRoot = process.env.RETAINED_MANAGED_TEST_PNPM_ROOT;
  assert.ok(
    pnpmRoot !== undefined && isAbsolute(pnpmRoot),
    "Retained pnpm11.20 must be explicitly provisioned.",
  );
  await assertStrictManagedInstall(t, {
    node: process.execPath,
    nodeVersion: process.versions.node,
    pnpmRoot,
    pnpmVersion: "11.20.0",
    entry: "pnpm.mjs",
  });
});

void test("current Linux managed pnpm12.31.0 enforces strict engines on physical Node26 and Node24", async (t) => {
  if (
    process.platform !== "linux" ||
    process.arch !== "x64" ||
    process.versions.node !== "26.15.1"
  ) {
    t.diagnostic(
      `Current target positive qualification belongs to Linux/x64 Node26.15.1; this ${process.version}/${process.platform}/${process.arch} run retains the separate historical manager assertion.`,
    );
    return;
  }
  const pnpmRoot = process.env.CURRENT_MANAGED_TEST_PNPM_ROOT;
  const node24 = process.env.PACK_TEST_GENERATION2_NODE;
  assert.ok(
    pnpmRoot !== undefined && isAbsolute(pnpmRoot),
    "Current managed pnpm must be explicitly provisioned.",
  );
  assert.ok(
    node24 !== undefined && isAbsolute(node24),
    "Physical Node24.22.3 must be explicitly provisioned.",
  );
  for (const [node, nodeVersion] of [
    [process.execPath, "26.15.1"],
    [node24, "24.22.3"],
  ] as const) {
    await assertStrictManagedInstall(t, {
      node,
      nodeVersion,
      pnpmRoot,
      pnpmVersion: "12.31.0",
      entry: "pnpm.mjs",
    });
  }
});
