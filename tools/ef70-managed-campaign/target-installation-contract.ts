import assert from "node:assert/strict";
import { row, type Row } from "./campaign-io.ts";
import { list, text } from "../ef70-managed-adoption/files.ts";
import { readPreparedSuccessorInputs, successorPolicy } from "./successor-selection.ts";

export const targetPreparationBranch = "prep/ef70-target-install-0101";
export const targetPreparationCaller = ".github/workflows/ef70-target-preparation-caller.yml";
export const targetPreparationWorkflow = ".github/workflows/ef70-target-installation.yml";
export const targetPreparationJob = "ef70-target-installation";
export const targetPreparationSteps = [
  "Authenticate immutable preparation inputs before installation",
  "Install the exact qualified producer profile",
  "Build the exact qualified archive inspector",
  "Install the exact accepted Central policy dependencies",
  "Provision the published current managed pnpm",
  "Observe online and fresh offline target installations",
  "Retain actual target preparation evidence",
] as const;
export interface TargetPreparationSelection {
  readonly schemaVersion: 1;
  readonly producerRevision: string;
  readonly preflightRunId: string;
  readonly authorityRevision: string;
  readonly authorityTree: string;
  readonly cohortId: string;
  readonly candidateDigest: string;
  readonly recordDigest: string;
  readonly qualificationEventDigest: string;
  readonly closureDigest: string;
  readonly selectedLockDigest: string;
}
export function preparationSha(value: unknown, label: string): string {
  const result = text(value, label);
  assert.match(result, /^(?!0{40}$)[0-9a-f]{40}$/u, label);
  return result;
}
export function preparationDigest(value: unknown, label: string): string {
  const result = text(value, label);
  assert.match(result, /^sha256:(?!0{64}$)[0-9a-f]{64}$/u, label);
  return result;
}
export function preparationId(value: unknown, label: string): string {
  const result = text(value, label);
  assert.match(result, /^[1-9][0-9]*$/u, label);
  assert(Number.isSafeInteger(Number(result)), label);
  return result;
}
export function admitTargetPreparation(value: unknown): TargetPreparationSelection {
  const input = row(value, "Explicit non-null target preparation selection");
  assert.deepEqual(Object.keys(input).toSorted(), [
    "authorityRevision",
    "authorityTree",
    "candidateDigest",
    "closureDigest",
    "cohortId",
    "preflightRunId",
    "producerRevision",
    "qualificationEventDigest",
    "recordDigest",
    "schemaVersion",
    "selectedLockDigest",
  ]);
  assert.equal(input["schemaVersion"], 1);
  const cohortId = text(input["cohortId"], "Qualified target cohort");
  assert.match(cohortId, /^docs-[0-9]{4}-[0-9]{2}-[0-9]{2}-stable[1-9][0-9]*$/u);
  return {
    schemaVersion: 1,
    producerRevision: preparationSha(input["producerRevision"], "Producer SHA"),
    preflightRunId: preparationId(input["preflightRunId"], "Original shared preflight run"),
    authorityRevision: preparationSha(input["authorityRevision"], "Actual protected Q"),
    authorityTree: preparationSha(input["authorityTree"], "Actual protected Q tree"),
    cohortId,
    candidateDigest: preparationDigest(input["candidateDigest"], "Candidate digest"),
    recordDigest: preparationDigest(input["recordDigest"], "Record digest"),
    qualificationEventDigest: preparationDigest(input["qualificationEventDigest"], "Event digest"),
    closureDigest: preparationDigest(input["closureDigest"], "Closure digest"),
    selectedLockDigest: preparationDigest(input["selectedLockDigest"], "Source-bound target lock"),
  };
}
export function renderTargetPreparationCaller(value: unknown): string {
  const selection = admitTargetPreparation(value);
  return (
    "name: EF70 source-bound target preparation\non:\n  push:\n    branches: [" +
    targetPreparationBranch +
    "]\n    paths: [" +
    targetPreparationCaller +
    "]\npermissions:\n  contents: read\n  actions: read\n  checks: read\njobs:\n  prepare-target:\n    uses: agent-teams-ai/engineering-foundation/" +
    targetPreparationWorkflow +
    "@" +
    selection.producerRevision +
    "\n    with:\n      selection_json: " +
    JSON.stringify(JSON.stringify(selection)) +
    "\n"
  );
}
export function validateTargetProjection(
  projection: Row,
  selection: TargetPreparationSelection,
): void {
  assert.equal(projection["schemaVersion"], 3);
  for (const key of [
    "cohortId",
    "candidateDigest",
    "recordDigest",
    "qualificationEventDigest",
  ] as const) {
    assert.equal(projection[key], selection[key], "Exact qualified projection: " + key);
  }
  assert(
    ["QUALIFIED", "CANARY", "RECOMMENDED"].includes(
      text(projection["lifecycleState"], "Qualified lifecycle"),
    ),
  );
  assert.deepEqual(projection["canaryRepositoryIds"], ["1333298097"]);
  const runtime = row(projection["runtime"], "Qualified runtime");
  assert.deepEqual(runtime["policy"], successorPolicy);
  assert.deepEqual(runtime["qualificationRuntime"], {
    nodeVersion: "26.12.1",
    pnpmVersion: "11.24.0",
    platform: "linux",
    architecture: "x64",
  });
  assert.equal(
    row(runtime["runtimeClosure"], "Qualified closure")["digest"],
    selection.closureDigest,
  );
}
export function assertPreparationRun(
  run: Row,
  callerRevision: string,
  runId: string,
  selection: TargetPreparationSelection,
  completed: boolean,
): void {
  preparationSha(callerRevision, "Actual immutable installer caller");
  preparationId(runId, "Original installer run");
  for (const [key, expected] of Object.entries({
    id: Number(runId),
    run_attempt: 1,
    event: "push",
    head_sha: callerRevision,
    head_branch: targetPreparationBranch,
    path: targetPreparationCaller,
    html_url: "https://github.com/agent-teams-ai/engineering-foundation/actions/runs/" + runId,
  })) {
    assert.equal(run[key], expected, "Original target preparation run: " + key);
  }
  if (completed) {
    assert.equal(run["status"], "completed");
    assert.equal(run["conclusion"], "success");
  } else {
    assert.equal(run["status"], "in_progress");
    assert.equal(run["conclusion"], null);
  }
  for (const field of ["repository", "head_repository"]) {
    const repository = row(run[field], field);
    assert.equal(repository["id"], 1316243988);
    assert.equal(repository["full_name"], "agent-teams-ai/engineering-foundation");
  }
  for (const key of ["workflow_id", "check_suite_id"]) {
    assert(typeof run[key] === "number" && Number.isSafeInteger(run[key]) && Number(run[key]) > 0);
  }
  const workflows = list(run["referenced_workflows"], "Actual reusable workflow bindings").map(
    (item) => row(item, "Reusable workflow"),
  );
  assert.equal(workflows.length, 1);
  assert.equal(workflows[0]!["sha"], selection.producerRevision);
  assert.equal(
    workflows[0]!["path"],
    "agent-teams-ai/engineering-foundation/" +
      targetPreparationWorkflow +
      "@" +
      selection.producerRevision,
  );
}
export function preparationIdentity(selection: TargetPreparationSelection): Row {
  const { frame } = readPreparedSuccessorInputs();
  return {
    selection,
    sourceRevision: frame["sourceRevision"],
    sourceTree: frame["sourceTree"],
    hostCheckpointRevision: frame["hostCheckpointRevision"],
    hostCheckpointTree: frame["hostCheckpointTree"],
    sourceTrackedFileCount: frame["sourceTrackedFileCount"],
    packageManager: "pnpm@11.24.0",
    nodeVersion: "26.12.1",
    acceptedTarget: null,
    publicControllerAcceptancePerformed: false,
    managedCampaignExecuted: false,
  };
}
