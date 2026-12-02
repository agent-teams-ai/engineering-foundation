import type { BigIntStats } from "node:fs";
import { writeSync } from "node:fs";
import { lstat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { withGitIndexSnapshot } from "../../packages/engineering-foundation/dist/capabilities/repository-agent-workflow/adapters/outbound/git/git-index-snapshot.js";
import type { ExecuteWorkflowProcess } from "../../packages/engineering-foundation/dist/capabilities/repository-agent-workflow/application/ports/process-execution.js";

const observation = "isolated post-failure owner control; not the original CLI cleanup";
const marker = "owned-index-operation-returned";
const bounded = (value: string, limit = 512) => value.slice(0, limit);

function errorObservation(error: unknown): readonly Record<string, unknown>[] {
  try {
    const causes: Record<string, unknown>[] = [];
    for (let depth = 0; depth < 3; depth += 1) {
      const value =
        typeof error === "object" && error !== null
          ? (error as Record<string, unknown>)
          : undefined;
      const text = (key: string, limit: number) =>
        typeof value?.[key] === "string" ? bounded(value[key], limit) : undefined;
      causes.push({
        type: typeof error,
        name: text("name", 80),
        code: text("code", 80),
        syscall: text("syscall", 80),
        path: text("path", 512),
        message: text("message", 512),
      });
      if (value === undefined || !Object.hasOwn(value, "cause")) {
        break;
      }
      error = value["cause"];
    }
    return causes;
  } catch {
    return [{ observationError: "error-formatting-unavailable" }];
  }
}

function snapshot(metadata: BigIntStats) {
  return {
    kind: metadata.isSymbolicLink()
      ? "symlink"
      : metadata.isDirectory()
        ? "directory"
        : metadata.isFile()
          ? "file"
          : "other",
    dev: bounded(metadata.dev.toString(), 80),
    ino: bounded(metadata.ino.toString(), 80),
    mode: bounded(metadata.mode.toString(), 80),
    nlink: bounded(metadata.nlink.toString(), 80),
    size: bounded(metadata.size.toString(), 80),
    mtimeNs: bounded(metadata.mtimeNs.toString(), 80),
    ctimeNs: bounded(metadata.ctimeNs.toString(), 80),
  };
}

function admittedSnapshot(value: unknown): string {
  if (typeof value !== "string" || !isAbsolute(value) || resolve(value) !== value) {
    throw new Error("Owner did not supply an absolute resolved snapshot path.");
  }
  const directory = dirname(value);
  const prefix = "foundation-changed-index-";
  if (
    basename(value) !== "index" ||
    resolve(dirname(directory)) !== resolve(tmpdir()) ||
    !basename(directory).startsWith(prefix) ||
    basename(directory).length === prefix.length
  ) {
    throw new Error("Owner snapshot path is outside the expected temporary namespace.");
  }
  return value;
}

async function ownedPathObservation(path: string | undefined): Promise<Record<string, unknown>> {
  const result: Record<string, unknown> = { observation: "post-failure; non-atomic metadata" };
  if (path === undefined) {
    return { ...result, unavailable: "owner path was not observed" };
  }
  const directory = dirname(admittedSnapshot(path));
  result["directoryPath"] = bounded(directory);
  try {
    const metadata = await lstat(directory, { bigint: true });
    result["directory"] = snapshot(metadata);
    if (metadata.isSymbolicLink() || !metadata.isDirectory()) {
      return result;
    }
  } catch (error) {
    return { ...result, directoryError: errorObservation(error) };
  }
  for (const name of ["index", "index.lock"]) {
    try {
      result[name] = snapshot(await lstat(join(directory, name), { bigint: true }));
    } catch (error) {
      result[name] = { error: errorObservation(error) };
    }
  }
  return result;
}

async function observeOwner(): Promise<Record<string, unknown>> {
  const root = process.argv[2];
  if (
    process.argv.length !== 3 ||
    typeof root !== "string" ||
    !isAbsolute(root) ||
    resolve(root) !== root ||
    process.versions["bun"] === undefined
  ) {
    throw new Error(
      "The owner control requires its admitted Bun host and an absolute fixture root.",
    );
  }
  const calls = { lookup: { admitted: 0, settled: 0 }, read: { admitted: 0, settled: 0 } };
  let portRefused = false;
  let path: string | undefined;
  let callbackEntered = false;
  let callbackSettled = false;
  let callbackFailed = false;
  let callbackError: unknown;
  let ownerFailed = false;
  let ownerReturned = false;
  let ownerError: unknown;
  let valueMatched = false;
  const execute: ExecuteWorkflowProcess = (command, args, options) => {
    let selected: typeof calls.lookup;
    let stdout = "";
    try {
      if (
        command === "git" &&
        args.length === 4 &&
        ["--no-optional-locks", "rev-parse", "--git-path", "index"].every(
          (value, index) => args[index] === value,
        ) &&
        options.cwd === root &&
        calls.lookup.admitted === 0
      ) {
        selected = calls.lookup;
        stdout = ".git/index\n";
      } else if (
        command === "foundation-index-observation-read" &&
        args.length === 0 &&
        options.cwd === root &&
        options.environment?.["GIT_OPTIONAL_LOCKS"] === "0" &&
        calls.lookup.settled === 1 &&
        calls.read.admitted === 0
      ) {
        path = admittedSnapshot(options.environment["GIT_INDEX_FILE"]);
        selected = calls.read;
      } else {
        throw new Error("The closed owner-control execute port refused an unexpected call.");
      }
    } catch (error) {
      portRefused = true;
      return Promise.reject(error);
    }
    selected.admitted += 1;
    return Promise.resolve({ exitCode: 0, stdout, stderr: "" }).then((value) => {
      selected.settled += 1;
      return value;
    });
  };
  try {
    const value = await withGitIndexSnapshot(execute, root, async (read) => {
      callbackEntered = true;
      try {
        await read("foundation-index-observation-read", [], { cwd: root });
        return marker;
      } catch (error) {
        callbackFailed = true;
        callbackError = error;
        throw error;
      } finally {
        callbackSettled = true;
      }
    });
    ownerReturned = true;
    valueMatched = value === marker;
  } catch (error) {
    ownerFailed = true;
    ownerError = error;
  }
  const completed =
    ownerReturned &&
    valueMatched &&
    callbackEntered &&
    callbackSettled &&
    !callbackFailed &&
    calls.lookup.admitted === 1 &&
    calls.lookup.settled === 1 &&
    calls.read.admitted === 1 &&
    calls.read.settled === 1;
  return {
    schemaVersion: 1,
    observation,
    outcome: portRefused
      ? "inconclusive"
      : completed
        ? "owner-fulfilled"
        : ownerFailed
          ? "owner-rejected"
          : "inconclusive",
    runtime: {
      bun: process.versions["bun"],
      node: process.versions.node,
      platform: process.platform,
    },
    calls,
    portRefused,
    callbackEntered,
    callbackSettled,
    callbackFailed,
    callbackError: callbackFailed ? errorObservation(callbackError) : undefined,
    ownerReturned,
    ownerFailed,
    valueMatched,
    ownerError: ownerFailed ? errorObservation(ownerError) : undefined,
    snapshotPath: path === undefined ? undefined : bounded(path),
    ownedState: ownerFailed ? await ownedPathObservation(path) : undefined,
  };
}

let report: Record<string, unknown>;
try {
  report = await observeOwner();
} catch (error) {
  report = {
    schemaVersion: 1,
    observation,
    outcome: "inconclusive",
    diagnosticError: errorObservation(error),
  };
}
try {
  let text = JSON.stringify(report);
  if (Buffer.byteLength(text, "utf8") > 16_383) {
    text = JSON.stringify({
      schemaVersion: 1,
      observation,
      outcome: "inconclusive",
      reason: "diagnostic-output-limit",
    });
  }
  writeSync(1, `${text}\n`);
} catch {
  process.exitCode = 1;
}
