import { constants, copyFile, lstat, mkdtemp, rm, rmdir, unlink, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ExecuteWorkflowProcess } from "../../../application/ports/process-execution.js";

async function removeOwnedSnapshot(owned: string): Promise<void> {
  if (process.platform !== "win32") {
    await rm(owned, { recursive: true });
    return;
  }
  const current = await lstat(owned);
  if (!current.isDirectory() || current.isSymbolicLink()) {
    throw new Error("Owned Git index snapshot is not a physical directory.");
  }
  // Git owns only the alternate index and its two optional lock-file names.
  for (const name of ["index", "index.lock", "index~pid.lock"]) {
    await unlink(join(owned, name)).catch((error: unknown) => {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
        throw error;
      }
    });
  }
  await rmdir(owned);
}

/** Git diff may refresh index bytes even with --no-optional-locks. Keep that IO private. */
export async function withGitIndexSnapshot<T>(
  execute: ExecuteWorkflowProcess,
  root: string,
  operation: (read: ExecuteWorkflowProcess) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const index = await execute("git", ["--no-optional-locks", "rev-parse", "--git-path", "index"], {
    cwd: root,
    strictUtf8: true,
    ...(signal === undefined ? {} : { signal }),
  });
  if (index.exitCode !== 0 || index.stdout.trim().length === 0) {
    throw new Error("Unable to locate the repository index for read-only changed scope.");
  }
  const indexPath = resolve(root, index.stdout.replace(/\r?\n$/u, ""));
  const metadata = await lstat(indexPath).catch((error: unknown) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") {
      return null;
    }
    throw error;
  });
  if (metadata !== null && (!metadata.isFile() || metadata.isSymbolicLink())) {
    throw new Error("Changed scope requires a regular repository index.");
  }
  const owned = await mkdtemp(join(tmpdir(), "foundation-changed-index-"));
  const pending = new Set<ReturnType<ExecuteWorkflowProcess>>();
  let accepting = true;
  try {
    const snapshot = join(owned, "index");
    if (metadata !== null) {
      await copyFile(indexPath, snapshot, constants.COPYFILE_EXCL);
      // A fresh copy timestamp can hide same-size edits that Git considers racy
      // against the original index timestamp. Round down, never newer than it.
      await utimes(snapshot, metadata.atime, Math.floor(metadata.mtimeMs) / 1_000);
    }
    const read: ExecuteWorkflowProcess = (command, args, options) => {
      if (!accepting) {
        return Promise.reject(new Error("Git index snapshot is already closing."));
      }
      const environment = { ...options.environment };
      // Append forced names last even when callers supplied both Windows casings.
      delete environment.GIT_OPTIONAL_LOCKS;
      delete environment.GIT_INDEX_FILE;
      const result = execute(command, args, {
        ...options,
        environment: { ...environment, GIT_OPTIONAL_LOCKS: "0", GIT_INDEX_FILE: snapshot },
      });
      pending.add(result);
      void result.then(
        () => pending.delete(result),
        () => pending.delete(result),
      );
      return result;
    };
    return await operation(read);
  } finally {
    accepting = false;
    // A rejected parallel read can settle the operation before its siblings stop.
    await Promise.allSettled(pending);
    await removeOwnedSnapshot(owned);
  }
}
