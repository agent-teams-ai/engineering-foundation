import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstatSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { configuration as adoptionConfiguration } from "./configuration.ts";
import { configuration as recoveryConfiguration } from "../ef70-committed-recovery/configuration.ts";
import { admitZipMetadata, inspectOfficialZip } from "./artifact-zip.ts";
import { assertSuccessorEnrollment } from "./authority.ts";
import {
  admitOriginalH1Preflight,
  assertH1Caller,
  originalH1PreflightSteps,
} from "./h1-admission.ts";
import { assertSnapshotCaller } from "./host-admission.ts";
import { sha256 } from "./files.ts";
import type { AcceptedH1Selection } from "../ef70-managed-campaign/followup-selection.ts";
import { renderFollowupCaller, admitRecoveryWitness } from "./freeze-followup-caller.ts";
import { readPreparedSuccessorInputs } from "../ef70-managed-campaign/successor-selection.ts";
import { parse } from "yaml";
import { preflightSteps } from "./admission.ts";
import {
  recoveryPreflightSteps,
  assertCaller,
} from "../ef70-committed-recovery/artifact-admission.ts";
import { row } from "../ef70-managed-campaign/campaign-io.ts";
import { followupObservationHeaders } from "./evidence.ts";

// These bounded synthetic observations test admission. They are never accepted run evidence.
const prefix = "ef70-evidence-12-1/";
const zipEntry = (name: string, changes = {}) => ({
  name,
  bytes: 2,
  compressed: 4,
  flags: 0,
  method: 8,
  mode: 0o100000,
  ...changes,
});
test("both successor entrypoints refuse null H1 before creating any execution namespace", () => {
  for (const configure of [adoptionConfiguration, recoveryConfiguration]) {
    assert.throws(configure, /EF70_FOLLOWUP_H1_PENDING/u);
  }
});
test("ZIP directory admits only unique literal files in the exact original namespace", () => {
  assert.equal(admitZipMetadata([zipEntry(prefix + "bootstrap/a.json")], prefix).length, 1);
  for (const name of [
    "../foreign",
    prefix + "../a",
    prefix + "a//b",
    prefix + "a/./b",
    prefix + "a*",
    prefix + "a?",
    prefix + "a[0]",
    prefix + "a\\b",
    prefix + "a\r",
    "ef70-evidence-13-1/a",
  ]) {
    assert.throws(() => admitZipMetadata([zipEntry(name)], prefix));
  }
  for (const names of [
    [prefix + "A", prefix + "a"],
    [prefix + "a", prefix + "a"],
    [prefix + "a", prefix + "a/b"],
  ]) {
    assert.throws(() =>
      admitZipMetadata(
        names.map((name) => zipEntry(name)),
        prefix,
      ),
    );
  }
});
test("ZIP metadata refuses aliases, special files, encryption and oversized expansion", () => {
  for (const change of [
    { mode: 0o120000 },
    { mode: 0o060000 },
    { flags: 1 },
    { method: 99 },
    { bytes: -1 },
    { bytes: 32 * 1024 * 1024 + 1 },
  ]) {
    assert.throws(() => admitZipMetadata([zipEntry(prefix + "a", change)], prefix));
  }
  assert.throws(() =>
    admitZipMetadata(
      Array.from({ length: 57 }, (_, index) =>
        zipEntry(prefix + index, { bytes: 32 * 1024 * 1024 }),
      ),
      prefix,
    ),
  );
});
test("actual native ZIP intake checks original SHA/CRC and reads selected bytes without extraction", (t) => {
  const directory = realpathSync(mkdtempSync(join(tmpdir(), "ef70-test-zip-")));
  t.after(() => rmSync(directory, { recursive: true, force: true }));
  const path = join(directory, "selected.zip");
  execFileSync("/usr/bin/python3", [
    "-I",
    "-c",
    "import sys,zipfile\nwith zipfile.ZipFile(sys.argv[1],'w',zipfile.ZIP_DEFLATED) as z:z.writestr(sys.argv[2],b'original fixture bytes\\n')",
    path,
    prefix + "a.json",
  ]);
  const io = {
    command: (_label: string, executable: string, args: readonly string[], cwd: string) =>
      execFileSync(executable, args, {
        cwd,
        timeout: 120_000,
        maxBuffer: 32 * 1024 * 1024,
        stdio: ["ignore", "pipe", "pipe"],
      }),
    record: (_name: string, _value: unknown) => "synthetic-test-observation",
  };
  const selected = {
    directory,
    digest: "sha256:" + sha256(readFileSync(path)),
    prefix,
    cwd: directory,
  };
  const zip = inspectOfficialZip(io, selected);
  assert.equal(zip.read(prefix + "a.json").toString("utf8"), "original fixture bytes\n");
  assert.throws(() => zip.read(prefix + "missing.json"));
  zip.assertUnchanged();
  assert.deepEqual(readdirSync(directory), ["selected.zip"]);
  assert.throws(() => inspectOfficialZip(io, { ...selected, digest: "sha256:" + "a".repeat(64) }));
});

