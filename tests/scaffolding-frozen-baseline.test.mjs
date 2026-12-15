import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import {
  applyFilesystemScaffold,
  assertScaffoldPlanDigest,
  assertScaffoldReceiptDigest,
  planScaffoldFromFile,
  recoverFilesystemScaffold,
  validateScaffoldReceipt,
} from "../packages/engineering-foundation/dist/scaffolding/index.js";
import { FOUNDATION_SCHEMA_IDS } from "../packages/engineering-foundation/dist/schema-ids.js";

const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const packageRoot = join(repositoryRoot, "packages", "engineering-foundation");
const cliPath = join(packageRoot, "dist", "cli.js");
const vector = JSON.parse(
  await readFile(
    join(repositoryRoot, "tests", "fixtures", "scaffolding-golden-vector-v1.json"),
    "utf8",
  ),
);
const packageManifest = JSON.parse(await readFile(join(packageRoot, "package.json"), "utf8"));
const sourceFixtureRoot = join(repositoryRoot, "tests", "fixtures", vector.fixture);

async function withFixture(run) {
  const root = await mkdtemp(join(tmpdir(), "foundation-scaffolding-frozen-baseline-"));
  try {
    await cp(sourceFixtureRoot, root, { recursive: true });
    await run(root);
  } finally {
    await rm(root, { force: true, recursive: true });
  }
}

function projectPlan(plan) {
  return {
    schemaVersion: plan.schemaVersion,
    protocolVersion: plan.protocolVersion,
    compiler: { id: plan.compiler.id },
    projectId: plan.projectId,
    compositionId: plan.composition.id,
    intentDigest: plan.intentDigest,
    authoritySnapshotDigest: plan.authoritySnapshotDigest,
    target: plan.target,
    definitions: plan.definitions.map((definition) => ({
      kind: definition.kind,
      id: definition.ref.id,
      contractVersion: definition.ref.contractVersion,
      contractDigest: definition.contractDigest,
    })),
    readSet: plan.readSet,
    requiredAdapterCapabilities: plan.requiredAdapterCapabilities,
    operations: plan.operations.map((operation) => ({
      id: operation.id,
      path: operation.path,
      digest: operation.after.digest,
      size: operation.after.size,
      mode: operation.after.mode,
      mediaType: operation.after.mediaType,
      causes: operation.causes,
    })),
    diagnostics: plan.diagnostics,
  };
}

function projectReceipt(receipt) {
  return {
    schemaVersion: receipt.schemaVersion,
    protocolVersion: receipt.protocolVersion,
    adapter: receipt.adapter,
    outcome: receipt.outcome,
    commit: receipt.commit,
    operationOutcomes: receipt.operations.map(({ outcome }) => outcome),
    diagnostics: receipt.diagnostics,
  };
}

async function schemaFilesBelow(root) {
  const output = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    const filePath = join(root, entry.name);
    if (entry.isDirectory()) {
      output.push(...(await schemaFilesBelow(filePath)));
    } else if (entry.isFile() && filePath.endsWith(".schema.json")) {
      output.push(relative(packageRoot, filePath).replaceAll("\\", "/"));
    }
  }
  return output.toSorted();
}

test("freezes the current ScaffoldPlan and ScaffoldReceipt vectors", async () => {
  await withFixture(async (root) => {
    const plan = await planScaffoldFromFile({
      consumerRoot: root,
      intentPath: vector.intentPath,
    });
    assert.equal(plan.compiler.version, packageManifest.version);
    assert.doesNotThrow(() => assertScaffoldPlanDigest(plan));
    assert.deepEqual(projectPlan(plan), vector.plan);

    const receipt = await applyFilesystemScaffold(root, plan);
    assert.equal(receipt.planDigest, plan.planDigest);
    assert.doesNotThrow(() => assertScaffoldReceiptDigest(receipt, plan));
    assert.equal(await validateScaffoldReceipt(receipt, plan), receipt);
    assert.deepEqual(projectReceipt(receipt), vector.receipt);
  });
});

test("recovers the frozen legacy PREPARED journal shape", async () => {
  await withFixture(async (root) => {
    const plan = await planScaffoldFromFile({
      consumerRoot: root,
      intentPath: vector.intentPath,
    });
    const journal = {
      schemaVersion: vector.legacyJournal.schemaVersion,
      state: vector.legacyJournal.state,
      plan,
      operations: plan.operations.map((operation) => ({
        operationId: operation.id,
        path: operation.path,
        state: vector.legacyJournal.operationState,
      })),
    };
    const journalDirectory = join(root, ".agent-teams-local");
    await mkdir(journalDirectory, { recursive: true });
    await writeFile(
      join(journalDirectory, "scaffolding-transaction.json"),
      `${JSON.stringify(journal, null, 2)}\n`,
      "utf8",
    );

    const recovered = await recoverFilesystemScaffold(root);
    assert.ok(recovered);
    assert.equal(await validateScaffoldReceipt(recovered, plan), recovered);
    assert.deepEqual(
      {
        outcome: recovered.outcome,
        commit: recovered.commit,
        operationOutcome: new Set(recovered.operations.map(({ outcome }) => outcome))
          .values()
          .next().value,
      },
      vector.legacyJournal.expectedRecovery,
    );
    assert.equal(new Set(recovered.operations.map(({ outcome }) => outcome)).size, 1);
    assert.equal(await recoverFilesystemScaffold(root), undefined);
  });
});

