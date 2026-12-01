import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { row, type Row } from "../ef70-managed-campaign/campaign-io.ts";
import { validateActualH1Evidence } from "../ef70-managed-campaign/followup-h1-evidence.ts";
import type { AcceptedH1Selection } from "../ef70-managed-campaign/followup-selection.ts";
import {
  successorControllerFixtures,
  successorPreflightBranch,
} from "../ef70-managed-campaign/successor-selection.ts";
import { AdoptionEvidence, invoke } from "./evidence.ts";
import { list, text } from "./files.ts";
import { inspectOfficialZip, archiveCommandEnvironment } from "./artifact-zip.ts";
import { readFileSync } from "node:fs";

export const originalH1PreflightSteps = [
  "Install the ordinary producer profile",
  "Build current producer source with its admitted compiler",
  "Run explicit Stack cleanup and require unchanged source",
  "Validate retained successor inputs without running a campaign",
  "Provision the unchanged frozen managed test tools",
  "Check the complete actual committed delta",
  "Run the unchanged required fast route",
  "Qualify workflow security",
] as const;

export function admitOriginalH1Preflight(
  run: Row,
  response: Row,
  selected: AcceptedH1Selection,
  recorded: Row,
): void {
  for (const [key, expected] of Object.entries({
    id: Number(selected.preflightRunId),
    run_attempt: 1,
    status: "completed",
    conclusion: "success",
    event: "push",
    head_sha: selected.harnessRevision,
    head_branch: successorPreflightBranch,
    path: ".github/workflows/ef70-managed-campaign.yml",
  })) {
    assert.equal(run[key], expected, "Original H1 producer run: " + key);
  }
  for (const key of ["repository", "head_repository"]) {
    const repo = row(run[key], key);
    assert.equal(repo["id"], 1316243988);
    assert.equal(repo["full_name"], "agent-teams-ai/engineering-foundation");
  }
  const jobs = list(response["jobs"], "Complete original preflight jobs").map((value) =>
    row(value, "Job"),
  );
  assert.equal(response["total_count"], jobs.length);
  assert(jobs.length > 0 && jobs.length <= 4);
  const matching = jobs.filter((job) => job["name"] === "ef70-harness-preflight");
  assert.equal(matching.length, 1);
  const job = matching[0]!;
  assert.equal(job["status"], "completed");
  assert.equal(job["conclusion"], "success");
  assert.equal(job["head_sha"], selected.harnessRevision);
  const steps = list(job["steps"], "Original steps").map((value) => row(value, "Step"));
  for (const name of originalH1PreflightSteps) {
    const actual = steps.filter((step) => step["name"] === name);
    assert.equal(actual.length, 1);
    assert.equal(actual[0]!["status"], "completed");
    assert.equal(actual[0]!["conclusion"], "success");
  }
  for (const [key, expected] of Object.entries({
    runId: selected.preflightRunId,
    attempt: 1,
    head: selected.harnessRevision,
    jobId: job["id"],
    workflow: run["path"],
    workflowId: run["workflow_id"],
    runUrl: run["html_url"],
  })) {
    assert.equal(recorded[key], expected, "Actual retained preflight binding: " + key);
  }
  assert.deepEqual(recorded["actualRequiredSteps"], steps);
}

export function assertH1Caller(
  value: unknown,
  selection: AcceptedH1Selection,
  authority: string,
): void {
  const caller = row(value, "Original H1 caller"),
    events = row(caller["on"], "Caller events");
  assert.deepEqual(Object.keys(events), ["push"]);
  assert.deepEqual(caller["permissions"], { contents: "read" });
  assert.deepEqual(events["push"], {
    branches: ["docs/coordinated-module-foundation-20261126"],
    paths: [".github/workflows/ef70-published-campaign-qualification.yml"],
  });
  const jobs = Object.values(row(caller["jobs"], "Caller jobs"));
  assert.equal(jobs.length, 1);
  const job = row(jobs[0], "H1 caller job");
  assert.equal(job["secrets"], undefined);
  assert.equal(
    job["uses"],
    "agent-teams-ai/engineering-foundation/.github/workflows/ef70-managed-campaign.yml@" +
      selection.harnessRevision,
  );
  assert.deepEqual(row(job["with"], "H1 inputs"), {
    harness_revision: selection.harnessRevision,
    preflight_run_id: selection.preflightRunId,
    authority_revision: authority,
  });
}

