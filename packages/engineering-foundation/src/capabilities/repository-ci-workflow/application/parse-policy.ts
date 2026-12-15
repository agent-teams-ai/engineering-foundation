import { CapabilityInputError } from "../../../features/validation-reporting/api.js";
import { assertRepositoryRelativePath } from "../../../source-inventory/api.js";
import type { CiWorkflowDeclaration, CiWorkflowJob, CiWorkflowPolicy } from "./model.js";

export function invalidCiWorkflow(message: string): never {
  throw new CapabilityInputError({
    code: "CI_WORKFLOW_CONFIG_INVALID",
    message,
    phase: "ci-workflow-config",
    retryable: false,
  });
}
function record(value: unknown, keys: readonly string[], field: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    invalidCiWorkflow(`${field} must be an object.`);
  }
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) {
    invalidCiWorkflow(`${field} must be a plain data record.`);
  }
  const result: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  const descriptors = Object.getOwnPropertyDescriptors(value);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== "string" || !keys.includes(key)) {
      invalidCiWorkflow(`${field} contains an unknown field.`);
    }
    const descriptor = descriptors[key]!;
    if (!Object.hasOwn(descriptor, "value")) {
      invalidCiWorkflow(`${field}.${key} must be an own data property.`);
    }
    result[key] = descriptor.value as unknown;
  }
  return result;
}
function literal(value: unknown, field: string, empty = false): string {
  if (
    typeof value !== "string" ||
    value.length > 240 ||
    (!empty && value.length === 0) ||
    /['{}$]/u.test(value) ||
    (typeof value === "string" &&
      Array.from(value).some((character) => character.charCodeAt(0) < 32))
  ) {
    invalidCiWorkflow(`${field} must be a bounded literal without expression or quote syntax.`);
  }
  return value;
}
function id(value: unknown, field: string): string {
  const result = literal(value, field);
  if (!/^[A-Za-z_][A-Za-z0-9_-]*$/u.test(result)) {
    invalidCiWorkflow(`${field} must be an identifier.`);
  }
  return result;
}
function array(value: unknown, field: string): readonly unknown[] {
  if (
    !Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Array.prototype ||
    value.length > 500
  ) {
    invalidCiWorkflow(`${field} must be a bounded data array.`);
  }
  const descriptors = Object.getOwnPropertyDescriptors(value);
  if (Reflect.ownKeys(descriptors).length !== value.length + 1) {
    invalidCiWorkflow(`${field} must be a dense data array.`);
  }
  const result: unknown[] = [];
  for (let index = 0; index < value.length; index++) {
    const descriptor = descriptors[String(index)];
    if (descriptor === undefined || !Object.hasOwn(descriptor, "value")) {
      invalidCiWorkflow(`${field} entries must be own data properties.`);
    }
    result.push(descriptor.value as unknown);
  }
  return result;
}
function unique(values: readonly string[], field: string): void {
  if (new Set(values).size !== values.length) {
    invalidCiWorkflow(`${field} contains duplicates.`);
  }
}
function ids(value: unknown, field: string): readonly string[] {
  const result = array(value, field).map((entry) => id(entry, field));
  unique(result, field);
  return result;
}
function parseJob(value: unknown): CiWorkflowJob {
  const job = record(
    value,
    ["id", "role", "name", "deferredPrefix", "needs", "selection", "guard"],
    "job",
  );
  const role = job["role"];
  if (role !== "selective" && role !== "aggregate" && role !== "native") {
    invalidCiWorkflow("Unknown job role.");
  }
  let name: CiWorkflowJob["name"];
  if (job["name"] !== undefined) {
    if (typeof job["name"] === "string") {
      name = literal(job["name"], "job.name");
    } else {
      const input = record(job["name"], ["matrixKey", "prefix"], "job.name");
      name = {
        matrixKey: id(input["matrixKey"], "matrixKey"),
        prefix: literal(input["prefix"], "prefix", true),
      };
    }
  }
  let selection: CiWorkflowJob["selection"];
  if (job["selection"] !== undefined) {
    const input = record(
      job["selection"],
      ["job", "output", "values", "includeNonPullRequest"],
      "selection",
    );
    const values = array(input["values"], "selection.values").map((entry) =>
      literal(entry, "selection value"),
    );
    if (values.length === 0) {
      invalidCiWorkflow("selection.values must not be empty.");
    }
    unique(values, "selection.values");
    if (
      input["includeNonPullRequest"] !== undefined &&
      typeof input["includeNonPullRequest"] !== "boolean"
    ) {
      invalidCiWorkflow("includeNonPullRequest must be boolean.");
    }
    selection = {
      job: id(input["job"], "selection.job"),
      output: id(input["output"], "selection.output"),
      values,
      ...(input["includeNonPullRequest"] === undefined
        ? {}
        : { includeNonPullRequest: input["includeNonPullRequest"] }),
    };
  }
  let guard: CiWorkflowJob["guard"];
  if (job["guard"] !== undefined) {
    const input = record(job["guard"], ["results"], "guard");
    guard = { results: ids(input["results"], "guard.results") };
  }
  return {
    id: id(job["id"], "job.id"),
    role,
    needs: ids(job["needs"], "job.needs"),
    ...(name === undefined ? {} : { name }),
    ...(selection === undefined ? {} : { selection }),
    ...(guard === undefined ? {} : { guard }),
    ...(job["deferredPrefix"] === undefined
      ? {}
      : { deferredPrefix: literal(job["deferredPrefix"], "deferredPrefix") }),
  };
}
function parseReleaseBranches(value: unknown): CiWorkflowDeclaration["releaseBranches"] {
  if (value === undefined) {
    return undefined;
  }
  const branches = array(value, "releaseBranches").map((entry) => {
    const branch = record(entry, ["head", "base"], "release branch");
    return {
      head: literal(branch["head"], "release head"),
      ...(branch["base"] === undefined ? {} : { base: literal(branch["base"], "release base") }),
    };
  });
  unique(
    branches.map(({ head, base }) => JSON.stringify([head, base])),
    "release branches",
  );
  return branches;
}
function validateJobReferences(
  job: CiWorkflowJob,
  workflow: CiWorkflowDeclaration,
  allIds: readonly string[],
): void {
  for (const dependency of job.needs) {
    if (!allIds.includes(dependency)) {
      invalidCiWorkflow(`Unknown dependency ${dependency}.`);
    }
  }
  if (job.needs.includes(job.id)) {
    invalidCiWorkflow("A job cannot need itself.");
  }
  if (workflow.request && !job.needs.includes(workflow.request.job)) {
    invalidCiWorkflow(`Job ${job.id} must need request job ${workflow.request.job}.`);
  }
  if (job.selection && (!job.needs.includes(job.selection.job) || job.role !== "selective")) {
    invalidCiWorkflow("Selection must reference a direct need of a selective job.");
  }
  for (const result of job.guard?.results ?? []) {
    if (!job.needs.includes(result)) {
      invalidCiWorkflow("Guard results must reference direct needs.");
    }
  }
}
function validateJobCadence(job: CiWorkflowJob, mode: CiWorkflowDeclaration["mode"]): void {
  if (
    mode === "unconditional" &&
    (job.role === "selective" || job.selection !== undefined || job.deferredPrefix !== undefined)
  ) {
    invalidCiWorkflow("Unconditional jobs cannot declare deferral or selections.");
  }
  if (
    mode === "deferred" &&
    (job.role === "native" || job.role === "aggregate") &&
    (job.guard === undefined || job.name === undefined)
  ) {
    invalidCiWorkflow(
      "Deferred native and aggregate jobs require a canonical name and a first-step guard.",
    );
  }
  if (job.role === "aggregate" && job.name === undefined) {
    invalidCiWorkflow("Aggregate jobs require a canonical name.");
  }
}
function validateDependencyGraph(jobs: readonly CiWorkflowJob[]): void {
  const complete = new Set<string>();
  const active = new Set<string>();
  const visit = (jobId: string): void => {
    if (active.has(jobId)) {
      invalidCiWorkflow("Workflow dependency cycle.");
    }
    if (complete.has(jobId)) {
      return;
    }
    active.add(jobId);
    for (const dependency of jobs.find((job) => job.id === jobId)?.needs ?? []) {
      visit(dependency);
    }
    active.delete(jobId);
    complete.add(jobId);
  };
  for (const job of jobs) {
    visit(job.id);
  }
}
function validateWorkflowBindings(workflow: CiWorkflowDeclaration): void {
  if ((workflow.mode === "deferred") !== (workflow.request !== undefined)) {
    invalidCiWorkflow("Only deferred mode requires a request job.");
  }
  if (
    workflow.mode === "unconditional" &&
    ((workflow.feedbackJobs?.length ?? 0) > 0 || (workflow.releaseBranches?.length ?? 0) > 0)
  ) {
    invalidCiWorkflow(
      "Unconditional mode cannot declare deferred feedback jobs or release exceptions.",
    );
  }
  unique(
    workflow.jobs.map((job) => job.id),
    "workflow jobs",
  );
  unique(
    workflow.jobs.flatMap((job) => (typeof job.name === "string" ? [job.name] : [])),
    "canonical job names",
  );
  const allIds = [
    ...workflow.jobs.map((job) => job.id),
    ...(workflow.request ? [workflow.request.job] : []),
    ...(workflow.feedbackJobs ?? []),
  ];
  unique(allIds, "workflow job bindings");
  for (const job of workflow.jobs) {
    validateJobReferences(job, workflow, allIds);
    validateJobCadence(job, workflow.mode);
  }
  validateDependencyGraph(workflow.jobs);
}
function parseWorkflow(value: unknown): CiWorkflowDeclaration {
  const input = record(
    value,
    ["id", "path", "mode", "runName", "request", "feedbackJobs", "releaseBranches", "jobs"],
    "workflow",
  );
  const mode = input["mode"];
  if (mode !== "deferred" && mode !== "unconditional") {
    invalidCiWorkflow("Unknown cadence mode.");
  }
  const path = literal(input["path"], "workflow.path");
  assertRepositoryRelativePath(path, "ci-workflow-config");
  if (!/^\.github\/workflows\/[^/]+\.ya?ml$/u.test(path)) {
    invalidCiWorkflow("Workflow path must name .github/workflows/*.yml or *.yaml.");
  }
  const jobs = array(input["jobs"], "workflow.jobs").map(parseJob);
  if (jobs.length === 0) {
    invalidCiWorkflow("workflow.jobs must not be empty.");
  }
  const request =
    input["request"] === undefined
      ? undefined
      : { job: id(record(input["request"], ["job"], "request")["job"], "request.job") };
  const feedbackJobs =
    input["feedbackJobs"] === undefined ? undefined : ids(input["feedbackJobs"], "feedbackJobs");
  const releaseBranches = parseReleaseBranches(input["releaseBranches"]);
  const workflow: CiWorkflowDeclaration = {
    id: id(input["id"], "workflow.id"),
    path,
    mode,
    jobs,
    ...(request === undefined ? {} : { request }),
    ...(feedbackJobs === undefined ? {} : { feedbackJobs }),
    ...(releaseBranches === undefined ? {} : { releaseBranches }),
    ...(input["runName"] === undefined ? {} : { runName: literal(input["runName"], "runName") }),
  };
  validateWorkflowBindings(workflow);
  return workflow;
}
/** Strict public admission is also used by the installed capability and renderer. */
export function parseCiWorkflowPolicy(value: unknown): CiWorkflowPolicy {
  const input = record(value, ["schemaVersion", "workflows"], "ci workflow policy");
  if (input["schemaVersion"] !== 1) {
    invalidCiWorkflow("Unsupported CI workflow schemaVersion.");
  }
  const workflows = array(input["workflows"], "workflows").map(parseWorkflow);
  if (workflows.length === 0) {
    invalidCiWorkflow("workflows must not be empty.");
  }
  unique(
    workflows.map((workflow) => workflow.id),
    "workflow ids",
  );
  unique(
    workflows.map((workflow) => workflow.path),
    "workflow paths",
  );
  return { schemaVersion: 1, workflows };
}
