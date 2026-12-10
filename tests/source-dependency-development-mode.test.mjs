import assert from "node:assert/strict";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";

import {
  runSourceCapability,
  sourceConfigPath,
  withCopiedFixture,
} from "./helpers/source-dependency-v2-fixture.mjs";
import {
  assertV3Rule,
  checkV3,
  saveV3Policy,
  withV3Fixture,
  writeV3File,
} from "./helpers/source-dependency-v3-fixture.mjs";

const repositoryRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const foundationPackageRoot = join(repositoryRoot, "packages", "engineering-foundation");
const distRoot = process.env.FOUNDATION_DIST_ROOT ?? join(foundationPackageRoot, "dist");
const [{ evaluateSourceDependencies }, { NodeSourceDependencyResolver }] = await Promise.all([
  import(
    pathToFileURL(
      join(
        distRoot,
        "capabilities/source-dependencies/application/policies/evaluate-source-dependencies.js",
      ),
    ).href
  ),
  import(
    pathToFileURL(
      join(
        distRoot,
        "capabilities/source-dependencies/adapters/outbound/node/node-source-dependency-resolver.js",
      ),
    ).href
  ),
]);

function boundary(dependencyMode, allowedPackages) {
  return {
    id: "app.specifications",
    dependencyMode,
    roots: ["packages/app/specifications"],
    entrypoints: [],
    allowedBoundaries: [],
    allowedPackages,
    allowedBuiltins: [],
    allowedRuntimeReferences: [],
  };
}

function edge(packageName, declaration) {
  return {
    fromPath: "packages/app/specifications/index.ts",
    fromBoundaryId: "app.specifications",
    fromWorkspacePackageName: "@fixture/app",
    fromWorkspacePackageManifestPath: "packages/app/package.json",
    kind: "static",
    mode: "runtime",
    specifier: packageName,
    start: 0,
    end: packageName.length,
    resolution: { kind: "external-package", packageName, declaration },
  };
}

function diagnostics(sourceBoundary, edges) {
  return evaluateSourceDependencies({
    policy: {
      schemaVersion: 1,
      workspaceManifestPath: "pnpm-workspace.yaml",
      governedRoots: ["packages"],
      boundaries: [sourceBoundary],
    },
    graph: {
      nodes: [],
      edges,
      parseFailures: [],
      unclassifiedSourcePaths: [],
      unresolvedRuntimeReferences: [],
    },
  });
}

function ruleIds(values) {
  return values.map(({ ruleId }) => ruleId).toSorted();
}

function localBoundary(id, dependencyMode, allowedBoundaries) {
  return {
    ...boundary(dependencyMode, []),
    id,
    roots: [`packages/app/${id}`],
    allowedBoundaries,
  };
}

function localEdge(sourceBoundary, targetBoundary) {
  return {
    ...edge(`../${targetBoundary.id}/index.js`, "runtime"),
    fromPath: `${sourceBoundary.roots[0]}/index.ts`,
    fromBoundaryId: sourceBoundary.id,
    resolution: {
      kind: "local-file",
      path: `${targetBoundary.roots[0]}/index.ts`,
      workspacePackageName: "@fixture/app",
      workspacePackageManifestPath: "packages/app/package.json",
      targetBoundaryId: targetBoundary.id,
    },
  };
}

function boundaryGraphDiagnostics(boundaries, edges) {
  return evaluateSourceDependencies({
    policy: {
      schemaVersion: 1,
      workspaceManifestPath: "pnpm-workspace.yaml",
      governedRoots: ["packages"],
      boundaries,
    },
    graph: {
      nodes: [],
      edges,
      parseFailures: [],
      unclassifiedSourcePaths: [],
      unresolvedRuntimeReferences: [],
    },
  });
}

