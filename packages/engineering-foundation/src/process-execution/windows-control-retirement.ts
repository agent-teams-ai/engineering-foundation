import { lstatSync, rmdirSync, unlinkSync } from "node:fs";
import { join } from "node:path";

const CONTROL_ROOT_REMOVE_RETRIES = 3;
const CONTROL_ROOT_REMOVE_RETRY_DELAY_MS = 50;
const controlRootRetryWait = new Int32Array(new SharedArrayBuffer(4));
const TRANSIENT_CONTROL_ROOT_REMOVE_CODES = new Set([
  "EBUSY",
  "EMFILE",
  "ENFILE",
  "ENOTEMPTY",
  "EPERM",
]);
const CONTROL_FILES = ["request.json", "cancel", "launched", "contained", "contained.tmp"];

function missingEntry(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

function removeControlEntries(root: string): void {
  const metadata = lstatSync(root);
  if (metadata.isSymbolicLink() || !metadata.isDirectory()) {
    throw new Error("Windows control root must be a physical directory.");
  }
  // This private protocol owns only these files, including an unpublished marker.
  // The root observation is not atomic protection against hostile same-uid changes.
  for (const name of CONTROL_FILES) {
    try {
      unlinkSync(join(root, name));
    } catch (error) {
      if (!missingEntry(error)) {
        throw error;
      }
    }
  }
  // Unexpected entries stay owned by their creator and prevent successful retirement.
  rmdirSync(root);
  assertControlRootRetired(root);
}

function assertControlRootRetired(root: string): void {
  try {
    lstatSync(root);
  } catch (error) {
    if (missingEntry(error)) {
      return;
    }
    throw error;
  }
  throw new Error("Windows control directory remains after removal.");
}

export function removeWindowsControlRoot(root: string): void {
  for (let retry = 0; retry <= CONTROL_ROOT_REMOVE_RETRIES; retry += 1) {
    try {
      removeControlEntries(root);
      return;
    } catch (error) {
      if (missingEntry(error)) {
        assertControlRootRetired(root);
        return;
      }
      if (
        retry === CONTROL_ROOT_REMOVE_RETRIES ||
        !(error instanceof Error) ||
        !("code" in error) ||
        typeof error.code !== "string" ||
        !TRANSIENT_CONTROL_ROOT_REMOVE_CODES.has(error.code)
      ) {
        throw error;
      }
      Atomics.wait(controlRootRetryWait, 0, 0, CONTROL_ROOT_REMOVE_RETRY_DELAY_MS);
    }
  }
}
