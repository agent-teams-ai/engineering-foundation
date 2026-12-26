import { parseAllDocuments, type Document } from "yaml";

const MANAGER_PACKAGE =
  /^(?:pnpm|@pnpm\/exe(?:\.[a-z0-9-]+)?)@[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?$/u;

function mapping(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function onlyKeys(value: Record<string, unknown> | undefined, allowed: readonly string[]): boolean {
  return value !== undefined && Object.keys(value).every((key) => allowed.includes(key));
}

/**
 * pnpm 12 records its own integrity in a separate leading document. It may describe pnpm and
 * nothing else: configuration dependencies can change resolution and stay refused.
 */
function isPackageManagerDocument(value: unknown): boolean {
  const environment = mapping(value);
  const importers = mapping(environment?.["importers"]);
  const root = mapping(importers?.["."]);
  const managers = mapping(root?.["packageManagerDependencies"]);
  const packages = mapping(environment?.["packages"]);
  return (
    onlyKeys(environment, ["lockfileVersion", "importers", "packages", "snapshots"]) &&
    onlyKeys(importers, ["."]) &&
    onlyKeys(root, ["configDependencies", "packageManagerDependencies"]) &&
    Object.keys(mapping(root?.["configDependencies"] ?? {}) ?? { invalid: true }).length === 0 &&
    onlyKeys(managers, ["pnpm", "@pnpm/exe"]) &&
    packages !== undefined &&
    Object.keys(packages).every((locator) => MANAGER_PACKAGE.test(locator))
  );
}

/** Selects the project lock, or undefined when the bytes are not one admissible pnpm lock. */
export function pnpmLockfileDocument(source: string): Document.Parsed | undefined {
  const documents = [...parseAllDocuments(source, { uniqueKeys: true })];
  if (
    documents.length === 0 ||
    documents.length > 2 ||
    documents.some(({ errors }) => errors.length > 0) ||
    (documents.length === 2 &&
      !isPackageManagerDocument(documents[0]!.toJS({ maxAliasCount: 0 }) as unknown))
  ) {
    return undefined;
  }
  return documents.at(-1);
}