function workspacePackageEdge(sourceBoundary, targetName, mode = "runtime") {
  return {
    ...edge(targetName, "runtime"),
    fromPath: `${sourceBoundary.roots[0]}/index.ts`,
    fromBoundaryId: sourceBoundary.id,
    mode,
    resolution: {
      kind: "workspace-package",
      workspacePackageName: targetName,
      workspacePackageManifestPath: "packages/target/package.json",
      declaration: "runtime",
      exported: true,
      subpath: ".",
    },
  };
}

function workspacePackageDiagnostics(sourceBoundary, targetBoundaries, mode = "runtime") {
  const targetName = "@fixture/target";
  return evaluateSourceDependencies({
    policy: {
      schemaVersion: 1,
      workspaceManifestPath: "pnpm-workspace.yaml",
      governedRoots: ["packages"],
      boundaries: [sourceBoundary, ...targetBoundaries],
    },
    graph: {
      nodes: [
        {
          path: `${sourceBoundary.roots[0]}/index.ts`,
          boundaryId: sourceBoundary.id,
          workspacePackageName: "@fixture/app",
          workspacePackageManifestPath: "packages/app/package.json",
        },
        ...targetBoundaries.map((target, index) => ({
          path: `${target.roots[0]}/file-${index}.ts`,
          boundaryId: target.id,
          workspacePackageName: targetName,
          workspacePackageManifestPath: "packages/target/package.json",
        })),
      ],
      edges: [workspacePackageEdge(sourceBoundary, targetName, mode)],
      parseFailures: [],
      unclassifiedSourcePaths: [],
      unresolvedRuntimeReferences: [],
    },
  });
}

function v2WorkspacePackageDiagnostics(sourceBoundary, targetBoundaries, options = {}) {
  const targetName = "@fixture/target";
  const importedSubpath = options.subpath ?? ".";
  const observedEdge = workspacePackageEdge(sourceBoundary, targetName, options.mode);
  observedEdge.specifier =
    importedSubpath === "." ? targetName : `${targetName}${importedSubpath.slice(1)}`;
  observedEdge.resolution.subpath = importedSubpath;
  return evaluateSourceDependencies({
    policy: {
      schemaVersion: 2,
      workspaceManifestPath: "pnpm-workspace.yaml",
      packageRoots: ["packages"],
      governedRoots: ["packages"],
      boundaries: [sourceBoundary, ...targetBoundaries],
    },
    graph: {
      nodes: targetBoundaries.map((target, index) => ({
        path: `${target.roots[0]}/file-${index}.ts`,
        boundaryId: target.id,
        workspacePackageName: targetName,
        workspacePackageManifestPath: "packages/target/package.json",
      })),
      edges: [observedEdge],
      parseFailures: [],
      unclassifiedSourcePaths: [],
      unresolvedRuntimeReferences: [],
    },
    packageExportBoundaries: options.authority,
  });
}

test("runtime boundary rejects a runtime import from devDependencies", () => {
  assert.deepEqual(
    ruleIds(
      diagnostics(boundary("runtime", ["fixture-tool"]), [edge("fixture-tool", "development")]),
    ),
    ["architecture.source-dependencies.runtime-import-from-development-dependency"],
  );
});

test("development boundary admits declared allowlisted development and production dependencies", () => {
  assert.deepEqual(
    diagnostics(boundary("development", ["fixture-tool", "fixture-runtime"]), [
      edge("fixture-tool", "development"),
      edge("fixture-runtime", "runtime"),
    ]),
    [],
  );
});

test("development boundary still rejects undeclared and forbidden packages", () => {
  assert.deepEqual(
    ruleIds(
      diagnostics(boundary("development", ["missing-tool"]), [
        edge("missing-tool", "undeclared"),
        edge("forbidden-tool", "development"),
      ]),
    ),
    [
      "architecture.source-dependencies.forbidden-package-dependency",
      "architecture.source-dependencies.undeclared-external-dependency",
    ],
  );
});

