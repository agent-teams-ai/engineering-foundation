import assert from "node:assert/strict";
import { lstatSync, readFileSync, readdirSync, readlinkSync, realpathSync } from "node:fs";
import { join, sep } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { row, type Row } from "../ef70-managed-campaign/campaign-io.ts";
import { resolveInstalledPublicKernel } from "../ef70-managed-campaign/installed-public-kernel.ts";
import { hostedCwd, type CwdReadResult } from "../ef70-managed-campaign/hosted-cwd.ts";
import { ProcessObserverBudget } from "../ef70-managed-campaign/process-observer-budget.ts";
import { AdoptionEvidence, errorObservation, invoke } from "./evidence.ts";
import { bytes, localEvidenceInventory, rootIdentity, sha256, text } from "./files.ts";
import { absent, observerBudget, observerFailure } from "./process-observation-evidence.ts";

export interface ProcessIdentity {
  readonly pid: number;
  readonly ppid: number;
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
  hostedCwd?(pid: number, beforeCommand?: () => void): CwdReadResult;
}
interface CwdReadFailure {
  readonly process: ProcessIdentity;
  readonly observedDirectoryUid: number;
  readonly operation: "realpath" | "readlink";
  readonly code: "ENOENT" | "ESRCH" | "EACCES" | "EPERM";
}
interface HostedProcessObservation {
  readonly process: ProcessIdentity;
  readonly observedDirectoryUid: number;
  readonly before: ProcessIdentity | null;
  readonly beforeUid: number | null;
  readonly after?: ProcessIdentity | null;
  readonly afterUid?: number | null;
  readonly result?: CwdReadResult;
  readonly accepted: boolean;
}
interface CwdObservations {
  readonly unknown: Row[];
  readonly failures: CwdReadFailure[];
  readonly hostedReads: HostedProcessObservation[];
  readonly budget: ProcessObserverBudget;
}
export function processIdentity(pid: number): ProcessIdentity | undefined {
  try {
    const source = readFileSync("/proc/" + pid + "/stat", "utf8");
    assert(source.length <= 16 * 1024);
    const fields = source.slice(source.lastIndexOf(")") + 2).split(" ");
    const start = text(fields[19], "Observed process start"),
      state = text(fields[0], "Process state");
    assert(/^[0-9]+$/u.test(start) && state.length === 1);
    const ppid = Number(fields[1]);
    assert(Number.isSafeInteger(ppid) && ppid >= 0);
    return { pid, ppid, state, start };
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
  hostedCwd: (pid, beforeCommand) => hostedCwd(pid, undefined, beforeCommand),
};
// A failed helper belongs to this reader, not to the target PID that it inspected.
// Preserve the first exact shared budget for the lifetime of this launcher reader.
// Successful and unattempted observations never enter this bounded custody latch.
const uncertainHelpers = new WeakMap<ProcessReader, ProcessObserverBudget>();
function retainedHelperObserver(reader: ProcessReader) {
  return uncertainHelpers.get(reader)?.snapshot() ?? null;
}
function assertHelperCustody(reader: ProcessReader, budget: ProcessObserverBudget): void {
  budget.assertSettled();
  uncertainHelpers.get(reader)?.assertSettled();
}
function cwdFailure(
  error: unknown,
  observed: ProcessIdentity,
  observedDirectoryUid: number,
  operation: CwdReadFailure["operation"],
  failures: CwdReadFailure[],
): CwdReadFailure["code"] {
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  if (code !== "ENOENT" && code !== "ESRCH" && code !== "EACCES" && code !== "EPERM") {
    throw error;
  }
  failures.push({ process: observed, observedDirectoryUid, operation, code });
  return code;
}
function matchesLiveProcess(
  expected: ProcessIdentity,
  current: ProcessIdentity | null,
  expectedUid: number,
  currentUid: number | null,
): boolean {
  return (
    current?.pid === expected.pid &&
    current.start === expected.start &&
    current.state !== "Z" &&
    currentUid === expectedUid
  );
}
function retainUnknown(current: ProcessIdentity | null, observations: CwdObservations): void {
  if (current !== null && current.state !== "Z") {
    observations.unknown.push({
      pid: current.pid,
      process: current,
      error: {
        name: "Error",
        message: "A live cwd observation has no stable UID/PID/start binding",
      },
    });
  }
}
function currentCwdIsBound(
  observed: ProcessIdentity,
  observedDirectoryUid: number,
  observations: CwdObservations,
  reader: ProcessReader,
): boolean {
  const current = reader.identity(observed.pid) ?? null;
  const currentUid = current === null ? null : reader.uid(observed.pid);
  if (matchesLiveProcess(observed, current, observedDirectoryUid, currentUid)) {
    return true;
  }
  retainUnknown(current, observations);
  return false;
}
function hostedProcessCwd(
  observed: ProcessIdentity,
  observedDirectoryUid: number,
  observations: CwdObservations,
  reader: ProcessReader,
): string | undefined {
  const pid = observed.pid;
  const before = reader.identity(pid) ?? null;
  const beforeUid = before === null ? null : reader.uid(pid);
  if (!matchesLiveProcess(observed, before, observedDirectoryUid, beforeUid)) {
    observations.hostedReads.push({
      process: observed,
      observedDirectoryUid,
      before,
      beforeUid,
      accepted: false,
    });
    retainUnknown(before, observations);
    return undefined;
  }
  if (uncertainHelpers.has(reader)) {
    observations.hostedReads.push({
      process: observed,
      observedDirectoryUid,
      before,
      beforeUid,
      accepted: false,
    });
    retainUnknown(before, observations);
    return undefined;
  }
  assert(reader.hostedCwd !== undefined);
  observations.budget.select();
  let result: CwdReadResult;
  try {
    result = observations.budget.observed(
      { pid, start: observed.start, uid: observedDirectoryUid },
      reader.hostedCwd(pid, () => observations.budget.check("before-hosted-command")),
    );
  } finally {
    if (observations.budget.snapshot().unresolvedHelperAttempts.length > 0) {
      // Do not replace the first raw/cause history with a later empty census.
      if (!uncertainHelpers.has(reader)) {
        uncertainHelpers.set(reader, observations.budget);
      }
    }
  }
  const after = reader.identity(pid) ?? null;
  const afterUid = after === null ? null : reader.uid(pid);
  const accepted =
    matchesLiveProcess(observed, after, observedDirectoryUid, afterUid) &&
    result.outcome === "observed" &&
    typeof result.cwd === "string";
  observations.hostedReads.push({
    process: observed,
    observedDirectoryUid,
    before,
    beforeUid,
    after,
    afterUid,
    result,
    accepted,
  });
  if (accepted) {
    return result.cwd;
  }
  retainUnknown(after, observations);
  return undefined;
}
function permissionFailure(code: CwdReadFailure["code"]): boolean {
  return code === "EACCES" || code === "EPERM";
}
function observedCwd(
  observed: ProcessIdentity,
  observedDirectoryUid: number,
  observations: CwdObservations,
  reader: ProcessReader,
): string | undefined {
  let realpathCode: CwdReadFailure["code"];
  try {
    return reader.realpathCwd(observed.pid);
  } catch (error) {
    realpathCode = cwdFailure(
      error,
      observed,
      observedDirectoryUid,
      "realpath",
      observations.failures,
    );
  }
  try {
    return reader.readlinkCwd(observed.pid);
  } catch (error) {
    const readlinkCode = cwdFailure(
      error,
      observed,
      observedDirectoryUid,
      "readlink",
      observations.failures,
    );
    if (
      permissionFailure(realpathCode) &&
      permissionFailure(readlinkCode) &&
      reader.hostedCwd !== undefined
    ) {
      return hostedProcessCwd(observed, observedDirectoryUid, observations, reader);
    }
    const current = reader.identity(observed.pid);
    assert(
      current?.start !== observed.start || current.state === "Z",
      "A live owned-user cwd is unobservable",
    );
    retainUnknown(current ?? null, observations);
    return undefined;
  }
}
export function processCensus(
  roots: readonly string[],
  prior: readonly ProcessIdentity[] = [],
  reader: ProcessReader = nativeProcesses,
  budget: ProcessObserverBudget = new ProcessObserverBudget(),
) {
  budget.check("before-census");
  const rechecked = prior.map((previous) => ({
    previous,
    current: reader.identity(previous.pid) ?? null,
  }));
  const livePrior = rechecked.filter(({ previous, current }) => current?.start === previous.start);
  const ownedCwd: Row[] = [],
    foreignUid: Row[] = [],
    unknown: Row[] = [];
  const cwdReadFailures: CwdReadFailure[] = [];
  const hostedCwdReads: HostedProcessObservation[] = [];
  const observations: CwdObservations = {
    unknown,
    failures: cwdReadFailures,
    hostedReads: hostedCwdReads,
    budget,
  };
  const names = reader.names().filter((name) => /^[1-9][0-9]*$/u.test(name));
  assert(names.length <= 8192);
  for (const name of names) {
    budget.check("before-census-entry");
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
      const cwd = observedCwd(observed, uid, observations, reader);
      if (cwd === undefined || !currentCwdIsBound(observed, uid, observations, reader)) {
        continue;
      }
      if (
        roots.some(
          (root) => cwd === root || cwd === root + " (deleted)" || cwd.startsWith(root + sep),
        )
      ) {
        ownedCwd.push({ process: observed, cwd });
      }
    } catch (error) {
      if (budget.snapshot().violation !== null) {
        // Preserve a writer error and its cause; ENOENT here is not target disappearance.
        throw error;
      }
      if (!absent(error)) {
        unknown.push({ pid, error: errorObservation(error) });
      }
    }
  }
  budget.check("after-census");
  const retained = retainedHelperObserver(reader);
  if (retained !== null) {
    unknown.push({
      error: { name: "Error", message: "Hosted cwd helper custody remains uncertain" },
      observer: retained,
    });
  }
  return {
    observedAt: new Date().toISOString(),
    roots,
    rechecked,
    livePrior,
    ownedCwd,
    foreignUid,
    unknown,
    cwdReadFailures,
    hostedCwdReads,
    observer: budget.snapshot(),
    retainedHelperObserver: retained,
    scope:
      "Previously attributed PID/start identities, retained helper custody and current effective-user cwd census; not complete host/process-tree visibility.",
  };
}
export function isProcessCensusSettled(census: ReturnType<typeof processCensus>): boolean {
  return (
    census.livePrior.length === 0 &&
    census.ownedCwd.length === 0 &&
    census.unknown.length === 0 &&
    census.observer.unresolvedHelperAttempts.length === 0 &&
    census.observer.violation === null &&
    census.observer.retentionFailure === null &&
    census.retainedHelperObserver === null
  );
}
interface ObservationDependencies {
  readonly reader: ProcessReader;
  now(): number;
}
interface SettlementDependencies extends ObservationDependencies {
  wait(milliseconds: number): Promise<void>;
}
type SettlementEvidence = Pick<AdoptionEvidence, "record"> & {
  readonly config: {
    readonly consumer: string;
    readonly roots: { readonly root: string };
  };
};
export function assertNoOwnedProcesses(
  evidence: Pick<AdoptionEvidence, "record">,
  roots: readonly string[],
  label: string,
  dependencies: ObservationDependencies = {
    reader: nativeProcesses,
    now: () => performance.now(),
  },
): void {
  const budget = observerBudget(evidence, label, dependencies.now);
  let census: ReturnType<typeof processCensus> | undefined;
  try {
    census = processCensus(roots, [], dependencies.reader, budget);
    evidence.record(label, census);
    budget.check("after-retirement-census-record");
    assertHelperCustody(dependencies.reader, budget);
    assert.equal(census.ownedCwd.length, 0);
    assert.equal(census.unknown.length, 0);
  } catch (error) {
    observerFailure(
      evidence,
      label,
      () => ({
        observer: budget.snapshot(),
        retainedHelperObserver: retainedHelperObserver(dependencies.reader),
        lastObservation: census ?? null,
      }),
      error,
    );
  }
}
export async function requireSettled(
  evidence: SettlementEvidence,
  prior: readonly ProcessIdentity[],
  label: string,
  dependencies: SettlementDependencies = {
    reader: nativeProcesses,
    now: () => performance.now(),
    wait: delay,
  },
): Promise<void> {
  const roots = [evidence.config.consumer, evidence.config.roots.root];
  const budget = observerBudget(evidence, label, dependencies.now);
  let census: ReturnType<typeof processCensus> | undefined;
  try {
    census = processCensus(roots, prior, dependencies.reader, budget);
    evidence.record(label + "-processes-first", census);
    budget.check("after-first-record");
    while (
      census.retainedHelperObserver === null &&
      (census.livePrior.length > 0 || census.ownedCwd.length > 0 || census.unknown.length > 0)
    ) {
      budget.check("before-reconciliation-wait");
      await dependencies.wait(250);
      census = processCensus(roots, prior, dependencies.reader, budget);
    }
    evidence.record(label + "-processes-final", census);
    budget.check("after-final-record");
    assertHelperCustody(dependencies.reader, budget);
    assert.equal(census.livePrior.length, 0, "Previously attributed process remains");
    assert.equal(census.ownedCwd.length, 0, "Owned-user process still uses selected roots");
    assert.equal(census.unknown.length, 0, "Process custody remains unobservable");
  } catch (error) {
    observerFailure(
      evidence,
      label,
      () => ({
        observer: budget.snapshot(),
        retainedHelperObserver: retainedHelperObserver(dependencies.reader),
        lastObservation: census ?? null,
      }),
      error,
    );
  }
}
export async function publicBarrier(installation: string, consumer: string): Promise<Row> {
  const { entrypointURL } = resolveInstalledPublicKernel(installation);
  const kernel = row(await import(entrypointURL), "Authenticated public kernel");
  return row(
    await invoke(kernel, "inspectKnownFileTransactionBarrier", [{ consumerRoot: consumer }]),
    "Actual public barrier",
  );
}
export function retainedDebt(evidence: AdoptionEvidence): Row {
  const { consumer, roots, environment } = evidence.config;
  const runtimeRecords: Row[] = [];
  for (const namespace of new Set([roots.root, text(environment["TMPDIR"], "Owned temp")])) {
    rootIdentity(namespace);
    const names = readdirSync(namespace);
    assert(names.length <= 8192);
    for (const name of names.filter((entry) =>
      /^managed-runtime-.*\.json(?:\.release-debt)?$/u.test(entry),
    )) {
      const path = join(namespace, name),
        content = bytes(path, 256 * 1024);
      runtimeRecords.push({
        path,
        sha256: sha256(content),
        contentBase64: content.toString("base64"),
      });
    }
  }
  const backups = readdirSync(consumer).filter((name) =>
    name.startsWith(".docs-consumer-upgrade-modules-"),
  );
  const localImages = localEvidenceInventory(consumer);
  return {
    runtimeRecords,
    backups,
    localImages,
    scope:
      "Observed owned namespaces only; retained records are barriers and are never deleted by this launcher.",
  };
}
export async function requireIdle(
  evidence: AdoptionEvidence,
  installation: string,
  label: string,
): Promise<void> {
  const barrier = await publicBarrier(installation, evidence.config.consumer),
    debt = retainedDebt(evidence);
  evidence.record(label, { barrier, debt });
  assert.equal(barrier["state"], "idle", "Existing owner must reconcile the mutation barrier");
  assert.deepEqual(debt["runtimeRecords"], [], "Retained runtime attempt debt");
  assert.deepEqual(debt["backups"], [], "Retained installation backup debt");
  const reserved = new Set([
    "foundation-operation.lock",
    "scaffolding-transaction.json",
    "scaffolding-transaction.json.tmp",
    "scaffolding-transaction.json.known-file.tmp",
  ]);
  assert(Array.isArray(debt["localImages"]));
  for (const image of debt["localImages"]) {
    assert(
      !reserved.has(String(row(image, "Local image")["path"])),
      "Retained owner transaction state",
    );
  }
}
