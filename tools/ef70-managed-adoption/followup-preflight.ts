import assert from "node:assert/strict";
import { row, type Row } from "../ef70-managed-campaign/campaign-io.ts";
import { list, text } from "./files.ts";
import type { AdoptionEvidence } from "./evidence.ts";

export const followupPreflightBranch = "prep/ef70-followup-0101";
export const followupPreflightPath = ".github/workflows/ef70-committed-recovery.yml";
export const followupPreflightJob = "ef70-followup-preflight";
export const followupPreflightSteps = [
  "Install the ordinary producer profile",
  "Build current producer source with its admitted compiler",
  "Run explicit Stack cleanup and require unchanged source",
  "Provision the unchanged frozen managed test tools",
  "Check the complete actual committed delta",
  "Run the unchanged required fast route",
  "Qualify workflow security",
  "Check canonical adoption admission and failure contracts",
  "Check committed recovery admission and intake contracts",
] as const;
export interface FollowupPreflightSelection {
  readonly runId: string;
  readonly harnessRevision: string;
}

export function validateFollowupPreflight(
  run: Row,
  response: Row,
  checks: Row,
  selection: FollowupPreflightSelection,
): Row {
  assert.match(selection.runId, /^[1-9][0-9]*$/u);
  assert(Number.isSafeInteger(Number(selection.runId)));
  assert.match(selection.harnessRevision, /^(?!0{40}$)[0-9a-f]{40}$/u);
  for (const key of ["id", "workflow_id", "check_suite_id"]) {
    assert(
      typeof run[key] === "number" && Number.isSafeInteger(run[key]) && Number(run[key]) > 0,
      "Original provider ID: " + key,
    );
  }
  for (const [key, expected] of Object.entries({
    id: Number(selection.runId),
    run_attempt: 1,
    status: "completed",
    conclusion: "success",
    event: "push",
    head_sha: selection.harnessRevision,
    head_branch: followupPreflightBranch,
    path: followupPreflightPath,
  })) {
    assert.equal(run[key], expected, "Original shared producer run: " + key);
  }
  assert.equal(
    run["html_url"],
    `https://github.com/agent-teams-ai/engineering-foundation/actions/runs/${selection.runId}`,
  );
  for (const field of ["repository", "head_repository"]) {
    const repository = row(run[field], field);
    assert.equal(repository["id"], 1316243988);
    assert.equal(repository["full_name"], "agent-teams-ai/engineering-foundation");
  }
  const jobs = list(response["jobs"], "Complete original producer jobs").map((value) =>
    row(value, "Job"),
  );
  assert.equal(response["total_count"], jobs.length);
  assert(jobs.length > 0 && jobs.length <= 4);
  const matches = jobs.filter((job) => job["name"] === followupPreflightJob);
  assert.equal(matches.length, 1);
  const job = matches[0]!;
  assert(typeof job["id"] === "number" && Number.isSafeInteger(job["id"]) && Number(job["id"]) > 0);
  assert.equal(
    job["html_url"],
    `https://github.com/agent-teams-ai/engineering-foundation/actions/runs/${selection.runId}/job/${String(job["id"])}`,
  );
  for (const [key, expected] of Object.entries({
    status: "completed",
    conclusion: "success",
    head_sha: selection.harnessRevision,
    run_id: Number(selection.runId),
    run_attempt: 1,
  })) {
    assert.equal(job[key], expected, "Original shared producer job: " + key);
  }
  const steps = list(job["steps"], "Complete original steps").map((value) => row(value, "Step"));
  for (const name of followupPreflightSteps) {
    const actual = steps.filter((step) => step["name"] === name);
    assert.equal(actual.length, 1, "Missing unique executed gate: " + name);
    assert.equal(actual[0]!["status"], "completed");
    assert.equal(actual[0]!["conclusion"], "success");
  }
  const checkURL = new URL(text(job["check_run_url"], "Original job check URL"));
  assert.equal(checkURL.origin, "https://api.github.com");
  assert.equal(checkURL.username, "");
  assert.equal(checkURL.password, "");
  const checkId =
    /^\/repos\/agent-teams-ai\/engineering-foundation\/check-runs\/([1-9][0-9]*)$/u.exec(
      checkURL.pathname,
    )?.[1];
  assert(
    checkId &&
      Number.isSafeInteger(Number(checkId)) &&
      checkURL.search === "" &&
      checkURL.hash === "",
  );
  const allChecks = list(checks["check_runs"], "Complete exact-commit provider checks").map(
    (value) => row(value, "Provider check"),
  );
  assert.equal(checks["total_count"], allChecks.length);
  assert(allChecks.length > 0 && allChecks.length <= 100);
  const matchingChecks = allChecks.filter((check) => String(check["id"]) === checkId);
  assert.equal(matchingChecks.length, 1);
  const check = matchingChecks[0]!;
  for (const [key, expected] of Object.entries({
    status: "completed",
    conclusion: "success",
    head_sha: selection.harnessRevision,
    name: followupPreflightJob,
    details_url: job["html_url"],
  })) {
    assert.equal(check[key], expected, "Original provider check: " + key);
  }
  assert.equal(row(check["check_suite"], "Original check suite")["id"], run["check_suite_id"]);
  const app = row(check["app"], "Original provider App");
  assert.equal(app["id"], 15368);
  assert.equal(app["slug"], "github-actions");
  assert.equal(row(app["owner"], "Provider owner")["id"], 9919);
  assert.equal(row(app["owner"], "Provider owner")["login"], "github");
  return {
    runId: selection.runId,
    attempt: 1,
    head: selection.harnessRevision,
    jobId: job["id"],
    workflow: run["path"],
    workflowId: run["workflow_id"],
    runUrl: run["html_url"],
    checkRunId: Number(checkId),
    checkSuiteId: run["check_suite_id"],
    appId: 15368,
    actualRequiredSteps: steps,
    scope:
      "One original exact-source shared nine-gate preflight for H2 and H3. Source feedback only; no consumer or trusted admission claim.",
  };
}

