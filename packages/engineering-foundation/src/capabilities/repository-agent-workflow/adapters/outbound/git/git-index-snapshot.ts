import { constants, copyFile, lstat, mkdtemp, rmdir, unlink, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { ExecuteWorkflowProcess } from "../../../application/ports/process-execution.js";

async function removeGitIndexSnapshot(owned: string): Promise<void> {
  try {
    const metadata = await lstat(owned);
    if (metadata.isSymbolicLink() || !metadata.isDirectory()) {
      throw new Error("Git index snapshot cleanup requires a physical directory.");
    }
    for (const name of ["index", "index.lock", "index~pid.lock"]) {
      await unlink(join(owned, name)).catch((error: unknown) => {
        if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
          throw error;
        }
      });
    }
    await rmdir(owned);
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
      throw error;
    }
  }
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
  const admitted = new Set<ReturnType<ExecuteWorkflowProcess>>();
  let acceptingReads = true;
  try {
    const snapshot = join(owned, "index");
    if (metadata !== null) {
      await copyFile(indexPath, snapshot, constants.COPYFILE_EXCL);
      // A fresh copy timestamp can hide same-size edits that Git considers racy
      // against the original index timestamp. Round down, never newer than it.
      await utimes(snapshot, metadata.atime, Math.floor(metadata.mtimeMs) / 1_000);
    }
    const read: ExecuteWorkflowProcess = (command, args, options) => {
      if (!acceptingReads) {
        return Promise.reject(new Error("Git index snapshot is closed to new reads."));
      }
      const environment = { ...options.environment };
      // Append forced names last even when callers supplied both Windows casings.
      delete environment.GIT_OPTIONAL_LOCKS;
      delete environment.GIT_INDEX_FILE;
      const execution = execute(command, args, {
        ...options,
        environment: { ...environment, GIT_OPTIONAL_LOCKS: "0", GIT_INDEX_FILE: snapshot },
      });
      admitted.add(execution);
      void execution.then(
        () => admitted.delete(execution),
        () => admitted.delete(execution),
      );
      return execution;
    };
    return await operation(read);
  } finally {
    acceptingReads = false;
    await Promise.allSettled(admitted);
    await removeGitIndexSnapshot(owned);
  }
}
