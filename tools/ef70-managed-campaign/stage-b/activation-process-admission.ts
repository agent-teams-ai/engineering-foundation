import assert from "node:assert/strict";
import { sep } from "node:path";
import { row } from "../campaign-io.ts";
import { recordedProcesses, type ProcessIdentity } from "../cold-processes.ts";
import type { CwdReadResult } from "../hosted-cwd.ts";
import { ProcessObserverBudget } from "../process-observer-budget.ts";

export interface ActivationProcessIO {
  readonly effectiveUID: number | undefined;
  table(): readonly ProcessIdentity[];
  identity(pid: number): ProcessIdentity | undefined;
  status(pid: number): string;
  realpathCwd(pid: number): string;
  readlinkCwd(pid: number): string;
  hostedCwd(pid: number, beforeCommand: () => void): CwdReadResult;
  now(): number;
  record(name: string, value: unknown): void;
}

interface Binding {
  readonly current: ProcessIdentity | null;
  readonly effectiveUID: number | null;
}
interface BindingObservation {
  readonly phase: "census-selection" | "before-hosted" | "after-hosted" | "final-cwd";
  readonly process: ProcessIdentity;
  readonly expectedEffectiveUID: number;
  readonly checked: Binding;
  readonly final: ProcessIdentity | null;
}
interface AdmissionObservation {
  readonly effectiveUID: number;
  readonly priorRecheck: { prior: ProcessIdentity; current: ProcessIdentity | null }[];
  readonly bindingChecks: BindingObservation[];
  readonly freshCwdCensus: { pid: number; start: string; effectiveUID: number; cwd: string }[];
  readonly unresolvedCwd: ProcessIdentity[];
  readonly cwdReadFailures: {
    process: ProcessIdentity;
    effectiveUID: number;
    operation: "realpath" | "readlink";
    code: string;
  }[];
  readonly hostedCwdReads: {
    process: ProcessIdentity;
    effectiveUID: number;
    result: CwdReadResult;
  }[];
  foreignUIDCount: number;
  currentProcess: ProcessIdentity | null;
}

function code(error: unknown): unknown {
  return error instanceof Error && "code" in error ? error.code : undefined;
}

function effectiveUID(pid: number, io: ActivationProcessIO): number {
  const status = io.status(pid);
  assert(status.length <= 128 * 1024, "Process status exceeds its observation bound");
  const matches = [...status.matchAll(/^Uid:\s+([0-9]+)\s+([0-9]+)\s+([0-9]+)\s+([0-9]+)\s*$/gmu)];
  assert.equal(matches.length, 1, "Process effective UID could not be observed");
  const uid = Number(matches[0]?.[2]);
  assert(Number.isSafeInteger(uid) && uid >= 0, "Process effective UID is invalid");
  return uid;
}

function binding(pid: number, io: ActivationProcessIO): Binding {
  const current = io.identity(pid) ?? null;
  if (current === null || current.state === "Z") {
    return { current, effectiveUID: null };
  }
  try {
    return { current, effectiveUID: effectiveUID(pid, io) };
  } catch (error) {
    if (code(error) === "ENOENT") {
      const remaining = io.identity(pid) ?? null;
      if (remaining === null || remaining.state === "Z") {
        return { current: remaining, effectiveUID: null };
      }
    }
    throw error;
  }
}

function bound(
  observed: ProcessIdentity,
  uid: number,
  observation: AdmissionObservation,
  io: ActivationProcessIO,
  phase: BindingObservation["phase"],
): boolean {
  const checked = binding(observed.pid, io);
  const final = io.identity(observed.pid) ?? null;
  observation.bindingChecks.push({
    phase,
    process: observed,
    expectedEffectiveUID: uid,
    checked,
    final,
  });
  if (
    checked.current?.pid === observed.pid &&
    checked.current.start === observed.start &&
    checked.current.state !== "Z" &&
    checked.effectiveUID === uid &&
    final?.pid === observed.pid &&
    final.start === observed.start &&
    final.state !== "Z"
  ) {
    return true;
  }
  if (final !== null && final.state !== "Z") {
    observation.unresolvedCwd.push(final);
  }
  return false;
}

function readFailure(
  error: unknown,
  process: ProcessIdentity,
  observation: AdmissionObservation,
  operation: "realpath" | "readlink",
): string {
  const failure = code(error);
  if (failure !== "ENOENT" && failure !== "EACCES" && failure !== "EPERM") {
    throw error;
  }
  observation.cwdReadFailures.push({
    process,
    effectiveUID: observation.effectiveUID,
    operation,
    code: failure,
  });
  return failure;
}