const h1: AcceptedH1Selection = {
  runId: "12",
  attempt: 1,
  hostRevision: "a".repeat(40),
  harnessRevision: "b".repeat(40),
  harnessTree: "c".repeat(40),
  preflightRunId: "34",
  artifactId: "56",
  artifactDigest: "sha256:" + "d".repeat(64),
  completionDigest: "sha256:" + "e".repeat(64),
};
const independentH1Steps = [
  "Install the ordinary producer profile",
  "Build current producer source with its admitted compiler",
  "Run explicit Stack cleanup and require unchanged source",
  "Validate retained successor inputs without running a campaign",
  "Provision the unchanged frozen managed test tools",
  "Check the complete actual committed delta",
  "Run the unchanged required fast route",
  "Qualify workflow security",
];
test("H1 predecessor must retain all actual original source gates and exact official step observations", () => {
  assert.deepEqual([...originalH1PreflightSteps], independentH1Steps);
  const repository = { id: 1316243988, full_name: "agent-teams-ai/engineering-foundation" };
  const run = {
    id: 34,
    run_attempt: 1,
    status: "completed",
    conclusion: "success",
    event: "push",
    head_sha: h1.harnessRevision,
    head_branch: "prep/ef70-controller-0101",
    path: ".github/workflows/ef70-managed-campaign.yml",
    repository,
    head_repository: repository,
    workflow_id: 78,
    html_url: "https://github.com/agent-teams-ai/engineering-foundation/actions/runs/34",
  };
  const steps = independentH1Steps.map((name) => ({
    name,
    status: "completed",
    conclusion: "success",
  }));
  const response = {
    total_count: 1,
    jobs: [
      {
        id: 90,
        name: "ef70-harness-preflight",
        status: "completed",
        conclusion: "success",
        head_sha: h1.harnessRevision,
        steps,
      },
    ],
  };
  const recorded = {
    runId: h1.preflightRunId,
    attempt: 1,
    head: h1.harnessRevision,
    jobId: 90,
    workflow: run.path,
    workflowId: 78,
    runUrl: run.html_url,
    actualRequiredSteps: steps,
  };
  admitOriginalH1Preflight(run, response, h1, recorded);
  assert.throws(() => admitOriginalH1Preflight({ ...run, run_attempt: 2 }, response, h1, recorded));
  assert.throws(() => admitOriginalH1Preflight(run, { ...response, total_count: 2 }, h1, recorded));
  assert.throws(() => admitOriginalH1Preflight(run, response, h1, { ...recorded, jobId: 91 }));
  const skipped = structuredClone(response);
  skipped.jobs[0]!.steps[0]!.conclusion = "skipped";
  assert.throws(() => admitOriginalH1Preflight(run, skipped, h1, recorded));
});
test("original H1 caller and new H2 caller keep independent immutable inputs and minimal permissions", () => {
  const authority = "f".repeat(40);
  const h1Caller = {
    permissions: { contents: "read" },
    on: {
      push: {
        branches: ["docs/coordinated-module-foundation-20261126"],
        paths: [".github/workflows/ef70-published-campaign-qualification.yml"],
      },
    },
    jobs: {
      campaign: {
        uses:
          "agent-teams-ai/engineering-foundation/.github/workflows/ef70-managed-campaign.yml@" +
          h1.harnessRevision,
        with: {
          harness_revision: h1.harnessRevision,
          preflight_run_id: h1.preflightRunId,
          authority_revision: authority,
        },
      },
    },
  };
  assertH1Caller(h1Caller, h1, authority);
  assert.throws(() =>
    assertH1Caller(h1Caller, { ...h1, harnessRevision: "1".repeat(40) }, authority),
  );
  const fields = {
    harness_revision: "1".repeat(40),
    preflight_run_id: "123",
    authority_revision: authority,
    target_cohort: "docs-2026-12-01-stable38",
    h1_run_id: "12",
    h1_artifact_id: "56",
    h1_artifact_digest: h1.artifactDigest,
  };
  const caller = {
    permissions: { contents: "read", actions: "read" },
    on: {
      push: {
        branches: ["docs/coordinated-module-foundation-20261126"],
        paths: [".github/workflows/ef70-published-campaign-qualification.yml"],
      },
    },
    jobs: {
      adoption: {
        uses:
          "agent-teams-ai/engineering-foundation/.github/workflows/ef70-canonical-adoption.yml@" +
          fields.harness_revision,
        with: fields,
      },
    },
  };
  assertSnapshotCaller(caller, fields.harness_revision, fields);
  assert.throws(() =>
    assertSnapshotCaller(
      { ...caller, permissions: { contents: "write", actions: "read" } },
      fields.harness_revision,
      fields,
    ),
  );
  assert.throws(() =>
    assertSnapshotCaller(caller, fields.harness_revision, { ...fields, h1_run_id: "99" }),
  );
});
test("a qualified registry record alone does not replace current protected generation3 enrollment", () => {
  const target = "docs-2026-12-01-stable38",
    workflow = "f".repeat(40);
  const entry = {
    repository: "agent-teams-ai/extension-foundation",
    repository_id: 1333298097,
    protocol_required: true,
    admission_status: "admitted",
    cohort_binding_status: "rollout_pending",
    desired_cohort_id: target,
    desired_cohort_generation: 3,
    exact_package_version: "0.7.1",
    exact_foundation_version: "4.2.1",
    reusable_workflow_revision: workflow,
    profile_path: "architecture/foundation/docs-protocol.yaml",
    caller_workflow_path: ".github/workflows/docs-protocol.yml",
    fixed_gate_command: "pnpm docs:protocol:check",
    required_check_context: "docs-protocol / docs-protocol-check",
    exact_cohort_v2_packages: {
      repository_mutation: "0.5.2",
      document_authoring: "0.3.9",
      docs_protocol: "0.7.1",
      docs_protocol_agent_teams: "0.10.1",
      engineering_foundation: "4.2.1",
    },
    v3_qualification_coordinates: {
      profile_schema_version: 4,
      cohort_schema_version: 3,
      managed_state_schema_version: 3,
      receipt_schema_version: 1,
      execution_envelope_schema_version: 1,
      evidence_class: "cohort-v3-supporting-canary",
    },
  };
  const policy = { schema_version: 3, repositories: [entry] };
  assert.deepEqual(assertSuccessorEnrollment(policy, target, workflow), entry);
  for (const change of [
    { desired_cohort_generation: 2 },
    { desired_cohort_id: "docs-2026-10-03-stable31" },
    { exact_package_version: "0.6.2" },
    { cohort_binding_status: "bootstrap_pending" },
  ]) {
    assert.throws(() =>
      assertSuccessorEnrollment(
        { ...policy, repositories: [{ ...entry, ...change }] },
        target,
        workflow,
      ),
    );
  }
});

