import type { ProcessFailureFacts } from "../features/validation-reporting/process-failure-facts.js";

const maximumWrapperStderrBytes = 64 * 1024;
const launchCodes = new Set<NonNullable<ProcessFailureFacts["launchCode"]>>([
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
const launchPhases = new Set<NonNullable<ProcessFailureFacts["launchPhase"]>>([
  "helper-source-read",
  "helper-compile",
  "helper-load",
  "bootstrap-request",
  "managed-run",
  "managed-command",
]);

/**
 * Project only finite launch facts from the already bounded Windows wrapper
 * suffix. Raw child errors may contain executable paths or private arguments.
 */
export function describeManagedProcessLaunchFailure(
  wrapperStderr: readonly Buffer[],
): Pick<ProcessFailureFacts, "launchCode" | "launchPhase"> {
  try {
    const stderr = Buffer.concat(wrapperStderr)
      .subarray(-maximumWrapperStderrBytes)
      .toString("utf8");
    const commandFailure = stderr
      .split(/\r?\n/u)
      .find((line) => line.startsWith("Managed command could not be started:"));
    if (commandFailure !== undefined) {
      const code = commandFailure.match(
        /\b(EACCES|EBUSY|E2BIG|EINVAL|EMFILE|ENFILE|ENOENT|ENOTDIR|EISDIR|ENOEXEC|EPERM|EIO|UNKNOWN)\b/u,
      )?.[1];
      return {
        launchPhase: "managed-command",
        ...(code !== undefined &&
        launchCodes.has(code as NonNullable<ProcessFailureFacts["launchCode"]>)
          ? { launchCode: code as NonNullable<ProcessFailureFacts["launchCode"]> }
          : {}),
      };
    }
    const matches = stderr.matchAll(
      /(?:^|\r?\n)Windows Job Object runner failed \[phase=(helper-source-read|helper-compile|helper-load|bootstrap-request|managed-run)\]:/gu,
    );
    let phase: string | undefined;
    for (const match of matches) phase = match[1] ?? phase;
    return phase !== undefined &&
      launchPhases.has(phase as NonNullable<ProcessFailureFacts["launchPhase"]>)
      ? { launchPhase: phase as NonNullable<ProcessFailureFacts["launchPhase"]> }
      : {};
  } catch {
    return {};
  }
}
