import assert from "node:assert/strict";
import { row, type Row } from "./campaign-io.ts";
import { list } from "../ef70-managed-adoption/files.ts";
import {
  admitTargetPreparation,
  assertPreparationRun,
  preparationDigest,
  preparationId,
  preparationSha,
  targetPreparationBranch,
  targetPreparationJob,
  targetPreparationSteps,
  type TargetPreparationSelection,
} from "./target-installation-contract.ts";

export interface TargetInstallationWitness {
  readonly selection: TargetPreparationSelection;
  readonly callerRevision: string;
  readonly runId: string;
  readonly artifactId: string;
  readonly artifactDigest: string;
}
export function admitTargetInstallationWitness(value: unknown): TargetInstallationWitness {
  const input = row(value, "Separately reviewed original target installation witness");
  assert.deepEqual(Object.keys(input).toSorted(), [
    "artifactDigest",
    "artifactId",
    "callerRevision",
    "runId",
    "selection",
  ]);
  return {
    selection: admitTargetPreparation(input["selection"]),
    callerRevision: preparationSha(input["callerRevision"], "Actual immutable installer caller"),
    runId: preparationId(input["runId"], "Original installer run"),
    artifactId: preparationId(input["artifactId"], "Original installer artifact"),
    artifactDigest: preparationDigest(input["artifactDigest"], "Original raw ZIP digest"),
  };
}
export function validateTargetInstallationProvider(
  witness: TargetInstallationWitness,
  observed: {
    readonly run: Row;
    readonly jobs: Row;
    readonly checks: Row;
    readonly artifact: Row;
    readonly archive: { readonly digest: string; readonly bytes: number };
  },
): Row {
  const { run, checks, artifact, archive } = observed;
  assertPreparationRun(run, witness.callerRevision, witness.runId, witness.selection, true);
  const jobs = list(observed.jobs["jobs"], "Complete original preparation jobs").map((item) =>
    row(item, "Original job"),
  );
  assert.equal(observed.jobs["total_count"], jobs.length);
  assert.equal(jobs.length, 1);
  const job = jobs[0]!;
  assert.equal(job["name"], "prepare-target / " + targetPreparationJob);
  assert(typeof job["id"] === "number" && Number.isSafeInteger(job["id"]) && Number(job["id"]) > 0);
  for (const [key, value] of Object.entries({
    status: "completed",
    conclusion: "success",
    head_sha: witness.callerRevision,
    run_id: Number(witness.runId),
    run_attempt: 1,
    html_url:
      "https://github.com/agent-teams-ai/engineering-foundation/actions/runs/" +
      witness.runId +
      "/job/" +
      String(job["id"]),
  })) {
    assert.equal(job[key], value, "Original successful installer job: " + key);
  }
  const steps = list(job["steps"], "Actual original installer steps").map((item) =>
    row(item, "Step"),
  );
  for (const name of targetPreparationSteps) {
    const found = steps.filter((step) => step["name"] === name);
    assert.equal(found.length, 1, "Missing unique installer gate: " + name);
    assert.equal(found[0]!["status"], "completed");
    assert.equal(found[0]!["conclusion"], "success");
  }
  const checkUrl = String(job["check_run_url"]);
  const checkId =
    /^https:\/\/api\.github\.com\/repos\/agent-teams-ai\/engineering-foundation\/check-runs\/([1-9][0-9]*)$/u.exec(
      checkUrl,
    )?.[1];
  assert(checkId && Number.isSafeInteger(Number(checkId)));
  const allChecks = list(checks["check_runs"], "Exact caller checks").map((item) =>
    row(item, "Check"),
  );
  assert.equal(checks["total_count"], allChecks.length);
  assert(allChecks.length > 0 && allChecks.length <= 100);
  const matches = allChecks.filter((check) => String(check["id"]) === checkId);
  assert.equal(matches.length, 1);
  const check = matches[0]!;
  for (const [key, expected] of Object.entries({
    status: "completed",
    conclusion: "success",
    name: job["name"],
    head_sha: witness.callerRevision,
    details_url: job["html_url"],
  })) {
    assert.equal(check[key], expected, "Actual installer provider check: " + key);
  }
  assert.equal(
    row(check["check_suite"], "Actual installer check suite")["id"],
    run["check_suite_id"],
  );
  const app = row(check["app"], "Actual Actions App");
  assert.equal(app["id"], 15368);
  assert.equal(app["slug"], "github-actions");
  const owner = row(app["owner"], "Actual provider owner");
  assert.equal(owner["id"], 9919);
  assert.equal(owner["login"], "github");
  assert.equal(String(artifact["id"]), witness.artifactId);
  assert.equal(artifact["expired"], false);
  assert.equal(artifact["digest"], witness.artifactDigest);
  assert.equal(artifact["size_in_bytes"], archive.bytes);
  assert.equal(archive.digest, witness.artifactDigest);
  assert(archive.bytes > 0 && Number.isSafeInteger(archive.bytes));
  assert.equal(
    artifact["name"],
    "ef70-target-installation-" + witness.callerRevision + "-" + witness.runId + "-1",
  );
  const origin = row(artifact["workflow_run"], "Original artifact workflow provenance");
  for (const [key, value] of Object.entries({
    id: Number(witness.runId),
    head_sha: witness.callerRevision,
    head_branch: targetPreparationBranch,
    repository_id: 1316243988,
    head_repository_id: 1316243988,
  })) {
    assert.equal(origin[key], value);
  }
  return {
    runId: witness.runId,
    attempt: 1,
    jobId: job["id"],
    checkRunId: Number(checkId),
    checkSuiteId: run["check_suite_id"],
    appId: 15368,
    callerRevision: witness.callerRevision,
    producerRevision: witness.selection.producerRevision,
    artifactId: witness.artifactId,
    artifactDigest: witness.artifactDigest,
    artifactBytes: archive.bytes,
    actualSteps: steps,
  };
}
