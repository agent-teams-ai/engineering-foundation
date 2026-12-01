import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { row, type Row } from "../ef70-managed-campaign/campaign-io.ts";
import { successorHostRoot } from "../ef70-managed-campaign/successor-selection.ts";
import { AdoptionEvidence, invoke } from "./evidence.ts";
import { json, list, text } from "./files.ts";

const callerPath = ".github/workflows/ef70-published-campaign-qualification.yml";
export function assertSnapshotCaller(value: unknown, harnessRevision: string, inputs: Row): void {
  const caller = row(value, "Actual snapshot caller"),
    events = row(caller["on"], "Caller events");
  assert.deepEqual(Object.keys(events), ["push"]);
  assert.deepEqual(
    events["push"],
    {
      branches: ["docs/coordinated-module-foundation-20261126"],
      paths: [callerPath],
    },
    "One finite source selection per actual caller change",
  );
  assert.deepEqual(caller["permissions"], { contents: "read", actions: "read" });
  const jobs = Object.values(row(caller["jobs"], "Caller jobs"));
  assert.equal(jobs.length, 1);
  const job = row(jobs[0], "Snapshot caller job");
  assert.equal(
    job["uses"],
    "agent-teams-ai/engineering-foundation/.github/workflows/ef70-canonical-adoption.yml@" +
      harnessRevision,
  );
  assert.equal(job["secrets"], undefined, "No ambient credential inheritance");
  const actual = row(job["with"], "Caller inputs");
  assert.deepEqual(Object.keys(actual).toSorted(), Object.keys(inputs).toSorted());
  for (const [key, expected] of Object.entries(inputs)) {
    assert.equal(actual[key], expected, "Actual caller input: " + key);
  }
}

export async function assertCurrentHostPR(
  evidence: AdoptionEvidence,
  label: string,
): Promise<void> {
  const pr = await evidence.github("extension-foundation/pulls/70", label);
  assert.equal(pr["state"], "open");
  assert.equal(pr["merged"], false);
  const head = row(pr["head"], "Current Host PR head");
  assert.equal(head["ref"], "docs/coordinated-module-foundation-20261126");
  assert.equal(head["sha"], evidence.config.hostRevision);
  assert.equal(row(head["repo"], "Host repository")["id"], 1333298097);
  assert.equal(row(pr["base"], "Host base")["ref"], "main");
}

export async function admitCurrentHost(evidence: AdoptionEvidence): Promise<Row> {
  const c = evidence.config,
    { acceptedH1, inputs } = c.followup;
  await assertCurrentHostPR(evidence, "current-snapshot-host-pr");
  const checkpoint = text(inputs.frame["hostCheckpointRevision"], "Frozen Host checkpoint");
  const delta = json(join(successorHostRoot, "delta-inventory.json"));
  const managed = list(delta["managedChangedPaths"], "Separate managed paths").map((path) =>
    text(path, "Managed path"),
  );
  const changed = evidence
    .command(
      "checkpoint-to-current-host",
      "/usr/bin/git",
      [
        "--no-replace-objects",
        "diff",
        "--no-ext-diff",
        "--no-textconv",
        "--no-renames",
        "--name-only",
        "-z",
        checkpoint,
        c.hostRevision,
        "--",
      ],
      c.host,
    )
    .toString("utf8")
    .split("\0")
    .filter(Boolean);
  assert(
    changed.every((path) => path === callerPath || managed.includes(path)),
    "Independent Host changed after the frozen checkpoint; review and freeze its real delta before execution",
  );
  const yaml = row(
    await import(
      pathToFileURL(createRequire(join(c.harness, "package.json")).resolve("yaml")).href
    ),
    "Installed YAML parser",
  );
  const caller = evidence.git(c.host, "current-snapshot-caller", [
    "show",
    c.hostRevision + ":" + callerPath,
  ]);
  assert(Buffer.byteLength(caller) <= 128 * 1024);
  const fields = {
    harness_revision: c.harnessRevision,
    preflight_run_id: c.preflightRunId,
    authority_revision: c.authorityRevision,
    target_cohort: c.targetCohort,
    h1_run_id: acceptedH1.runId,
    h1_artifact_id: acceptedH1.artifactId,
    h1_artifact_digest: acceptedH1.artifactDigest,
  };
  assertSnapshotCaller(
    invoke(yaml, "parse", [caller, { uniqueKeys: true, maxAliasCount: 0 }]),
    c.harnessRevision,
    fields,
  );
  const result = {
    revision: c.hostRevision,
    tree: evidence.git(c.host, "current-host-tree", ["rev-parse", "HEAD^{tree}"]),
    checkpointRevision: checkpoint,
    checkpointTree: inputs.frame["hostCheckpointTree"],
    retainedHostPaths: inputs.hostPaths,
    changedSinceCheckpoint: changed,
    actualCallerInputs: fields,
    scope:
      "Current Host and caller provenance only. Source-bound P will be produced at the separate genuine generation2 snapshot root.",
  };
  evidence.record("current-host-admitted", result);
  return result;
}
