import type { CiWorkflowDeclaration, CiWorkflowField, CiWorkflowJob } from "./model.js";
import { parseCiWorkflowPolicy } from "./parse-policy.js";

const expression = (value: string): string => `\${{ ${value} }}`;
const pullRequest = "github.event_name == 'pull_request'";
const requestedLabel =
  "(github.event.label.name == 'ci:full' || startsWith(github.event.label.name, 'ci:full:'))";
const metadataEdit =
  "(github.event.changes.base == null && (github.event.changes.title != null || github.event.changes.body != null))";
const ignored = `${pullRequest} && ((github.event.action == 'labeled' && !${requestedLabel}) || (github.event.action == 'edited' && ${metadataEdit}))`;
function release(workflow: CiWorkflowDeclaration): string {
  return (workflow.releaseBranches ?? [])
    .map(
      ({ head, base }) =>
        `(github.head_ref == '${head}'${base === undefined ? "" : ` && github.base_ref == '${base}'`})`,
    )
    .join(" || ");
}
function admission(workflow: CiWorkflowDeclaration): string {
  const releaseBranch = release(workflow);
  return `github.event_name != 'pull_request' || (github.event.action == 'labeled' && ${requestedLabel}) || (github.event.action == 'edited' && !${metadataEdit}) || github.event.pull_request.draft == false${releaseBranch ? ` || ${releaseBranch}` : ""}`;
}
function qualification(request: string): string {
  return `(needs.${request}.result != 'skipped' && (needs.${request}.result != 'success' || needs.${request}.outputs.requested != 'false'))`;
}
function canonicalName(job: CiWorkflowJob, deferred: boolean): string | undefined {
  const prefix = deferred ? (job.deferredPrefix ?? "deferred ") : "";
  if (typeof job.name === "string") {
    return `'${prefix}${job.name}'`;
  }
  if (job.name !== undefined) {
    const namePrefix = `${prefix}${job.name.prefix}`;
    return namePrefix.length === 0
      ? `matrix.${job.name.matrixKey}`
      : `format('${namePrefix}{0}', matrix.${job.name.matrixKey})`;
  }
  return undefined;
}
function guardStep(request: string | undefined, results: readonly string[]): unknown {
  const env: Record<string, string> = {};
  const commands = ["set -euo pipefail"];
  if (request !== undefined) {
    env["FOUNDATION_REQUEST_RESULT"] = expression(`needs.${request}.result`);
    env["FOUNDATION_REQUESTED"] = expression(`needs.${request}.outputs.requested`);
    commands.push(
      'test "$FOUNDATION_REQUEST_RESULT" = success',
      'test "$FOUNDATION_REQUESTED" = true',
    );
  }
  results.forEach((job, index) => {
    env[`FOUNDATION_RESULT_${index}`] = expression(`needs.${job}.result`);
    commands.push(`test "$FOUNDATION_RESULT_${index}" = success`);
  });
  return {
    name: "Validate CI qualification request",
    shell: "bash",
    env,
    run: `${commands.join("\n")}\n`,
  };
}
/** The complete narrowly managed field set. All other workflow data belongs to the consumer. */
export function deriveCiWorkflowFields(
  declaration: CiWorkflowDeclaration,
): readonly CiWorkflowField[] {
  const workflow = parseCiWorkflowPolicy({ schemaVersion: 1, workflows: [declaration] })
    .workflows[0]!;
  const fields: CiWorkflowField[] = [];
  const set = (path: readonly (string | number)[], value: unknown): void => {
    fields.push({ path, value });
  };
  if (workflow.runName !== undefined) {
    set(
      ["run-name"],
      expression(
        `${pullRequest} && format('${workflow.runName} PR={0} HEAD={1} BASE={2} CANDIDATE={3} TARGET={4}', github.event.pull_request.number, github.event.pull_request.head.sha, github.event.pull_request.base.sha, github.sha, github.base_ref) || github.workflow`,
      ),
    );
  }
  if (workflow.mode === "deferred") {
    const request = workflow.request!.job;
    set(
      ["on", "pull_request", "types"],
      ["opened", "synchronize", "reopened", "labeled", "edited"],
    );
    // Draft opened/reopened events cannot replace a pending explicit heavy request.
    // synchronize/retarget retain the heavy group so obsolete head/base work is cancelled.
    const cheap = `(${ignored}) || (${pullRequest} && (github.event.action == 'opened' || github.event.action == 'reopened') && !(${admission(workflow)}))`;
    set(
      ["concurrency", "group"],
      expression(
        `(${cheap}) && format('ci-unrequested-{0}-{1}', github.workflow, github.event.pull_request.number) || format('ci-{0}-{1}-{2}', github.workflow, github.event_name, ${pullRequest} && github.event.pull_request.number || github.run_id)`,
      ),
    );
    set(
      ["concurrency", "cancel-in-progress"],
      expression(
        `${pullRequest} && (github.event.action == 'synchronize' || (github.event.action == 'edited' && !${metadataEdit}))`,
      ),
    );
    set(["jobs", request, "needs"], undefined);
    set(["jobs", request, "if"], expression(`!(${ignored})`));
    set(["jobs", request, "outputs", "requested"], expression(admission(workflow)));
    for (const feedback of workflow.feedbackJobs ?? []) {
      set(["jobs", feedback, "needs"], undefined);
      set(["jobs", feedback, "if"], expression(`!(${ignored})`));
    }
  }
  for (const job of workflow.jobs) {
    const path = ["jobs", job.id];
    set([...path, "needs"], job.needs.length === 0 ? undefined : [...job.needs]);
    if (workflow.mode === "unconditional") {
      set([...path, "if"], job.role === "aggregate" ? expression("always()") : undefined);
      if (job.name !== undefined) {
        set(
          [...path, "name"],
          typeof job.name === "string" ? job.name : expression(canonicalName(job, false)!),
        );
      }
      if (job.guard !== undefined) {
        set([...path, "steps", 0], guardStep(undefined, job.guard.results));
      }
      continue;
    }
    const request = workflow.request!.job;
    if (job.role === "aggregate" || job.role === "native") {
      const qualify = qualification(request);
      set([...path, "if"], expression(`always() && ${qualify}`));
      set(
        [...path, "name"],
        expression(`${qualify} && ${canonicalName(job, false)} || ${canonicalName(job, true)}`),
      );
    } else {
      let condition = `needs.${request}.outputs.requested == 'true'`;
      if (job.selection !== undefined) {
        const select = job.selection;
        const alternatives = select.values.map(
          (value) => `needs.${select.job}.outputs.${select.output} == '${value}'`,
        );
        if (select.includeNonPullRequest === true) {
          alternatives.push("github.event_name != 'pull_request'");
        }
        condition += ` && (${alternatives.join(" || ")})`;
      }
      set([...path, "if"], expression(condition));
      if (job.name !== undefined) {
        set(
          [...path, "name"],
          typeof job.name === "string" ? job.name : expression(canonicalName(job, false)!),
        );
      }
    }
    if (job.guard !== undefined) {
      set([...path, "steps", 0], guardStep(request, job.guard.results));
    }
  }
  return fields;
}