test("candidate caller templates remain closed until H1 and distinguish finite H2 from current F recovery", () => {
  const selection = {
    harnessRevision: "1".repeat(40),
    preflightRunId: "123",
    authorityRevision: "f".repeat(40),
  };
  assert.throws(() => renderFollowupCaller(selection), /EF70_FOLLOWUP_H1_PENDING/u);
  const frozen = {
    inputs: readPreparedSuccessorInputs(),
    acceptedH1: h1,
    target: {
      authorityRevision: "f".repeat(40),
      cohortId: "docs-2026-12-01-stable38",
      candidateDigest: "sha256:" + "2".repeat(64),
      recordDigest: "sha256:" + "3".repeat(64),
      qualificationEventDigest: "sha256:" + "4".repeat(64),
      closureDigest: "sha256:" + "5".repeat(64),
      selectedLockDigest: "sha256:" + "6".repeat(64),
      installedPackageCount: 1,
    },
  };
  const adoption = row(parse(renderFollowupCaller(selection, frozen)), "Synthetic caller");
  const fields = row(row(row(adoption["jobs"], "Jobs")["successor"], "Job")["with"], "Inputs");
  assertSnapshotCaller(adoption, selection.harnessRevision, fields);
  const recovery = {
    harnessRevision: "2".repeat(40),
    runId: "456",
    attempt: "1",
    artifactId: "789",
    artifactDigest: "sha256:" + "7".repeat(64),
    preparationDigest: "sha256:" + "8".repeat(64),
  };
  assert.throws(() => admitRecoveryWitness({ ...recovery, attempt: "2" }));
  assert.throws(() => admitRecoveryWitness({ ...recovery, inferredReceipt: true }));
  const current = row(
    parse(renderFollowupCaller({ ...selection, recovery }, frozen)),
    "Synthetic final caller",
  );
  const currentFields = row(
    row(row(current["jobs"], "Jobs")["successor"], "Job")["with"],
    "Inputs",
  );
  assertCaller(current, selection.harnessRevision, currentFields, true);
  assert.equal(currentFields["adoption_harness_revision"], recovery.harnessRevision);
});

