import assert from "node:assert/strict";
import test from "node:test";
import { readFile, readdir } from "node:fs/promises";
import { join, resolve } from "node:path";
import { parse as parseYaml } from "yaml";
import { createSourceDependenciesCapability } from "../packages/engineering-foundation/dist/capabilities/source-dependencies/module.js";
import type { CatalogEntry } from "../packages/engineering-foundation/dist/workspace-inventory/application/model/workspace-inventory.js";
import { normalizeDependencyDeclaration } from "../packages/engineering-foundation/dist/workspace-inventory/application/policies/normalize-dependency-declaration.js";
import { sourceDependencyAdapters } from "./support/capability-adapters.mjs";
const repositoryRoot = resolve(import.meta.dirname, "..");
const foundationName = "@agent-teams/engineering-foundation";
const foundationManifestPath = "packages/engineering-foundation/package.json";
const nodeTypes = "@types/node";

function record(value: unknown): Record<string, unknown> {
  assert.ok(value !== null && typeof value === "object" && !Array.isArray(value));
  return Object.fromEntries(Object.entries(value));
}

function assertNodeTypesOwnership(
  manifest: Record<string, unknown>,
  manifestPath: string,
  catalogs: readonly CatalogEntry[],
): void {
  const packageName = manifest["name"];
  assert.ok(typeof packageName === "string");
  if (manifestPath === foundationManifestPath) {
    assert.equal(packageName, foundationName);
    assert.equal(record(manifest["dependencies"])[nodeTypes], "catalog:");
  }
  const bundling = [manifest["bundledDependencies"], manifest["bundleDependencies"]];
  const bundledNames = bundling.flatMap((value): string[] => {
    if (value === undefined || typeof value === "boolean") {
      return [];
    }
    assert.ok(Array.isArray(value));
    return value.map((entry: unknown) => {
      assert.ok(typeof entry === "string");
      return entry;
    });
  });
  assert.ok(!bundledNames.includes(nodeTypes), `${manifestPath} cannot bundle ${nodeTypes}`);
  for (const section of dependencySections) {
    for (const [name, specifier] of Object.entries(record(manifest[section] ?? {}))) {
      assert.ok(typeof specifier === "string");
      const declaration = normalizeDependencyDeclaration({
        catalogs,
        dependencyName: name,
        specifier,
        section,
        packageName,
        manifestPath,
      });
      if (name !== nodeTypes && declaration.targetPackageName !== nodeTypes) {
        continue;
      }
      assert.ok(
        !bundling.includes(true) && !bundledNames.includes(name),
        `${manifestPath} cannot bundle ${nodeTypes}`,
      );
      if (section === "devDependencies" && manifestPath !== foundationManifestPath) {
        continue;
      }
      assert.equal(
        manifestPath,
        foundationManifestPath,
        `${manifestPath} cannot declare runtime ${nodeTypes}`,
      );
      assert.equal(packageName, foundationName);
      assert.equal(
        section,
        "dependencies",
        `${nodeTypes} belongs in its owner's required dependencies`,
      );
      assert.equal(name, nodeTypes, "Foundation's Node types provider uses its canonical name");
      assert.equal(specifier, "catalog:");
      assert.equal(declaration.targetPackageName, nodeTypes);
      assert.match(declaration.effectiveSpecifier, /^\d+\.\d+\.\d+$/u);
    }
  }
}

async function assertRepositoryNodeTypesOwnership(): Promise<void> {
  const workspace = record(
    parseYaml(await readFile(join(repositoryRoot, "pnpm-workspace.yaml"), "utf8")),
  );
  assert.deepEqual(
    workspace["packages"],
    ["packages/*", "spikes/*"],
    "Update the owner-policy inventory before adding workspace patterns",
  );
  const catalogs: CatalogEntry[] = [];
  for (const [catalogName, entries] of [
    ["default", workspace["catalog"]],
    ...Object.entries(record(workspace["catalogs"] ?? {})),
  ] as const) {
    for (const [dependencyName, version] of Object.entries(record(entries))) {
      assert.ok(typeof version === "string");
      catalogs.push({ catalogName, dependencyName, version });
    }
  }
  const paths = ["package.json"];
  for (const parent of ["packages", "spikes"]) {
    for (const entry of await readdir(join(repositoryRoot, parent), { withFileTypes: true })) {
      if (entry.isDirectory()) {
        paths.push(`${parent}/${entry.name}/package.json`);
      }
    }
  }
  let ownerObserved = false;
  for (const path of paths) {
    const source = await readFile(join(repositoryRoot, path), "utf8").catch((error: unknown) => {
      if (
        error instanceof Error &&
        "code" in error &&
        error.code === "ENOENT" &&
        path !== "package.json"
      ) {
        return null;
      }
      throw error;
    });
    if (source !== null) {
      assertNodeTypesOwnership(record(JSON.parse(source)), path, catalogs);
      ownerObserved ||= path === foundationManifestPath;
    }
  }
  assert.ok(ownerObserved, "The canonical Foundation manifest must be observed");
}

