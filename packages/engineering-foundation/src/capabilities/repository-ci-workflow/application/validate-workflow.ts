import type { CiWorkflowDeclaration, CiWorkflowViolation } from "./model.js";
import { deriveCiWorkflowFields } from "./derive-fields.js";

type AddViolation = (path: readonly (string | number)[], message: string) => void;
function object(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function readPath(value: unknown, path: readonly (string | number)[]): unknown {
  let result = value;
  for (const key of path) {
    if (typeof key === "number" && Array.isArray(result)) {
      result = Object.hasOwn(result, key) ? result[key] : undefined;
    } else if (object(result) && Object.hasOwn(result, String(key))) {
      result = result[String(key)];
    } else {
      return undefined;
    }
  }
  return result;
}
function equal(left: unknown, right: unknown): boolean {
  if (left === right) {
    return true;
  }
  if (Array.isArray(left) && Array.isArray(right)) {
    return left.length === right.length && left.every((value, index) => equal(value, right[index]));
  }
  if (object(left) && object(right)) {
    return (
      Object.keys(left).length === Object.keys(right).length &&
      Object.keys(left).every((key) => Object.hasOwn(right, key) && equal(left[key], right[key]))
    );
  }
  return false;
}
function validateBoundJobs(
  declaration: CiWorkflowDeclaration,
  jobs: Record<string, unknown>,
  add: AddViolation,
): void {
  const bound = [
    ...declaration.jobs.map(({ id }) => id),
    ...(declaration.request ? [declaration.request.job] : []),
    ...(declaration.feedbackJobs ?? []),
  ];
  for (const job of bound) {
    const value = Object.hasOwn(jobs, job) ? jobs[job] : undefined;
    if (!object(value)) {
      add(["jobs", job], "Declared job is missing or malformed.");
    } else if (value["continue-on-error"] !== undefined && value["continue-on-error"] !== false) {
      add(["jobs", job, "continue-on-error"], "CI qualification jobs cannot tolerate failures.");
    }
  }
}
function unfilteredPullRequest(on: unknown): boolean {
  if (on === "pull_request") {
    return true;
  }
  if (Array.isArray(on)) {
    return on.includes("pull_request");
  }
  if (!object(on) || !Object.hasOwn(on, "pull_request")) {
    return false;
  }
  const pullRequest = on["pull_request"];
  return pullRequest === null || (object(pullRequest) && Object.keys(pullRequest).length === 0);
}
function validateTrigger(
  mode: CiWorkflowDeclaration["mode"],
  source: Record<string, unknown>,
  add: AddViolation,
): void {
  if (mode === "unconditional") {
    if (!unfilteredPullRequest(source["on"])) {
      add(
        ["on", "pull_request"],
        "Unconditional native qualification requires an unfiltered pull_request trigger.",
      );
    }
    return;
  }
  const pullRequest = readPath(source, ["on", "pull_request"]);
  if (object(pullRequest) && Object.keys(pullRequest).some((key) => key !== "types")) {
    add(
      ["on", "pull_request"],
      "Deferred CI qualification cannot filter the pull_request route beyond the managed event types.",
    );
  }
}
function dependencies(value: unknown): readonly unknown[] {
  if (value === undefined) {
    return [];
  }
  if (typeof value === "string") {
    return [value];
  }
  return Array.isArray(value) ? value : [null];
}
/** Native ancestor closure is closed: an undeclared job cannot silently gate native qualification. */
function validateNativeClosure(
  declaration: CiWorkflowDeclaration,
  jobs: Record<string, unknown>,
  add: AddViolation,
): void {
  const declared = new Set(declaration.jobs.map(({ id }) => id));
  for (const [jobId, job] of Object.entries(jobs)) {
    if (!declared.has(jobId)) {
      add(["jobs", jobId], "Unconditional workflow jobs must be declared in the native closure.");
    }
    if (!object(job)) {
      continue;
    }
    for (const dependency of dependencies(job["needs"])) {
      if (typeof dependency !== "string" || !declared.has(dependency)) {
        add(["jobs", jobId, "needs"], "Native dependency is outside the declared closure.");
      }
    }
  }
}
/** Validate data, never evaluate consumer expressions or execute workflow commands. */
export function validateCiWorkflow(
  declaration: CiWorkflowDeclaration,
  source: unknown,
): readonly CiWorkflowViolation[] {
  const fields = deriveCiWorkflowFields(declaration);
  const violations: CiWorkflowViolation[] = [];
  const add: AddViolation = (path, message) => {
    violations.push({ path, message });
  };
  const jobs = readPath(source, ["jobs"]);
  if (!object(source) || !object(jobs)) {
    return [{ path: ["jobs"], message: "Workflow jobs must be a mapping." }];
  }
  validateBoundJobs(declaration, jobs, add);
  for (const { path, value } of fields) {
    let actual = readPath(source, path);
    // GitHub's scalar and singleton-list needs are semantically identical.
    if (path.at(-1) === "needs" && typeof actual === "string") {
      actual = [actual];
    }
    if (!equal(actual, value)) {
      add(path, "Managed CI field differs from the declaration; render and review this workflow.");
    }
  }
  validateTrigger(declaration.mode, source, add);
  if (declaration.mode === "unconditional") {
    validateNativeClosure(declaration, jobs, add);
  }
  return violations;
}
