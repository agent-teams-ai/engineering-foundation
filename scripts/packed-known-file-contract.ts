import assert from "node:assert/strict";
import { lstat, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import type { QualifiedArchiveRecord } from "./package-artifact-custody.mts";
import { readBoundedManifest } from "./pack-manifest-policy.ts";
import { runCommand } from "./pack-test-support.mjs";

function diagnosticText(value: unknown): string | null {
  return typeof value === "string" ? value.slice(0, 512) : null;
}

function diagnosticCode(error: unknown): string {
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  return typeof code === "string" && /^E[A-Z0-9_]{1,47}$/u.test(code) ? code : "UNAVAILABLE";
}

async function observeInstalledPath(path: string) {
  const [metadata, parent, leaf] = await Promise.allSettled([
    lstat(path, { bigint: true }),
    realpath(dirname(path)),
    realpath(path),
  ]);
  return {
    metadata:
      metadata.status === "fulfilled"
        ? {
            file: metadata.value.isFile(),
            directory: metadata.value.isDirectory(),
            symlink: metadata.value.isSymbolicLink(),
            dev: String(metadata.value.dev),
            ino: String(metadata.value.ino),
            nlink: String(metadata.value.nlink),
            size: String(metadata.value.size),
          }
        : { error: diagnosticCode(metadata.reason) },
    parentLeaf:
      parent.status === "fulfilled"
        ? diagnosticText(join(parent.value, basename(path)))
        : { error: diagnosticCode(parent.reason) },
    nativeLeaf:
      leaf.status === "fulfilled"
        ? diagnosticText(leaf.value)
        : { error: diagnosticCode(leaf.reason) },
  };
}

async function reportKnownFileResolution(root: string, expectedVersion: string): Promise<void> {
  const packageRoot = join(root, "node_modules/@agent-teams/repository-mutation");
  const files = await Promise.all(
    ["package.json", "dist/index.d.ts", "dist/index.js"].map(async (path) => ({
      path,
      ...(await observeInstalledPath(join(packageRoot, path))),
    })),
  );
  let manifest: Record<string, unknown>;
  try {
    const value = await readBoundedManifest(join(packageRoot, "package.json"), "installed package");
    const exports = value["exports"];
    const entry =
      exports !== null && typeof exports === "object" && "." in exports ? exports["."] : undefined;
    manifest = {
      name: diagnosticText(value["name"]),
      version: diagnosticText(value["version"]),
      type: diagnosticText(value["type"]),
      types: diagnosticText(
        entry !== null && typeof entry === "object" && "types" in entry ? entry.types : undefined,
      ),
      import: diagnosticText(
        entry !== null && typeof entry === "object" && "import" in entry ? entry.import : undefined,
      ),
    };
  } catch (error) {
    manifest = { error: diagnosticCode(error) };
  }
  process.stderr.write(
    `Packed known-file compiler resolution: ${JSON.stringify({
      expectedVersion: diagnosticText(expectedVersion),
      package: await observeInstalledPath(packageRoot),
      manifest,
      files,
    })}\n`,
  );
}

/** Install the qualified archive as this public API consumer's direct dependency. */
export async function verifyPackedKnownFileContract(input: {
  readonly artifact: QualifiedArchiveRecord;
  readonly temporaryRoot: string;
  readonly repositoryRoot: string;
  readonly packageManager: string;
  readonly runPnpm: (args: readonly string[], cwd: string) => Promise<unknown>;
}): Promise<void> {
  assert.equal(input.artifact.packageName, "@agent-teams/repository-mutation");
  const root = await mkdtemp(join(input.temporaryRoot, "known-file-contract-"));
  try {
    await writeFile(
      join(root, "package.json"),
      JSON.stringify({
        name: "known-file-contract-packed-test",
        private: true,
        type: "module",
        packageManager: input.packageManager,
        devDependencies: {
          [input.artifact.packageName]: pathToFileURL(input.artifact.archivePath).href,
        },
      }),
    );
    await writeFile(join(root, "pnpm-workspace.yaml"), "packages: []\n");
    await input.runPnpm(
      [
        "install",
        "--offline",
        "--ignore-scripts",
        "--strict-peer-dependencies",
        // The producer's native compiler must retain installed declaration paths too.
        ...(process.platform === "win32" ? ["--package-import-method=copy"] : []),
      ],
      root,
    );
    const fixture = await readFile(
      join(input.repositoryRoot, "packages/repository-mutation/tests/public-contract.ts"),
      "utf8",
    );
    // Source tests resolve the same public root through their declared package
    // boundary; the disposable consumer must resolve its installed package export.
    const sourceImport = 'from "../dist/index.js"';
    assert.equal(fixture.split(sourceImport).length, 2, "fixture must have one public-root import");
    await writeFile(
      join(root, "public-contract.ts"),
      fixture.replace(sourceImport, 'from "@agent-teams/repository-mutation"'),
    );
    await writeFile(
      join(root, "probe.ts"),
      `
import assert from "node:assert/strict";
import { mkdir, readFile, realpath } from "node:fs/promises";
import { join, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { assertCompatibleKnownFileInputs, assertInertKnownFileInputs, assertKnownFileInputBudgets, assertOwnedKnownFilePlan } from "./public-contract.ts";
const installed = await realpath(join(process.argv[3]!, "node_modules"));
const manifestPath = await realpath(fileURLToPath(import.meta.resolve("@agent-teams/repository-mutation/package.json")));
assert.ok(manifestPath.startsWith(installed + sep), "installed package must not resolve to a workspace/link fallback");
const manifest: { name?: unknown; version?: unknown } = JSON.parse(await readFile(manifestPath, "utf8"));
assert.equal(manifest.name, "@agent-teams/repository-mutation");
assert.equal(manifest.version, process.argv[2]);
const entry = await realpath(fileURLToPath(import.meta.resolve("@agent-teams/repository-mutation")));
assert.ok(entry.startsWith(installed + sep));
const rejections = assertInertKnownFileInputs();
assertCompatibleKnownFileInputs();
assertKnownFileInputBudgets();
await mkdir("repository");
await assertOwnedKnownFilePlan(join(process.cwd(), "repository"));
console.log(JSON.stringify({ outcome: "passed", rejections, platform: process.platform }));
`,
    );
    await writeFile(
      join(root, "tsconfig.json"),
      JSON.stringify({
        compilerOptions: {
          allowImportingTsExtensions: true,
          erasableSyntaxOnly: true,
          exactOptionalPropertyTypes: true,
          module: "NodeNext",
          moduleResolution: "NodeNext",
          noEmit: true,
          noUncheckedIndexedAccess: true,
          strict: true,
          target: "ES2024",
          types: ["node"],
          typeRoots: [join(input.repositoryRoot, "node_modules/@types")],
          verbatimModuleSyntax: true,
        },
        files: ["probe.ts", "public-contract.ts"],
      }),
    );
    const compilerRoot = join(input.repositoryRoot, "node_modules/typescript");
    const compiler: unknown = JSON.parse(
      await readFile(join(compilerRoot, "package.json"), "utf8"),
    );
    assert.ok(compiler !== null && typeof compiler === "object" && "version" in compiler);
    assert.equal(compiler.version, "7.0.2");
    try {
      await runCommand(
        process.execPath,
        [join(compilerRoot, "bin/tsc"), "--project", "tsconfig.json"],
        root,
      );
    } catch (error) {
      try {
        await reportKnownFileResolution(root, input.artifact.packageVersion);
      } catch {
        // Diagnostic failure must not replace the original compiler failure.
      }
      throw error;
    }
    const result: unknown = await runCommand(
      process.execPath,
      ["probe.ts", input.artifact.packageVersion, root],
      root,
    );
    assert.ok(
      result !== null && typeof result === "object" && "stdout" in result && "stderr" in result,
    );
    assert.ok(typeof result.stdout === "string");
    const report: unknown = JSON.parse(result.stdout);
    assert.ok(
      report !== null &&
        typeof report === "object" &&
        "outcome" in report &&
        "rejections" in report,
    );
    assert.equal(report.outcome, "passed");
    assert.equal(report.rejections, 16);
    assert.equal(result.stderr, "");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
