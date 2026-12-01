import assert from "node:assert/strict";
import { lstatSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  successorCoordinates,
  successorHash,
  successorJson,
  successorProducerBase,
  successorRow,
  successorText,
  type SuccessorRow,
} from "./controller-successor-inputs.ts";

const selectionRoot = dirname(fileURLToPath(import.meta.url));
export const successorControllerFixtures = join(selectionRoot, "successor-controller-0.10.1");
export const successorHostRoot = join(selectionRoot, "successor-host-8e267427");
export const successorHostPatch = join(successorHostRoot, "host-delta.patch");
export const successorPreflightBranch = "prep/ef70-controller-0101";
export const successorTargetPnpm = "11.24.0";
export const successorPolicy = {
  id: "agent-teams.docs-protocol-current-policy",
  version: "3.2.0",
  digest: "sha256:92bf299e57a5bcf90cdf3e4c17c8dd0d3ca2c3f7c6d2d43d38db75ab188fe4cc",
};

export interface PreparedSuccessorInputs {
  readonly frame: SuccessorRow;
  readonly hostPaths: readonly string[];
  readonly retainedInputCount: number;
}
export interface QualifiedSuccessorTarget {
  readonly authorityRevision: string;
  readonly cohortId: string;
  readonly candidateDigest: string;
  readonly recordDigest: string;
  readonly qualificationEventDigest: string;
  readonly closureDigest: string;
  readonly selectedLockDigest: string;
  readonly installedPackageCount: number;
}

function qualifiedDigest(value: unknown, label: string): string {
  const digest = successorText(value, label);
  assert.match(digest, /^sha256:[0-9a-f]{64}$/u);
  assert.notEqual(digest, "sha256:" + "0".repeat(64));
  return digest;
}

function checkKnownPins(frame: SuccessorRow): void {
  for (const [key, value] of Object.entries({
    schemaVersion: 1,
    producerBase: successorProducerBase,
    sourceRevision: "8c16e5dbf24d8a09d9f33fe7c3ee8f38bf74599c",
    sourceTree: "026e5c38b568e4a0ff9aa3487f996671accc303a",
    sourceTrackedFileCount: 452,
    sourceInstalledPackageCount: 346,
    sourceNodePin: "26.12.1\n",
    sourcePackageManager: "pnpm@11.18.0",
    sourceManifestSha256: "d38ae9a847d63c66a7a968ab265839a5944a9f932de3d5a24467438c6e98b6ac",
    sourceLockSha256: "abc88528117429ac3f5e84c57e7475965f0222ad848da689b65d0b72fb2465fb",
    controllerVersion: "0.10.1",
    controllerManifestSha256: "5e688442c596fabdb4c492a1c877353697483c830b9f81b17ee0d7001e73c872",
    controllerLockSha256: "33bed49b57b583cc1fe02ac1fe3cd43c84ff9705ada78c4bae5c73590a73f816",
    controllerManagedFileCount: 1977,
    hostCheckpointRevision: "8e267427c96013a29f66521f7b2e0ddc565a8969",
    hostCheckpointTree: "7ce8fc15b8b4e637c416f2159516de527dc95a9e",
    targetPackageManager: "pnpm@" + successorTargetPnpm,
  })) {
    assert.equal(frame[key], value, "Successor input pin: " + key);
  }
  assert.deepEqual(frame["expectedPolicy"], successorPolicy);
  assert.deepEqual(frame["expectedPackages"], {
    ...Object.fromEntries(successorCoordinates.map(({ name, version }) => [name, version])),
    "@agent-teams/engineering-foundation": "4.2.1",
  });
}

function retainInputCensus(frame: SuccessorRow): number {
  const inputs = frame["retainedFiles"];
  assert(Array.isArray(inputs));
  const entries = inputs.map((value: unknown) => successorRow(value, "Retained successor input"));
  const expected = [
    ...[
      "controller-archive-integrity.json",
      "controller-package-lock.json",
      "controller-package.json",
      "controller-signature-audit.json",
      "preparation.json",
      ...successorCoordinates.map(
        ({ name }) => "installed-" + name.split("/").at(-1)! + "-inventory.json",
      ),
    ].map((name) => "successor-controller-0.10.1/" + name),
    ...[
      "delta-inventory.json",
      "full-delta.patch",
      "host-delta.patch",
      "managed-delta.patch",
      "source-inventory.json",
    ].map((name) => "successor-host-8e267427/" + name),
    "fixtures/finite-execution.review-plan.json",
  ].toSorted();
  assert.deepEqual(entries.map((entry) => entry["path"]).toSorted(), expected);
  for (const entry of entries) {
    const path = join(selectionRoot, successorText(entry["path"], "Retained input path"));
    const stat = lstatSync(path);
    assert(
      stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 && stat.size <= 8 * 1024 * 1024,
    );
    assert.equal(stat.size, entry["bytes"]);
    assert.equal(successorHash(readFileSync(path)), entry["sha256"]);
  }
  return entries.length;
}