export async function observeFollowupPreflight(
  evidence: AdoptionEvidence,
  selection: FollowupPreflightSelection,
  label: string,
): Promise<Row> {
  const run = await evidence.github(
    `engineering-foundation/actions/runs/${selection.runId}/attempts/1`,
    label + "-run",
  );
  const jobs = await evidence.github(
    `engineering-foundation/actions/runs/${selection.runId}/attempts/1/jobs?per_page=100`,
    label + "-jobs",
  );
  const checks = await evidence.github(
    `engineering-foundation/commits/${selection.harnessRevision}/check-runs?filter=all&per_page=100`,
    label + "-checks",
  );
  const result = validateFollowupPreflight(run, jobs, checks, selection);
  evidence.record(label + "-verified", result);
  return result;
}

export async function assertCurrentProducerSource(evidence: AdoptionEvidence): Promise<void> {
  const c = evidence.config;
  assert.equal(
    evidence.git(c.harness, "current-producer-head", ["rev-parse", "HEAD"]),
    c.harnessRevision,
  );
  assert.equal(
    evidence.git(c.harness, "current-producer-clean", [
      "status",
      "--porcelain=v1",
      "--untracked-files=all",
    ]),
    "",
  );
  const branch = await evidence.github(
    "engineering-foundation/branches/main",
    "current-protected-producer-main",
  );
  assert.equal(branch["name"], "main");
  assert.equal(branch["protected"], true);
  const main = text(
    row(branch["commit"], "Actual producer main")["sha"],
    "Current producer main SHA",
  );
  assert.match(main, /^(?!0{40}$)[0-9a-f]{40}$/u);
  evidence.git(c.harness, "actual-producer-main-ancestry", [
    "merge-base",
    "--is-ancestor",
    main,
    c.harnessRevision,
  ]);
  evidence.record("current-producer-source", {
    revision: c.harnessRevision,
    tree: evidence.git(c.harness, "current-producer-tree", ["rev-parse", "HEAD^{tree}"]),
    protectedMain: main,
    scope:
      "Current actual clean checkout and accepted main ancestry, independent from the original successful provider run.",
  });
}
