import { lstat, readFile, readdir } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { PUBLISHABLE_PACKAGES } from "./publishable-packages.mjs";
import { validateNodeTestContract } from "../packages/engineering-foundation/src/capabilities/quality-gate-runner/adapters/inbound/node-test-execution/contract-validation.ts";

const scriptRoot = dirname(fileURLToPath(import.meta.url));
export const repositoryRoot = dirname(scriptRoot);
const shardManifestPath = join(repositoryRoot, "tests", "manifests", "test-shards.v1.json");
const coverageManifestPath = join(repositoryRoot, "tests", "manifests", "coverage.v1.json");
const mandatoryContractPath = join(
  repositoryRoot,
  "architecture",
  "foundation",
  "node-test-execution.json",
);
const portablePackageRoot = /^packages\/[a-z0-9][a-z0-9.-]*$/u;
const portableTestFilename = /^[a-z0-9][a-z0-9.-]*\.test\.(?:mjs|mts|ts)$/u;
const windowsReservedTestName = /^(?:aux|con|nul|prn|com[1-9]|lpt[1-9])(?:\.|$)/iu;

// Repository qualification policy for the nine feature-private linux/x64 suites.
// Support authority: docs/reference/node26-managed-runtime-observation.md.
// This finite selection does not change the global inventory or mandatory contract.
const linuxManagedTests = Object.freeze([
  "packages/docs-protocol-agent-teams/tests/managed-current-pnpm-offline.test.ts",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-attempt-close.test.mjs",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-attempt.test.mjs",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-corrective.test.mts",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-custody.test.mts",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-observation.test.mjs",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-parent-environment.test.mts",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-pnpm-enforcement.test.mjs",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-process.test.mjs",
]);

// The EF70 hardlink, Linux owner/UID and POSIX sparse-file fixtures require Linux x64.
const linuxEf70Tests = Object.freeze([
  "tests/ef70-managed-campaign-linux-authority.test.ts",
]);

export function validateManagedTestPlatforms(manifest) {
  const actual = manifest.tests
    .filter(
      (path) =>
        path.startsWith("packages/docs-protocol-agent-teams/tests/managed-runtime-") ||
        path.startsWith("packages/docs-protocol-agent-teams/tests/managed-current-"),
    )
    .toSorted();
  if (actual.join("\0") !== linuxManagedTests.join("\0")) {
    fail("managed runtime suite inventory requires an explicit platform policy review");
  }
  const actualEf70 = manifest.tests.filter((path) =>
    path.startsWith("tests/ef70-managed-campaign-linux-authority"),
  );
  if (actualEf70.join("\0") !== linuxEf70Tests.join("\0")) {
    fail("EF70 Linux/x64 suite inventory requires an explicit platform policy review");
  }
}

export function validateRepositoryShardPins(manifest) {
  validateManagedTestPlatforms(manifest);
  if (!manifest.shards.get("3")?.includes("tests/source-dependency-loader-cli.test.mjs")) {
    fail("pinned loader test must remain in canonical shard 3");
  }
  if (!linuxManagedTests.every((path) => manifest.shards.get("4")?.includes(path))) {
    fail("managed runtime suites require the Node 26 tooling in canonical shard 4");
  }
  if (!linuxEf70Tests.every((path) => manifest.shards.get("1")?.includes(path))) {
    fail("EF70 Linux/x64 authority suite must remain in canonical shard 1");
  }
}

export function selectTestPathsForPlatform(
  manifest,
  files,
  platform = process.platform,
  architecture = process.arch,
) {
  validateManagedTestPlatforms(manifest);
  if (!["linux", "win32", "darwin"].includes(platform)) {
    fail(`unsupported test platform: ${platform}`);
  }
  if (
    files.length === 0 ||
    new Set(files).size !== files.length ||
    files.some((path) => !manifest.tests.includes(path))
  ) {
    fail("platform selection requires unique inventoried test paths");
  }
  const managedHost = platform === "linux" && architecture === "x64";
  const selected = files.filter(
    (path) =>
      managedHost ||
      (!linuxManagedTests.includes(path) && !linuxEf70Tests.includes(path)),
  );
  if (selected.length === 0) {
    fail("platform selection cannot dispatch an empty qualification");
  }
  const routed = files.filter((path) => !selected.includes(path));
  process.stdout.write(
    `Test platform ${platform}/${architecture}: inventory=${manifest.testCount}, requested=${files.length}, selected=${selected.length}; Linux x64 qualification only=[${routed.join(", ")}]\n`,
  );
  return Object.freeze(selected);
}

