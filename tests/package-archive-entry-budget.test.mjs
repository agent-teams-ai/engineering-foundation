import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { lstat, readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { gzipSync, gunzipSync } from "node:zlib";

import {
  assertArchiveSafety,
  inspectCompressedTarArchive,
} from "../scripts/pack-artifact-archive.mjs";
import { preparePackages } from "../scripts/prepare-package.mjs";
import { tarArchive } from "./pack-publishable-artifacts-support.mjs";

const FOUNDATION_PACKAGE = "@agent-teams/engineering-foundation";
const EXPECTED_CI_WORKFLOW_ARTIFACTS = Object.freeze([
  ...[
    "dist/ci-workflow",
    "dist/capabilities/repository-ci-workflow/api",
    "dist/capabilities/repository-ci-workflow/module",
    "dist/capabilities/repository-ci-workflow/schemas",
    "dist/capabilities/repository-ci-workflow/adapters/workflow-yaml",
    "dist/capabilities/repository-ci-workflow/adapters/select-changed-scopes",
    "dist/capabilities/repository-ci-workflow/application/model",
    "dist/capabilities/repository-ci-workflow/application/derive-fields",
    "dist/capabilities/repository-ci-workflow/application/parse-policy",
    "dist/capabilities/repository-ci-workflow/application/validate-workflow",
  ].flatMap((stem) => [".d.ts", ".d.ts.map", ".js", ".js.map"].map((suffix) => `${stem}${suffix}`)),
  "schemas/repository-ci-workflow/v1.schema.json",
  "schemas/foundation-config/v4.schema.json",
]);
const EXPECTED_WINDOWS_CONTROL_RETIREMENT_ARTIFACTS = Object.freeze([
  "dist/process-execution/windows-control-retirement.d.ts",
  "dist/process-execution/windows-control-retirement.d.ts.map",
  "dist/process-execution/windows-control-retirement.js",
  "dist/process-execution/windows-control-retirement.js.map",
]);
const F3_PRODUCTION_MODULES = JSON.parse(
  await readFile(
    new URL("./fixtures/package-archive-budget/f3-production-modules.json", import.meta.url),
    "utf8",
  ),
);
const EXPECTED_F3_ARTIFACTS = F3_PRODUCTION_MODULES.productionModuleStems.flatMap((stem) =>
  F3_PRODUCTION_MODULES.compilerArtifacts.map((suffix) => `${stem}${suffix}`),
);
const EXPECTED_LOCAL_COMMAND_ARTIFACTS = Object.freeze(
  [
    "dist/features/command-host/application/baseline-command",
    "dist/features/command-host/application/check-command",
    "dist/features/command-host/application/information-command",
    "dist/features/command-host/application/local-mode-command",
    "dist/features/command-host/application/quality-command",
    "dist/local-mode/adapters/node/local-entry-observation",
    "dist/local-mode/adapters/node/local-operation-custody",
    "dist/local-mode/application/settle-local-operation",
  ].flatMap((stem) => [".d.ts", ".d.ts.map", ".js", ".js.map"].map((suffix) => `${stem}${suffix}`)),
);
const EXPECTED_QUALITY_INPUT_ARTIFACTS = Object.freeze([
  ...[
    "dist/features/quality-coverage/adapters/quality-config-resolution",
    "dist/features/quality-coverage/adapters/quality-input-values",
    "dist/features/quality-coverage/adapters/quality-input-witness",
    "dist/features/quality-coverage/adapters/topology-input",
  ].flatMap((stem) => [".d.ts", ".d.ts.map", ".js", ".js.map"].map((suffix) => `${stem}${suffix}`)),
  "schemas/quality-source-coverage/v5.schema.json",
  "schemas/quality-source-topology/v1.schema.json",
]);
const EXPECTED_OBSERVATION_ARTIFACTS = Object.freeze(
  [
    "dist/capabilities/public-api-compatibility/application/policies/growth-report-destination",
    "dist/capabilities/public-api-compatibility/application/policies/growth-workspace-observation-key",
    "dist/capabilities/public-api-compatibility/application/use-cases/run-sdk-growth-check",
  ].flatMap((stem) => [".d.ts", ".d.ts.map", ".js", ".js.map"].map((suffix) => `${stem}${suffix}`)),
);
const EXPECTED_HISTORICAL_REFERENCE_ARTIFACTS = Object.freeze([
  ...[
    "dist/capabilities/documentation-local-references/adapters/outbound/crypto/node-markdown-source-digest",
    "dist/capabilities/documentation-local-references/application/policies/admit-historical-artifacts",
  ].flatMap((stem) => [".d.ts", ".d.ts.map", ".js", ".js.map"].map((suffix) => `${stem}${suffix}`)),
  "schemas/documentation-local-references/v2.schema.json",
]);
const EXPECTED_NEW_MODULE_ARTIFACTS = Object.freeze([
  "dist/local-mode/application/bun-registry-policy.d.ts",
  "dist/local-mode/application/bun-registry-policy.d.ts.map",
  "dist/local-mode/application/bun-registry-policy.js",
  "dist/local-mode/application/bun-registry-policy.js.map",
  "dist/local-mode/adapters/node/bun-registry-inspection.d.ts",
  "dist/local-mode/adapters/node/bun-registry-inspection.d.ts.map",
  "dist/local-mode/adapters/node/bun-registry-inspection.js",
  "dist/local-mode/adapters/node/bun-registry-inspection.js.map",
  "dist/features/configuration-input/application/static-host-command.d.ts",
  "dist/features/configuration-input/application/static-host-command.d.ts.map",
  "dist/features/configuration-input/application/static-host-command.js",
  "dist/features/configuration-input/application/static-host-command.js.map",
  "dist/capabilities/governance-architecture-decisions/adapters/outbound/filesystem/architecture-decision-baseline-replacement.d.ts",
  "dist/capabilities/governance-architecture-decisions/adapters/outbound/filesystem/architecture-decision-baseline-replacement.d.ts.map",
  "dist/capabilities/governance-architecture-decisions/adapters/outbound/filesystem/architecture-decision-baseline-replacement.js",
  "dist/capabilities/governance-architecture-decisions/adapters/outbound/filesystem/architecture-decision-baseline-replacement.js.map",
  "dist/capabilities/repository-agent-workflow/adapters/outbound/git/git-index-snapshot.d.ts",
  "dist/capabilities/repository-agent-workflow/adapters/outbound/git/git-index-snapshot.d.ts.map",
  "dist/capabilities/repository-agent-workflow/adapters/outbound/git/git-index-snapshot.js",
  "dist/capabilities/repository-agent-workflow/adapters/outbound/git/git-index-snapshot.js.map",
  "schemas/repository-agent-workflow/v2.schema.json",
  "schemas/workspace-dependency-declarations/v2.schema.json",
  "dist/capabilities/public-api-compatibility/adapters/inbound/configuration/load-native-tool-transition.d.ts",
  "dist/capabilities/public-api-compatibility/adapters/inbound/configuration/load-native-tool-transition.d.ts.map",
  "dist/capabilities/public-api-compatibility/adapters/inbound/configuration/load-native-tool-transition.js",
  "dist/capabilities/public-api-compatibility/adapters/inbound/configuration/load-native-tool-transition.js.map",
  "dist/capabilities/public-api-compatibility/adapters/outbound/filesystem/native-tool-transition-content.d.ts",
  "dist/capabilities/public-api-compatibility/adapters/outbound/filesystem/native-tool-transition-content.d.ts.map",
  "dist/capabilities/public-api-compatibility/adapters/outbound/filesystem/native-tool-transition-content.js",
  "dist/capabilities/public-api-compatibility/adapters/outbound/filesystem/native-tool-transition-content.js.map",
  "dist/capabilities/public-api-compatibility/adapters/outbound/filesystem/native-transition-archive.d.ts",
  "dist/capabilities/public-api-compatibility/adapters/outbound/filesystem/native-transition-archive.d.ts.map",
  "dist/capabilities/public-api-compatibility/adapters/outbound/filesystem/native-transition-archive.js",
  "dist/capabilities/public-api-compatibility/adapters/outbound/filesystem/native-transition-archive.js.map",
  "dist/capabilities/public-api-compatibility/adapters/outbound/filesystem/observe-native-tool-transition.d.ts",
  "dist/capabilities/public-api-compatibility/adapters/outbound/filesystem/observe-native-tool-transition.d.ts.map",
  "dist/capabilities/public-api-compatibility/adapters/outbound/filesystem/observe-native-tool-transition.js",
  "dist/capabilities/public-api-compatibility/adapters/outbound/filesystem/observe-native-tool-transition.js.map",
  "dist/capabilities/public-api-compatibility/application/model/native-tool-transition.d.ts",
  "dist/capabilities/public-api-compatibility/application/model/native-tool-transition.d.ts.map",
  "dist/capabilities/public-api-compatibility/application/model/native-tool-transition.js",
  "dist/capabilities/public-api-compatibility/application/model/native-tool-transition.js.map",
  "dist/capabilities/public-api-compatibility/application/policies/validate-native-tool-transition.d.ts",
  "dist/capabilities/public-api-compatibility/application/policies/validate-native-tool-transition.d.ts.map",
  "dist/capabilities/public-api-compatibility/application/policies/validate-native-tool-transition.js",
  "dist/capabilities/public-api-compatibility/application/policies/validate-native-tool-transition.js.map",
  "dist/capabilities/public-api-compatibility/application/ports/native-tool-transition.d.ts",
  "dist/capabilities/public-api-compatibility/application/ports/native-tool-transition.d.ts.map",
  "dist/capabilities/public-api-compatibility/application/ports/native-tool-transition.js",
  "dist/capabilities/public-api-compatibility/application/ports/native-tool-transition.js.map",
  "dist/capabilities/public-api-compatibility/application/use-cases/prepare-native-tool-transition.d.ts",
  "dist/capabilities/public-api-compatibility/application/use-cases/prepare-native-tool-transition.d.ts.map",
  "dist/capabilities/public-api-compatibility/application/use-cases/prepare-native-tool-transition.js",
  "dist/capabilities/public-api-compatibility/application/use-cases/prepare-native-tool-transition.js.map",
  "dist/capabilities/public-api-compatibility/native-transition-module.d.ts",
  "dist/capabilities/public-api-compatibility/native-transition-module.d.ts.map",
  "dist/capabilities/public-api-compatibility/native-transition-module.js",
  "dist/capabilities/public-api-compatibility/native-transition-module.js.map",
  "dist/capabilities/quality-gate-runner/adapters/outbound/bun/bun-package-script-executor.d.ts",
  "dist/capabilities/quality-gate-runner/adapters/outbound/bun/bun-package-script-executor.d.ts.map",
  "dist/capabilities/quality-gate-runner/adapters/outbound/bun/bun-package-script-executor.js",
  "dist/capabilities/quality-gate-runner/adapters/outbound/bun/bun-package-script-executor.js.map",
  "dist/capabilities/quality-gate-runner/composition/select-package-script-executor.d.ts",
  "dist/capabilities/quality-gate-runner/composition/select-package-script-executor.d.ts.map",
  "dist/capabilities/quality-gate-runner/composition/select-package-script-executor.js",
  "dist/capabilities/quality-gate-runner/composition/select-package-script-executor.js.map",
  "dist/capabilities/repository-agent-workflow/adapters/outbound/bun/bun-package-script-runner.d.ts",
  "dist/capabilities/repository-agent-workflow/adapters/outbound/bun/bun-package-script-runner.d.ts.map",
  "dist/capabilities/repository-agent-workflow/adapters/outbound/bun/bun-package-script-runner.js",
  "dist/capabilities/repository-agent-workflow/adapters/outbound/bun/bun-package-script-runner.js.map",
  "dist/capabilities/repository-agent-workflow/composition/select-package-script-runner.d.ts",
  "dist/capabilities/repository-agent-workflow/composition/select-package-script-runner.d.ts.map",
  "dist/capabilities/repository-agent-workflow/composition/select-package-script-runner.js",
  "dist/capabilities/repository-agent-workflow/composition/select-package-script-runner.js.map",
  "dist/process-execution/application/runtime-selection.d.ts",
  "dist/process-execution/application/runtime-selection.d.ts.map",
  "dist/process-execution/application/runtime-selection.js",
  "dist/process-execution/application/runtime-selection.js.map",
  "dist/process-execution/node-runtime-verifier.d.ts",
  "dist/process-execution/node-runtime-verifier.d.ts.map",
  "dist/process-execution/node-runtime-verifier.js",
  "dist/process-execution/node-runtime-verifier.js.map",
  "dist/capabilities/quality-gate-runner/adapters/outbound/package-script-process.d.ts",
  "dist/capabilities/quality-gate-runner/adapters/outbound/package-script-process.d.ts.map",
  "dist/capabilities/quality-gate-runner/adapters/outbound/package-script-process.js",
  "dist/capabilities/quality-gate-runner/adapters/outbound/package-script-process.js.map",
  "dist/process-execution/windows-command-launch.d.ts",
  "dist/process-execution/windows-command-launch.d.ts.map",
  "dist/process-execution/windows-command-launch.js",
  "dist/process-execution/windows-command-launch.js.map",
]);

const EXPECTED_SDK_GENERATION_ARTIFACTS = Object.freeze(
  [
    "dist/sdk-generation",
    "dist/capabilities/contract-protobuf-evolution/qualification/use-cases/compare-generated-sdk",
    "dist/capabilities/contract-protobuf-evolution/qualification/adapters/outbound/filesystem/filesystem-generated-sdk-observation",
  ].flatMap((path) => [".js", ".js.map", ".d.ts", ".d.ts.map"].map((suffix) => path + suffix)),
);

function archiveWithEntries(count) {
  return tarArchive(
    Array.from({ length: count }, (_, index) => ({ name: `package/dist/${index}.js` })),
  );
}

test("keeps the Foundation archive exception package-specific and bounded", () => {
  assert.equal(inspectCompressedTarArchive(archiveWithEntries(2_500)).entryCount, 2_500);
  assert.throws(
    () => inspectCompressedTarArchive(archiveWithEntries(2_501)),
    /too many entries: 2501/u,
  );
  const atFoundationLimit = archiveWithEntries(3_034);
  assert.throws(() => inspectCompressedTarArchive(atFoundationLimit), /too many entries/u);
  assert.equal(
    inspectCompressedTarArchive(atFoundationLimit, FOUNDATION_PACKAGE).entryCount,
    3_034,
  );
  assert.throws(
    () => inspectCompressedTarArchive(archiveWithEntries(3_035), FOUNDATION_PACKAGE),
    /too many entries: 3035/u,
  );
});

test("applies the same Foundation budget to archive listings", () => {
  const unrelatedListing = [
    "package/package.json",
    "package/LICENSE",
    "package/README.md",
    ...Array.from({ length: 2_497 }, (_, index) => `package/dist/${index}.js`),
  ];
  const unrelatedInput = {
    archiveBytes: Buffer.from("fixture"),
    packageName: "@fixture/unrelated",
    requiredArtifactPaths: ["dist/0.js"],
    verboseListing: "",
  };
  assert.doesNotThrow(() =>
    assertArchiveSafety({
      ...unrelatedInput,
      listing: unrelatedListing.join("\n"),
    }),
  );
  assert.throws(
    () =>
      assertArchiveSafety({
        ...unrelatedInput,
        listing: [...unrelatedListing, "package/dist/over-limit.js"].join("\n"),
      }),
    /too many entries: 2501/u,
  );

  const listing = [
    "package/package.json",
    "package/LICENSE",
    "package/README.md",
    ...Array.from({ length: 3_031 }, (_, index) => `package/dist/${index}.js`),
  ];
  const input = {
    archiveBytes: Buffer.from("fixture"),
    packageName: FOUNDATION_PACKAGE,
    requiredArtifactPaths: ["dist/0.js"],
    verboseListing: "",
  };
  assert.doesNotThrow(() => assertArchiveSafety({ ...input, listing: listing.join("\n") }));
  assert.throws(
    () =>
      assertArchiveSafety({
        ...input,
        listing: [
          ...listing,
          ...Array.from({ length: 1 }, (_, index) => `package/dist/extra-${index}.js`),
        ].join("\n"),
      }),
    /too many entries: 3035/u,
  );
});

test("admits the complete built Foundation package inventory and rejects one additional member", async () => {
  await preparePackages();
  const root = "packages/engineering-foundation";
  const manifest = JSON.parse(await readFile(join(root, "package.json"), "utf8"));
  const paths = new Set(["package.json", "LICENSE", "README.md"]);
  async function visit(path) {
    const metadata = await lstat(join(root, path));
    assert.equal(metadata.isSymbolicLink(), false, path);
    if (metadata.isDirectory()) {
      for (const entry of await readdir(join(root, path))) {
        await visit(`${path}/${entry}`);
      }
    } else {
      assert.ok(metadata.isFile(), path);
      paths.add(path);
    }
  }
  for (const path of manifest.files) {
    await visit(path);
  }
  assert.equal(
    paths.size,
    3_034,
    "Requalify the complete package inventory when its membership changes",
  );
  assert.equal(
    createHash("sha256")
      .update([...paths].toSorted().join("\n") + "\n")
      .digest("hex"),
    "136173402a2bff221eaac52e9b42efd3f035fa33e87a1320d88a82e4a9ec3cf6",
    "The complete qualified package membership must remain exact",
  );
  assert.equal(EXPECTED_CI_WORKFLOW_ARTIFACTS.length, 42);
  assert.equal(new Set(EXPECTED_CI_WORKFLOW_ARTIFACTS).size, 42);
  for (const path of EXPECTED_CI_WORKFLOW_ARTIFACTS) {
    assert.ok(paths.has(path), path);
  }
  const beforeSharedCiPaths = [...paths].filter(
    (path) => !EXPECTED_CI_WORKFLOW_ARTIFACTS.includes(path),
  );
  assert.equal(beforeSharedCiPaths.length, 2_992);
  assert.equal(
    createHash("sha256")
      .update(beforeSharedCiPaths.toSorted().join("\n") + "\n")
      .digest("hex"),
    "ea8f676f631419b72f69209daed1863b44eaa67ee937b4048a91d0e07748617c",
    "Shared CI workflow artifacts must retain every previously qualified artifact",
  );
  assert.equal(EXPECTED_WINDOWS_CONTROL_RETIREMENT_ARTIFACTS.length, 4);
  assert.equal(new Set(EXPECTED_WINDOWS_CONTROL_RETIREMENT_ARTIFACTS).size, 4);
  for (const path of EXPECTED_WINDOWS_CONTROL_RETIREMENT_ARTIFACTS) {
    assert.ok(paths.has(path), path);
  }
  const beforeWindowsControlRetirementPaths = beforeSharedCiPaths.filter(
    (path) => !EXPECTED_WINDOWS_CONTROL_RETIREMENT_ARTIFACTS.includes(path),
  );
  assert.equal(beforeWindowsControlRetirementPaths.length, 2_988);
  assert.equal(
    createHash("sha256")
      .update(beforeWindowsControlRetirementPaths.toSorted().join("\n") + "\n")
      .digest("hex"),
    "8a793df6783f62e6648668c5970451fde1dc1e2b5f08ce0fcced9bab2f76ccff",
    "Private Windows control retirement must retain every previously qualified artifact",
  );
  assert.equal(EXPECTED_SDK_GENERATION_ARTIFACTS.length, 12);
  assert.equal(new Set(EXPECTED_SDK_GENERATION_ARTIFACTS).size, 12);
  for (const path of EXPECTED_SDK_GENERATION_ARTIFACTS) {
    assert.ok(paths.has(path), path);
  }
  const beforeSdkGenerationPaths = beforeWindowsControlRetirementPaths.filter(
    (path) => !EXPECTED_SDK_GENERATION_ARTIFACTS.includes(path),
  );
  assert.equal(beforeSdkGenerationPaths.length, 2_976);
  assert.equal(
    createHash("sha256")
      .update(beforeSdkGenerationPaths.toSorted().join("\n") + "\n")
      .digest("hex"),
    "73be87c4bbf24d82bafdb27231c76cebb5a1f6cacbcc515bcf08ff4e30ca14b4",
    "SDK generation must retain every previously qualified artifact",
  );
  assert.equal(
    [...paths].some((path) => path.startsWith("presets/")),
    false,
  );
  assert.ok(paths.has("schemas/quality-source-coverage/v4.schema.json"));
  assert.ok(paths.has("schemas/quality-source-coverage/v3.schema.json"));
  assert.ok(paths.has("schemas/package-public-api-native-transition/v1.schema.json"));
  assert.equal(EXPECTED_HISTORICAL_REFERENCE_ARTIFACTS.length, 9);
  assert.equal(new Set(EXPECTED_HISTORICAL_REFERENCE_ARTIFACTS).size, 9);
  const beforeHistoricalReferencePaths = beforeSdkGenerationPaths.filter(
    (path) => !EXPECTED_HISTORICAL_REFERENCE_ARTIFACTS.includes(path),
  );
  assert.equal(beforeHistoricalReferencePaths.length, 2_967);
  assert.equal(
    createHash("sha256")
      .update(beforeHistoricalReferencePaths.toSorted().join("\n") + "\n")
      .digest("hex"),
    "80f4ed80623e08531e311d946d501d1fbdca0cea0d543306ed61982a1a11b270",
    "Historical reference policy must retain every previously qualified artifact",
  );
  assert.equal(EXPECTED_LOCAL_COMMAND_ARTIFACTS.length, 32);
  assert.equal(new Set(EXPECTED_LOCAL_COMMAND_ARTIFACTS).size, 32);
  const beforeLocalCommandPaths = beforeHistoricalReferencePaths.filter(
    (path) => !EXPECTED_LOCAL_COMMAND_ARTIFACTS.includes(path),
  );
  assert.equal(beforeLocalCommandPaths.length, 2_935);
  assert.equal(
    createHash("sha256")
      .update(beforeLocalCommandPaths.toSorted().join("\n") + "\n")
      .digest("hex"),
    "8a8ddd6845189069a93febb3cc021105ef0c562287703558f08a6ed7cf302f81",
    "The local and command modules must retain every previously qualified artifact",
  );
  assert.equal(EXPECTED_QUALITY_INPUT_ARTIFACTS.length, 18);
  assert.equal(new Set(EXPECTED_QUALITY_INPUT_ARTIFACTS).size, 18);
  const previousPaths = beforeLocalCommandPaths.filter(
    (path) => !EXPECTED_QUALITY_INPUT_ARTIFACTS.includes(path),
  );
  assert.equal(previousPaths.length, 2_917);
  assert.equal(
    createHash("sha256")
      .update(previousPaths.toSorted().join("\n") + "\n")
      .digest("hex"),
    "4c4e60ded19f43aa5a301377c0e3d41886d0bc4346b4c46a2e227d88e04bb474",
    "The quality input adapters and schemas must retain every previously qualified artifact",
  );
  assert.equal(EXPECTED_OBSERVATION_ARTIFACTS.length, 12);
  assert.equal(new Set(EXPECTED_OBSERVATION_ARTIFACTS).size, 12);
  const beforeObservationPaths = previousPaths.filter(
    (path) => !EXPECTED_OBSERVATION_ARTIFACTS.includes(path),
  );
  assert.equal(beforeObservationPaths.length, 2_905);
  assert.equal(
    createHash("sha256")
      .update(beforeObservationPaths.toSorted().join("\n") + "\n")
      .digest("hex"),
    "31ebc24cb106654d79c1a2e69e5e2273c9397cddd605947862461b6335b9df64",
    "The three observation modules must retain every previously qualified artifact",
  );
  for (const path of [
    ...EXPECTED_NEW_MODULE_ARTIFACTS,
    ...EXPECTED_F3_ARTIFACTS,
    ...EXPECTED_OBSERVATION_ARTIFACTS,
    ...EXPECTED_QUALITY_INPUT_ARTIFACTS,
    ...EXPECTED_LOCAL_COMMAND_ARTIFACTS,
    ...EXPECTED_HISTORICAL_REFERENCE_ARTIFACTS,
  ]) {
    assert.ok(
      paths.has(path),
      `Expected compiled module artifact is missing from actual inventory: ${path}`,
    );
  }
  const listing = [...paths].toSorted().map((path) => `package/${path}`);
  const input = {
    archiveBytes: Buffer.from("inventory"),
    packageName: FOUNDATION_PACKAGE,
    requiredArtifactPaths: [...paths],
    allowedArtifactPaths: manifest.files,
    verboseListing: "",
  };
  assert.doesNotThrow(() => assertArchiveSafety({ ...input, listing: listing.join("\n") }));
  assert.throws(
    () =>
      assertArchiveSafety({
        ...input,
        listing: [...listing, "package/dist/over-limit.js"].join("\n"),
      }),
    /too many entries: 3035/u,
  );
});

test("rejects complete payload blocks without an observed two-zero-block terminator", () => {
  const complete = tarArchive([{ name: "package/package.json", data: Buffer.from("{}") }]);
  const tar = gunzipSync(complete);
  assert.equal(inspectCompressedTarArchive(complete).entryCount, 1);
  for (const missing of [512, 1024]) {
    assert.throws(
      () => inspectCompressedTarArchive(gzipSync(tar.subarray(0, tar.length - missing))),
      /terminator/u,
    );
  }
  assert.throws(() => inspectCompressedTarArchive(gzipSync(Buffer.alloc(0))), /terminator/u);
});

test("F3 archive growth is exactly 22 complete production compiler tuples", () => {
  assert.equal(F3_PRODUCTION_MODULES.baselineEntries, 2783);
  assert.equal(F3_PRODUCTION_MODULES.entries, 2871);
  assert.equal(F3_PRODUCTION_MODULES.removedEntries, 0);
  assert.equal(F3_PRODUCTION_MODULES.productionModuleStems.length, 22);
  assert.equal(EXPECTED_F3_ARTIFACTS.length, 88);
  assert.equal(new Set(EXPECTED_F3_ARTIFACTS).size, 88);
  assert.equal(
    F3_PRODUCTION_MODULES.baselineEntries + EXPECTED_F3_ARTIFACTS.length,
    F3_PRODUCTION_MODULES.entries,
  );
  for (const path of EXPECTED_F3_ARTIFACTS) {
    assert.match(path, /^dist\//u);
    assert.doesNotMatch(path, /(?:^|\/)(?:tests|node_modules|\.cache)(?:\/|$)/u);
  }
});
