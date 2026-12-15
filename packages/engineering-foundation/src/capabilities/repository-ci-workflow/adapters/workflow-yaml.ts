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
function resolvedPath(value: unknown, path: CiWorkflowField["path"]): unknown {
  let result = value;
  for (const key of path) {
    result =
      typeof result === "object" && result !== null && Object.hasOwn(result, key)
        ? (result as Record<string | number, unknown>)[key]
        : undefined;
  }
  return result;
}
/** Materialize only owned alias nodes from the closed expected values. Keep
 * surrounding conforming nodes, including nested anchors and comments. */
function materializeFieldAliases(
  document: ReturnType<typeof workflowDocument>,
  field: CiWorkflowField,
  existing: unknown,
): void {
  if (isAlias(existing)) {
    replaceManagedField(document, field.path, field.value, existing);
  } else if (typeof field.value === "object" && field.value !== null) {
    for (const [key, value] of Object.entries(field.value)) {
      const segment = Array.isArray(field.value) ? Number(key) : key;
      const path = [...field.path, segment];
      materializeFieldAliases(document, { path, value }, document.getIn(path, true));
    }
  }
}
/** Return reviewable YAML; this function never reads or writes a repository. */
export function renderCiWorkflow(declaration: CiWorkflowDeclaration, source: string): string {
  const document = workflowDocument(source);
  const original: unknown = document.toJS({ maxAliasCount: 100 });
  const fields = deriveCiWorkflowFields(declaration);
  const before = unmanagedTree(original, fields);
  if (document.get("jobs", true) === undefined) {
    invalidCiWorkflow("Cannot render a workflow without jobs.");
  }
  // Capture aliases before staging: an anchor may change later in either order.
  const planned = fields.map((field) => {
    if (field.path[0] === "jobs" && document.getIn(field.path.slice(0, 2), true) === undefined) {
      invalidCiWorkflow(`Cannot render missing declared job ${String(field.path[1])}.`);
    }
    const existing = document.getIn(field.path, true);
    return {
      ...field,
      existing,
      deferredGuard: field.path.at(-1) === 0 && (existing === undefined || isAlias(existing)),
    };
  });
  for (const field of planned) {
    const { path, value, existing, deferredGuard } = field;
    if (deferredGuard) {
      continue;
    }
    if (isDeepStrictEqual(resolvedPath(original, path), value)) {
      materializeFieldAliases(document, field, existing);
      continue;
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
  // Only the complete staged document is decoded. Temporary dangling aliases
  // during an anchor deletion and managed-reference replacement are harmless.
  const final: unknown = document.toJS({ maxAliasCount: 100 });
  for (const { path, value } of fields) {
    if (path.at(-1) === 0 && !isDeepStrictEqual(resolvedPath(final, path), value)) {
      invalidCiWorkflow(
        "A managed first-step guard requires an existing direct step or a shared alias with an identical guard.",
      );
    }
  }
  if (!isDeepStrictEqual(before, unmanagedTree(final, fields))) {
    invalidCiWorkflow("Rendering would change unmanaged workflow data through a YAML alias.");
  }
  const violations = validateCiWorkflow(declaration, final);
  if (violations.length > 0) {
    invalidCiWorkflow(`Rendered workflow is invalid: ${violations[0]!.message}`);
  }
  return document.toString({ lineWidth: 0 });
}