function validTestRelativePath(path) {
  const segments = path.split("/");
  if (segments.length === 1) {
    return portableTestFilename.test(path);
  }
  return (
    segments.length === 3 &&
    segments[0] === "features" &&
    /^[a-z0-9][a-z0-9-]*$/u.test(segments[1]) &&
    !windowsReservedTestName.test(segments[1]) &&
    portableTestFilename.test(segments[2]) &&
    !windowsReservedTestName.test(segments[2])
  );
}

function packageRootsForPackages(packages) {
  if (!Array.isArray(packages)) {
    fail("publishable packages must be an array");
  }
  const roots = [];
  for (const entry of packages) {
    if (typeof entry?.root !== "string" || !portablePackageRoot.test(entry.root)) {
      fail(`publishable package root is not bounded and portable: ${String(entry?.root)}`);
    }
    roots.push(entry.root);
  }
  if (new Set(roots).size !== roots.length) {
    fail("publishable package roots must be unique");
  }
  return roots;
}

export function testRootsForPackages(packages) {
  const roots = ["tests", ...packageRootsForPackages(packages).map((root) => `${root}/tests`)];
  return Object.freeze(roots);
}

export const testRoots = testRootsForPackages(PUBLISHABLE_PACKAGES);

function fail(message) {
  throw new Error(`Test manifest is invalid: ${message}`);
}

function assertExactKeys(value, keys, label) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    fail(`${label} must be an object`);
  }
  const actual = Object.keys(value).toSorted();
  const expected = [...keys].toSorted();
  if (actual.join("\0") !== expected.join("\0")) {
    fail(`${label} keys must be exactly ${expected.join(", ")}`);
  }
}

function compareDirectoryEntries(left, right) {
  const leftPath = `${left.parentPath ?? left.path}/${left.name}`;
  const rightPath = `${right.parentPath ?? right.path}/${right.name}`;
  return leftPath < rightPath ? -1 : leftPath > rightPath ? 1 : 0;
}

function validatePath(path, label, allowedTestRoots) {
  const relativeRoot =
    typeof path === "string"
      ? allowedTestRoots.find((candidate) => path.startsWith(`${candidate}/`))
      : undefined;
  const filename = relativeRoot === undefined ? undefined : path.slice(relativeRoot.length + 1);
  if (filename === undefined || !validTestRelativePath(filename)) {
    fail(`${label} must be a portable top-level test path: ${String(path)}`);
  }
  if (windowsReservedTestName.test(filename)) {
    fail(`${label} uses a Windows-reserved filename: ${path}`);
  }
  const absolute = resolve(repositoryRoot, ...path.split("/"));
  const allowedRoots = allowedTestRoots.map(
    (root) => `${resolve(repositoryRoot, ...root.split("/"))}${sep}`,
  );
  if (!allowedRoots.some((root) => absolute.startsWith(root))) {
    fail(`${label} escapes the allowed test directories: ${path}`);
  }
}

function validateShardHeader(shardManifest) {
  assertExactKeys(shardManifest, ["schemaVersion", "source", "shards"], "shard manifest");
  if (shardManifest.schemaVersion !== 1) {
    fail("unsupported shard schemaVersion");
  }
  assertExactKeys(shardManifest.source, ["runId", "headSha", "strategy"], "shard source");
  if (!Number.isSafeInteger(shardManifest.source.runId) || shardManifest.source.runId < 1) {
    fail("source.runId must be a positive safe integer");
  }
  if (!/^[a-f0-9]{40}$/u.test(shardManifest.source.headSha)) {
    fail("source.headSha must be a full lowercase Git commit SHA");
  }
  if (typeof shardManifest.source.strategy !== "string" || shardManifest.source.strategy === "") {
    fail("source.strategy must be non-empty");
  }
  if (!Array.isArray(shardManifest.shards) || shardManifest.shards.length !== 8) {
    fail("exactly eight shards are required");
  }
}

function validateCoverageAdditionalTests(value, shardIds, allowedTestRoots) {
  assertExactKeys(value, shardIds, "coverage additionalTestsByShard");
  const additionalTests = new Map();
  for (const shardId of shardIds) {
    const tests = value[shardId];
    if (!Array.isArray(tests)) {
      fail(`coverage additionalTestsByShard.${shardId} must be an array`);
    }
    for (const path of tests) {
      validatePath(path, `coverage shard ${shardId} addition`, allowedTestRoots);
    }
    additionalTests.set(shardId, Object.freeze([...tests]));
  }
  return additionalTests;
}