export function readPreparedSuccessorInputs(): PreparedSuccessorInputs {
  const frame = successorJson(join(selectionRoot, "successor-selection.json"));
  checkKnownPins(frame);
  assert(
    ["PREPARED_UNQUALIFIED", "FROZEN_QUALIFIED_TARGET"].includes(
      successorText(frame["state"], "Selection state"),
    ),
  );
  if (frame["state"] === "PREPARED_UNQUALIFIED") {
    assert.equal(frame["acceptedTarget"], null);
  }
  const retainedInputCount = retainInputCensus(frame);
  const host = successorJson(join(successorHostRoot, "delta-inventory.json"));
  for (const key of [
    "sourceRevision",
    "sourceTree",
    "hostCheckpointRevision",
    "hostCheckpointTree",
  ]) {
    assert.equal(host[key], frame[key]);
  }
  const hostPaths = host["hostChangedPaths"],
    managedPaths = host["managedChangedPaths"];
  assert(Array.isArray(hostPaths) && Array.isArray(managedPaths));
  const paths = hostPaths.map((value: unknown) => successorText(value, "Host path"));
  assert.equal(paths.length, 17);
  assert.equal(managedPaths.length, 6);
  const partition = [...paths, ...managedPaths].toSorted();
  assert.equal(new Set(partition).size, 23);
  assert.deepEqual(partition, host["fullChangedPaths"]);
  const preparation = successorJson(join(successorControllerFixtures, "preparation.json"));
  assert.equal(preparation["state"], "INPUTS_PREPARED_NOT_QUALIFIED");
  assert.equal(preparation["reviewedProducerBase"], successorProducerBase);
  assert.equal(preparation["manifestSha256"], frame["controllerManifestSha256"]);
  assert.equal(preparation["lockSha256"], frame["controllerLockSha256"]);
  assert.equal(preparation["managedInstalledFileCount"], frame["controllerManagedFileCount"]);
  for (const key of [
    "acceptedCentralRevision",
    "acceptedCohort",
    "acceptedQualification",
    "selectedTargetLockDigest",
  ]) {
    assert.equal(
      preparation[key],
      null,
      "Do not relabel the historical input preparation as qualification",
    );
  }
  return { frame, hostPaths: paths, retainedInputCount };
}

export function requireQualifiedSuccessorTarget(
  inputs: PreparedSuccessorInputs,
): QualifiedSuccessorTarget {
  assert.equal(
    inputs.frame["state"],
    "FROZEN_QUALIFIED_TARGET",
    "EF70_SUCCESSOR_TARGET_PENDING: accepted Central qualification and a source-bound target installation are required",
  );
  const target = successorRow(
    inputs.frame["acceptedTarget"],
    "Accepted source-bound successor target",
  );
  const authorityRevision = successorText(target["authorityRevision"], "Accepted Central revision");
  assert.match(authorityRevision, /^[0-9a-f]{40}$/u);
  assert.notEqual(authorityRevision, "0".repeat(40));
  const cohortId = successorText(target["cohortId"], "Accepted cohort");
  assert.match(cohortId, /^docs-[0-9]{4}-[0-9]{2}-[0-9]{2}-stable[1-9][0-9]*$/u);
  const installedPackageCount = target["installedPackageCount"];
  assert(
    typeof installedPackageCount === "number" &&
      Number.isSafeInteger(installedPackageCount) &&
      installedPackageCount > 0 &&
      installedPackageCount <= 4096,
  );
  const result: QualifiedSuccessorTarget = {
    authorityRevision,
    cohortId,
    installedPackageCount,
    candidateDigest: qualifiedDigest(target["candidateDigest"], "Accepted candidate digest"),
    recordDigest: qualifiedDigest(target["recordDigest"], "Accepted record digest"),
    qualificationEventDigest: qualifiedDigest(
      target["qualificationEventDigest"],
      "Accepted qualification event",
    ),
    closureDigest: qualifiedDigest(target["closureDigest"], "Accepted closure digest"),
    selectedLockDigest: qualifiedDigest(
      target["selectedLockDigest"],
      "Source-bound target lock digest",
    ),
  };
  const lockPath = join(selectionRoot, "successor-target/pnpm-lock.yaml");
  const stat = lstatSync(lockPath);
  assert(
    stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 && stat.size <= 8 * 1024 * 1024,
  );
  assert.equal("sha256:" + successorHash(readFileSync(lockPath)), result.selectedLockDigest);
  const installation = successorJson(
    join(selectionRoot, "successor-target/target-installation.json"),
  );
  for (const [key, value] of Object.entries({
    sourceRevision: inputs.frame["sourceRevision"],
    authorityRevision,
    cohortId,
    packageManager: "pnpm@" + successorTargetPnpm,
    selectedLockDigest: result.selectedLockDigest,
    installedPackageCount,
    onlineExitCode: 0,
    offlineExitCode: 0,
  })) {
    assert.equal(installation[key], value, "Actual target installation: " + key);
  }
  return result;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 2);
  const inputs = readPreparedSuccessorInputs();
  process.stdout.write(
    JSON.stringify({
      state: inputs.frame["state"],
      retainedInputCount: inputs.retainedInputCount,
      hostPathCount: inputs.hostPaths.length,
      campaignExecuted: false,
    }) + "\n",
  );
}
