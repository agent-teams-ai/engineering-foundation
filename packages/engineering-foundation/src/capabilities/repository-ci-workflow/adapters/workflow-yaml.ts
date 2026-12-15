import { isDeepStrictEqual } from "node:util";
import { isAlias, isNode, parseDocument, visit } from "yaml";
import type {
  CiWorkflowDeclaration,
  CiWorkflowField,
  CiWorkflowViolation,
} from "../application/model.js";
import { deriveCiWorkflowFields } from "../application/derive-fields.js";
import { invalidCiWorkflow } from "../application/parse-policy.js";
import { validateCiWorkflow } from "../application/validate-workflow.js";

function expandedTree(value: unknown, ancestors = new Set<unknown>()): unknown {
  if (typeof value !== "object" || value === null) {
    return value;
  }
  if (ancestors.has(value) || ancestors.size > 500) {
    invalidCiWorkflow("Cyclic or excessively deep workflow aliases are unsupported.");
  }
  const next = new Set(ancestors);
  next.add(value);
  // Each alias occurrence is copied separately so masking a managed path cannot
  // conceal a change to another, unmanaged occurrence of the same anchor.
  return Array.isArray(value)
    ? value.map((entry) => expandedTree(entry, next))
    : Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [key, expandedTree(entry, next)]),
      );
}
function unmanagedTree(value: unknown, fields: readonly CiWorkflowField[]): unknown {
  const result = expandedTree(value);
  for (const { path } of fields) {
    let current = result as Record<string | number, unknown>;
    for (let index = 0; index < path.length - 1; index++) {
      const key = path[index]!;
      const entry = Object.hasOwn(current, key) ? current[key] : undefined;
      if (entry === undefined || entry === null) {
        current[key] = typeof path[index + 1] === "number" ? [] : {};
      } else if (typeof entry !== "object") {
        invalidCiWorkflow("Managed workflow path crosses a scalar value.");
      }
      current = current[key] as Record<string | number, unknown>;
    }
    delete current[path.at(-1)!];
  }
  return result;
}

/** GitHub workflow YAML allows bounded anchors; capability declarations use strict YAML. */
function workflowDocument(source: string) {
  if (Buffer.byteLength(source, "utf8") > 2_000_000) {
    invalidCiWorkflow("Workflow YAML exceeds 2 MB.");
  }
  const document = parseDocument(source, {
    customTags: [],
    merge: true,
    schema: "core",
    uniqueKeys: true,
  });
  if (document.errors.length > 0 || document.warnings.length > 0) {
    invalidCiWorkflow("Workflow YAML is malformed, ambiguous or contains duplicate keys.");
  }
  visit(document, (_key, node) => {
    if (isNode(node) && node.tag !== undefined && node.tag !== "tag:yaml.org,2002:merge") {
      invalidCiWorkflow("Explicit YAML tags are not supported in workflows.");
    }
  });
  // Resolve aliases here too, so rendering never bypasses the expansion bound.
  document.toJS({ maxAliasCount: 100 });
  return document;
}
export function validateCiWorkflowYaml(
  declaration: CiWorkflowDeclaration,
  source: string,
): readonly CiWorkflowViolation[] {
  return validateCiWorkflow(
    declaration,
    workflowDocument(source).toJS({ maxAliasCount: 100 }) as unknown,
  );
}
function replaceManagedField(
  document: ReturnType<typeof workflowDocument>,
  path: CiWorkflowField["path"],
  value: unknown,
  existing: unknown,
): void {
  if (value === undefined) {
    document.deleteIn(path);
  } else {
    const replacement = document.createNode(value);
    if (isNode(existing) && existing.anchor !== undefined) {
      replacement.anchor = existing.anchor;
    }
    document.setIn(path, replacement);
  }
}
/** Return reviewable YAML; this function never reads or writes a repository. */
export function renderCiWorkflow(declaration: CiWorkflowDeclaration, source: string): string {
  const document = workflowDocument(source);
  const fields = deriveCiWorkflowFields(declaration);
  const before = unmanagedTree(document.toJS({ maxAliasCount: 100 }) as unknown, fields);
  const jobs = document.get("jobs", true);
  if (jobs === undefined) {
    invalidCiWorkflow("Cannot render a workflow without jobs.");
  }
  for (const { path, value } of fields) {
    if (path[0] === "jobs" && document.getIn(path.slice(0, 2), true) === undefined) {
      invalidCiWorkflow(`Cannot render missing declared job ${String(path[1])}.`);
    }
    const existing = document.getIn(path, true);
    // Keep conforming nodes intact, including nested anchors and comments.
    let resolved: unknown = document.toJS({ maxAliasCount: 100 });
    for (const key of path) {
      resolved =
        typeof resolved === "object" && resolved !== null && Object.hasOwn(resolved, key)
          ? (resolved as Record<string | number, unknown>)[key]
          : undefined;
    }
    if (isDeepStrictEqual(resolved, value)) {
      continue;
    }
    if (path.at(-1) === 0 && (existing === undefined || isAlias(existing))) {
      invalidCiWorkflow(
        "A managed first-step guard requires an existing direct step or a shared alias with an identical guard.",
      );
    }
    if (
      path.at(-1) === 0 &&
      document.getIn([...path, "name"]) !== "Validate CI qualification request"
    ) {
      invalidCiWorkflow(
        "First-step guard migration requires an explicit 'Validate CI qualification request' marker; preserve existing payload steps when adding it.",
      );
    }
    if (
      path[0] === "on" &&
      path[1] === "pull_request" &&
      document.getIn(["on", "pull_request"]) === null
    ) {
      document.setIn(["on", "pull_request"], document.createNode({}));
    }
    replaceManagedField(document, path, value, existing);
  }
  const after = unmanagedTree(document.toJS({ maxAliasCount: 100 }) as unknown, fields);
  if (!isDeepStrictEqual(before, after)) {
    invalidCiWorkflow("Rendering would change unmanaged workflow data through a YAML alias.");
  }
  const rendered = document.toString({ lineWidth: 0 });
  const violations = validateCiWorkflowYaml(declaration, rendered);
  if (violations.length > 0) {
    invalidCiWorkflow(`Rendered workflow is invalid: ${violations[0]!.message}`);
  }
  return rendered;
}
