import { isExactVersion } from "../../semantic-version.js";
import type { ConsumerPolicyInspection } from "./model.js";
import { FOUNDATION_PACKAGE_NAME } from "./model.js";

const SHA512_INTEGRITY_PATTERN = /^sha512-[A-Za-z0-9+/]+={0,2}$/;
const RUNTIME_DEPENDENCY_FIELDS = [
  "dependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function dependencyValue(container: unknown, dependencyName: string): unknown {
  return isRecord(container) ? container[dependencyName] : undefined;
}

function targetsFoundation(value: unknown): boolean {
  if (!isRecord(value)) {
    return false;
  }
  return Object.keys(value).some((key) => key.includes(FOUNDATION_PACKAGE_NAME));
}

function hasBundledFoundation(value: unknown): boolean {
  return Array.isArray(value) && value.some((candidate) => candidate === FOUNDATION_PACKAGE_NAME);
}

function inspectDependencyPlacement(
  manifest: Record<string, unknown> | undefined,
  issues: string[],
): string | undefined {
  const candidate = dependencyValue(manifest?.devDependencies, FOUNDATION_PACKAGE_NAME);
  const dependencySpec = typeof candidate === "string" ? candidate : undefined;
  if (dependencySpec === undefined) {
    issues.push(`${FOUNDATION_PACKAGE_NAME} must be declared in devDependencies.`);
  } else if (!isExactVersion(dependencySpec)) {
    issues.push(`${FOUNDATION_PACKAGE_NAME} must use an exact registry version.`);
  }
  for (const field of RUNTIME_DEPENDENCY_FIELDS) {
    if (dependencyValue(manifest?.[field], FOUNDATION_PACKAGE_NAME) !== undefined) {
      issues.push(`${FOUNDATION_PACKAGE_NAME} must not be declared in ${field}.`);
    }
  }
  if (
    hasBundledFoundation(manifest?.bundleDependencies) ||
    hasBundledFoundation(manifest?.bundledDependencies)
  ) {
    issues.push(`${FOUNDATION_PACKAGE_NAME} must not be bundled for runtime.`);
  }
  return dependencySpec;
}

function inspectDependencyOverrides(
  manifest: Record<string, unknown> | undefined,
  issues: string[],
): void {
  if (targetsFoundation(manifest?.overrides)) {
    issues.push(`${FOUNDATION_PACKAGE_NAME} must not use npm overrides.`);
  }
  if (targetsFoundation(manifest?.resolutions)) {
    issues.push(`${FOUNDATION_PACKAGE_NAME} must not use dependency resolutions.`);
  }
  if (targetsFoundation(manifest?.patchedDependencies)) {
    issues.push(`${FOUNDATION_PACKAGE_NAME} must not use Bun patches.`);
  }
  if (!isRecord(manifest?.pnpm)) {
    return;
  }
  if (targetsFoundation(manifest.pnpm.overrides)) {
    issues.push(`${FOUNDATION_PACKAGE_NAME} must not use pnpm overrides.`);
  }
  if (targetsFoundation(manifest.pnpm.patchedDependencies)) {
    issues.push(`${FOUNDATION_PACKAGE_NAME} must not use pnpm patches.`);
  }
}

export function isSupportedPnpmManager(value: string): boolean {
  return /^pnpm@1[12]\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/u.test(value);
}