test("runtime boundary cannot import an allowed development boundary", () => {
  const runtime = localBoundary("runtime", "runtime", ["specification"]);
  const development = localBoundary("specification", "development", []);
  const observed = boundaryGraphDiagnostics(
    [runtime, development],
    [localEdge(runtime, development)],
  );
  assert.equal(
    ruleIds(observed).filter(
      (ruleId) =>
        ruleId === "architecture.source-dependencies.runtime-boundary-imports-development-boundary",
    ).length,
    1,
  );
});

test("runtime source cannot reach a development boundary through a runtime wrapper", () => {
  const application = localBoundary("application", "runtime", ["wrapper"]);
  const wrapper = localBoundary("wrapper", "runtime", ["specification"]);
  const development = localBoundary("specification", "development", []);
  const observed = boundaryGraphDiagnostics(
    [application, wrapper, development],
    [localEdge(application, wrapper), localEdge(wrapper, development)],
  );
  const blocked = observed.filter(
    ({ ruleId }) =>
      ruleId === "architecture.source-dependencies.runtime-boundary-imports-development-boundary",
  );
  assert.equal(blocked.length, 1);
  assert.equal(blocked[0].subject, "wrapper->specification");
});

test("runtime boundary rejects a package containing a development boundary", () => {
  const source = localBoundary("application", "runtime", []);
  source.allowedPackages = ["@fixture/target"];
  const development = localBoundary("target-development", "development", []);
  assert.deepEqual(ruleIds(workspacePackageDiagnostics(source, [development])), [
    "architecture.source-dependencies.runtime-boundary-imports-development-workspace-package",
  ]);
});

test("runtime boundary also rejects a type-only import into a development package", () => {
  const source = localBoundary("application", "runtime", []);
  source.allowedPackages = ["@fixture/target"];
  const development = localBoundary("target-development", "development", []);
  assert.deepEqual(ruleIds(workspacePackageDiagnostics(source, [development], "type-only")), [
    "architecture.source-dependencies.runtime-boundary-imports-development-workspace-package",
  ]);
});

test("development source may import a development package when declared and allowed", () => {
  const source = localBoundary("tooling", "development", []);
  source.allowedPackages = ["@fixture/target"];
  const development = localBoundary("target-development", "development", []);
  assert.deepEqual(workspacePackageDiagnostics(source, [development]), []);
});

test("runtime source may import a pure runtime package", () => {
  const source = localBoundary("application", "runtime", []);
  source.allowedPackages = ["@fixture/target"];
  const runtime = localBoundary("target-runtime", "runtime", []);
  assert.deepEqual(workspacePackageDiagnostics(source, [runtime]), []);
});

test("a runtime wrapper cannot hide a development boundary in its package", () => {
  const source = localBoundary("application", "runtime", []);
  source.allowedPackages = ["@fixture/target"];
  const wrapper = localBoundary("target-wrapper", "runtime", []);
  const development = localBoundary("target-development", "development", []);
  assert.deepEqual(ruleIds(workspacePackageDiagnostics(source, [wrapper, development])), [
    "architecture.source-dependencies.runtime-boundary-imports-development-workspace-package",
  ]);
});

test("v2 mixed packages require exact runtime export-boundary authority", () => {
  const source = localBoundary("application", "runtime", []);
  source.allowedPackages = ["@fixture/target"];
  const runtime = localBoundary("target-runtime", "runtime", []);
  const development = localBoundary("target-development", "development", []);
  const rootRuntimeAuthority = new Map([["@fixture/target", new Map([[".", runtime.id]])]]);
  assert.deepEqual(
    v2WorkspacePackageDiagnostics(source, [runtime, development], {
      authority: rootRuntimeAuthority,
    }),
    [],
  );
  assert.deepEqual(
    ruleIds(
      v2WorkspacePackageDiagnostics(source, [runtime, development], {
        authority: new Map([["@fixture/target", new Map([[".", development.id]])]]),
      }),
    ),
    ["architecture.source-dependencies.runtime-boundary-imports-development-workspace-package"],
  );
  assert.deepEqual(
    ruleIds(
      v2WorkspacePackageDiagnostics(source, [runtime, development], {
        authority: rootRuntimeAuthority,
        subpath: "./qualification",
      }),
    ),
    ["architecture.source-dependencies.runtime-boundary-imports-development-workspace-package"],
  );
});