function validateCoverageProjection(coverageManifest, packages) {
  const packageRoots = packageRootsForPackages(packages);
  for (const [key, extension] of [
    ["include", "js"],
    ["exclude", "d.ts"],
  ]) {
    const actual = coverageManifest[key];
    if (!Array.isArray(actual) || actual.length === 0) {
      fail(`coverage ${key} must be a non-empty array`);
    }
    if (actual.some((value) => typeof value !== "string" || value === "")) {
      fail(`coverage ${key} entries must be non-empty strings`);
    }
    if (new Set(actual).size !== actual.length) {
      fail(`coverage ${key} contains a duplicate`);
    }

    // Validated publishable-package order is the canonical stored projection
    // order, so a membership change cannot be hidden by another package list.
    const expected = packageRoots.map((root) => `${root}/dist/**/*.${extension}`);
    if (actual.join("\0") !== expected.join("\0")) {
      const actualSet = new Set(actual);
      const expectedSet = new Set(expected);
      const missing = expected.filter((pattern) => !actualSet.has(pattern));
      const unexpected = actual.filter((pattern) => !expectedSet.has(pattern));
      const orderDiffers = missing.length === 0 && unexpected.length === 0;
      fail(
        `coverage ${key} must exactly project publishable package roots in canonical order; ` +
          `missing=[${missing.join(", ")}], unexpected=[${unexpected.join(", ")}]` +
          (orderDiffers ? ", order differs" : ""),
      );
    }
  }
}

function validateCoverageManifest(
  coverageManifest,
  testPaths,
  shardIds,
  packages,
  allowedTestRoots,
) {
  assertExactKeys(
    coverageManifest,
    [
      "schemaVersion",
      "tool",
      "processBootstrap",
      "include",
      "exclude",
      "additionalTestsByShard",
      "legacyTests",
      "thresholds",
      "evidenceThresholds",
    ],
    "coverage manifest",
  );
  if (coverageManifest.schemaVersion !== 3) {
    fail("unsupported coverage schemaVersion");
  }
  assertExactKeys(coverageManifest.tool, ["name", "version"], "coverage tool");
  if (
    coverageManifest.tool.name !== "c8" ||
    !/^\d+\.\d+\.\d+$/u.test(coverageManifest.tool.version)
  ) {
    fail("coverage tool must pin an exact c8 version");
  }
  if (coverageManifest.processBootstrap !== "scripts/coverage-process-bootstrap.mjs") {
    fail("coverage processBootstrap must pin the test-process boundary");
  }
  validateCoverageProjection(coverageManifest, packages);
  const additionalTests = validateCoverageAdditionalTests(
    coverageManifest.additionalTestsByShard,
    shardIds,
    allowedTestRoots,
  );
  for (const authority of ["thresholds", "evidenceThresholds"]) {
    assertExactKeys(
      coverageManifest[authority],
      ["branches", "functions", "lines"],
      `coverage ${authority}`,
    );
    for (const [key, value] of Object.entries(coverageManifest[authority])) {
      if (!Number.isInteger(value) || value < 1 || value > 100) {
        fail(`coverage ${authority} ${key} must be an integer from 1 through 100`);
      }
    }
  }
  if (!Array.isArray(coverageManifest.legacyTests) || coverageManifest.legacyTests.length === 0) {
    fail("coverage legacyTests must be a non-empty array");
  }
  if (new Set(coverageManifest.legacyTests).size !== coverageManifest.legacyTests.length) {
    fail("coverage legacyTests contains a duplicate");
  }
  const testSet = new Set(testPaths);
  for (const path of coverageManifest.legacyTests) {
    validatePath(path, "legacy coverage test", allowedTestRoots);
    if (!testSet.has(path)) {
      fail(`legacy coverage test does not exist: ${path}`);
    }
  }
  return additionalTests;
}

