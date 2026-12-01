import assert from "node:assert/strict";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { row, type Row } from "../ef70-managed-campaign/campaign-io.ts";
import { gitSha, sourceCohort } from "./configuration.ts";
import {
  successorPolicy,
  successorTargetPnpm,
} from "../ef70-managed-campaign/successor-selection.ts";
import { AdoptionEvidence, assertCurrentAuthority, invoke } from "./evidence.ts";
import { bytes, json, list, selected, text } from "./files.ts";
import type { SourceAdmission } from "./admission.ts";

export const repairedReceiptBlob = "15090b6ce1ca77f3591f3337137d564b4c82dc87";
export const repairedReceiptPath = "scripts/verify-docs-cohort-v2-receipt.mjs";
export const controllerInputNames = [
  "controller-package.json",
  "controller-package-lock.json",
  "controller-archive-integrity.json",
  "installed-repository-mutation-inventory.json",
  "installed-document-authoring-inventory.json",
  "installed-docs-protocol-inventory.json",
  "installed-docs-protocol-agent-teams-inventory.json",
  "controller-signature-audit.json",
  "preparation.json",
] as const;
export interface QualifiedTarget {
  readonly record: Row;
  readonly projection: Row;
  readonly binding: Row;
  readonly coordinates: readonly Row[];
  readonly candidatePath: string;
  readonly workflowRevision: string;
}
export function assertRepairedWorkflow(
  binding: Row,
  observed: {
    readonly workflowBlob: string;
    readonly atWorkflow: string;
    readonly atAuthority: string;
  },
): string {
  assert.equal(binding["repository"], "agent-teams-ai/.github");
  assert.equal(binding["repository_id"], 1316243981);
  assert.equal(binding["path"], ".github/workflows/docs-protocol-check.yml");
  const revision = gitSha(binding["revision"], "Cohort implementation revision");
  assert.equal(binding["blob_sha"], observed.workflowBlob);
  assert.equal(
    observed.atWorkflow,
    repairedReceiptBlob,
    "Cohort implementation lacks exact reviewed receipt repair",
  );
  assert.equal(
    observed.atAuthority,
    repairedReceiptBlob,
    "Current authority lacks exact reviewed receipt repair",
  );
  return revision;
}
export function freezeControllerInputs(evidence: AdoptionEvidence): void {
  const entries: Row[] = [];
  for (const [index, name] of controllerInputNames.entries()) {
    const path = "tools/ef70-managed-campaign/successor-controller-0.10.1/" + name;
    const expected = evidence.git(evidence.config.harness, "retained-input-base-" + index, [
      "rev-parse",
      evidence.config.followup.acceptedH1.harnessRevision + ":" + path,
    ]);
    const actual = evidence.git(evidence.config.harness, "retained-input-current-" + index, [
      "rev-parse",
      "HEAD:" + path,
    ]);
    assert.equal(actual, expected, "Authenticated controller input changed");
    entries.push({
      relativePath: path,
      blob: actual,
      ...selected(join(evidence.config.harness, path)),
    });
  }
  evidence.record("immutable-controller-inputs", entries);
}
function exactSuccessorCoordinates(evidence: AdoptionEvidence, record: Row): void {
  const { target, inputs } = evidence.config.followup;
  assert.equal(record["cohort_id"], target.cohortId);
  assert.equal(record["record_digest"], target.recordDigest);
  assert.equal(record["candidate_digest"], target.candidateDigest);
  assert.equal(
    row(record["runtime_closure"], "Authenticated closure")["digest"],
    target.closureDigest,
  );
  assert.deepEqual(record["policy_identity"], successorPolicy);
  const packages = list(record["packages"], "Published tuple").map((value) =>
    row(value, "Coordinate"),
  );
  assert.equal(packages.length, 5);
  assert.deepEqual(
    Object.fromEntries(packages.map((coordinate) => [coordinate["name"], coordinate["version"]])),
    inputs.frame["expectedPackages"],
  );
  assert.equal(record["cohort_generation"], 3);
  assert.equal(record["channel"], "stable");
  assert.deepEqual(record["canary_repositories"], [
    { repository_id: 1333298097, repository: "agent-teams-ai/extension-foundation" },
  ]);
  assert.deepEqual(record["upgrade_from"], [sourceCohort]);
  assert.deepEqual(record["rollback_to"], [sourceCohort]);
}
function uniqueRecord(registry: Row, cohort: string): Row {
  const matches = list(registry["cohorts"], "Qualified records")
    .map((value) => row(value, "record"))
    .filter((record) => record["cohort_id"] === cohort);
  assert.equal(matches.length, 1);
  return matches[0]!;
}
function withoutLifecycle(projection: Row): Row {
  return Object.fromEntries(
    Object.entries(projection).filter(
      ([key]) => key !== "lifecycleState" && key !== "canaryRepositoryIds",
    ),
  );
}
function selectQualifiedRecord(
  evidence: AdoptionEvidence,
  owner: Row,
  registry: Row,
): QualifiedTarget {
  const c = evidence.config;
  const record = uniqueRecord(registry, c.targetCohort);
  exactSuccessorCoordinates(evidence, record);
  const candidatePath = join(
    c.central,
    "governance/evidence/docs-cohorts",
    c.targetCohort,
    "candidate-input.json",
  );
  const candidate = json(candidatePath);
  assert.equal(candidate["qualified"], false, "Raw candidate is not a qualification result");
  assert.equal(record["candidate_digest"], selected(candidatePath).sha256);
  const proposed = row(candidate["proposedRecord"], "Actual candidate proposal");
  for (const [key, value] of Object.entries(proposed)) {
    assert.deepEqual(record[key], value, "Registered immutable candidate field differs: " + key);
  }
  const projection = row(
    invoke(owner, "qualifiedCohortProjection", [registry, c.targetCohort]),
    "Qualified projection",
  );
  assert.equal(projection["schemaVersion"], 3);
  assert.equal(projection["recordDigest"], c.followup.target.recordDigest);
  assert.equal(projection["qualificationEventDigest"], c.followup.target.qualificationEventDigest);
  const runtime = row(projection["runtime"], "Qualified runtime");
  assert.deepEqual(runtime["policy"], successorPolicy);
  assert.equal(
    row(runtime["runtimeClosure"], "Qualified closure")["digest"],
    c.followup.target.closureDigest,
  );
  assert.equal(
    row(runtime["qualificationRuntime"], "Qualified manager")["pnpmVersion"],
    successorTargetPnpm,
  );
  assert(
    ["QUALIFIED", "CANARY", "RECOMMENDED"].includes(
      text(projection["lifecycleState"], "Lifecycle"),
    ),
  );
  assert.deepEqual(projection["canaryRepositoryIds"], ["1333298097"]);
  assert.equal(
    invoke(owner, "isDocsCohortSelectableForRepository", [
      record,
      projection["lifecycleState"],
      1333298097,
    ]),
    true,
  );
  const workflow = row(record["reusable_workflow"], "Actual immutable workflow");
  const revision = gitSha(workflow["revision"], "Workflow revision");
  const workflowRevision = assertRepairedWorkflow(workflow, {
    workflowBlob: evidence.git(c.central, "selected-workflow-blob", [
      "rev-parse",
      revision + ":.github/workflows/docs-protocol-check.yml",
    ]),
    atWorkflow: evidence.git(c.central, "selected-receipt-repair", [
      "rev-parse",
      revision + ":" + repairedReceiptPath,
    ]),
    atAuthority: evidence.git(c.central, "authority-receipt-repair", [
      "rev-parse",
      c.authorityRevision + ":" + repairedReceiptPath,
    ]),
  });
  evidence.git(c.central, "selected-implementation-ancestry", [
    "merge-base",
    "--is-ancestor",
    workflowRevision,
    c.authorityRevision,
  ]);
  evidence.retain("candidate-input.json", bytes(candidatePath));
  evidence.record("qualified-projection", projection);
  evidence.record("selected-repaired-implementation", {
    workflow,
    workflowRevision,
    repairedReceiptBlob,
    authorityRevision: c.authorityRevision,
    scope: "Exact reviewed runtime repair; not a substituted old cohort or caller.",
  });
  return {
    record,
    projection,
    binding: withoutLifecycle(projection),
    candidatePath,
    workflowRevision,
    coordinates: list(record["packages"], "Actual package census").map((value) =>
      row(value, "coordinate"),
    ),
  };
}
export async function admitAuthority(
  evidence: AdoptionEvidence,
  source: SourceAdmission,
): Promise<QualifiedTarget> {
  await assertCurrentAuthority(evidence, "authority-before-admission");
  const c = evidence.config;
  assert.equal(
    evidence.git(c.central, "authority-current-clean", [
      "status",
      "--porcelain=v1",
      "--untracked-files=all",
    ]),
    "",
  );
  const registryPath = join(c.central, "governance/docs-qualified-cohorts.json");
  const registry = json(registryPath),
    registrySelection = selected(registryPath);
  const owner = row(
    await import(pathToFileURL(join(c.central, "scripts/docs-cohort-policy.mjs")).href),
    "Actual Central owner",
  );
  invoke(owner, "validateDocsQualifiedCohorts", [
    registry,
    json(join(c.central, "governance/docs-qualified-cohorts.schema.json")),
  ]);
  const origin = row(
    invoke(owner, "qualifiedCohortProjection", [registry, sourceCohort]),
    "Actual original binding",
  );
  assert.deepEqual(
    withoutLifecycle(origin),
    source.profile["cohort"],
    "Source profile must retain actual immutable stable31 binding",
  );
  const selectedTarget = selectQualifiedRecord(evidence, owner, registry);
  await assertEnrollment(evidence, selectedTarget);
  assert.deepEqual(selected(registryPath), registrySelection);
  evidence.record("registry-selection", registrySelection);
  await assertCurrentAuthority(evidence, "authority-after-admission");
  return selectedTarget;
}