test("v2 admits only structured same-package development output candidates", () => {
  const sourceBoundary = boundary("development", []);
  const unresolved = {
    ...edge("../dist/index.js", "runtime"),
    specifier: "../dist/index.js",
    resolution: {
      kind: "generated-output-candidate",
      path: "packages/app/dist/index.js",
      workspacePackageName: "@fixture/app",
      workspacePackageManifestPath: "packages/app/package.json",
    },
  };
  const graph = {
    nodes: [],
    edges: [unresolved],
    parseFailures: [],
    unclassifiedSourcePaths: [],
    unresolvedRuntimeReferences: [],
  };
  assert.deepEqual(
    evaluateSourceDependencies({
      policy: {
        schemaVersion: 2,
        workspaceManifestPath: "pnpm-workspace.yaml",
        packageRoots: ["packages"],
        governedRoots: ["packages"],
        boundaries: [sourceBoundary],
      },
      graph,
    }),
    [],
  );
  assert.deepEqual(
    ruleIds(
      evaluateSourceDependencies({
        policy: {
          schemaVersion: 2,
          workspaceManifestPath: "pnpm-workspace.yaml",
          packageRoots: ["packages"],
          governedRoots: ["packages"],
          boundaries: [{ ...sourceBoundary, dependencyMode: "runtime" }],
        },
        graph,
      }),
    ),
    ["architecture.source-dependencies.unresolved-local-import"],
  );
  assert.deepEqual(
    ruleIds(
      evaluateSourceDependencies({
        policy: {
          schemaVersion: 1,
          workspaceManifestPath: "pnpm-workspace.yaml",
          governedRoots: ["packages"],
          boundaries: [sourceBoundary],
        },
        graph,
      }),
    ),
    ["architecture.source-dependencies.unresolved-local-import"],
  );
});

