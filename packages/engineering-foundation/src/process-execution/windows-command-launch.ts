import type { ChildProcess } from "node:child_process";
import { readFile } from "node:fs/promises";
import { win32 } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { ProcessRuntimeError } from "node-or-bun";
import {
  associateProcessFailureFacts,
  readProcessFailureFacts,
  type ProcessFailureFacts,
} from "../features/validation-reporting/process-failure-facts.js";
import { processLaunchFailureFacts } from "./application/process-failure-policy.js";

const COMMAND_LAUNCH_TIMEOUT_MS = 30_000;
const WRAPPER_EXIT_MARKER_GRACE_MS = 1_000;
const LAUNCH_POLL_INTERVAL_MS = 10;
const MAX_WINDOWS_COMMAND_LINE_CHARACTERS = 32_766;

function observedLaunchFailure<T>(
  error: T,
  launchStatus: NonNullable<ProcessFailureFacts["launchStatus"]>,
): T {
  if (typeof error === "object" && error !== null) {
    associateProcessFailureFacts(error, { reason: "launch", launchStatus });
  }
  return error;
}

export function describeManagedProcessLaunchFailure(
  error: ProcessRuntimeError,
  wrapperStderr: readonly Buffer[],
): Pick<ProcessFailureFacts, "launchCode" | "launchPhase" | "launchStatus"> {
  const launchStatus =
    error.code === "invalid-input" ? "invalid-input" : readProcessFailureFacts(error)?.launchStatus;
  const observation = launchStatus === undefined ? {} : { launchStatus };
  const stderr = Buffer.concat(wrapperStderr).toString("utf8");
  const commandFailure = stderr
    .split(/\r?\n/u)
    .find((line) => line.startsWith("Managed command could not be started:"));
  if (commandFailure !== undefined) {
    const code = commandFailure.match(/\b[A-Z][A-Z0-9]+\b/gu)?.at(-1);
    return { ...processLaunchFailureFacts(code, "managed-command"), ...observation };
  }
  const phaseLine = stderr
    .split(/\r?\n/u)
    .find((line) => line.startsWith("Windows Job Object runner failed [phase="));
  const phase = phaseLine?.match(/\[phase=([a-z-]+)\]:/u)?.[1];
  return { ...processLaunchFailureFacts(undefined, phase), ...observation };
}

export function resolveWindowsPowerShellPath(
  environment: Readonly<NodeJS.ProcessEnv> | undefined,
): string {
  const systemRoot = Object.entries(environment ?? {}).find(
    ([key]) => key.toLowerCase() === "systemroot",
  )?.[1];
  if (typeof systemRoot !== "string" || systemRoot.length === 0 || !win32.isAbsolute(systemRoot)) {
    throw new Error("SystemRoot must be an absolute Windows path.");
  }
  return win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
}

export function commandEnvironmentWithSystemRoot(
  environment: Readonly<NodeJS.ProcessEnv>,
  launcherEnvironment: Readonly<NodeJS.ProcessEnv>,
): Readonly<NodeJS.ProcessEnv> {
  if (Object.keys(environment).some((key) => key.toLowerCase() === "systemroot")) {
    return environment;
  }
  const systemRoot = Object.entries(launcherEnvironment).find(
    ([key]) => key.toLowerCase() === "systemroot",
  )?.[1];
  return { ...environment, SystemRoot: systemRoot };
}

function quoteWindowsArgument(value: string): string {
  if (value.length > 0 && !/[ \t"]/u.test(value)) {
    return value;
  }
  let output = '"';
  let slashes = 0;
  for (const character of value) {
    if (character === "\\") {
      slashes += 1;
      continue;
    }
    if (character === '"') {
      output += "\\".repeat(slashes * 2 + 1) + character;
      slashes = 0;
      continue;
    }
    output += "\\".repeat(slashes) + character;
    slashes = 0;
  }
  return output + "\\".repeat(slashes * 2) + '"';
}

export function assertWindowsCommandLineFits(executable: string, args: readonly string[]): void {
  const commandLine = [executable, ...args]
    .map((argument) => quoteWindowsArgument(argument))
    .join(" ");
  if (commandLine.length > MAX_WINDOWS_COMMAND_LINE_CHARACTERS) {
    throw new Error(
      `The managed Windows process bootstrap command line exceeds ${MAX_WINDOWS_COMMAND_LINE_CHARACTERS} characters.`,
    );
  }
}

/** Host-private protocol: a wrapper spawn is not proof of a command launch. */
export async function waitForWindowsCommandLaunch(
  child: Pick<ChildProcess, "exitCode" | "signalCode">,
  launchPath: string,
  shouldStopWaiting: () => boolean,
): Promise<void> {
  const deadline = performance.now() + COMMAND_LAUNCH_TIMEOUT_MS;
  let exitObservedAt: number | undefined;
  for (;;) {
    // Hand interruption back to the generic executor without classifying it.
    if (shouldStopWaiting()) {
      return;
    }
    let marker: string | undefined;
    try {
      marker = await readFile(launchPath, "utf8");
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
        throw observedLaunchFailure(error, "marker-read-failed");
      }
    }
    if (marker === "STARTED") {
      return;
    }
    if (marker === "FAILED") {
      throw observedLaunchFailure(
        new Error("The contained Windows command could not be started."),
        "command-rejected",
      );
    }
    if (marker !== undefined && marker !== "") {
      throw observedLaunchFailure(
        new Error("The contained Windows command sent an invalid launch confirmation."),
        "marker-invalid",
      );
    }
    const now = performance.now();
    if (child.exitCode !== null || child.signalCode !== null) {
      exitObservedAt ??= now;
      if (now - exitObservedAt >= WRAPPER_EXIT_MARKER_GRACE_MS) {
        throw observedLaunchFailure(
          new Error("The Windows wrapper exited without a command launch confirmation."),
          "wrapper-exited-unconfirmed",
        );
      }
    }
    if (now >= deadline) {
      throw observedLaunchFailure(
        new Error("The Windows command launch confirmation timed out."),
        "confirmation-timed-out",
      );
    }
    await delay(Math.min(LAUNCH_POLL_INTERVAL_MS, deadline - now));
  }
}
