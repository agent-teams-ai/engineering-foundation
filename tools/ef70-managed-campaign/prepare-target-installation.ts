import assert from "node:assert/strict";
import {
  copyFileSync,
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { inventory, rootIdentity, type FileImage } from "../ef70-managed-adoption/files.ts";
import { processCensus, isProcessCensusSettled } from "../ef70-managed-adoption/processes.ts";
import { digest } from "./campaign-io.ts";
import {
  authenticateTargetPreparation,
  installQualifiedAuthorityDependencies,
  observeQualifiedTarget,
  type HostedTargetPreparation,
} from "./target-installation-authority.ts";
import { observeTargetArchives, observeTargetInstallation } from "./target-installation-census.ts";
import {
  hostedPreparation,
  requiredTargetEnvironment,
  retainedPreparationFiles,
  targetJson,
  targetProducerRoot,
} from "./target-installation-io.ts";
import { preparationIdentity } from "./target-installation-contract.ts";
import { readPreparedSuccessorInputs } from "./successor-selection.ts";
import { ownedDirectory } from "./owned-root.ts";

function managedPnpm(context: HostedTargetPreparation): string {
  const root = requiredTargetEnvironment("CURRENT_MANAGED_TEST_PNPM_ROOT");
  ownedDirectory(root);
  assert.equal(dirname(dirname(root)), context.runnerTemp);
  const identity = targetJson(join(dirname(root), "identity.json"));
  assert.deepEqual(identity, {
    policyVersion: "3.2.0",
    pnpm: "11.24.0",
    node: "26.12.1",
    archiveSha256: "d1eab2433172661cc36a18ec85fce93f771db1962717329cc01ec9c2824ca24f",
    integrity:
      "sha512-vSfjRel23LC+C3oSKCF7BJqBfiGx81XJDb59xGZxiVqLwebQbCRVRQXqk+oLRfSJon7Bv7yN5qlln8oPFvoAAA==",
  });
  const entry = join(root, "bin/pnpm.mjs");
  assert.equal(realpathSync(entry), entry);
  assert(lstatSync(entry).isFile());
  assert.equal(
    context.io
      .command(
        "physical-manager-version",
        process.execPath,
        [entry, "--version"],
        targetProducerRoot,
      )
      .toString("utf8")
      .trim(),
    "11.24.0",
  );
  context.io.record("physical-manager", {
    ...identity,
    root,
    entry,
    node: process.execPath,
    nodeDigest: digest(readFileSync(process.execPath)),
    entryDigest: digest(readFileSync(entry)),
  });
  return entry;
}
function retireInstalledFixture(context: HostedTargetPreparation, fixture: string): void {
  const { io } = context;
  const names = io
    .command(
      "module-roots",
      "/usr/bin/git",
      ["ls-files", "--others", "--ignored", "--directory", "--exclude-standard", "-z"],
      fixture,
    )
    .toString("utf8")
    .split("\0")
    .filter(Boolean)
    .map((name) => name.replace(/\/$/u, ""))
    .filter((name) => name.split("/").at(-1) === "node_modules");
  assert(names.includes("node_modules"));
  const roots = names
    .map((name) => {
      assert(!name.split("/").includes("..") && !name.startsWith("/"));
      const path = resolve(fixture, name);
      assert(path.startsWith(fixture + "/"));
      return rootIdentity(path);
    })
    .toSorted((left, right) => right.root.length - left.root.length);
  const census = processCensus([fixture]);
  io.record("before-offline-process-census", census);
  assert(
    isProcessCensusSettled(census),
    "Fresh-offline retirement requires a settled owned fixture",
  );
  io.record("retirement-selection", roots);
  for (const entry of roots) {
    assert.deepEqual(rootIdentity(entry.root), entry);
    rmSync(entry.root, { recursive: true, force: false });
    assert(!existsSync(entry.root));
  }
  io.record("retirement-complete", { roots, freshOffline: true, retainedStore: true });
}
function assertFixtureImages(
  context: HostedTargetPreparation,
  fixture: string,
  images: readonly FileImage[],
  phase: string,
): void {
  const observed = inventory(fixture);
  assert.deepEqual(
    observed,
    images,
    "Actual target installation changed the frozen tracked fixture",
  );
  context.io.record(phase + "-fixture-images", observed);
}
async function installTarget(context: HostedTargetPreparation): Promise<void> {
  const { io, selection, runId, runnerTemp, source, central } = context;
  await authenticateTargetPreparation(context, "before-installation");
  const { record } = await observeQualifiedTarget(context);
  const sourceImages = inventory(source);
  const work = join(runnerTemp, "ef70-target-preparation-" + runId + "-1");
  mkdirSync(work, { mode: 0o700 });
  ownedDirectory(work);
  const composed = join(work, "composed");
  io.command(
    "compose-source-bound-lock",
    process.execPath,
    [
      join(targetProducerRoot, "tools/ef70-managed-campaign/compose-selected-lock.ts"),
      source,
      central,
      selection.cohortId,
      composed,
    ],
    targetProducerRoot,
  );
  const lockBytes = readFileSync(join(composed, "pnpm-lock.yaml"));
  assert.equal(digest(lockBytes), selection.selectedLockDigest);
  io.retain("pnpm-lock.yaml", lockBytes);
  io.retain("staging-package.json", readFileSync(join(composed, "staging-package.json")));
  const composition = targetJson(join(composed, "composition.json"));
  assert.equal(composition["centralRevision"], selection.authorityRevision);
  assert.equal(composition["observedClosureDigest"], selection.closureDigest);
  assert.equal(composition["protectedSnapshotConflicts"], 0);
  io.record("composition", composition);
  const fixture = join(work, "fixture"),
    store = join(work, "store");
  io.command(
    "clone-source-fixture",
    "/usr/bin/git",
    ["clone", "--no-local", "--no-hardlinks", source, fixture],
    work,
  );
  assert.deepEqual(inventory(fixture), sourceImages);
  copyFileSync(join(composed, "staging-package.json"), join(fixture, "package.json"));
  copyFileSync(join(composed, "pnpm-lock.yaml"), join(fixture, "pnpm-lock.yaml"));
  const fixtureImages = inventory(fixture);
  assert.equal(fixtureImages.length, readPreparedSuccessorInputs().frame["sourceTrackedFileCount"]);
  assert.deepEqual(
    fixtureImages.filter((image) => !["package.json", "pnpm-lock.yaml"].includes(image.path)),
    sourceImages.filter((image) => !["package.json", "pnpm-lock.yaml"].includes(image.path)),
  );
  io.record("staging-fixture-images", fixtureImages);
  io.record("staging-fixture-root", rootIdentity(fixture));
  mkdirSync(store, { mode: 0o700 });
  const pnpm = managedPnpm(context);
  const archives = await observeTargetArchives(io, record);
  const args = [
    pnpm,
    "install",
    "--frozen-lockfile",
    "--ignore-scripts",
    "--ignore-pnpmfile",
    "--package-import-method=copy",
    "--verify-store-integrity",
    "--config.engine-strict=true",
    "--strict-peer-dependencies",
    "--store-dir=" + store,
    "--reporter=append-only",
  ];
  io.command("online-install", process.execPath, args, fixture);
  assertFixtureImages(context, fixture, fixtureImages, "online");
  const online = observeTargetInstallation(io, fixture, "online", archives);
  retireInstalledFixture(context, fixture);
  io.command("offline-install", process.execPath, [...args, "--offline"], fixture);
  assertFixtureImages(context, fixture, fixtureImages, "offline");
  const offline = observeTargetInstallation(io, fixture, "offline", archives);
  assert.deepEqual(offline, online, "Fresh offline census/bytes/modes/shims/installed lock differ");
  assert.deepEqual(inventory(source), sourceImages);
  await authenticateTargetPreparation(context, "after-installation");
  const completion = {
    schemaVersion: 1,
    state: "SOURCE_BOUND_INSTALLATION_OBSERVED",
    ...preparationIdentity(selection),
    runId,
    attempt: 1,
    callerRevision: context.callerRevision,
    authorityRevision: selection.authorityRevision,
    cohortId: selection.cohortId,
    selectedLockDigest: selection.selectedLockDigest,
    installedPackageCount: online["installedPackageCount"],
    onlineExitCode: 0,
    offlineExitCode: 0,
    retainedFiles: retainedPreparationFiles(io),
    scope:
      "Actual metadata-only source-bound installation observations. Admission requires original provider/ZIP authentication and independent reviewed freeze. No H1 result or accepted target is created.",
  };
  io.record("target-installation-complete", completion);
}
export async function prepareTargetInstallation(
  stage: "preflight" | "authority" | "installation",
): Promise<void> {
  const context = hostedPreparation(stage);
  if (stage === "preflight") {
    await authenticateTargetPreparation(context, "preflight");
  } else if (stage === "authority") {
    await authenticateTargetPreparation(context, "before-authority-installation");
    await installQualifiedAuthorityDependencies(context);
    await authenticateTargetPreparation(context, "after-authority-installation");
  } else {
    await installTarget(context);
  }
}
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const stage = process.argv[2];
  assert(
    process.argv.length === 3 &&
      (stage === "preflight" || stage === "authority" || stage === "installation"),
  );
  await prepareTargetInstallation(stage);
}