test("generated output candidates require canonical same-package dist literals", async () => {
  const consumerRoot = await mkdtemp(join(tmpdir(), "foundation-generated-output-"));
  const workspacePackage = {
    name: "@fixture/app",
    rootPath: "packages/app",
    manifestPath: "packages/app/package.json",
    dependencies: [],
    bundledDependencies: [],
    exportSurface: { explicit: false, entries: [] },
  };
  const resolver = new NodeSourceDependencyResolver();
  const resolve = (specifier, extra = {}) =>
    resolver.resolve({
      consumerRoot,
      ...extra,
      file: {
        path: "packages/app/src/index.ts",
        workspacePackage,
        boundary: boundary("development", []),
        parsed: { parseErrorCount: 0, references: [], unresolved: [] },
        bytes: Buffer.from(""),
      },
      governedFilePaths: new Set(["packages/app/src/index.ts"]),
      inventory: { catalogs: [], packages: [workspacePackage] },
      reference: { kind: "static", specifier, start: 0, end: specifier.length },
    });
  try {
    await mkdir(join(consumerRoot, "packages", "app"), { recursive: true });
    assert.equal(resolve("../dist/index.js").kind, "generated-output-candidate");
    const originalConsumerRoot = await stat(consumerRoot, { bigint: true });
    const originalRootIdentity = {
      device: String(originalConsumerRoot.dev),
      inode: String(originalConsumerRoot.ino),
    };
    const originalPackageRoot = await stat(join(consumerRoot, "packages", "app"), { bigint: true });
    const originalIdentity = {
      device: String(originalPackageRoot.dev),
      inode: String(originalPackageRoot.ino),
    };
    assert.equal(
      resolve("../dist/index.js", {
        consumerRootIdentity: originalRootIdentity,
        workspacePackageRootIdentity: originalIdentity,
      }).kind,
      "generated-output-candidate",
    );
    assert.equal(
      resolve("../dist/index.js", { workspacePackageRootIdentity: originalIdentity }).kind,
      "generated-output-candidate",
    );
    await rename(
      join(consumerRoot, "packages", "app"),
      join(consumerRoot, "packages", "app-original"),
    );
    await mkdir(join(consumerRoot, "packages", "app"));
    assert.notEqual(
      resolve("../dist/index.js", { workspacePackageRootIdentity: originalIdentity }).kind,
      "generated-output-candidate",
    );
    await rm(join(consumerRoot, "packages", "app"), { recursive: true });
    await rename(
      join(consumerRoot, "packages", "app-original"),
      join(consumerRoot, "packages", "app"),
    );
    assert.notEqual(
      resolve("../dist/index.js", {
        consumerRootIdentity: { device: "replaced", inode: "ancestor" },
      }).kind,
      "generated-output-candidate",
    );
    for (const specifier of [
      "../../private/dist/secret.js",
      "../../private/dist/../src/secret.js",
      "../dist/../src/secret.js",
      "../dist/%69ndex.js",
      "../dist/index.js:payload.js",
      "../dist/con.js",
      "../dist/bad*.js",
      "../dist/bad<.js",
      "../dist/bad>.js",
      "../dist/bad|.js",
      '../dist/bad".js',
      "../dist/cafe\u0301.js",
      "..\\dist\\index.js",
      "../dist//index.js",
      "../dist/./index.js",
      "../output/dist/index.js",
      "../dist/index.ts",
    ]) {
      assert.notEqual(resolve(specifier).kind, "generated-output-candidate", specifier);
    }
    await symlink(tmpdir(), join(consumerRoot, "packages", "app", "dist"), "dir");
    assert.notEqual(resolve("../dist/index.js").kind, "generated-output-candidate");
    await rm(join(consumerRoot, "packages", "app", "dist"));
    await mkdir(join(consumerRoot, "packages", "app", "dist"));
    await symlink(tmpdir(), join(consumerRoot, "packages", "app", "dist", "nested"), "dir");
    assert.notEqual(resolve("../dist/nested/index.js").kind, "generated-output-candidate");
  } finally {
    await rm(consumerRoot, { recursive: true, force: true });
  }
});

test("v2 package-name imports require governed root topology", async () => {
  await withCopiedFixture("v2-valid", async (consumerRoot) => {
    const appManifestPath = join(consumerRoot, "packages", "app", "package.json");
    const appManifest = JSON.parse(await readFile(appManifestPath, "utf8"));
    appManifest.dependencies = { "@fixture/repository-v2": "^1.0.0" };
    await Promise.all([
      writeFile(appManifestPath, `${JSON.stringify(appManifest, null, 2)}\n`, "utf8"),
      writeFile(
        join(consumerRoot, "pnpm-workspace.yaml"),
        'packages:\n  - "packages/*"\nlinkWorkspacePackages: true\n',
        "utf8",
      ),
      writeFile(
        join(consumerRoot, "packages", "app", "src", "index.ts"),
        'import root from "@fixture/repository-v2";\nexport { root };\n',
        "utf8",
      ),
    ]);
    const configPath = sourceConfigPath(consumerRoot);
    const config = await readFile(configPath, "utf8");
    await writeFile(
      configPath,
      config.replace('        - "@fixture/core"', '        - "@fixture/repository-v2"'),
      "utf8",
    );
    assert.deepEqual(
      (await runSourceCapability(consumerRoot)).diagnostics.map(({ ruleId }) => ruleId),
      ["architecture.source-dependencies.undeclared-external-dependency"],
    );
  });
});

