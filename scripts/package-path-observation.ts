import { constants, realpath as callbackRealpath, type BigIntStats } from "node:fs";
import { lstat, open, type FileHandle } from "node:fs/promises";
import { dirname, isAbsolute, resolve as resolvePath } from "node:path";

const MAX_COMPONENTS = 64;
const bounded = (value: string, limit = 512): string => value.slice(0, limit);

function errorObservation(error: unknown): Record<string, unknown> {
  try {
    if (typeof error !== "object" || error === null) {
      return { type: typeof error };
    }
    const value = error as Record<string, unknown>;
    return {
      name: typeof value["name"] === "string" ? bounded(value["name"], 80) : undefined,
      code: typeof value["code"] === "string" ? bounded(value["code"], 80) : undefined,
      message: typeof value["message"] === "string" ? bounded(value["message"]) : undefined,
    };
  } catch {
    return { observationError: "error-formatting-unavailable" };
  }
}

function snapshot(metadata: BigIntStats): Record<string, string> {
  return {
    kind: metadata.isSymbolicLink()
      ? "symlink"
      : metadata.isFile()
        ? "file"
        : metadata.isDirectory()
          ? "directory"
          : "other",
    dev: metadata.dev.toString(),
    ino: metadata.ino.toString(),
    mode: metadata.mode.toString(),
    nlink: metadata.nlink.toString(),
    size: metadata.size.toString(),
    mtimeNs: metadata.mtimeNs.toString(),
    ctimeNs: metadata.ctimeNs.toString(),
  };
}

function sameIdentity(left: BigIntStats, right: BigIntStats): boolean {
  return left.dev === right.dev && left.ino === right.ino;
}

function sameSnapshot(left: BigIntStats, right: BigIntStats): boolean {
  return (
    sameIdentity(left, right) &&
    left.mode === right.mode &&
    left.nlink === right.nlink &&
    left.size === right.size &&
    left.mtimeNs === right.mtimeNs &&
    left.ctimeNs === right.ctimeNs
  );
}

function components(path: string): readonly string[] | undefined {
  const paths: string[] = [];
  let current = path;
  for (let count = 0; count < MAX_COMPONENTS; count++) {
    paths.push(current);
    const parent = dirname(current);
    if (parent === current) {
      return paths;
    }
    current = parent;
  }
  return undefined;
}

function portableRealpath(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    callbackRealpath(path, (error, physical) => {
      if (error === null) {
        resolve(physical);
      } else {
        reject(error);
      }
    });
  });
}

// Private qualification evidence only. No returned observation admits a path.
export async function observePackagePath(
  expectedPath: string,
  inspectedLeaf?: BigIntStats,
): Promise<Record<string, unknown>> {
  const observation: Record<string, unknown> = {
    observation: "post-failure; not an atomic rejected-path snapshot",
  };
  let handle: FileHandle | undefined;
  try {
    observation["expectedPath"] = bounded(expectedPath);
    if (!isAbsolute(expectedPath) || resolvePath(expectedPath) !== expectedPath) {
      observation["skipped"] = "expected-path-is-not-absolute-and-resolved";
      return observation;
    }
    const paths = components(expectedPath);
    if (paths === undefined) {
      observation["skipped"] = "path-exceeds-64-components";
      return observation;
    }
    const portablePath = await portableRealpath(expectedPath);
    const matchesExpected = portablePath === expectedPath;
    observation["portablePath"] = bounded(portablePath);
    observation["matchesExpected"] = matchesExpected;
    if (!matchesExpected) {
      observation["skipped"] = "portable-path-differs";
      return observation;
    }
    for (const path of paths.slice(1).toReversed()) {
      const metadata = await lstat(path, { bigint: true });
      if (metadata.isSymbolicLink() || !metadata.isDirectory()) {
        observation["skipped"] = "ancestor-is-not-a-physical-directory";
        observation["component"] = bounded(path);
        return observation;
      }
    }
    const before = await lstat(expectedPath, { bigint: true });
    observation["before"] = snapshot(before);
    if (before.isSymbolicLink() || !before.isFile()) {
      observation["skipped"] = "leaf-is-not-a-regular-file";
      return observation;
    }
    const flags =
      constants.O_RDONLY |
      (process.platform === "win32" ? 0 : constants.O_NOFOLLOW | constants.O_NONBLOCK);
    handle = await open(expectedPath, flags);
    const opened = await handle.stat({ bigint: true });
    observation["opened"] = snapshot(opened);
    const after = await lstat(expectedPath, { bigint: true });
    observation["after"] = snapshot(after);
    observation["regularFileObserved"] =
      opened.isFile() && after.isFile() && !after.isSymbolicLink();
    observation["sameIdentity"] = sameIdentity(before, opened) && sameIdentity(opened, after);
    observation["sameSnapshot"] = sameSnapshot(before, opened) && sameSnapshot(opened, after);
    if (inspectedLeaf !== undefined) {
      observation["beforeMatchesInspectedIdentity"] = sameIdentity(inspectedLeaf, before);
      observation["beforeMatchesInspectedSnapshot"] = sameSnapshot(inspectedLeaf, before);
    }
  } catch (error) {
    observation["error"] = errorObservation(error);
  } finally {
    if (handle !== undefined) {
      try {
        await handle.close();
        observation["closed"] = true;
      } catch (error) {
        observation["closed"] = false;
        observation["closeError"] = errorObservation(error);
      }
    }
  }
  return observation;
}
