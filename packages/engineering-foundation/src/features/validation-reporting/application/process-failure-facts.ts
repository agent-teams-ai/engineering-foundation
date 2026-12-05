import {
  isProcessSignal,
  isWindowsLaunchCode,
  isWindowsLaunchPhase,
  type ProcessFailureFacts,
  type ProcessSignal,
  type WindowsLaunchCode,
  type WindowsLaunchPhase,
} from "../../../process-execution/domain/process-failure-facts.js";

interface ProcessFailureFactsInput {
  readonly reason: unknown;
  readonly exitCode: unknown;
  readonly signal: unknown;
  readonly timeoutMs: unknown;
  readonly launchCode: unknown;
  readonly launchPhase: unknown;
}

const observations = new WeakMap<object, Readonly<ProcessFailureFacts>>();
const allowedFactKeys = new Set([
  "reason",
  "exitCode",
  "signal",
  "timeoutMs",
  "launchCode",
  "launchPhase",
]);
const reasons = new Set<string>([
  "launch",
  "exit",
  "timeout",
  "cancelled",
  "output-limit",
  "invalid-output",
  "stream",
  "cleanup",
]);

function boundedInteger(value: unknown, minimum: number, maximum: number): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= minimum &&
    value <= maximum
  );
}

function hasOnlyOwnDataProperties(descriptors: PropertyDescriptorMap): boolean {
  for (const key of Reflect.ownKeys(descriptors)) {
    if (typeof key !== "string" || !allowedFactKeys.has(key)) {
      return false;
    }
    const descriptor = descriptors[key];
    if (descriptor === undefined || !Object.hasOwn(descriptor, "value")) {
      return false;
    }
  }
  return true;
}

function descriptorValue(descriptors: PropertyDescriptorMap, key: string): unknown {
  // The descriptor map inherits Object.prototype. Read only its own property
  // descriptor so prototype pollution cannot forge absent process observations.
  return Object.getOwnPropertyDescriptor(descriptors, key)?.value;
}

function validExitMetadata(facts: ProcessFailureFactsInput): boolean {
  return (
    (facts.exitCode === undefined ||
      (facts.reason === "exit" && boundedInteger(facts.exitCode, 0, 4_294_967_295))) &&
    (facts.signal === undefined ||
      (facts.reason === "exit" && isProcessSignal(facts.signal))) &&
    (facts.timeoutMs === undefined ||
      (facts.reason === "timeout" && boundedInteger(facts.timeoutMs, 1, 2_147_483_647)))
  );
}

function validLaunchMetadata(facts: ProcessFailureFactsInput): boolean {
  return (
    (facts.launchCode === undefined ||
      (facts.reason === "launch" && isWindowsLaunchCode(facts.launchCode))) &&
    (facts.launchPhase === undefined ||
      (facts.reason === "launch" && isWindowsLaunchPhase(facts.launchPhase)))
  );
}

function validMetadata(facts: ProcessFailureFactsInput): boolean {
  return validExitMetadata(facts) && validLaunchMetadata(facts);
}

function snapshotProcessFailureFacts(input: unknown): Readonly<ProcessFailureFacts> | undefined {
  if (typeof input !== "object" || input === null) {
    return undefined;
  }
  const descriptors = Object.getOwnPropertyDescriptors(input);
  if (!hasOnlyOwnDataProperties(descriptors)) {
    return undefined;
  }
  const facts: ProcessFailureFactsInput = {
    reason: descriptorValue(descriptors, "reason"),
    exitCode: descriptorValue(descriptors, "exitCode"),
    signal: descriptorValue(descriptors, "signal"),
    timeoutMs: descriptorValue(descriptors, "timeoutMs"),
    launchCode: descriptorValue(descriptors, "launchCode"),
    launchPhase: descriptorValue(descriptors, "launchPhase"),
  };
  if (typeof facts.reason !== "string" || !reasons.has(facts.reason) || !validMetadata(facts)) {
    return undefined;
  }
  return Object.freeze({
    __proto__: null,
    reason: facts.reason as ProcessFailureFacts["reason"],
    ...(typeof facts.exitCode === "number" ? { exitCode: facts.exitCode } : {}),
    ...(typeof facts.signal === "string" ? { signal: facts.signal as ProcessSignal } : {}),
    ...(typeof facts.timeoutMs === "number" ? { timeoutMs: facts.timeoutMs } : {}),
    ...(typeof facts.launchCode === "string"
      ? { launchCode: facts.launchCode as WindowsLaunchCode }
      : {}),
    ...(typeof facts.launchPhase === "string"
      ? { launchPhase: facts.launchPhase as WindowsLaunchPhase }
      : {}),
  });
}

/** Snapshot only own data properties. Malformed observations do not acquire identity. */
export function associateProcessFailureFacts(error: object, input: unknown): void {
  try {
    if (observations.has(error)) {
      return;
    }
    const facts = snapshotProcessFailureFacts(input);
    if (facts !== undefined) {
      observations.set(error, facts);
    }
  } catch {
    // Hostile reflection must not replace the original failure.
  }
}

export function readProcessFailureFacts(error: unknown): Readonly<ProcessFailureFacts> | undefined {
  return typeof error === "object" && error !== null ? observations.get(error) : undefined;
}

const wording: Readonly<Record<ProcessFailureFacts["reason"], string>> = {
  launch: "The process could not be started.",
  exit: "The process exited unsuccessfully.",
  timeout: "The process timed out.",
  cancelled: "The process was cancelled.",
  "output-limit": "Process output exceeded the capture limit.",
  "invalid-output": "Process output was not valid UTF-8.",
  stream: "A process output stream failed.",
  cleanup: "Process cleanup failed.",
};

export function processFailureMessage(error: unknown): string {
  const facts = readProcessFailureFacts(error);
  if (facts === undefined) {
    return "An unexpected process failure occurred.";
  }
  return (
    wording[facts.reason] +
    (facts.exitCode === undefined ? "" : ` Observed exit code: ${String(facts.exitCode)}.`) +
    (facts.signal === undefined ? "" : ` Observed signal: ${facts.signal}.`) +
    (facts.timeoutMs === undefined ? "" : ` Timeout: ${String(facts.timeoutMs)}ms.`) +
    (facts.launchCode === undefined && facts.launchPhase === undefined
      ? ""
      : ` [windows-launch=${facts.launchCode ?? "unknown"};` +
        `wrapper-phase=${facts.launchPhase ?? "unreported"}]`)
  );
}