test("v2 honors workspace packages intentionally rooted below dist or coverage", async () => {
  for (const collection of ["dist", "coverage"]) {
    await withCopiedFixture("v2-valid", async (consumerRoot) => {
      const toolRoot = join(consumerRoot, "packages", collection);
      await mkdir(join(toolRoot, "src"), { recursive: true });
      await Promise.all([
        writeFile(
          join(toolRoot, "package.json"),
          `${JSON.stringify({ name: `@fixture/${collection}-tool`, version: "0.0.0", private: true, type: "module" })}\n`,
          "utf8",
        ),
        writeFile(join(toolRoot, "src", "index.ts"), "export const value = 1;\n", "utf8"),
      ]);
      const configPath = sourceConfigPath(consumerRoot);
      const config = await readFile(configPath, "utf8");
      await writeFile(
        configPath,
        config
          .replace("governedRoots:\n", `governedRoots:\n  - packages/${collection}/src\n`)
          .concat(
            `  - id: ${collection}.tool\n    roots:\n      - packages/${collection}/src\n    entrypoints:\n      - packages/${collection}/src/index.ts\n    allow:\n      boundaries: []\n      packages: []\n      builtins: []\n      runtimeReferences: []\n`,
          ),
        "utf8",
      );
      assert.equal((await runSourceCapability(consumerRoot)).outcome, "passed");
    });
  }
});

test("v2 rejects portable directory aliases across manifest and source trees", async () => {
  await withCopiedFixture("v2-valid", async (consumerRoot) => {
    await mkdir(join(consumerRoot, "Packages", "app"), { recursive: true });
    await Promise.all([
      writeFile(
        join(consumerRoot, "Packages", "app", "package.json"),
        '{"name":"@fixture/alias","version":"0.0.0"}\n',
        "utf8",
      ),
      writeFile(join(consumerRoot, "pnpm-workspace.yaml"), 'packages:\n  - "Packages/*"\n', "utf8"),
    ]);
    assert.equal(
      (await runSourceCapability(consumerRoot)).problem?.code,
      "PACKAGE_PATH_CASE_COLLISION",
    );
  });
  await withCopiedFixture("v2-valid", async (consumerRoot) => {
    const sourceRoot = join(consumerRoot, "packages", "app", "src");
    await Promise.all([
      mkdir(join(sourceRoot, "caf\u00e9"), { recursive: true }),
      mkdir(join(sourceRoot, "cafe\u0301"), { recursive: true }),
    ]);
    const entries = await readdir(sourceRoot);
    if (!entries.includes("caf\u00e9") || !entries.includes("cafe\u0301")) {
      return;
    }
    assert.equal(
      (await runSourceCapability(consumerRoot)).problem?.code,
      "SOURCE_PATH_CASE_COLLISION",
    );
  });
});

test("resolver recognizes prefix-only node builtins without hiding ordinary package declarations", () => {
  const workspacePackage = {
    name: "@fixture/app",
    rootPath: "packages/app",
    manifestPath: "packages/app/package.json",
    dependencies: [
      {
        dependencyName: "test",
        targetPackageName: "test",
        section: "devDependencies",
        specifier: "1.0.0",
        effectiveSpecifier: "1.0.0",
        provenance: { kind: "manifest" },
      },
      {
        dependencyName: "ordinary-tool",
        targetPackageName: "ordinary-tool",
        section: "dependencies",
        specifier: "1.0.0",
        effectiveSpecifier: "1.0.0",
        provenance: { kind: "manifest" },
      },
    ],
    bundledDependencies: [],
    exportSurface: { explicit: false, entries: [] },
  };
  const resolver = new NodeSourceDependencyResolver();
  const resolve = (specifier, dependencies = workspacePackage.dependencies) => {
    const importer = { ...workspacePackage, dependencies };
    return resolver.resolve({
      consumerRoot: repositoryRoot,
      enforceWorkspaceBindings: true,
      file: {
        path: "packages/app/src/index.ts",
        workspacePackage: importer,
        boundary: boundary("development", []),
        parsed: { parseErrorCount: 0, references: [], unresolved: [] },
      },
      governedFilePaths: new Set(),
      inventory: { catalogs: [], packages: [importer] },
      reference: { kind: "static", specifier, start: 0, end: specifier.length },
    });
  };
  for (const specifier of ["node:test", "node:fs", "fs"]) {
    assert.deepEqual(resolve(specifier), {
      kind: "builtin",
      specifier: specifier === "fs" ? "node:fs" : specifier,
    });
  }
  for (const specifier of ["node:madeup", "node:unknown"]) {
    assert.deepEqual(resolve(specifier), {
      kind: "unsupported",
      reason: "unsupported package or URL specifier",
    });
  }
  for (const specifier of ["test", "test/reporters"]) {
    assert.deepEqual(resolve(specifier), {
      kind: "external-package",
      packageName: "test",
      declaration: "development",
    });
    assert.deepEqual(resolve(specifier, []), {
      kind: "external-package",
      packageName: "test",
      declaration: "undeclared",
    });
  }
  assert.deepEqual(resolve("ordinary-tool"), {
    kind: "external-package",
    packageName: "ordinary-tool",
    declaration: "runtime",
  });
});

