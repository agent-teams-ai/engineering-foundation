import { createHash } from "node:crypto";
import type { ProcessIdentity } from "./activation-proc-io.ts";
import {
  fieldEvidence,
  type ProcessSample,
  type SamplingObservation,
} from "./activation-process-sample.ts";

export const processObservationLimit = 2048;
const recordByteLimit = 64 * 1024;
interface SelectedRecord {
  readonly process: ProcessIdentity;
  readonly firstObservedAt: string;
  lastObservedAt: string;
  count: number;
}
interface JournalRecord {
  readonly observation: Readonly<Record<string, unknown>>;
  readonly firstObservedAt: string;
  lastObservedAt: string;
  count: number;
}
function identityKey(value: ProcessIdentity): string {
  return value.pid + ":" + value.start;
}
function key(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}
function repeat(value: { count: number; lastObservedAt: string }, now: string): void {
  if (!Number.isSafeInteger(value.count + 1)) {
    throw new Error("Process observation repeat count exceeds its bound.");
  }
  value.count += 1;
  value.lastObservedAt = now;
}
function requireRoom(size: number): void {
  if (size >= processObservationLimit) {
    throw new Error("Process capture exceeds its explicit 2048-record bound.");
  }
}

/** Bounded diagnostics of actual selections; raw unknown argv and full environ are never retained. */
export class ActivationProcessCapture {
  private readonly selected = new Map<string, SelectedRecord>();
  private readonly journal = new Map<string, JournalRecord>();
  private readonly observed = new Map<string, Readonly<Record<string, unknown>>>();
  private readonly knownArguments: readonly (readonly string[])[];

  constructor(knownArguments: readonly (readonly string[])[]) {
    this.knownArguments = knownArguments.map((value) => [...value]);
  }
  select(values: readonly ProcessIdentity[]): void {
    const now = new Date().toISOString();
    // The complete census is attributed before the caller reads any selected process.
    for (const process of values) {
      const id = identityKey(process);
      const previous = this.selected.get(id);
      if (previous) {
        repeat(previous, now);
      } else {
        requireRoom(this.selected.size);
        this.selected.set(id, {
          process: { ...process },
          firstObservedAt: now,
          lastObservedAt: now,
          count: 1,
        });
      }
    }
  }
  private project(value: ProcessSample): Readonly<Record<string, unknown>> {
    const permitted = this.knownArguments.some(
      (args) => JSON.stringify(args) === JSON.stringify(value.arguments),
    );
    return {
      pid: value.pid,
      ppid: value.ppid,
      pgid: value.pgid,
      session: value.session,
      start: value.start,
      state: value.state,
      effectiveUID: value.effectiveUID,
      ...fieldEvidence(value),
      argumentsDisclosure: permitted ? "exact-known-arguments" : "digest-only",
      ...(permitted ? { arguments: [...value.arguments] } : {}),
    };
  }
  record(value: SamplingObservation): void {
    if (!this.selected.has(identityKey(value.selected))) {
      throw new Error("Process sampling was not preceded by an attributed selection.");
    }
    const projected = value.sample === undefined ? undefined : this.project(value.sample);
    const observation = {
      selected: value.selected,
      disposition: value.disposition,
      phase: value.phase,
      identities: value.identities,
      anchors: value.anchors,
      passes: value.passes,
      ...(value.lookupFailure === undefined ? {} : { lookupFailure: value.lookupFailure }),
      ...(value.error === undefined ? {} : { error: value.error }),
      ...(value.failures === undefined ? {} : { failures: value.failures }),
      ...(projected === undefined ? {} : { sample: projected }),
    };
    const serialized = JSON.stringify(observation);
    if (Buffer.byteLength(serialized) > recordByteLimit) {
      throw new Error("Process observation exceeds its bounded diagnostic projection.");
    }
    const id = key(observation);
    const now = new Date().toISOString();
    const previous = this.journal.get(id);
    if (previous) {
      repeat(previous, now);
    } else {
      requireRoom(this.journal.size);
      this.journal.set(id, {
        observation: structuredClone(observation),
        firstObservedAt: now,
        lastObservedAt: now,
        count: 1,
      });
    }
    if (projected !== undefined && value.sample !== undefined) {
      const sampleKey = key(projected);
      if (!this.observed.has(sampleKey)) {
        // Every retained sample consumed a slot in the same journal bound above.
        this.observed.set(sampleKey, { ...projected, observedAt: value.sample.observedAt });
      }
    }
  }
  identities(): readonly ProcessIdentity[] {
    return [...this.selected.values()].map((value) => value.process);
  }
  observations(): readonly Readonly<Record<string, unknown>>[] {
    return [...this.observed.values()];
  }
  selectionEvidence(): Readonly<Record<string, unknown>> {
    return {
      exhaustive: false,
      identities: this.identities(),
      selections: [...this.selected.values()],
    };
  }
  samplingEvidence(): Readonly<Record<string, unknown>> {
    return {
      exhaustive: false,
      limit: processObservationLimit,
      observations: [...this.journal.values()],
      scope: "Two observed coherent field passes, not an atomic image or proof of process death.",
    };
  }
}

/** The caller validates both arrays with recordedProcesses before this PID/start union. */
export function attributedProcesses(
  selected: readonly ProcessIdentity[],
  observed: readonly ProcessIdentity[],
): readonly ProcessIdentity[] {
  if (selected.length === 0 || observed.length === 0) {
    throw new Error("Attributed process evidence requires selections and complete observations.");
  }
  const prior = new Map<string, ProcessIdentity>();
  for (const value of selected) {
    const id = identityKey(value);
    if (!prior.has(id)) {
      requireRoom(prior.size);
      prior.set(id, value);
    }
  }
  for (const value of observed) {
    if (!prior.has(identityKey(value))) {
      throw new Error("A complete process observation has no retained original selection.");
    }
  }
  return [...prior.values()];
}
