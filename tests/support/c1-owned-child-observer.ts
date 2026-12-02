import { AsyncLocalStorage } from "node:async_hooks";
import { ChildProcess } from "node:child_process";
import { channel } from "node:diagnostics_channel";

interface ChildObservation {
  readonly ordinal: number;
  pid: number | null;
  spawnObserved: boolean;
  exitObserved: boolean;
  closeObserved: boolean;
  exitCode: number | null;
  exitSignal: string | null;
  closeCode: number | null;
  closeSignal: string | null;
}

interface ObservationScope {
  readonly children: ChildObservation[];
  readonly disposers: Array<() => void>;
  dropped: number;
  unavailable: boolean;
  active: boolean;
}

export interface C1OwnedChildSnapshot {
  readonly schemaVersion: 1;
  readonly scope: "fixture-setup-and-body-direct-children";
  readonly atomic: false;
  readonly children: readonly Readonly<ChildObservation>[];
  readonly dropped: number;
  /** Retained children without an observed close; this is not a liveness assertion. */
  readonly incomplete: number;
  readonly unavailable: boolean;
}

const scopes = new AsyncLocalStorage<ObservationScope>();
const childChannel = channel("child_process");
const maximumChildren = 32;
const unavailableSnapshot: C1OwnedChildSnapshot = Object.freeze({
  schemaVersion: 1,
  scope: "fixture-setup-and-body-direct-children",
  atomic: false,
  children: Object.freeze([]),
  dropped: 0,
  incomplete: 0,
  unavailable: true,
});

function observeSafely(scope: ObservationScope, observe: () => void): void {
  if (!scope.active) {
    return;
  }
  try {
    observe();
  } catch {
    scope.unavailable = true;
  }
}

function terminalFields(code: number | null, signal: string | null) {
  return {
    code: typeof code === "number" && Number.isSafeInteger(code) ? code : null,
    signal: typeof signal === "string" && signal.length <= 32 ? signal : null,
  };
}

function retainChild(scope: ObservationScope, child: ChildProcess): void {
  if (scope.children.length >= maximumChildren) {
    scope.dropped = Math.min(scope.dropped + 1, Number.MAX_SAFE_INTEGER);
    return;
  }
  const observation: ChildObservation = {
    ordinal: scope.children.length + 1,
    pid: null,
    spawnObserved: false,
    exitObserved: false,
    closeObserved: false,
    exitCode: null,
    exitSignal: null,
    closeCode: null,
    closeSignal: null,
  };
  const onSpawn = () =>
    observeSafely(scope, () => {
      observation.spawnObserved = true;
      const pid = child.pid;
      observation.pid =
        typeof pid === "number" && Number.isSafeInteger(pid) && pid > 0 ? pid : null;
    });
  const onExit = (code: number | null, signal: string | null) =>
    observeSafely(scope, () => {
      observation.exitObserved = true;
      const fields = terminalFields(code, signal);
      observation.exitCode = fields.code;
      observation.exitSignal = fields.signal;
    });
  const onClose = (code: number | null, signal: string | null) =>
    observeSafely(scope, () => {
      observation.closeObserved = true;
      const fields = terminalFields(code, signal);
      observation.closeCode = fields.code;
      observation.closeSignal = fields.signal;
    });
  scope.children.push(observation);
  scope.disposers.push(() => {
    observeSafely(scope, () => child.removeListener("spawn", onSpawn));
    observeSafely(scope, () => child.removeListener("exit", onExit));
    observeSafely(scope, () => child.removeListener("close", onClose));
  });
  child.once("spawn", onSpawn);
  child.once("exit", onExit);
  child.once("close", onClose);
}

export function snapshotC1OwnedChildren(): C1OwnedChildSnapshot {
  try {
    const scope = scopes.getStore();
    if (scope === undefined) {
      return unavailableSnapshot;
    }
    const children = Object.freeze(
      scope.children.map((observation) => Object.freeze({ ...observation })),
    );
    return Object.freeze({
      schemaVersion: 1,
      scope: "fixture-setup-and-body-direct-children",
      atomic: false,
      children,
      dropped: scope.dropped,
      incomplete: children.filter((observation) => !observation.closeObserved).length,
      unavailable: scope.unavailable,
    });
  } catch {
    return unavailableSnapshot;
  }
}

export async function withC1OwnedChildObservation<Result>(
  body: () => Promise<Result>,
): Promise<Result> {
  const scope: ObservationScope = {
    children: [],
    disposers: [],
    dropped: 0,
    unavailable: false,
    active: true,
  };
  const onChild = (message: unknown): void => {
    if (scopes.getStore() !== scope) {
      return;
    }
    observeSafely(scope, () => {
      if (
        typeof message === "object" &&
        message !== null &&
        "process" in message &&
        message.process instanceof ChildProcess
      ) {
        retainChild(scope, message.process);
      }
    });
  };
  observeSafely(scope, () => childChannel.subscribe(onChild));
  try {
    return await scopes.run(scope, body);
  } finally {
    // These observations never await, signal, close or otherwise own a child.
    observeSafely(scope, () => childChannel.unsubscribe(onChild));
    for (const dispose of scope.disposers) {
      observeSafely(scope, dispose);
    }
    scope.active = false;
  }
}
