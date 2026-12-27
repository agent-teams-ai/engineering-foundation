import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  link,
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { readQualifiedReleaseArtifact } from "../scripts/release-publish-ordered-runtime.mjs";
import { packAndInspectArtifact, snapshotVerifiedArtifact } from "../scripts/pack-artifact-e2e.mjs";
import { createPackFixture, qualifiedArchive } from "./pack-publishable-artifacts-support.mjs";
import { manifestFixtureRecord } from "./pack-manifest-authority-cases.ts";

type InstalledSyntaxCase =
  | "hardlinked"
  | "split-scope"
  | "source-link"
  | "reviewed-minimatch"
  | "reviewed-minimatch-successor"
  | "unreviewed-minimatch"
  | "unreviewed-minimatch-successor";

async function installedSyntaxFixture(
  t: TestContext,
  scenario: InstalledSyntaxCase,
): Promise<string> {
  const root = await realpath(await mkdtemp(join(tmpdir(), "TEST-installed-eslint-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const consumer = join(root, "consumer");
  const modules = join(consumer, "node_modules");
  const store = join(root, "store");
  const aliases = new Map<string, string>();
  await mkdir(store);
  const put = async (filename: string, bytes: string) => {
    const stored = join(store, String(aliases.size));
    await mkdir(dirname(filename), { recursive: true });
    await writeFile(stored, bytes);
    await link(stored, filename);
    aliases.set(filename, stored);
  };
  const packageRoot = async (
    name: string,
    version: string,
    extra: Record<string, unknown> = {},
  ) => {
    const directory = join(modules, name);
    await put(
      join(directory, "package.json"),
      JSON.stringify({ name, version, main: "index.cjs", ...extra }),
    );
    await put(join(directory, "index.cjs"), 'throw new Error("UNEXPECTED_FIXTURE_EXECUTION");\n');
    return directory;
  };
  const expected = {
    packageVersion: "1.2.3",
    notices: await readFile(
      new URL("../packages/stack-toolchain/THIRD_PARTY_NOTICES.md", import.meta.url),
      "utf8",
    ),
    provenance: await readFile(
      new URL("../packages/stack-toolchain/eslint-syntax-provenance.json", import.meta.url),
      "utf8",
    ),
  };
  const stack = await packageRoot("stack-toolchain", expected.packageVersion, {
    license: "Apache-2.0",
    dependencies: {
      typescript: "7.0.2",
      "eslint-parser-oxc": "0.1.1",
      "@typescript-eslint/scope-manager": "8.73.0",
      "@typescript-eslint/visitor-keys": "8.73.0",
      "@eslint/core": "1.2.1",
    },
    peerDependencies: { eslint: "10.16.0" },
    peerDependenciesMeta: { eslint: { optional: true } },
  });
  for (const [path, bytes] of [
    ["THIRD_PARTY_NOTICES.md", expected.notices],
    ["eslint-syntax-provenance.json", expected.provenance],
    ["dist/eslint-syntax.js", "export {};\n"],
    ["dist/eslint-syntax.d.ts", "export {};\n"],
    ["toolchain-manifest.json", "{}\n"],
    ["presets/fixture.json", '{"copied":true}\n'],
  ] as const) {
    await put(join(stack, path), bytes);
  }
  await packageRoot("eslint", "10.16.0");
  await packageRoot("@eslint/config-array", "1.0.0");
  const minimatchVersions: Partial<Record<InstalledSyntaxCase, string>> = {
    "reviewed-minimatch": "11.0.13",
    "reviewed-minimatch-successor": "11.0.28",
    "unreviewed-minimatch": "11.0.14",
    "unreviewed-minimatch-successor": "11.0.29",
  };
  await packageRoot("minimatch", minimatchVersions[scenario] ?? "11.0.10");
  await packageRoot("cross-spawn", "7.1.2");
  const parser = await packageRoot("eslint-parser-oxc", "0.1.1");
  const scope = await packageRoot("@typescript-eslint/scope-manager", "8.73.0");
  for (const name of ["@typescript-eslint/types", "@typescript-eslint/visitor-keys"]) {
    await packageRoot(name, "8.73.0");
  }
  assert.ok((await lstat(join(stack, "package.json"))).nlink > 1);
  const producer = join(consumer, "packages/stack-toolchain");
  await mkdir(producer, { recursive: true });
  const copiedHelper = join(consumer, "tests/features/quality-coverage/copied-toolchain.mjs");
  await mkdir(dirname(copiedHelper), { recursive: true });
  await writeFile(
    copiedHelper,
    await readFile(new URL("./features/quality-coverage/copied-toolchain.mjs", import.meta.url)),
  );
  await writeFile(join(consumer, "package.json"), '{"private":true,"type":"module"}\n');
  if (scenario === "split-scope") {
    for (const filename of ["package.json", "index.cjs"]) {
      const source = aliases.get(join(scope, filename));
      assert.ok(source !== undefined);
      const duplicate = join(parser, "node_modules/@typescript-eslint/scope-manager", filename);
      await mkdir(dirname(duplicate), { recursive: true });
      await link(source, duplicate);
      aliases.set(duplicate, source);
    }
  } else if (scenario === "source-link") {
    await rm(producer, { recursive: true });
    await rename(stack, producer);
    await symlink(producer, stack, process.platform === "win32" ? "junction" : "dir");
  }
  await writeFile(
    join(root, "input.json"),
    JSON.stringify({ consumer, expected, aliases: [...aliases], scenario }),
  );
  return root;
}

async function qualifyInstalledSyntaxFixture(root: string): Promise<void> {
  // Simulate the observed Windows native leaf spelling on real hardlinks in a child.
  const probe = `
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const { consumer, expected, aliases: pairs, scenario } = JSON.parse(await fs.readFile(process.argv[2], "utf8"));
const aliases = new Map(pairs);
const originalRealpath = fs.realpath;
fs.realpath = async (filename, options) => options === undefined && typeof filename === "string" && aliases.has(filename)
  ? aliases.get(filename) : originalRealpath(filename, options);
syncBuiltinESMExports();
const { verifyInstalledEslintSyntaxArtifacts } = await import(${JSON.stringify(new URL("../scripts/packed-eslint-syntax-qualification.ts", import.meta.url).href)});
const { copyInstalledToolchainPresets } = await import(pathToFileURL(join(consumer, "tests/features/quality-coverage/copied-toolchain.mjs")).href);
const target = join(consumer, "copied-presets");
if (scenario === "source-link") {
  await assert.rejects(verifyInstalledEslintSyntaxArtifacts(consumer, expected), /Candidate must resolve from this installation/);
  await assert.rejects(copyInstalledToolchainPresets(target), /Fixture dependency escapes installed graph/);
} else if (scenario === "unreviewed-minimatch" || scenario === "unreviewed-minimatch-successor") {
  const version = scenario === "unreviewed-minimatch" ? "11.0.14" : "11.0.29";
  await assert.rejects(verifyInstalledEslintSyntaxArtifacts(consumer, expected), { message: "Unadmitted minimatch: " + version });
} else if (scenario === "split-scope") {
  await assert.rejects(verifyInstalledEslintSyntaxArtifacts(consumer, expected), /same installed scope package/);
} else {
  const manifest = createRequire(join(consumer, "package.json")).resolve("stack-toolchain/package.json");
  assert.equal(await fs.realpath(manifest), aliases.get(manifest));
  await verifyInstalledEslintSyntaxArtifacts(consumer, expected);
  await copyInstalledToolchainPresets(target);
  assert.equal(await fs.readFile(join(target, "node_modules/stack-toolchain/presets/fixture.json"), "utf8"), '{"copied":true}\\n');
}
process.stdout.write("installed-eslint-graph: PASS\\n");
`;
  const filename = join(root, "probe.mjs");
  await writeFile(filename, probe);
  const result = spawnSync(process.execPath, [filename, join(root, "input.json")], {
    encoding: "utf8",
    timeout: 30_000,
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.stdout, "installed-eslint-graph: PASS\n");
}

async function assertSealedDependencyAuthority(t: TestContext): Promise<void> {
  const fixture = await createPackFixture(t, "pack-dependency-substitution-");
  const authoritativeManifest = {
    name: "@fixture/qualified",
    peerDependencies: { external: "1.0.0" },
    version: "1.2.3",
  };
  await writeFile(join(fixture.packageRoot, "package.json"), JSON.stringify(authoritativeManifest));
  const substituted = qualifiedArchive({
    ...authoritativeManifest,
    peerDependencies: { external: "9.0.0" },
  });
  await assert.rejects(
    packAndInspectArtifact({
      ...fixture,
      buildPackageNames: ["@fixture/qualified"],
      dependencyDeclarations: { "@fixture/qualified": [] },
      packageName: "@fixture/qualified",
      requiredArtifactPaths: ["dist/index.js"],
      runBuild: async (packageRoot: string) => {
        await mkdir(join(packageRoot, "dist"), { recursive: true });
        await writeFile(join(packageRoot, "dist", "index.js"), "export {};\n");
      },
      runPnpm: async (
        args: readonly string[],
        _cwd: string,
        options: { environment: Record<string, string> },
      ) => {
        assert.equal(args[0], "pack");
        assert.equal(options.environment.pnpm_config_ignore_pnpmfile, "false");
        const destination = args.at(args.indexOf("--pack-destination") + 1);
        assert.ok(typeof destination === "string" && destination.length > 0);
        const hookPath = join(destination, "..", "canonical-packing-hook.cjs");
        assert.ok(args.includes(`--config.pnpmfile=${hookPath}`));
        assert.deepEqual(
          await readFile(hookPath),
          await readFile(new URL("../.pnpmfile.cjs", import.meta.url)),
        );
        assert.equal(options.environment.pnpm_config_ignore_scripts, "true");
        await mkdir(destination, { recursive: true });
        await writeFile(join(destination, "fixture-qualified-1.2.3.tgz"), substituted);
      },
      stagePackages: [
        {
          name: "@fixture/qualified",
          root: "packages/qualified",
          sourceRoot: fixture.packageRoot,
          version: "1.2.3",
        },
      ],
    }),
    /dependency manifest differs from the sealed publish authority/u,
  );
}

async function assertWildcardArtifact(t: TestContext, scenario: string): Promise<void> {
  const fixture = await createPackFixture(t, "pack-wildcard-integration-");
  const manifest = {
    name: "@fixture/qualified",
    version: "1.2.3",
    exports: { "./schemas/*": "./schemas/*" },
    files: scenario === "files-omits-export" ? ["dist"] : ["dist", "schemas"],
  };
  const schema = Buffer.from('{"$id":"https://fixture.test/v1","type":"string"}\n');
  const secondSchema = Buffer.from('{"$id":"https://fixture.test/v2","type":"string"}\n');
  await writeFile(join(fixture.packageRoot, "package.json"), JSON.stringify(manifest));
  await mkdir(join(fixture.packageRoot, "schemas"));
  await writeFile(join(fixture.packageRoot, "schemas/v1.schema.json"), schema);
  await writeFile(join(fixture.packageRoot, "schemas/v2.schema.json"), secondSchema);
  const packOutputs: string[] = [];
  const input = {
    ...fixture,
    packageName: manifest.name,
    buildPackageNames: [manifest.name],
    dependencyDeclarations: { [manifest.name]: [] },
    allowedArtifactPaths: ["dist", "schemas"],
    requiredArtifactPaths: ["dist/index.js"],
    stagePackages: [
      { name: manifest.name, root: "packages/qualified", sourceRoot: fixture.packageRoot },
    ],
    runBuild: async (root: string) => {
      await mkdir(join(root, "dist"));
      await writeFile(join(root, "dist/index.js"), "export {};\n");
    },
    runPnpm: async (args: readonly string[], root: string) => {
      const entries =
        scenario === "files-omits-export"
          ? []
          : [
              { name: "package/schemas/v1.schema.json", data: schema },
              ...(scenario === "archive-member-removed"
                ? []
                : [
                    {
                      name: "package/schemas/v2.schema.json",
                      data:
                        scenario === "schema-bytes-changed"
                          ? Buffer.from('{"type":"number"}\n')
                          : secondSchema,
                    },
                  ]),
            ];
      const bytes = qualifiedArchive(
        JSON.parse(await readFile(join(root, "package.json"), "utf8")),
        entries,
      );
      const destination = args.at(args.indexOf("--pack-destination") + 1);
      assert.ok(typeof destination === "string" && destination.length > 0);
      const archivePath = join(destination, "fixture-qualified-1.2.3.tgz");
      packOutputs.push(archivePath);
      await writeFile(archivePath, bytes);
    },
  };
  if (scenario !== "complete") {
    await assert.rejects(
      packAndInspectArtifact(input),
      scenario === "schema-bytes-changed"
        ? /content differs.*schemas\/v2.schema.json/u
        : /missing wildcard export member/u,
    );
    return;
  }
  const artifact: unknown = await packAndInspectArtifact(input);
  const record = {
    ...manifestFixtureRecord(artifact),
    packageName: manifest.name,
    packageVersion: manifest.version,
  };
  const info = { name: manifest.name, version: manifest.version };
  const released = manifestFixtureRecord(await readQualifiedReleaseArtifact(record, info));
  assert.equal(
    released["integrity"],
    `sha512-${createHash("sha512").update(snapshotVerifiedArtifact(artifact)).digest("base64")}`,
  );
  assert.deepEqual(manifestFixtureRecord(released["manifest"])["exports"], manifest.exports);
  await Promise.all(packOutputs.map((path) => writeFile(path, "changed pack output")));
  assert.deepEqual(await readQualifiedReleaseArtifact(record, info), released);
  await assert.rejects(
    readQualifiedReleaseArtifact(record, { ...info, version: "1.2.4" }),
    /identity differs/u,
  );
  await assert.rejects(readQualifiedReleaseArtifact(undefined, info), /identity differs/u);
  await assert.rejects(
    readQualifiedReleaseArtifact(
      { ...record, packageVersion: "1.2.4" },
      { ...info, version: "1.2.4" },
    ),
    /manifest identity differs/u,
  );
  const archivePath = manifestFixtureRecord(record)["archivePath"];
  assert.ok(typeof archivePath === "string");
  await rm(archivePath);
  const firstPackOutput = packOutputs.at(0);
  assert.ok(typeof firstPackOutput === "string" && firstPackOutput.length > 0);
  await symlink(firstPackOutput, archivePath);
  await assert.rejects(readQualifiedReleaseArtifact(record, info), /replaced by a symlink/u);
  await rm(archivePath);
  await writeFile(archivePath, "replaced verified archive");
  await assert.rejects(readQualifiedReleaseArtifact(record, info), /digest|SHA-256|changed/iu);
}

export function registerManifestQualificationTests(): void {
  for (const scenario of [
    "hardlinked",
    "split-scope",
    "source-link",
    "reviewed-minimatch",
    "reviewed-minimatch-successor",
    "unreviewed-minimatch",
    "unreviewed-minimatch-successor",
  ] as const) {
    void test(`installed ESLint metadata retains its package graph: ${scenario}`, async (t) => {
      await qualifyInstalledSyntaxFixture(await installedSyntaxFixture(t, scenario));
    });
  }
  void test(
    "packed dependency versions must match the sealed publish authority",
    assertSealedDependencyAuthority,
  );
  for (const scenario of [
    "complete",
    "archive-member-removed",
    "files-omits-export",
    "schema-bytes-changed",
  ]) {
    void test(`production pack wildcard inventory: ${scenario}`, (t) =>
      assertWildcardArtifact(t, scenario));
  }
}