function assertNodeTypesRejections(): void {
  const owner = { name: foundationName, dependencies: { [nodeTypes]: "catalog:" } };
  const catalogs = [
    { catalogName: "default", dependencyName: nodeTypes, version: "24.13.3" },
    { catalogName: "default", dependencyName: "alias", version: `npm:${nodeTypes}@24.13.3` },
    { catalogName: "named", dependencyName: "alias", version: `npm:${nodeTypes}@24.13.3` },
  ];
  assertNodeTypesOwnership(owner, foundationManifestPath, catalogs);
  assertNodeTypesOwnership(
    { name: "other", devDependencies: { [nodeTypes]: "catalog:", alias: "catalog:named" } },
    "package.json",
    catalogs,
  );
  for (const section of dependencySections) {
    for (const specifier of [`npm:${nodeTypes}@24.13.3`, "catalog:", "catalog:named"]) {
      const declaration = { [section]: { alias: specifier } };
      assert.throws(() =>
        assertNodeTypesOwnership(
          {
            ...owner,
            [section]: {
              ...(section === "dependencies" ? owner.dependencies : {}),
              alias: specifier,
            },
          },
          foundationManifestPath,
          catalogs,
        ),
      );
      if (section !== "devDependencies") {
        assert.throws(
          () =>
            assertNodeTypesOwnership(
              { name: "other", ...declaration },
              "spikes/other/package.json",
              catalogs,
            ),
          /cannot declare runtime/u,
        );
      }
    }
    if (section !== "dependencies") {
      assert.throws(() =>
        assertNodeTypesOwnership(
          { ...owner, [section]: { [nodeTypes]: "catalog:" } },
          foundationManifestPath,
          catalogs,
        ),
      );
    }
    if (section !== "devDependencies") {
      for (const path of [
        "package.json",
        "packages/other/package.json",
        "spikes/other/package.json",
      ]) {
        assert.throws(
          () =>
            assertNodeTypesOwnership(
              { name: foundationName, [section]: { [nodeTypes]: "catalog:" } },
              path,
              catalogs,
            ),
          /cannot declare runtime/u,
        );
      }
    }
  }
  for (const dependencies of [{}, { [nodeTypes]: "24.13.3" }, { [nodeTypes]: "catalog:named" }]) {
    assert.throws(() =>
      assertNodeTypesOwnership({ ...owner, dependencies }, foundationManifestPath, catalogs),
    );
  }
  for (const field of ["bundleDependencies", "bundledDependencies"]) {
    for (const bundled of [true, [nodeTypes], ["alias"]]) {
      for (const manifest of [
        owner,
        { name: "other", devDependencies: { alias: `npm:${nodeTypes}@24.13.3` } },
      ]) {
        const path = manifest.name === foundationName ? foundationManifestPath : "package.json";
        const declared = { ...manifest, devDependencies: { alias: `npm:${nodeTypes}@24.13.3` } };
        assert.throws(
          () => assertNodeTypesOwnership({ ...declared, [field]: bundled }, path, catalogs),
          /cannot bundle/u,
        );
      }
    }
  }
}

export function registerRepositoryBoundaryGuidanceTests(): void {
  void test(
    "only Foundation owns required Node types across the root, packages and spikes",
    assertRepositoryNodeTypesOwnership,
  );
  void test(
    "Node types ownership rejects aliases, optional peers, missing providers and bundling",
    assertNodeTypesRejections,
  );
  void test("source dependency capability accepts the exact repository allowlist", async () => {
    const report = await createSourceDependenciesCapability(sourceDependencyAdapters()).run({
      consumerRoot: repositoryRoot,
      configPath: "architecture/foundation/source-dependencies.yaml",
    });
    assert.equal(report.outcome, "passed", JSON.stringify(report, null, 2));
  });

  void test("current authoring guidance uses only the unified explicit-mutation CLI", async () => {
    for (const path of [
      "README.md",
      "docs/architecture/document-authoring-protocol.md",
      "packages/engineering-foundation/README.md",
    ]) {
      const source = await readFile(join(repositoryRoot, path), "utf8");
      assert.doesNotMatch(source, /agent-teams-foundation docs/u, path);
      assert.doesNotMatch(source, /without `--dry-run`/u, path);
      assert.match(source, /agent-teams-docs/u, path);
    }
  });
}

export function escapedRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
}

export function fencedCodeBlocks(source: string): (string | undefined)[] {
  return [...source.matchAll(/```[^\n]*\n([\s\S]*?)```/gu)].map((match) => match[1]);
}

export const dependencySections = [
  "dependencies",
  "devDependencies",
  "peerDependencies",
  "optionalDependencies",
] as const;