export function assertSuccessorEnrollment(
  policy: Row,
  targetCohort: string,
  workflowRevision: string,
): Row {
  assert.equal(policy["schema_version"], 3);
  const matches = list(policy["repositories"], "Protected repository policy")
    .map((value) => row(value, "Repository enrollment"))
    .filter((entry) => entry["repository_id"] === 1333298097);
  assert.equal(matches.length, 1);
  const enrollment = matches[0]!;
  for (const [key, value] of Object.entries({
    repository: "agent-teams-ai/extension-foundation",
    protocol_required: true,
    admission_status: "admitted",
    desired_cohort_id: targetCohort,
    desired_cohort_generation: 3,
    exact_package_version: "0.7.1",
    exact_foundation_version: "4.2.1",
    reusable_workflow_revision: workflowRevision,
    profile_path: "architecture/foundation/docs-protocol.yaml",
    caller_workflow_path: ".github/workflows/docs-protocol.yml",
    fixed_gate_command: "pnpm docs:protocol:check",
    required_check_context: "docs-protocol / docs-protocol-check",
  })) {
    assert.equal(enrollment[key], value, "Protected successor enrollment: " + key);
  }
  assert(
    ["rollout_pending", "bound"].includes(
      text(enrollment["cohort_binding_status"], "Enrollment status"),
    ),
  );
  assert.deepEqual(enrollment["exact_cohort_v2_packages"], {
    repository_mutation: "0.5.2",
    document_authoring: "0.3.9",
    docs_protocol: "0.7.1",
    docs_protocol_agent_teams: "0.10.1",
    engineering_foundation: "4.2.1",
  });
  assert.deepEqual(enrollment["v3_qualification_coordinates"], {
    profile_schema_version: 4,
    cohort_schema_version: 3,
    managed_state_schema_version: 3,
    receipt_schema_version: 1,
    execution_envelope_schema_version: 1,
    evidence_class: "cohort-v3-supporting-canary",
  });
  return enrollment;
}

async function assertEnrollment(
  evidence: AdoptionEvidence,
  target: QualifiedTarget,
): Promise<void> {
  const c = evidence.config;
  const path = join(c.central, "governance/docs-protocol-policy-v2.json");
  const policy = json(path),
    before = selected(path);
  const owner = row(
    await import(pathToFileURL(join(c.central, "scripts/governance-policy.mjs")).href),
    "Protected policy owner",
  );
  invoke(owner, "validateDocsProtocolPolicy", [
    policy,
    json(join(c.central, "governance/docs-protocol-policy-v2.schema.json")),
  ]);
  const enrollment = assertSuccessorEnrollment(policy, c.targetCohort, target.workflowRevision);
  assert.deepEqual(selected(path), before);
  evidence.record("protected-successor-enrollment", {
    authorityRevision: c.authorityRevision,
    image: before,
    enrollment,
    scope:
      "Current desired generation3 admission; observed rollout, trusted receipt and CANARY are not inferred.",
  });
}
