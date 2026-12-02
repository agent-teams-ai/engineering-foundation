import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import test, { mock } from "node:test";
import { fileURLToPath } from "node:url";

const declarationCases = [
  "manifest-alias",
  "declaration-alias",
  "inside-leaf",
  "inside-parent",
  "outside-leaf",
  "outside-parent",
  "nonregular",
  "js-lookalike",
] as const;
type DeclarationCase = (typeof declarationCases)[number];

async function runDeclarationCase(scenario: DeclarationCase): Promise<void> {
  const originalRealpath = fs.realpath;
  const aliases = new Map<string, string>();
  let targetPackageRoot: string | undefined;
  let fixtureRoot: string | undefined;
  let directoryObservations = 0;
  let aliasObservations = 0;
  const seam = mock.method(fs, "realpath", async (...args: Parameters<typeof originalRealpath>) => {
    if (args[0] === targetPackageRoot) {
      directoryObservations += 1;
    }
    const alias = typeof args[0] === "string" ? aliases.get(args[0]) : undefined;
    if (alias !== undefined) {
      assert.equal(args[1], undefined);
      aliasObservations += 1;
      return alias;
    }
    return originalRealpath(...args);
  });
  syncBuiltinESMExports();
  try {
    if ("bun" in process.versions) {
      // Isolate Bun's builtin-module binding in this child, never the parent suite.
      const specifier = "bun:test";
      const testing: unknown = await import(specifier);
      assert.ok(typeof testing === "object" && testing !== null && "mock" in testing);
      const builtinMock = testing.mock;
      assert.ok(
        typeof builtinMock === "function" &&
          "module" in builtinMock &&
          typeof builtinMock.module === "function",
      );
      const mockedFs = fs;
      builtinMock.module("node:fs/promises", () => ({ ...mockedFs, default: mockedFs }));
    }
    const { createFixture, writeJson } = await import("../helpers/local-mode-fixture.ts");
    const { inspectFoundationPackage } =
      await import("../../packages/engineering-foundation/dist/index.js");
    const fixture = await createFixture();
    fixtureRoot = fixture.root;
    targetPackageRoot = fixture.targetPackageRoot;
    const dependencyName = "@types/foundation-declaration-issuer-fixture";
    const targetManifestPath = join(targetPackageRoot, "package.json");
    const targetManifest: unknown = JSON.parse(await fs.readFile(targetManifestPath, "utf8"));
    assert.ok(
      targetManifest !== null &&
        typeof targetManifest === "object" &&
        !Array.isArray(targetManifest),
    );
    await writeJson(targetManifestPath, {
      ...targetManifest,
      dependencies: { [dependencyName]: "1.0.0" },
    });
    const dependencyRoot = join(targetPackageRoot, "node_modules", dependencyName);
    const manifestPath = join(dependencyRoot, "package.json");
    const parentCase = scenario === "inside-parent" || scenario === "outside-parent";
    await writeJson(manifestPath, {
      name: dependencyName,
      version: "1.0.0",
      main: "",
      types: parentCase ? "types/index.d.ts" : "index.d.ts",
    });
    const declarationPath = join(dependencyRoot, "index.d.ts");
    const content = "export interface DeclarationValue { readonly value: string }\n";
    if (scenario === "manifest-alias" || scenario === "declaration-alias") {
      await fs.writeFile(declarationPath, content);
      const selected = scenario === "manifest-alias" ? manifestPath : declarationPath;
      const alias = join(fixture.root, "store-file-alias");
      await fs.link(selected, alias);
      const before = await fs.lstat(selected, { bigint: true });
      const alternate = await fs.lstat(alias, { bigint: true });
      assert.ok(before.isFile() && !before.isSymbolicLink());
      assert.equal(before.dev, alternate.dev);
      assert.equal(before.ino, alternate.ino);
      assert.equal(before.nlink, 2n);
      const issuer = createRequire(targetManifestPath);
      assert.equal(issuer.resolve(`${dependencyName}/package.json`), manifestPath);
      aliases.set(selected, alias);
      // Simulate only a native file-realpath alias. CJS selection is unchanged.
      assert.equal(await fs.realpath(selected), alias);
      assert.equal(aliasObservations, 1);
      assert.equal(issuer.resolve(`${dependencyName}/package.json`), manifestPath);
    } else if (scenario === "inside-leaf" || scenario === "outside-leaf") {
      const target = join(scenario === "inside-leaf" ? dependencyRoot : fixture.root, "owned.d.ts");
      await fs.writeFile(target, content);
      await fs.symlink(target, declarationPath, "file");
    } else if (parentCase) {
      const target = join(
        scenario === "inside-parent" ? dependencyRoot : fixture.root,
        "owned-types",
      );
      await fs.mkdir(target);
      await fs.writeFile(join(target, "index.d.ts"), content);
      await fs.symlink(
        target,
        join(dependencyRoot, "types"),
        process.platform === "win32" ? "junction" : "dir",
      );
    } else if (scenario === "nonregular") {
      await fs.mkdir(declarationPath);
    } else {
      await fs.writeFile(
        `${declarationPath}.js`,
        "throw new Error('declaration inspection must not execute this file');\n",
      );
    }
    const accepted = scenario.startsWith("inside-") || scenario.endsWith("-alias");
    if (accepted) {
      const report = await inspectFoundationPackage(targetPackageRoot);
      assert.deepEqual(report.runtimeDependencies, { [dependencyName]: "1.0.0" });
    } else {
      await assert.rejects(inspectFoundationPackage(targetPackageRoot), (error: unknown) => {
        assert.ok(error instanceof Error && "code" in error);
        assert.equal(error.code, "PACKAGE_INVALID");
        assert.equal(
          error.message,
          `Foundation target runtime dependency cannot be resolved: ${dependencyName}.`,
        );
        assert.ok(error.cause instanceof Error && "code" in error.cause);
        assert.equal(error.cause.code, "MODULE_NOT_FOUND");
        return true;
      });
    }
    assert.ok(
      directoryObservations > 0,
      "Public inspection did not use the installed filesystem seam.",
    );
  } finally {
    seam.mock.restore();
    syncBuiltinESMExports();
    if (fixtureRoot !== undefined) {
      await fs.rm(fixtureRoot, { recursive: true, force: true });
    }
  }
  process.stdout.write(`qualified-local-mode-declaration:${scenario}\n`);
}

export function registerLocalModeDeclarationCases(): void {
  for (const scenario of declarationCases) {
    void test(`public declaration inspection preserves installed ownership: ${scenario}`, () => {
      const result = spawnSync(
        process.execPath,
        [fileURLToPath(import.meta.url), "--local-mode-declaration-case", scenario],
        { encoding: "utf8", timeout: 10_000 },
      );
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, `qualified-local-mode-declaration:${scenario}\n`);
    });
  }
}

if (process.argv[2] === "--local-mode-declaration-case") {
  const scenario = declarationCases.find((value) => value === process.argv[3]);
  assert.ok(scenario !== undefined);
  await runDeclarationCase(scenario);
}