async function developmentArchiveFixture(root, policy, packageRoot, specifier) {
  const manifestPath = packageRoot === "" ? "package.json" : `${packageRoot}/package.json`;
  const sourceRoot = packageRoot === "" ? "tooling/task/src" : `${packageRoot}/src`;
  const sourcePath = `${sourceRoot}/index.ts`;
  const manifest = JSON.parse(await readFile(join(root, manifestPath), "utf8"));
  manifest.devDependencies = { "@vendor/tool": specifier };
  const selectedBoundary = policy.boundaries.find((candidate) =>
    candidate.roots.includes(sourceRoot),
  );
  assert.ok(selectedBoundary);
  selectedBoundary.dependencyMode = "development";
  selectedBoundary.allow.packages = ["@vendor/tool"];
  await writeV3File(root, manifestPath, manifest);
  await writeV3File(root, sourcePath, 'import "@vendor/tool";\n');
  await saveV3Policy(root, policy);
  return { manifestPath, manifest, boundary: selectedBoundary, sourcePath };
}

for (const [version, packageRoot] of [
  [2, "packages/domain"],
  [3, "packages/contexts/supply"],
  [3, ""],
]) {
  for (const specifier of ["file:fixtures/tool.tgz", "file:./fixtures/tool.tgz"]) {
    test(`v${version} direct development archive declaration at ${packageRoot || "root"}: ${specifier}`, async () => {
      await withV3Fixture(async (root, policy) => {
        if (version === 2) {
          policy.schemaVersion = 2;
          delete policy.rootPackage;
          policy.packageRoots = ["packages/domain", "packages/contexts/supply"];
          policy.governedRoots = policy.governedRoots.filter((path) => path !== "tooling/task/src");
          policy.boundaries = policy.boundaries.filter(
            (candidate) => !candidate.roots.includes("tooling/task/src"),
          );
        }
        await developmentArchiveFixture(root, policy, packageRoot, specifier);
        // No archive is materialized: this capability classifies declarations,
        // while installation and artifact qualification retain byte authority.
        checkV3(root, "passed", version);
      });
    });
  }
}

