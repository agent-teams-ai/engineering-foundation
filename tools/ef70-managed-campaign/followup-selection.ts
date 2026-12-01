import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { successorRow, successorText, type SuccessorRow } from "./controller-successor-inputs.ts";
import {
  readPreparedSuccessorInputs,
  requireQualifiedSuccessorTarget,
  type PreparedSuccessorInputs,
  type QualifiedSuccessorTarget,
} from "./successor-selection.ts";

export interface AcceptedH1Selection {
  readonly runId: string;
  readonly attempt: 1;
  readonly hostRevision: string;
  readonly harnessRevision: string;
  readonly harnessTree: string;
  readonly preflightRunId: string;
  readonly artifactId: string;
  readonly artifactDigest: string;
  readonly completionDigest: string;
}

export function requireAcceptedH1Selection(
  value: unknown,
  inputs: PreparedSuccessorInputs,
): AcceptedH1Selection {
  const frame = successorRow(value, "Explicit followup selection");
  assert.equal(frame["schemaVersion"], 1);
  for (const name of [
    "sourceRevision",
    "sourceTree",
    "hostCheckpointRevision",
    "hostCheckpointTree",
    "controllerVersion",
  ]) {
    assert.equal(
      frame[name],
      inputs.frame[name],
      "Followup changes accepted source inputs: " + name,
    );
  }
  assert.equal(
    frame["state"],
    "FROZEN_ACCEPTED_H1",
    "EF70_FOLLOWUP_H1_PENDING: separately accepted complete actual H1 evidence is required before H2/H3 effects",
  );
  const selected = successorRow(frame["acceptedH1"], "Actual accepted H1 selection");
  assert.deepEqual(Object.keys(selected).toSorted(), [
    "artifactDigest",
    "artifactId",
    "attempt",
    "completionDigest",
    "harnessRevision",
    "harnessTree",
    "hostRevision",
    "preflightRunId",
    "runId",
  ]);
  const field = (name: string, pattern: RegExp): string => {
    const result = successorText(selected[name], name);
    assert.match(result, pattern);
    if (pattern === id) {
      assert(Number.isSafeInteger(Number(result)), "Exact official ID");
    }
    return result;
  };
  const sha = /^(?!0{40}$)[0-9a-f]{40}$/u;
  const digest = /^sha256:(?!0{64}$)[0-9a-f]{64}$/u;
  const id = /^[1-9][0-9]*$/u;
  assert.equal(selected["attempt"], 1, "Select the original fresh H1 attempt");
  const hostRevision = field("hostRevision", sha);
  assert.notEqual(
    hostRevision,
    inputs.frame["sourceRevision"],
    "Caller and historical snapshot are distinct",
  );
  return {
    runId: field("runId", id),
    attempt: 1,
    hostRevision,
    harnessRevision: field("harnessRevision", sha),
    harnessTree: field("harnessTree", sha),
    preflightRunId: field("preflightRunId", id),
    artifactId: field("artifactId", id),
    artifactDigest: field("artifactDigest", digest),
    completionDigest: field("completionDigest", digest),
  };
}

export interface FrozenFollowupInputs {
  readonly inputs: PreparedSuccessorInputs;
  readonly target: QualifiedSuccessorTarget;
  readonly acceptedH1: AcceptedH1Selection;
}

/** Read-only admission must run before creating any execution roots or installing packages. */
export function readFrozenFollowupInputs(): FrozenFollowupInputs {
  const inputs = readPreparedSuccessorInputs();
  const selection = JSON.parse(
    readFileSync(fileURLToPath(new URL("./followup-selection.json", import.meta.url)), "utf8"),
  ) as unknown;
  const acceptedH1 = requireAcceptedH1Selection(selection, inputs);
  return { inputs, acceptedH1, target: requireQualifiedSuccessorTarget(inputs) };
}

export function assertSnapshotPreparation(
  preparation: SuccessorRow,
  source: {
    readonly revision: string;
    readonly tree: string;
    readonly identity: SuccessorRow;
  },
  hostRevision: string,
  inputs: PreparedSuccessorInputs,
): void {
  assert.equal(source.revision, inputs.frame["sourceRevision"]);
  assert.equal(source.tree, inputs.frame["sourceTree"]);
  assert.notEqual(hostRevision, source.revision);
  assert.equal(preparation["protocol"], "agent-teams.managed-generation3-preparation/v1");
  assert.equal(preparation["sourceGeneration"], 2);
  assert.equal(preparation["targetGeneration"], 3);
  assert.equal(preparation["sourceRevision"], source.revision);
  assert.equal(preparation["sourceTree"], source.tree);
  assert.deepEqual(
    preparation["consumer"],
    source.identity,
    "Original P stays bound to its actual source root",
  );
}