export async function admitAcceptedH1(
  evidence: AdoptionEvidence,
  downloadRoot: string,
): Promise<Row> {
  const c = evidence.config,
    { acceptedH1: selected, inputs, target } = c.followup;
  const prefix = `ef70-evidence-${selected.runId}-1/`;
  const archive = inspectOfficialZip(
    {
      command: (label, executable, args, cwd) =>
        evidence.command(label, executable, args, cwd, {
          timeoutMs: 120_000,
          environment: archiveCommandEnvironment(c.environment),
        }),
      record: (name, value) => evidence.record(name, value),
    },
    { directory: downloadRoot, digest: selected.artifactDigest, prefix, cwd: c.harness },
  );
  const observations = {
    archive,
    run: await evidence.github(
      `extension-foundation/actions/runs/${selected.runId}/attempts/1`,
      "accepted-h1-run",
    ),
    jobs: await evidence.github(
      `extension-foundation/actions/runs/${selected.runId}/attempts/1/jobs?per_page=100`,
      "accepted-h1-jobs",
    ),
    artifact: await evidence.github(
      `extension-foundation/actions/artifacts/${selected.artifactId}`,
      "accepted-h1-artifact",
    ),
  };
  const archives = list(
    JSON.parse(
      readFileSync(join(successorControllerFixtures, "controller-archive-integrity.json"), "utf8"),
    ),
    "Published archives",
  ).map((entry) => row(entry, "Archive"));
  const counts = validateActualH1Evidence(selected, observations, inputs, target, archives);
  const bootstrap = row(
    JSON.parse(Buffer.from(archive.read(prefix + "bootstrap-result.json")).toString("utf8")),
    "Original bootstrap",
  );
  const preflight = await evidence.github(
    `engineering-foundation/actions/runs/${selected.preflightRunId}/attempts/1`,
    "accepted-h1-preflight-run",
  );
  const preflightJobs = await evidence.github(
    `engineering-foundation/actions/runs/${selected.preflightRunId}/attempts/1/jobs?per_page=100`,
    "accepted-h1-preflight-jobs",
  );
  admitOriginalH1Preflight(
    preflight,
    preflightJobs,
    selected,
    row(bootstrap["producerPreflight"], "Retained original producer preflight"),
  );
  const actualTree = evidence.git(c.harness, "accepted-h1-tree", [
    "rev-parse",
    selected.harnessRevision + "^{tree}",
  ]);
  assert.equal(actualTree, selected.harnessTree);
  evidence.git(c.harness, "accepted-h1-harness-ancestor-h2", [
    "merge-base",
    "--is-ancestor",
    selected.harnessRevision,
    c.harnessRevision,
  ]);
  for (const [label, revision] of [
    ["source", text(inputs.frame["sourceRevision"], "Source snapshot")],
    ["host-checkpoint", text(inputs.frame["hostCheckpointRevision"], "Host checkpoint")],
  ] as const) {
    evidence.git(c.host, label + "-ancestor-h1-caller", [
      "merge-base",
      "--is-ancestor",
      revision,
      selected.hostRevision,
    ]);
  }
  evidence.git(c.host, "h1-caller-ancestor-h2", [
    "merge-base",
    "--is-ancestor",
    selected.hostRevision,
    c.hostRevision,
  ]);
  const caller = evidence.git(c.host, "accepted-h1-caller", [
    "show",
    selected.hostRevision + ":.github/workflows/ef70-published-campaign-qualification.yml",
  ]);
  assert(Buffer.byteLength(caller) <= 128 * 1024);
  const yaml = row(
    await import(
      pathToFileURL(createRequire(join(c.harness, "package.json")).resolve("yaml")).href
    ),
    "Installed YAML parser",
  );
  assertH1Caller(
    invoke(yaml, "parse", [caller, { uniqueKeys: true, maxAliasCount: 0 }]),
    selected,
    target.authorityRevision,
  );
  const capsule = row(
    JSON.parse(
      Buffer.from(archive.read(prefix + "evidence-capsule-manifest.json")).toString("utf8"),
    ),
    "Original complete census",
  );
  assert.equal(capsule["schemaVersion"], 1);
  assert.equal(capsule["allCapturedMetadataUnchangedDuringRead"], true);
  const actualFiles = archive.members.filter(
    (name) => name.startsWith(prefix) && !name.endsWith("/"),
  );
  assert.equal(
    capsule["fileCount"],
    actualFiles.length - 1,
    "Complete retained original file census",
  );
  archive.assertUnchanged();
  const result = {
    schemaVersion: 1,
    acceptedH1: selected,
    counts,
    actualZipBytes: archive.bytes,
    originalEvidenceRoot: text(bootstrap["evidenceRoot"], "Original evidence root"),
    scope:
      "Original complete H1 observations reauthenticated; no H2 operation or transferred P identity.",
  };
  evidence.record("accepted-h1-admitted", result);
  return result;
}