const readWorkflow = (name: string) =>
  row(
    parse(
      readFileSync(new URL(`../../.github/workflows/ef70-${name}.yml`, import.meta.url), "utf8"),
    ),
    "Actual workflow",
  );

test("one shared producer workflow retains all nine gates while both consumers use safe original ZIP intake", () => {
  const adoption = readWorkflow("canonical-adoption"),
    recovery = readWorkflow("committed-recovery");
  assert.deepEqual(Object.keys(row(adoption["on"], "Adoption events")), ["workflow_call"]);
  assert.deepEqual(Object.keys(row(adoption["jobs"], "Adoption jobs")), ["actual-adoption"]);
  const events = row(recovery["on"], "Shared producer events");
  assert.deepEqual(Object.keys(events).toSorted(), ["push", "workflow_call"]);
  assert.deepEqual(row(events["push"], "Shared producer push")["branches"], [
    "prep/ef70-followup-0101",
  ]);
  const preflight = row(
    row(recovery["jobs"], "Shared jobs")["producer-preflight"],
    "Shared preflight",
  );
  assert.equal(preflight["name"], "ef70-followup-preflight");
  assert.match(
    String(preflight["if"]),
    /github\.repository == 'agent-teams-ai\/engineering-foundation'/u,
  );
  assert.deepEqual(preflightSteps, recoveryPreflightSteps);
  assert.equal(preflightSteps.length, 9);
  const steps = preflight["steps"] as Record<string, unknown>[];
  for (const gate of preflightSteps) {
    assert.equal(steps.filter((step) => step["name"] === gate).length, 1, gate);
  }
  const cleanup = String(
    steps.find(
      (step) => step["name"] === "Run explicit Stack cleanup and require unchanged source",
    )!["run"],
  );
  const cleanupPaths = [...cleanup.matchAll(/^\s+((?:tools|tests)\/[^\s]+\.ts) \\$/gmu)].map(
    (match) => match[1]!,
  );
  assert(cleanupPaths.length > 0 && new Set(cleanupPaths).size === cleanupPaths.length);
  for (const path of cleanupPaths) {
    assert(
      lstatSync(new URL("../../" + path, import.meta.url)).isFile(),
      "Actual cleanup input: " + path,
    );
  }
  assert.match(
    String(
      steps.find((step) => step["name"] === "Check the complete actual committed delta")!["run"],
    ),
    /bun tools\/dev\.mts check:changed/u,
  );
  assert.match(
    String(steps.find((step) => step["name"] === "Run the unchanged required fast route")!["run"]),
    /bun tools\/dev\.mts check:fast/u,
  );
  for (const [workflow, consumer] of [
    [adoption, "actual-adoption"],
    [recovery, "actual-recovery"],
  ] as const) {
    const actual = row(row(workflow["jobs"], "Workflow jobs")[consumer], "Actual consumer");
    assert.deepEqual(actual["permissions"], { contents: "read", actions: "read" });
    const actualSteps = actual["steps"] as Record<string, unknown>[];
    const guard = actualSteps.findIndex(
      (step) => step["name"] === "Admit frozen accepted H1 before followup effects",
    );
    const download = actualSteps.findIndex(
      (step) =>
        step["uses"] === "actions/download-artifact@3e5f45b2cfb9172054b4087a40e8e0b5a5461e7c",
    );
    const install = actualSteps.findIndex(
      (step) => step["name"] === "Install the exact producer harness dependencies",
    );
    assert(guard >= 0 && guard < download && download < install);
    const inputs = row(actualSteps[download]!["with"], "Official raw ZIP inputs");
    assert.equal(inputs["repository"], "agent-teams-ai/extension-foundation");
    assert.equal(inputs["skip-decompress"], true);
    assert.equal(inputs["digest-mismatch"], "error");
    if (consumer === "actual-adoption") {
      const checkouts = actualSteps
        .filter(
          (step) => step["uses"] === "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
        )
        .map((step) => row(step["with"], "Checkout"));
      assert.equal(
        checkouts.find((checkout) => checkout["path"] === "consumer")!["ref"],
        "8c16e5dbf24d8a09d9f33fe7c3ee8f38bf74599c",
      );
      assert.equal(
        checkouts.find((checkout) => checkout["path"] === "host")!["ref"],
        "${{ github.sha }}",
      );
    }
  }
});

