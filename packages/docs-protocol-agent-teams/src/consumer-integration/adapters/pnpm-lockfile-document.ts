import { parseAllDocuments, type Document } from "yaml";
import { pinnedPnpmVersion, type ConsumerIntegrationFileObservation } from "../application-api.js";
import { ConsumerIntegrationNodeError } from "./consumer-integration-node-error.js";
import { parseJsonRecord } from "./strict-json-record.js";

function mapping(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function onlyKeys(value: Record<string, unknown> | undefined, allowed: readonly string[]): boolean {
  return value !== undefined && Object.keys(value).every((key) => allowed.includes(key));
}

const MANAGER_VERSION = /^(?:1[2-9]|[2-9][0-9])\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)$/u;
const MANAGER_EXECUTABLE = /^@pnpm\/exe\.[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const SHA512_INTEGRITY = /^sha512-[A-Za-z0-9+/]{86}==$/u;
const MANAGER_PACKAGE_FIELDS = ["resolution", "cpu", "os", "libc", "engines", "hasBin"];

function isRegistryArtifact(value: unknown): boolean {
  const artifact = mapping(value);
  const resolution = mapping(artifact?.["resolution"]);
  return (
    onlyKeys(artifact, MANAGER_PACKAGE_FIELDS) &&
    onlyKeys(resolution, ["integrity"]) &&
    typeof resolution?.["integrity"] === "string" &&
    SHA512_INTEGRITY.test(resolution["integrity"])
  );
}

function isManagerLocator(locator: string, version: string): boolean {
  const suffix = `@${version}`;
  const name = locator.endsWith(suffix) ? locator.slice(0, -suffix.length) : "";
  return name === "pnpm" || MANAGER_EXECUTABLE.test(name);
}

function isManagerSnapshot(locator: string, value: unknown, version: string): boolean {
  const snapshot = mapping(value);
  if (locator !== `pnpm@${version}`) {
    return (
      onlyKeys(snapshot, ["optional"]) && typeof (snapshot?.["optional"] ?? true) === "boolean"
    );
  }
  const executables = mapping(snapshot?.["optionalDependencies"] ?? {});
  return (
    onlyKeys(snapshot, ["optionalDependencies"]) &&
    executables !== undefined &&
    Object.entries(executables).every(
      ([name, resolved]) => MANAGER_EXECUTABLE.test(name) && resolved === version,
    )
  );
}

/** Returns the exact pnpm release when the importer declares pnpm and nothing else. */
function selectedManagerVersion(
  importers: Record<string, unknown> | undefined,
): string | undefined {
  const root = mapping(importers?.["."]);
  const managers = mapping(root?.["packageManagerDependencies"]);
  const manager = mapping(managers?.["pnpm"]);
  const version = manager?.["version"];
  const closed =
    onlyKeys(importers, ["."]) &&
    onlyKeys(root, ["configDependencies", "packageManagerDependencies"]) &&
    onlyKeys(mapping(root?.["configDependencies"] ?? {}), []) &&
    onlyKeys(managers, ["pnpm"]) &&
    onlyKeys(manager, ["specifier", "version"]) &&
    manager?.["specifier"] === version;
  return closed && typeof version === "string" && MANAGER_VERSION.test(version)
    ? version
    : undefined;
}

/**
 * pnpm 12 records its own integrity in a separate leading document. It may describe one pnpm
 * release and nothing else: every artifact must resolve from the registry by a single sha512
 * integrity, so no tarball, directory, git or configuration dependency can hide here.
 */
function packageManagerDocumentVersion(value: unknown): string | undefined {
  const environment = mapping(value);
  const version = selectedManagerVersion(mapping(environment?.["importers"]));
  const packages = mapping(environment?.["packages"]);
  const snapshots = mapping(environment?.["snapshots"]);
  if (version === undefined || packages === undefined || snapshots === undefined) {
    return undefined;
  }
  const locators = Object.keys(packages);
  const closed =
    onlyKeys(environment, ["lockfileVersion", "importers", "packages", "snapshots"]) &&
    String(environment?.["lockfileVersion"]) === "9.0" &&
    locators.includes(`pnpm@${version}`) &&
    Object.keys(snapshots).length === locators.length &&
    locators.every(
      (locator) =>
        isManagerLocator(locator, version) &&
        isRegistryArtifact(packages[locator]) &&
        Object.hasOwn(snapshots, locator) &&
        isManagerSnapshot(locator, snapshots[locator], version),
    );
  return closed ? version : undefined;
}

interface PnpmLockfile {
  readonly project: Document.Parsed;
  /** The pnpm release described by the leading document, when pnpm wrote one. */
  readonly managerVersion?: string;
}

/** Reads one pnpm lock, or undefined when the bytes are not admissible. */
export function readPnpmLockfile(source: string): PnpmLockfile | undefined {
  const documents = [...parseAllDocuments(source, { uniqueKeys: true })];
  const [first, second] = documents;
  if (
    first === undefined ||
    documents.length > 2 ||
    documents.some(({ errors }) => errors.length > 0)
  ) {
    return undefined;
  }
  if (second === undefined) {
    return { project: first };
  }
  const managerVersion = packageManagerDocumentVersion(first.toJS({ maxAliasCount: 0 }));
  return managerVersion === undefined ? undefined : { project: second, managerVersion };
}

/** Selects the project lock from a pnpm 11 or pnpm 12 lockfile. */
export function pnpmLockfileDocument(source: string): Document.Parsed | undefined {
  return readPnpmLockfile(source)?.project;
}

/** The release pnpm records for itself must be the one selected by the root manifest. */
export function assertLockfileManager(
  lockfile: ConsumerIntegrationFileObservation,
  manifest: ConsumerIntegrationFileObservation,
): void {
  if (lockfile.state !== "file" || manifest.state !== "file") {
    throw new Error("unreachable");
  }
  const recorded = readPnpmLockfile(Buffer.from(lockfile.bytes).toString("utf8"))?.managerVersion;
  const { packageManager } = parseJsonRecord(Buffer.from(manifest.bytes).toString("utf8"));
  if (recorded !== undefined && recorded !== pinnedPnpmVersion(packageManager)) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_LOCKFILE_INVALID",
      "pnpm-lock.yaml records a different pnpm release than the root packageManager.",
    );
  }
}