/** Local attach and detach mutate the installation and are qualified with pnpm 11 only. */
export function supportsLocalMutation(value: string): boolean {
  return isSupportedPnpmManager(value) && value.startsWith("pnpm@11.");
}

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
export function packageManagerDocumentVersion(value: unknown): string | undefined {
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

function isSupportedBunManager(value: string): boolean {
  return /^bun@1\.\d+\.\d+$/u.test(value) && isExactVersion(value.slice(4));
}

export function inspectConsumerManifest(
  consumerRoot: string,
  manifest: Record<string, unknown> | undefined,
  inputIssues: readonly string[] = [],
): ConsumerPolicyInspection {
  const issues = [...inputIssues];
  const dependencySpec = inspectDependencyPlacement(manifest, issues);
  inspectDependencyOverrides(manifest, issues);

  const packageManager =
    typeof manifest?.packageManager === "string" ? manifest.packageManager : undefined;
  if (
    packageManager === undefined ||
    (!isSupportedPnpmManager(packageManager) && !isSupportedBunManager(packageManager))
  ) {
    issues.push(
      "Consumer packageManager must pin an exact pnpm 11 or 12, or stable Bun 1 version.",
    );
  }

  return {
    consumerRoot,
    ...(dependencySpec === undefined ? {} : { dependencySpec }),
    ...(packageManager === undefined ? {} : { packageManager }),
    issues,
  };
}

function hasValidPnpmPeerContext(
  lockedVersion: unknown,
  exactVersion: string,
): lockedVersion is string {
  if (lockedVersion === exactVersion) {
    return true;
  }
  if (typeof lockedVersion !== "string" || !lockedVersion.startsWith(`${exactVersion}(`)) {
    return false;
  }

  const suffix = lockedVersion.slice(exactVersion.length);
  const contentByDepth: boolean[] = [];
  for (const character of suffix) {
    if (character === "(") {
      contentByDepth.push(false);
      continue;
    }
    if (character === ")") {
      if (contentByDepth.pop() !== true) {
        return false;
      }
      if (contentByDepth.length > 0) {
        contentByDepth[contentByDepth.length - 1] = true;
      }
      continue;
    }
    if (contentByDepth.length === 0 || /\s/u.test(character)) {
      return false;
    }
    contentByDepth[contentByDepth.length - 1] = true;
  }
  return contentByDepth.length === 0;
}

export interface LockfileProvenanceInspection {
  readonly packageKey?: string;
  readonly snapshotKey?: string;
  readonly integrity?: string;
  readonly issues: readonly string[];
}

function inspectLockfileMetadata(
  lockfile: Record<string, unknown>,
  source: string,
  issues: string[],
): void {
  if (lockfile.lockfileVersion !== "9.0") {
    issues.push(`${source} must use pnpm lockfileVersion 9.0.`);
  }
  if (targetsFoundation(lockfile.overrides)) {
    issues.push(`${source} must not use lockfile overrides.`);
  }
  if (targetsFoundation(lockfile.patchedDependencies)) {
    issues.push(`${source} must not use lockfile patches.`);
  }
}

function inspectRuntimeImporterDependencies(
  rootImporter: Record<string, unknown>,
  source: string,
  issues: string[],
): void {
  for (const field of RUNTIME_DEPENDENCY_FIELDS) {
    if (dependencyValue(rootImporter[field], FOUNDATION_PACKAGE_NAME) !== undefined) {
      issues.push(`${FOUNDATION_PACKAGE_NAME} must not resolve through ${source} ${field}.`);
    }
  }
}

function inspectRegistryResolution(
  lockfile: Record<string, unknown>,
  source: string,
  packageKey: string,
  issues: string[],
): string | undefined {
  const packageEntry = isRecord(lockfile.packages) ? lockfile.packages[packageKey] : undefined;
  if (!isRecord(packageEntry) || !isRecord(packageEntry.resolution)) {
    issues.push(`${FOUNDATION_PACKAGE_NAME} must have an npm registry package entry in ${source}.`);
    return undefined;
  }
  const resolution = packageEntry.resolution;
  const integrity = typeof resolution.integrity === "string" ? resolution.integrity : undefined;
  if (integrity === undefined || !SHA512_INTEGRITY_PATTERN.test(integrity)) {
    issues.push(
      `${FOUNDATION_PACKAGE_NAME} ${source} entry must contain sha512 registry integrity.`,
    );
  }
  const tarball = typeof resolution.tarball === "string" ? resolution.tarball : undefined;
  if (tarball !== undefined && !tarball.startsWith("https://registry.npmjs.org/")) {
    issues.push(`${FOUNDATION_PACKAGE_NAME} ${source} tarball must come from registry.npmjs.org.`);
  }
  for (const field of ["commit", "directory", "path", "repo", "type"]) {
    if (resolution[field] !== undefined) {
      issues.push(
        `${FOUNDATION_PACKAGE_NAME} ${source} resolution contains forbidden field ${field}.`,
      );
    }
  }
  return integrity;
}

export function inspectLockfile(
  lockfile: Record<string, unknown>,
  source: string,
  dependencySpec: string | undefined,
): LockfileProvenanceInspection {
  const issues: string[] = [];
  inspectLockfileMetadata(lockfile, source, issues);
  const rootImporter = isRecord(lockfile.importers) ? lockfile.importers["."] : undefined;
  if (!isRecord(rootImporter)) {
    issues.push(`${source} must contain the root importer.`);
    return { issues };
  }
  inspectRuntimeImporterDependencies(rootImporter, source, issues);
  const lockedDependency = dependencyValue(rootImporter.devDependencies, FOUNDATION_PACKAGE_NAME);
  if (!isRecord(lockedDependency)) {
    issues.push(`${FOUNDATION_PACKAGE_NAME} must be locked in ${source} root devDependencies.`);
    return { issues };
  }
  if (
    dependencySpec === undefined ||
    lockedDependency.specifier !== dependencySpec ||
    !hasValidPnpmPeerContext(lockedDependency.version, dependencySpec)
  ) {
    issues.push(
      `${FOUNDATION_PACKAGE_NAME} ${source} specifier must equal the exact manifest version and its version may contain only a valid pnpm peer context.`,
    );
    return { issues };
  }
  const packageKey = `${FOUNDATION_PACKAGE_NAME}@${dependencySpec}`;
  const snapshotKey = `${FOUNDATION_PACKAGE_NAME}@${lockedDependency.version}`;
  const integrity = inspectRegistryResolution(lockfile, source, packageKey, issues);
  if (!isRecord(lockfile.snapshots) || !isRecord(lockfile.snapshots[snapshotKey])) {
    issues.push(`${FOUNDATION_PACKAGE_NAME} must have an exact snapshot entry in ${source}.`);
  }
  return {
    packageKey,
    snapshotKey,
    ...(integrity === undefined ? {} : { integrity }),
    issues,
  };
}