export function validateTestManifestData({
  shardManifest,
  coverageManifest,
  testPaths,
  packages = PUBLISHABLE_PACKAGES,
}) {
  const allowedTestRoots = testRootsForPackages(packages);
  validateShardHeader(shardManifest);

  const expectedShardIds = ["1", "2", "3", "4", "5", "6", "7", "8"];
  const shardIds = [];
  const assigned = [];
  for (const [index, shard] of shardManifest.shards.entries()) {
    assertExactKeys(shard, ["id", "tests"], `shards[${index}]`);
    if (typeof shard.id !== "string") {
      fail(`shards[${index}].id must be a string`);
    }
    shardIds.push(shard.id);
    if (!Array.isArray(shard.tests) || shard.tests.length === 0) {
      fail(`shard ${String(shard.id)} must contain tests`);
    }
    for (const path of shard.tests) {
      validatePath(path, `shard ${String(shard.id)}`, allowedTestRoots);
      assigned.push(path);
    }
  }
  if (shardIds.toSorted().join("\0") !== expectedShardIds.join("\0")) {
    fail("shard ids must be exactly 1 through 8");
  }
  const additionalTests = validateCoverageManifest(
    coverageManifest,
    testPaths,
    expectedShardIds,
    packages,
    allowedTestRoots,
  );
  for (const tests of additionalTests.values()) {
    assigned.push(...tests);
  }
  if (new Set(assigned).size !== assigned.length) {
    fail("a test is assigned more than once");
  }

  const sortedAssigned = assigned.toSorted();
  const sortedTests = [...testPaths].toSorted();
  if (sortedAssigned.join("\0") !== sortedTests.join("\0")) {
    const assignedSet = new Set(assigned);
    const testSet = new Set(testPaths);
    const missing = sortedTests.filter((path) => !assignedSet.has(path));
    const extra = sortedAssigned.filter((path) => !testSet.has(path));
    fail(
      `shard union differs from test files; missing=[${missing.join(", ")}], extra=[${extra.join(", ")}]`,
    );
  }

  return Object.freeze({
    coverageConfig: Object.freeze(coverageManifest),
    coverageShards: new Map(
      shardManifest.shards.map((shard) => [
        shard.id,
        Object.freeze([...shard.tests, ...(additionalTests.get(shard.id) ?? [])]),
      ]),
    ),
    coverageTests: Object.freeze([...coverageManifest.legacyTests]),
    shards: new Map(
      shardManifest.shards.map((shard) => [shard.id, Object.freeze([...shard.tests])]),
    ),
    tests: Object.freeze([...testPaths]),
    testCount: testPaths.length,
  });
}

async function readJson(path) {
  return JSON.parse(await readFile(path, "utf8"));
}

export function validateMandatoryShardSelection(contract, manifest) {
  const { required } = validateNodeTestContract(contract);
  const shardByFile = new Map(
    [...manifest.shards].flatMap(([id, files]) => files.map((file) => [file, id])),
  );
  for (const item of required.values()) {
    if (linuxManagedTests.includes(item.file) || linuxEf70Tests.includes(item.file)) {
      fail(`mandatory identity needs a reviewed platform contract: ${item.file}`);
    }
    if (!shardByFile.has(item.file)) {
      fail(`mandatory identity file is not selected by a required shard: ${item.file}`);
    }
  }
}

export async function validateTestManifests() {
  const testPaths = [];
  for (const relativeRoot of testRoots) {
    const testsRoot = resolve(repositoryRoot, ...relativeRoot.split("/"));
    let entries;
    try {
      entries = await readdir(testsRoot, { withFileTypes: true, recursive: true });
    } catch (error) {
      if (relativeRoot !== "tests" && error?.code === "ENOENT") {
        continue;
      }
      throw error;
    }
    for (const entry of entries.toSorted(compareDirectoryEntries)) {
      if (!/\.test\.(?:mjs|mts|ts)$/u.test(entry.name)) {
        continue;
      }
      if (!entry.isFile() && !entry.isSymbolicLink()) {
        fail(`unsupported test entry: ${entry.name}`);
      }
      const parentPath = entry.parentPath ?? entry.path;
      const path = join(parentPath, entry.name);
      const relativePath = path.slice(`${testsRoot}${sep}`.length).split(sep).join("/");
      if (!validTestRelativePath(relativePath)) {
        fail(`nested test files are prohibited: ${relativeRoot}/${relativePath}`);
      }
      // Admitted feature nesting must not hide a symlinked directory ancestor.
      const ancestors = relativePath.split("/").slice(0, -1);
      let ancestor = testsRoot;
      for (const segment of ancestors) {
        ancestor = join(ancestor, segment);
        if ((await lstat(ancestor)).isSymbolicLink()) {
          fail(`test directories may not be symlinks: ${relativeRoot}/${relativePath}`);
        }
      }
      const stats = await lstat(path);
      if (stats.isSymbolicLink()) {
        fail(`test files may not be symlinks: ${relativeRoot}/${entry.name}`);
      }
      testPaths.push(`${relativeRoot}/${relativePath}`);
    }
  }
  const result = validateTestManifestData({
    shardManifest: await readJson(shardManifestPath),
    coverageManifest: await readJson(coverageManifestPath),
    testPaths,
    packages: PUBLISHABLE_PACKAGES,
  });
  validateMandatoryShardSelection(await readJson(mandatoryContractPath), result);
  validateRepositoryShardPins(result);
  return result;
}

const invokedPath =
  process.argv[1] === undefined ? undefined : pathToFileURL(resolve(process.argv[1])).href;
if (invokedPath === import.meta.url) {
  const result = await validateTestManifests();
  process.stdout.write(
    `Validated ${result.testCount} tests across ${result.shards.size} shards.\n`,
  );
}