for (const specifier of [
  "file:fixtures/tool",
  "file:fixtures/tool.tar.gz",
  "file:fixtures/tool.TGZ",
  "file:../tool.tgz",
  "file:fixtures/../tool.tgz",
  "file:fixtures//tool.tgz",
  "file:/tmp/tool.tgz",
  "file://server/tool.tgz",
  "file:C:/tool.tgz",
  "file:fixtures\\tool.tgz",
  "file:fixtures/%2e%2e/tool.tgz",
  "file:fixtures/tool?query.tgz",
  "file:fixtures/tool#fragment.tgz",
  "file:fixtures/*.tgz",
  "file:fixtures/NUL.tgz",
  "file:fixtures/line\nbreak.tgz",
  "file:fixtures/cafe\u0301.tgz",
  "file: fixtures/tool.tgz",
  "file:././fixtures/tool.tgz",
  "link:fixtures/tool.tgz",
  "workspace:fixtures/tool.tgz",
  "npm:@vendor/other@file:fixtures/tool.tgz",
]) {
  test(`v3 development archive declaration refuses ${JSON.stringify(specifier)}`, async () => {
    await withV3Fixture(async (root, policy) => {
      const fixture = await developmentArchiveFixture(root, policy, "", specifier);
      assertV3Rule(root, "undeclared-external-dependency", fixture.sourcePath);
    });
  });
}

test("v3 development archive preserves runtime, allowlist and declaration guards", async () => {
  await withV3Fixture(async (root, policy) => {
    const fixture = await developmentArchiveFixture(root, policy, "", "file:fixtures/tool.tgz");
    checkV3(root);
    fixture.boundary.dependencyMode = "runtime";
    await saveV3Policy(root, policy);
    assertV3Rule(root, "runtime-import-from-development-dependency", fixture.sourcePath);
    fixture.boundary.dependencyMode = "development";
    fixture.boundary.allow.packages = [];
    await saveV3Policy(root, policy);
    assertV3Rule(root, "forbidden-package-dependency", fixture.sourcePath);
    fixture.boundary.allow.packages = ["@vendor/tool"];
    await saveV3Policy(root, policy);
    fixture.manifest.devDependencies = {};
    await writeV3File(root, fixture.manifestPath, fixture.manifest);
    assertV3Rule(root, "undeclared-external-dependency", fixture.sourcePath);
  });
});

for (const section of ["dependencies", "optionalDependencies", "peerDependencies"]) {
  test(`v3 development archive cannot mix with ${section} or become a runtime declaration`, async () => {
    await withV3Fixture(async (root, policy) => {
      const fixture = await developmentArchiveFixture(root, policy, "", "file:fixtures/tool.tgz");
      fixture.manifest[section] = { "@vendor/tool": "1.0.0" };
      await writeV3File(root, fixture.manifestPath, fixture.manifest);
      assertV3Rule(root, "undeclared-external-dependency", fixture.sourcePath);
      delete fixture.manifest.devDependencies;
      fixture.manifest[section] = { "@vendor/tool": "file:fixtures/tool.tgz" };
      await writeV3File(root, fixture.manifestPath, fixture.manifest);
      assertV3Rule(root, "undeclared-external-dependency", fixture.sourcePath);
    });
  });
}

test("v3 development archive requires direct manifest provenance", async () => {
  await withV3Fixture(async (root, policy) => {
    const fixture = await developmentArchiveFixture(root, policy, "", "catalog:fixtures");
    await writeV3File(root, "pnpm-workspace.yaml", {
      packages: ["packages/*", "packages/contexts/*"],
      catalogs: { fixtures: { "@vendor/tool": "file:fixtures/tool.tgz" } },
    });
    assertV3Rule(root, "undeclared-external-dependency", fixture.sourcePath);
  });
});

test("v3 development archive cannot replace a known workspace binding", async () => {
  await withV3Fixture(async (root, policy) => {
    const fixture = await developmentArchiveFixture(root, policy, "", "file:fixtures/tool.tgz");
    delete fixture.manifest.dependencies;
    fixture.manifest.devDependencies = { "@fixture/domain": "file:fixtures/tool.tgz" };
    fixture.boundary.allow.packages = ["@fixture/domain"];
    await writeV3File(root, fixture.manifestPath, fixture.manifest);
    await writeV3File(root, fixture.sourcePath, 'import "@fixture/domain";\n');
    await saveV3Policy(root, policy);
    assertV3Rule(root, "undeclared-workspace-dependency", fixture.sourcePath);
  });
});
