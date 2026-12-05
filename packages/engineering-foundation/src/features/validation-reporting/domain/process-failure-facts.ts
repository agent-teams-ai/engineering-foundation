/** Shared process-execution failure vocabulary consumed by adapters and reporting. */
export type WindowsLaunchCode =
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

export type WindowsLaunchPhase =
  | "helper-source-read"
  | "helper-compile"
  | "helper-load"
  | "bootstrap-request"
  | "managed-run"
  | "managed-command";

export type ProcessSignal =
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

export function isProcessSignal(value: unknown): value is ProcessSignal {
  return typeof value === "string" && signals.has(value as ProcessSignal);
}
