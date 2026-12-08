import { createRequire } from "node:module";
import { realpath as realpathCallback } from "node:fs";
import { promisify } from "node:util";
import { lstat, readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import {
  invalidRuntimeModuleExports,
  missingRuntimeExport,
  unreadableTargetManifest,
  unavailableBuildOutput,
  unresolvableRuntimeDependency,
} from "../../application/inspection-failures.js";
import { packageMetadata, validatePackageManifest } from "../../application/package-metadata.js";
import type {
  FoundationPackageArtifactPolicy,
  FoundationPackageSelfCheck,
} from "../../application/package-metadata.js";

// Node's callback API retains installed hardlink names while resolving symlinks.
const resolveDeclarationPath = promisify(realpathCallback);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function importUnknown(specifier: string): Promise<unknown> {
  return import(specifier) as Promise<unknown>;
}

function isImportOnlyPackageResolution(error: unknown): boolean {
  return isRecord(error) && error.code === "ERR_PACKAGE_PATH_NOT_EXPORTED";
}

async function isInstalledDeclarationDependency(
  requireFromTarget: ReturnType<typeof createRequire>,
  dependencyName: string,
): Promise<boolean> {
  try {
    const manifestPath = requireFromTarget.resolve(`${dependencyName}/package.json`);
    const manifest: unknown = JSON.parse(await readFile(manifestPath, "utf8"));
    if (
      !isRecord(manifest) ||
      manifest.name !== dependencyName ||
      (manifest.main !== undefined && manifest.main !== "") ||
      manifest.exports !== undefined ||
      typeof manifest.types !== "string" ||
      !/\.d\.(?:ts|mts|cts)$/u.test(manifest.types)
    ) {
      return false;
    }
    const packageDirectory = await realpath(dirname(manifestPath));
    const declarationPath = await resolveDeclarationPath(resolve(packageDirectory, manifest.types));
    const suffix = relative(packageDirectory, declarationPath);
    if (suffix === ".." || suffix.startsWith(`..${sep}`) || isAbsolute(suffix)) {
      return false;
    }
    return (await lstat(declarationPath)).isFile();
  } catch {
    return false;
  }
}

async function assertRequiredRuntimeExports(packageRoot: string): Promise<void> {
  const [rootExports, localModeExports, scaffoldingExports] = await Promise.all([
    importUnknown(pathToFileURL(join(packageRoot, "dist", "index.js")).href),
    importUnknown(pathToFileURL(join(packageRoot, "dist", "local-mode", "index.js")).href),
    importUnknown(pathToFileURL(join(packageRoot, "dist", "scaffolding", "index.js")).href),
  ]);
  if (!isRecord(rootExports) || !isRecord(localModeExports) || !isRecord(scaffoldingExports)) {
    throw invalidRuntimeModuleExports();
  }
  const requiredRuntimeExports: readonly (readonly [string, unknown])[] = [
    ["FoundationError", rootExports.FoundationError],
    ["FoundationLocalModeService", localModeExports.FoundationLocalModeService],
    ["planScaffoldFromFile", scaffoldingExports.planScaffoldFromFile],
    ["applyFilesystemScaffold", scaffoldingExports.applyFilesystemScaffold],
    ["inspectFoundationMode", localModeExports.inspectFoundationMode],
  ];
  for (const [exportName, candidate] of requiredRuntimeExports) {
    if (typeof candidate !== "function") {
      throw missingRuntimeExport(exportName);
    }
  }
}

export async function inspectFoundationPackage(
  packageRoot: string,
  artifactPolicy: FoundationPackageArtifactPolicy,
): Promise<FoundationPackageSelfCheck> {
  let manifest: unknown;
  try {
    manifest = JSON.parse(await readFile(join(packageRoot, "package.json"), "utf8")) as unknown;
  } catch (error) {
    throw unreadableTargetManifest(error);
  }
  validatePackageManifest(manifest, artifactPolicy.packageFileAllowlist);
  for (const outputPath of artifactPolicy.requiredArtifactPaths) {
    try {
      const metadata = await lstat(join(packageRoot, outputPath));
      if (metadata.isSymbolicLink() || !metadata.isFile()) {
        throw new Error("not a regular file");
      }
    } catch (error) {
      throw unavailableBuildOutput(outputPath, error);
    }
  }
  await assertRequiredRuntimeExports(packageRoot);

  const { selfCheck, runtimeDependencyNames } = packageMetadata(manifest);
  const requireFromTarget = createRequire(join(await realpath(packageRoot), "package.json"));
  for (const dependencyName of runtimeDependencyNames) {
    try {
      requireFromTarget.resolve(dependencyName);
    } catch (error) {
      if (isImportOnlyPackageResolution(error)) {
        continue;
      }
      if (
        isRecord(error) &&
        error.code === "MODULE_NOT_FOUND" &&
        (await isInstalledDeclarationDependency(requireFromTarget, dependencyName))
      ) {
        continue;
      }
      throw unresolvableRuntimeDependency(dependencyName, error);
    }
  }

  return selfCheck;
}
