/** Private reporting vocabulary for bounded process failure observations. */
type WindowsLaunchCode =
  | "EACCES"
  | "EBUSY"
  | "E2BIG"
  | "EINVAL"
  | "EMFILE"
  | "ENFILE"
  | "ENOENT"
  | "ENOTDIR"
  | "EISDIR"
  | "ENOEXEC"
  | "EPERM"
  | "EIO"
  | "UNKNOWN";

type WindowsLaunchPhase =
  | "helper-source-read"
  | "helper-compile"
  | "helper-load"
  | "bootstrap-request"
  | "managed-run"
  | "managed-command";

type WindowsLaunchStatus =
  | "invalid-input"
  | "native-acquisition-failed"
  | "command-rejected"
  | "marker-invalid"
  | "marker-read-failed"
  | "wrapper-exited-unconfirmed"
  | "confirmation-timed-out";

type ProcessSignal =
  | "SIGABRT"
  | "SIGALRM"
  | "SIGBUS"
  | "SIGCHLD"
  | "SIGCONT"
  | "SIGFPE"
  | "SIGHUP"
  | "SIGILL"
  | "SIGINT"
  | "SIGKILL"
  | "SIGPIPE"
  | "SIGQUIT"
  | "SIGSEGV"
  | "SIGSTOP"
  | "SIGTERM"
  | "SIGTRAP"
  | "SIGTSTP"
  | "SIGTTIN"
  | "SIGTTOU"
  | "SIGUSR1"
  | "SIGUSR2"
  | "SIGWINCH"
  | "SIGXCPU"
  | "SIGXFSZ"
  | "SIGBREAK";

export interface ProcessFailureFacts {
  readonly reason:
    | "launch"
    | "exit"
    | "timeout"
    | "cancelled"
    | "output-limit"
    | "invalid-output"
    | "stream"
    | "cleanup";
  readonly exitCode?: number;
  readonly signal?: ProcessSignal;
  readonly timeoutMs?: number;
  /** Finite Windows launch observations; never retain the raw provider message. */
  readonly launchCode?: WindowsLaunchCode;
  readonly launchPhase?: WindowsLaunchPhase;
  readonly launchStatus?: WindowsLaunchStatus;
}

const launchCodes = new Set<WindowsLaunchCode>([
  "EACCES",
  "EBUSY",
  "E2BIG",
  "EINVAL",
  "EMFILE",
  "ENFILE",
  "ENOENT",
  "ENOTDIR",
  "EISDIR",
  "ENOEXEC",
  "EPERM",
  "EIO",
  "UNKNOWN",
]);

const launchPhases = new Set<WindowsLaunchPhase>([
  "helper-source-read",
  "helper-compile",
  "helper-load",
  "bootstrap-request",
  "managed-run",
  "managed-command",
]);

const launchStatuses = new Set<WindowsLaunchStatus>([
  "invalid-input",
  "native-acquisition-failed",
  "command-rejected",
  "marker-invalid",
  "marker-read-failed",
  "wrapper-exited-unconfirmed",
  "confirmation-timed-out",
]);

const signals = new Set<ProcessSignal>([
  "SIGABRT",
  "SIGALRM",
  "SIGBUS",
  "SIGCHLD",
  "SIGCONT",
  "SIGFPE",
  "SIGHUP",
  "SIGILL",
  "SIGINT",
  "SIGKILL",
  "SIGPIPE",
  "SIGQUIT",
  "SIGSEGV",
  "SIGSTOP",
  "SIGTERM",
  "SIGTRAP",
  "SIGTSTP",
  "SIGTTIN",
  "SIGTTOU",
  "SIGUSR1",
  "SIGUSR2",
  "SIGWINCH",
  "SIGXCPU",
  "SIGXFSZ",
  "SIGBREAK",
]);

export function isWindowsLaunchCode(value: unknown): value is WindowsLaunchCode {
  return typeof value === "string" && launchCodes.has(value as WindowsLaunchCode);
}

export function isWindowsLaunchPhase(value: unknown): value is WindowsLaunchPhase {
  return typeof value === "string" && launchPhases.has(value as WindowsLaunchPhase);
}

function isProcessSignal(value: unknown): value is ProcessSignal {
  return typeof value === "string" && signals.has(value as ProcessSignal);
}

interface ProcessFailureFactsInput {
  readonly reason: unknown;
  readonly exitCode: unknown;
  readonly signal: unknown;
  readonly timeoutMs: unknown;
  readonly launchCode: unknown;
  readonly launchPhase: unknown;
  readonly launchStatus: unknown;
}

const observations = new WeakMap<object, Readonly<ProcessFailureFacts>>();
const allowedFactKeys = new Set([
  "reason",
  "exitCode",
  "signal",
  "timeoutMs",
  "launchCode",
  "launchPhase",
  "launchStatus",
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
    typeof value === "number" && Number.isSafeInteger(value) && value >= minimum && value <= maximum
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
  // The descriptor map inherits Object.prototype. Guard the own key before
  // reading its data value so absent observations cannot be inherited.
  return Object.hasOwn(descriptors, key) ? descriptors[key]?.value : undefined;
}

function validExitMetadata(facts: ProcessFailureFactsInput): boolean {
  return (
    (facts.exitCode === undefined ||
      (facts.reason === "exit" && boundedInteger(facts.exitCode, 0, 4_294_967_295))) &&
    (facts.signal === undefined || (facts.reason === "exit" && isProcessSignal(facts.signal))) &&
    (facts.timeoutMs === undefined ||
      (facts.reason === "timeout" && boundedInteger(facts.timeoutMs, 1, 2_147_483_647)))
  );
}

function validLaunchMetadata(facts: ProcessFailureFactsInput): boolean {
  return (
    (facts.launchCode === undefined ||
      (facts.reason === "launch" && isWindowsLaunchCode(facts.launchCode))) &&
    (facts.launchPhase === undefined ||
      (facts.reason === "launch" && isWindowsLaunchPhase(facts.launchPhase))) &&
    (facts.launchStatus === undefined ||
      (facts.reason === "launch" &&
        typeof facts.launchStatus === "string" &&
        launchStatuses.has(facts.launchStatus as WindowsLaunchStatus)))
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
    launchStatus: descriptorValue(descriptors, "launchStatus"),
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
    ...(typeof facts.launchStatus === "string"
      ? { launchStatus: facts.launchStatus as WindowsLaunchStatus }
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
    (facts.launchCode === undefined &&
    facts.launchPhase === undefined &&
    facts.launchStatus === undefined
      ? ""
      : ` [windows-launch=${facts.launchCode ?? "unknown"};` +
        `wrapper-phase=${facts.launchPhase ?? "unreported"}` +
        (facts.launchStatus === undefined ? "" : `;launch-status=${facts.launchStatus}`) +
        "]")
  );
}
