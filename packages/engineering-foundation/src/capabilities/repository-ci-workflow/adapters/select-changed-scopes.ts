import { posix } from "node:path";

/** A consumer-owned positive path scope. Patterns are repository-relative. */
export interface CiChangedScope {
  readonly id: string;
  readonly patterns: readonly string[];
}

/** Selection is advisory: the Host authenticates the policy and complete diff. */
export interface CiChangedScopeSelection {
  readonly selected: readonly string[];
  readonly reason:
    | "matched"
    | "empty-or-unavailable"
    | "unmatched"
    | "invalid-or-too-large"
    | "match-failure"
    | "ambiguous-entry-path"
    | "ambiguous-hidden-path";
}

const MAX_SCOPES = 128;
const MAX_PATTERNS = 2048;
const MAX_PATHS = 20_000;
const MAX_COMPARISONS = 2_000_000;
const ID = /^[A-Za-z_][A-Za-z0-9_-]{0,127}$/u;
const UNSUPPORTED_PATTERN = /[!?[\]{}()]/u;

function isArray(value: unknown): value is readonly unknown[] {
  return Array.isArray(value);
}

function hasControl(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code < 32 || code === 127 || code === 92) {
      return true;
    }
  }
  return false;
}

function relative(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 4096 &&
    !hasControl(value) &&
    value === value.normalize("NFC") &&
    !value.startsWith("/") &&
    value.split("/").every((segment) => segment !== "" && segment !== "." && segment !== "..")
  );
}

// A submodule bump or a symlink change is reported as the entry itself. If a
// pattern can match below that entry, the diff does not say what changed there.
function mayContainMatches(path: string, pattern: string): boolean {
  const names = path.split("/");
  const segments = pattern.split("/");
  return (
    segments.length > names.length &&
    names.every((name, index) => {
      const segment = segments[index];
      return segment !== undefined && segment !== "**" && posix.matchesGlob(name, segment);
    })
  );
}

function validateScopes(scopes: readonly CiChangedScope[]): {
  ids: Set<string>;
  patternCount: number;
} {
  if (!isArray(scopes) || scopes.length === 0 || scopes.length > MAX_SCOPES) {
    throw new TypeError("CI path scopes must be a nonempty bounded array");
  }
  const ids = new Set<string>();
  let patternCount = 0;
  for (const scope of scopes as readonly (CiChangedScope | undefined)[]) {
    if (
      scope === undefined ||
      typeof scope.id !== "string" ||
      !ID.test(scope.id) ||
      ids.has(scope.id) ||
      !isArray(scope.patterns) ||
      scope.patterns.length === 0
    ) {
      throw new TypeError("Invalid or duplicate CI path scope");
    }
    ids.add(scope.id);
    patternCount += scope.patterns.length;
    if (
      patternCount > MAX_PATTERNS ||
      Array.from(scope.patterns).some(
        (pattern) =>
          !relative(pattern) ||
          UNSUPPORTED_PATTERN.test(pattern) ||
          pattern
            .split("/")
            .some(
              (segment, index, segments) =>
                segment.includes("**") && (segment !== "**" || index !== segments.length - 1),
            ),
      )
    ) {
      throw new TypeError("Invalid or oversized CI path patterns");
    }
  }
  return { ids, patternCount };
}

function selection(
  selected: readonly string[],
  reason: CiChangedScopeSelection["reason"],
): CiChangedScopeSelection {
  return Object.freeze({ selected: Object.freeze([...selected]), reason });
}

/**
 * Selects all matching consumer scopes, or every scope if the diff cannot be
 * safely classified. It does not collect a diff, authenticate inputs or attest
 * that any check ran. Callers must include both sides of renames and deletions.
 */
export function selectCiChangedScopes(
  scopes: readonly CiChangedScope[],
  paths: readonly string[] | null,
): CiChangedScopeSelection {
  const { ids, patternCount } = validateScopes(scopes);
  const all = (): readonly string[] => Object.freeze([...ids]);
  if (paths === null || (isArray(paths) && paths.length === 0)) {
    return selection(all(), "empty-or-unavailable");
  }
  if (
    !isArray(paths) ||
    paths.length > MAX_PATHS ||
    paths.length * patternCount > MAX_COMPARISONS ||
    Array.from(paths).some((path) => !relative(path))
  ) {
    return selection(all(), "invalid-or-too-large");
  }
  // Node's glob matching does not match hidden entries through a wildcard.
  // Escalate rather than claim parity with consumers whose glob rules do.
  if (
    paths.some((path) => path.split("/").some((segment: string) => segment.startsWith("."))) &&
    scopes.some(({ patterns }) => patterns.some((pattern: string) => pattern.includes("*")))
  ) {
    return selection(all(), "ambiguous-hidden-path");
  }
  try {
    if (
      paths.some((path) =>
        scopes.some(({ patterns }) =>
          patterns.some((pattern: string) => mayContainMatches(path, pattern)),
        ),
      )
    ) {
      return selection(all(), "ambiguous-entry-path");
    }
    if (
      paths.some(
        (path) =>
          !scopes.some(({ patterns }) =>
            patterns.some((pattern: string) => posix.matchesGlob(path, pattern)),
          ),
      )
    ) {
      return selection(all(), "unmatched");
    }
    const selected = scopes
      .filter(({ patterns }) =>
        paths.some((path) => patterns.some((pattern: string) => posix.matchesGlob(path, pattern))),
      )
      .map(({ id }) => id);
    return selected.length > 0 ? selection(selected, "matched") : selection(all(), "unmatched");
  } catch {
    return selection(all(), "match-failure");
  }
}
