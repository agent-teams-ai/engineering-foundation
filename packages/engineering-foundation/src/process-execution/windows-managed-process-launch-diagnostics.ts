import type { ProcessFailureFacts } from "../features/validation-reporting/process-failure-facts.js";

const maximumWrapperStderrBytes = 64 * 1024;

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
        ...(code === undefined
          ? {}
          : { launchCode: code as NonNullable<ProcessFailureFacts["launchCode"]> }),
      };
    }
    const matches = stderr.matchAll(
      /(?:^|\r?\n)Windows Job Object runner failed \[phase=(helper-source-read|helper-compile|helper-load|bootstrap-request|managed-run)\]:/gu,
    );
    let phase: NonNullable<ProcessFailureFacts["launchPhase"]> | undefined;
    for (const match of matches) {
      phase = (match[1] as NonNullable<ProcessFailureFacts["launchPhase"]> | undefined) ?? phase;
    }
    return phase === undefined ? {} : { launchPhase: phase };
  } catch {
    return {};
  }
}