test("Actions read token is retained only for the exact same-repository original evidence endpoints", () => {
  const env = {
    GITHUB_REPOSITORY: "agent-teams-ai/extension-foundation",
    EF70_GITHUB_READ_TOKEN: "synthetic-observer-only",
  };
  const original = new URL(
    "https://api.github.com/repos/agent-teams-ai/extension-foundation/actions/runs/12/attempts/1/jobs?per_page=100",
  );
  assert.equal(
    followupObservationHeaders(original, {}, env)["Authorization"],
    "Bearer synthetic-observer-only",
  );
  for (const url of [
    "https://registry.npmjs.org/anything",
    "https://api.github.com/repos/agent-teams-ai/engineering-foundation/actions/runs/12/attempts/1",
    "https://api.github.com/repos/agent-teams-ai/extension-foundation/actions/secrets",
    "https://api.github.com/repos/agent-teams-ai/extension-foundation/actions/runs/12/rerun",
  ]) {
    assert.equal(followupObservationHeaders(new URL(url), {}, env)["Authorization"], undefined);
  }
  assert.throws(() =>
    followupObservationHeaders(original, {}, { ...env, EF70_GITHUB_READ_TOKEN: "bad\nvalue" }),
  );
  const checks = new URL(
    "https://api.github.com/repos/agent-teams-ai/engineering-foundation/commits/" +
      "a".repeat(40) +
      "/check-runs?filter=all&per_page=100",
  );
  assert.equal(
    followupObservationHeaders(checks, { Authorization: "Bearer synthetic-base" }, env)[
      "Authorization"
    ],
    undefined,
  );
});