function cwd(
  process: ProcessIdentity,
  observation: AdmissionObservation,
  io: ActivationProcessIO,
  budget: ProcessObserverBudget,
): string | undefined {
  let realpathCode: string;
  try {
    return io.realpathCwd(process.pid);
  } catch (error) {
    realpathCode = readFailure(error, process, observation, "realpath");
  }
  let readlinkCode: string;
  try {
    return io.readlinkCwd(process.pid);
  } catch (error) {
    readlinkCode = readFailure(error, process, observation, "readlink");
  }
  if (realpathCode !== "ENOENT" && readlinkCode !== "ENOENT") {
    if (!bound(process, observation.effectiveUID, observation, io, "before-hosted")) {
      return undefined;
    }
    budget.assertSettled();
    budget.select();
    const result = budget.observed(
      { pid: process.pid, start: process.start, uid: observation.effectiveUID },
      io.hostedCwd(process.pid, () => budget.check("before-activation-hosted-command")),
    );
    observation.hostedCwdReads.push({
      process,
      effectiveUID: observation.effectiveUID,
      result,
    });
    if (!bound(process, observation.effectiveUID, observation, io, "after-hosted")) {
      return undefined;
    }
    if (result.outcome === "observed" && typeof result.cwd === "string") {
      return result.cwd;
    }
  }
  const remaining = io.identity(process.pid);
  if (remaining !== undefined && remaining.state !== "Z") {
    observation.unresolvedCwd.push(remaining);
  }
  return undefined;
}

function census(
  consumer: string,
  observation: AdmissionObservation,
  io: ActivationProcessIO,
  budget: ProcessObserverBudget,
): void {
  budget.check("before-activation-census");
  const processes = io.table();
  assert(processes.length <= 8192, "Process census exceeds its observation bound");
  for (const process of processes) {
    budget.check("before-activation-census-entry");
    observation.currentProcess = process;
    const selected = binding(process.pid, io);
    if (selected.current === null || selected.current.state === "Z") {
      continue;
    }
    assert(typeof selected.effectiveUID === "number", "A live process effective UID is required");
    if (!bound(process, selected.effectiveUID, observation, io, "census-selection")) {
      continue;
    }
    if (selected.effectiveUID !== observation.effectiveUID) {
      observation.foreignUIDCount += 1;
      continue;
    }
    const path = cwd(process, observation, io, budget);
    if (
      path === undefined ||
      !bound(process, observation.effectiveUID, observation, io, "final-cwd")
    ) {
      continue;
    }
    observation.freshCwdCensus.push({
      pid: process.pid,
      start: process.start,
      effectiveUID: observation.effectiveUID,
      cwd: path,
    });
    assert(
      path !== consumer && path !== consumer + " (deleted)" && !path.startsWith(consumer + sep),
      "A process still uses this disposable consumer; reconcile it before the case.",
    );
  }
  observation.currentProcess = null;
  budget.check("after-activation-census");
}

function retentionFailure(primary: unknown, secondary: unknown): AggregateError {
  return new AggregateError(
    [primary, secondary],
    "Activation process admission failed and its failure evidence could not be retained",
    { cause: primary },
  );
}

/** A single immediate admission census, not settlement, retry or product execution. */
export function assertActivationProcesses(
  consumer: string,
  priorValues: unknown,
  ownerValue: unknown,
  io: ActivationProcessIO,
): void {
  const budget = new ProcessObserverBudget(io.now, (sequence, attempt) => {
    io.record("prior-process-cwd-attempt-" + sequence + ".json", attempt);
  });
  const uid = io.effectiveUID;
  assert(
    typeof uid === "number" && Number.isSafeInteger(uid) && uid >= 0,
    "A real Linux effective UID is required",
  );
  const observation: AdmissionObservation = {
    effectiveUID: uid,
    priorRecheck: [],
    bindingChecks: [],
    freshCwdCensus: [],
    unresolvedCwd: [],
    cwdReadFailures: [],
    hostedCwdReads: [],
    foreignUIDCount: 0,
    currentProcess: null,
  };
  try {
    budget.check("before-activation-prior-recheck");
    const priorProcesses = recordedProcesses(priorValues);
    const owner = row(ownerValue, "actual cold controller");
    assert(
      priorProcesses.some((prior) => prior.pid === owner["pid"] && prior.start === owner["start"]),
      "Cold process capture does not bind its actual owner.",
    );
    for (const prior of priorProcesses) {
      budget.check("before-activation-prior-identity");
      const current = io.identity(prior.pid) ?? null;
      observation.priorRecheck.push({ prior, current });
      assert(
        current?.start !== prior.start,
        "An observed prior process remains; owner reconciliation is required.",
      );
    }
    census(consumer, observation, io, budget);
    io.record("prior-process-recheck.json", {
      exhaustive: false,
      ...observation,
      observer: budget.snapshot(),
      boundary:
        "Prior PID/start identities refuse immediately. The fresh census selects the effective UID from proc status, not directory ownership; no complete-host or detached-tree termination claim.",
    });
    budget.check("after-activation-admission-record");
    assert.equal(
      observation.unresolvedCwd.length,
      0,
      "A live same-effective-UID cwd remains unknown",
    );
    budget.assertSettled();
  } catch (error) {
    try {
      io.record("prior-process-recheck-failed.json", {
        ...observation,
        observer: budget.snapshot(),
        error: error instanceof Error ? error.message : String(error),
      });
    } catch (retentionError) {
      throw retentionFailure(error, retentionError);
    }
    throw error;
  }
}
