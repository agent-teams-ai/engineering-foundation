import assert from "node:assert/strict";
import { lstatSync, readFileSync, readdirSync, readlinkSync, realpathSync } from "node:fs";
import { sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { resolveInstalledPublicKernel } from "./installed-public-kernel.ts";
import { row, text, type Campaign, type PreparedCase } from "./campaign-support.ts";
import { absent } from "./cold-custody.ts";

export interface ProcessIdentity {
  readonly pid: number;
  readonly ppid: number;
  readonly pgid: number;
  readonly session: number;
  readonly state: string;
  readonly start: string;
}

export interface ProcessReader {
  readonly effectiveUid: number;
  names(): readonly string[];
  uid(pid: number): number;
  identity(pid: number): ProcessIdentity | undefined;
  realpathCwd(pid: number): string;
  readlinkCwd(pid: number): string;
}

interface CwdReadFailure {
  readonly process: ProcessIdentity;
  readonly observedDirectoryUid: number;
  readonly operation: "realpath" | "readlink";
  readonly code: "ENOENT" | "EACCES" | "EPERM";
}

function processIdentity(pid: number): ProcessIdentity | undefined {
  try {
    const raw = readFileSync("/proc/" + pid + "/stat", "utf8");
    assert(raw.length < 16 * 1024);
    const fields = raw.slice(raw.lastIndexOf(")") + 2).split(" ");
    const start = fields[19],
      state = fields[0];
    assert(start !== undefined && /^[0-9]+$/u.test(start) && state?.length === 1);
    return {
      pid,
      ppid: Number(fields[1]),
      pgid: Number(fields[2]),
      session: Number(fields[3]),
      state,
      start,
    };
  } catch (error) {
    if (absent(error)) {
      return undefined;
    }
    throw error;
  }
}

const nativeProcesses: ProcessReader = {
  get effectiveUid() {
    const uid = process.geteuid?.();
    assert(uid !== undefined, "Effective process user must be observable");
    return uid;
  },
  names: () => readdirSync("/proc"),
  uid: (pid) => lstatSync("/proc/" + pid).uid,
  identity: processIdentity,
  realpathCwd: (pid) => realpathSync("/proc/" + pid + "/cwd"),
  readlinkCwd: (pid) => readlinkSync("/proc/" + pid + "/cwd"),
};

function cwdFailure(
  error: unknown,
  observed: ProcessIdentity,
  observedDirectoryUid: number,
  operation: CwdReadFailure["operation"],
  failures: CwdReadFailure[],
): void {
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  if (code !== "ENOENT" && code !== "EACCES" && code !== "EPERM") {
    throw error;
  }
  failures.push({ process: observed, observedDirectoryUid, operation, code });
}

export function recordedProcesses(value: unknown): readonly ProcessIdentity[] {
  assert(Array.isArray(value) && value.length > 0 && value.length <= 8192);
  return value.map((entry) => {
    const parsed = row(entry, "recorded process");
    const integer = (field: string): number => {
      const number = parsed[field];
      assert(typeof number === "number" && Number.isSafeInteger(number) && number >= 0);
      return number;
    };
    const pid = integer("pid");
    assert(pid > 0);
    const start = text(parsed["start"], "process start");
    assert(/^[0-9]+$/u.test(start));
    return {
      pid,
      ppid: integer("ppid"),
      pgid: integer("pgid"),
      session: integer("session"),
      state: text(parsed["state"], "process state"),
      start,
    };
  });
}
function processCwd(
  observed: ProcessIdentity,
  observedDirectoryUid: number,
  unresolved: ProcessIdentity[],
  failures: CwdReadFailure[],
  reader: ProcessReader,
): string | undefined {
  const pid = observed.pid;
  try {
    return reader.realpathCwd(pid);
  } catch (error) {
    cwdFailure(error, observed, observedDirectoryUid, "realpath", failures);
  }
  try {
    // Reading the proc link may succeed when traversing its target does not.
    return reader.readlinkCwd(pid);
  } catch (error) {
    cwdFailure(error, observed, observedDirectoryUid, "readlink", failures);
    const remaining = reader.identity(pid);
    if (remaining?.start === observed.start && remaining.state !== "Z") {
      unresolved.push(remaining);
    }
    return undefined;
  }
}

export function processObservation(
  root: string,
  prior: readonly ProcessIdentity[],
  reader: ProcessReader = nativeProcesses,
) {
  const rechecked = prior.map((previous) => ({
    previous,
    current: reader.identity(previous.pid) ?? null,
  }));
  const livePrior = rechecked.filter(({ previous, current }) => current?.start === previous.start);
  const ownedCwd: { process: ProcessIdentity; cwd: string }[] = [];
  const foreignUid: { pid: number; uid: number }[] = [];
  const unresolvedCwd: ProcessIdentity[] = [];
  const cwdReadFailures: CwdReadFailure[] = [];
  const names = reader.names().filter((name) => /^[1-9][0-9]*$/u.test(name));
  assert(names.length <= 8192, "Process census exceeds bound");
  for (const name of names) {
    const pid = Number(name);
    try {
      const uid = reader.uid(pid),
        observed = reader.identity(pid);
      if (observed === undefined) {
        continue;
      }
      if (uid !== reader.effectiveUid) {
        foreignUid.push({ pid, uid });
        continue;
      }
      const cwd = processCwd(observed, uid, unresolvedCwd, cwdReadFailures, reader);
      if (cwd === undefined) {
        continue;
      }
      if (reader.identity(pid)?.start !== observed.start) {
        continue;
      }
      if (cwd === root || cwd === root + " (deleted)" || cwd.startsWith(root + sep)) {
        ownedCwd.push({ process: observed, cwd });
      }
    } catch (error) {
      if (!absent(error)) {
        throw error;
      }
    }
  }
  return {
    observedAt: new Date().toISOString(),
    rechecked,
    livePrior,
    ownedCwd,
    foreignUid,
    unresolvedCwd,
    cwdReadFailures,
    scope:
      "Every previously attributed PID/start plus the current effective-user cwd census; no complete host/process-tree visibility claim.",
  };
}
export async function settledProcesses(
  campaign: Campaign,
  selected: PreparedCase,
  label: string,
  prior: readonly ProcessIdentity[],
): Promise<void> {
  let observation = processObservation(selected.root, prior);
  campaign.record(label + "-processes-first", observation);
  const deadline = Date.now() + 10_000;
  while (
    (observation.livePrior.length > 0 ||
      observation.ownedCwd.length > 0 ||
      observation.unresolvedCwd.length > 0) &&
    Date.now() < deadline
  ) {
    await delay(250);
    observation = processObservation(selected.root, prior);
  }
  campaign.record(label + "-processes-final", observation);
  assert.equal(
    observation.livePrior.length,
    0,
    "Attributed child remains; preserve owner evidence",
  );
  assert.equal(observation.ownedCwd.length, 0, "An owned-user process still uses the consumer");
  assert.equal(observation.unresolvedCwd.length, 0, "A live owned-user cwd could not be observed");
}
export async function idleBarrier(campaign: Campaign, root: string, label: string): Promise<void> {
  const { entrypointURL } = resolveInstalledPublicKernel(campaign.controllerInstallation);
  const exports: unknown = await import(entrypointURL);
  const inspect = row(exports, "public kernel")["inspectKnownFileTransactionBarrier"];
  assert(typeof inspect === "function", "Public barrier inspector required");
  const observed: unknown = await Reflect.apply(inspect, undefined, [{ consumerRoot: root }]);
  const barrier = row(observed, "actual public barrier");
  campaign.record(label, barrier);
  assert.equal(barrier["state"], "idle", "Existing recovery owner must settle the RM barrier");
}