test("freezes scaffolding CLI error and empty-recovery exit codes", async () => {
  for (const cliCase of vector.cli.invalid) {
    const result = spawnSync(process.execPath, [cliPath, ...cliCase.args], {
      encoding: "utf8",
    });
    assert.deepEqual(
      { status: result.status, stdout: result.stdout, stderr: result.stderr },
      { status: cliCase.exitCode, stdout: "", stderr: cliCase.stderr },
    );
  }

  await withFixture(async (root) => {
    const result = spawnSync(
      process.execPath,
      [cliPath, "scaffold-recover", "--consumer", root, "--json"],
      { encoding: "utf8" },
    );
    assert.deepEqual(
      { status: result.status, stdout: result.stdout, stderr: result.stderr },
      {
        status: vector.cli.noPendingRecovery.exitCode,
        stdout: vector.cli.noPendingRecovery.stdout,
        stderr: vector.cli.noPendingRecovery.stderr,
      },
    );
  });
});

test("validates the release-owned public API baseline and freezes the package export map", async () => {
  const baseline = JSON.parse(
    await readFile(
      join(repositoryRoot, "architecture", "public-api", "engineering-foundation.json"),
      "utf8",
    ),
  );
  assert.equal(baseline.schemaVersion, 1);
  assert.equal(baseline.packageName, packageManifest.name);
  assert.equal(baseline.packageVersion, packageManifest.version);
  assert.ok(["7.58.12", "typescript-native/7.0.2"].includes(baseline.extractorVersion));
  assert.ok(baseline.entrypoints.length > 0);
  assert.equal(
    new Set(baseline.entrypoints.map(({ exportPath }) => exportPath)).size,
    baseline.entrypoints.length,
  );
  for (const entrypoint of baseline.entrypoints) {
    assert.match(entrypoint.exportPath, /^\.|^\.\//u);
    assert.ok(entrypoint.items.length > 0);
  }
  const scaffolding = baseline.entrypoints.find(({ exportPath }) => exportPath === "./scaffolding");
  assert.ok(scaffolding);
  assert.deepEqual(
    scaffolding.items.find(
      ({ canonicalReference }) =>
        canonicalReference ===
        "@agent-teams/engineering-foundation!recoverFilesystemScaffold:function(1)",
    ),
    {
      canonicalReference:
        "@agent-teams/engineering-foundation!recoverFilesystemScaffold:function(1)",
      kind: "Function",
      parentReference: "@agent-teams/engineering-foundation!",
      parentKind: "EntryPoint",
      signature:
        "export declare function recoverFilesystemScaffold(consumerRoot: string): Promise<ScaffoldReceipt | undefined>;",
    },
  );
  // ADR-0067 removes only the relocated preset wildcard; the frozen vector stays unchanged.
  const { "./presets/*": relocatedPresets, ...retainedExports } = vector.publicApi.exports;
  assert.equal(relocatedPresets, "./presets/*");
  assert.deepEqual(packageManifest.exports, {
    ...retainedExports,
    "./scaffolding/qualification": {
      types: "./dist/scaffolding/qualification.d.ts",
      import: "./dist/scaffolding/qualification.js",
    },
    "./ratchet": {
      types: "./dist/ratchet.d.ts",
      import: "./dist/ratchet.js",
    },
    "./sdk-generation": {
      types: "./dist/sdk-generation.d.ts",
      import: "./dist/sdk-generation.js",
    },
    "./sdk-growth-authority": {
      types: "./dist/sdk-growth-authority.d.ts",
      import: "./dist/sdk-growth-authority.js",
    },
    "./source-graph": {
      types: "./dist/source-graph.d.ts",
      import: "./dist/source-graph.js",
    },
    "./ci-workflow": {
      types: "./dist/ci-workflow.d.ts",
      import: "./dist/ci-workflow.js",
    },
  });
});

test("freezes the runtime, filesystem, and published schema allowlists", async () => {
  const manifest = JSON.parse(await readFile(join(packageRoot, "package.json"), "utf8"));
  const runtimeSchemaFiles = FOUNDATION_SCHEMA_IDS.map(
    (schemaId) => `schemas/${schemaId}.schema.json`,
  ).toSorted();
  const publishedSchemaFiles = manifest.files
    .filter((filePath) => filePath.startsWith("schemas/"))
    .toSorted();
  const expectedSchemaFiles = [
    ...vector.schemaFiles,
    "schemas/architecture-source-dependencies/v3.schema.json",
    "schemas/documentation-local-references/v2.schema.json",
    "schemas/foundation-command-error/v1.schema.json",
    "schemas/package-public-api-audit-report/v1.schema.json",
    "schemas/package-public-api-audit-request/v1.schema.json",
    "schemas/package-public-api-native-transition/v1.schema.json",
    "schemas/foundation-config/v2.schema.json",
    "schemas/foundation-config/v3.schema.json",
    "schemas/foundation-config/v4.schema.json",
    "schemas/package-public-api-compatibility/v2.schema.json",
    "schemas/quality-findings-baseline/v1.schema.json",
    "schemas/quality-gate-run-report/v1.schema.json",
    "schemas/quality-gate-runner/v1.schema.json",
    "schemas/quality-gate-runner/v2.schema.json",
    "schemas/quality-source-coverage/v1.schema.json",
    "schemas/quality-source-coverage/v2.schema.json",
    "schemas/quality-source-coverage/v3.schema.json",
    "schemas/quality-source-coverage/v4.schema.json",
    "schemas/quality-source-coverage/v5.schema.json",
    "schemas/quality-source-topology/v1.schema.json",
    "schemas/quality-format-coverage/v1.schema.json",
    "schemas/repository-agent-workflow/v2.schema.json",
    "schemas/repository-ci-workflow/v1.schema.json",
    "schemas/workspace-dependency-declarations/v2.schema.json",
  ].toSorted();
  assert.deepEqual(runtimeSchemaFiles, expectedSchemaFiles);
  assert.deepEqual(await schemaFilesBelow(join(packageRoot, "schemas")), expectedSchemaFiles);
  assert.deepEqual(publishedSchemaFiles, expectedSchemaFiles);
});

test("keeps packed and registry-install qualification wired", async () => {
  const repositoryManifest = JSON.parse(
    await readFile(join(repositoryRoot, "package.json"), "utf8"),
  );
  const registryInstallSource = await readFile(
    join(repositoryRoot, "scripts", "registry-install-e2e.mjs"),
    "utf8",
  );
  assert.equal(
    repositoryManifest.scripts["package:check:built"],
    vector.packedE2e.packageCheckBuilt,
  );
  assert.equal(
    repositoryManifest.scripts["registry-install-e2e:built"],
    "node tools/repository-command.mts tool registry-install-e2e:built",
  );
  assert.equal(
    repositoryManifest.scripts["published-compatibility:e2e"],
    "node tools/repository-command.mts tool published-compatibility:e2e",
  );
  assert.equal(
    repositoryManifest.scripts["public-docs-release:e2e"],
    "node tools/repository-command.mts tool public-docs-release:e2e",
  );
  assert.match(
    await readFile(join(repositoryRoot, "scripts", "pack-test.mjs"), "utf8"),
    /verifyPackedAuthorityScaffolding/u,
  );
  assert.match(
    await readFile(join(repositoryRoot, "scripts", "pack-scaffolding-test.mjs"), "utf8"),
    /verifyInstalledTransactionBarrier/u,
  );
  assert.match(registryInstallSource, /\$\{FOUNDATION_PACKAGE_NAME\}\/scaffolding/u);
  assert.match(
    registryInstallSource,
    /async function verifyInstalledBufQualifier\(installedRoot\) \{\s+if \(process\.platform === "win32"\) \{\s+return;\s+\}/u,
    "the Windows registry gate must skip only the unsupported Aqua/Buf qualification",
  );
  assert.doesNotMatch(
    registryInstallSource,
    /published-scaffolding-compatibility|verifyPublishedScaffoldingCompatibility/u,
    "the hermetic registry gate must not fetch a published package",
  );
  assert.match(
    await readFile(join(repositoryRoot, "scripts", "old-foundation-transaction-e2e.mjs"), "utf8"),
    /const version = "0\.11\.0";\s+const expectedIntegrity = publishedFoundationIntegrity\(version\);/u,
  );
  assert.match(
    await readFile(
      join(repositoryRoot, "scripts", "published-scaffolding-compatibility-e2e.mjs"),
      "utf8",
    ),
    /const publishedVersion = "0\.12\.0";\s+const expectedIntegrity = publishedFoundationIntegrity\(publishedVersion\);/u,
  );
  const { publishedFoundationIntegrity } =
    await import("../scripts/published-foundation-imports.ts");
  assert.equal(
    publishedFoundationIntegrity("0.11.0"),
    "sha512-L/mWa40ziy3veWzEwp3uH4PTSNInmQb02Na0FeyTk8VoXHNApJon2tegQLOkpbwxEAZCP9aSywCm+1hYbxcUrg==",
  );
  assert.equal(
    publishedFoundationIntegrity("0.12.0"),
    "sha512-LWey96bQBwA/91eD1T9pZRKrNUPlAt/8NEOQ5gnWfW6Mzs+kdvyOUNQFXUUR2TTrfzfgiYPgjg5aBTUkCrZ0WQ==",
  );
  const ciSource = await readFile(join(repositoryRoot, ".github", "workflows", "ci.yml"), "utf8");
  for (const requiredLane of [
    "linux-static",
    "linux-coverage",
    "linux-package",
    "linux-registry",
    "linux-bootstrap-evidence",
    "linux-published",
  ]) {
    assert.match(ciSource, new RegExp(`  ${requiredLane}:`, "u"));
  }
  assert.match(ciSource, /uses: re-actors\/alls-green@[a-f0-9]{40}/u);
});
