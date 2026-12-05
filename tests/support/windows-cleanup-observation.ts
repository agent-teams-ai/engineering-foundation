import assert from "node:assert/strict";
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import type { ManagedProcessResult } from "../../packages/engineering-foundation/dist/process-execution/api.js";
import { readProcessFailureFacts } from "../../packages/engineering-foundation/dist/features/validation-reporting/process-failure-facts.js";
import type { Observation } from "./process-runtime-custody.mts";

type CleanupInput = Readonly<{
  mode: "normal" | "cancel" | "failure";
  phase: string;
  control: string | undefined;
  primaryFailure: { readonly error: unknown } | undefined;
  settlement:
    | { readonly settled: true; readonly value?: ManagedProcessResult; readonly error?: unknown }
    | { readonly settled: false };
  remaining: readonly Observation[];
}>;

function errorIdentity(error: unknown) {
  return {
    name: error instanceof Error ? error.name.slice(0, 128) : typeof error,
    code:
      error instanceof Error && "code" in error && typeof error.code === "string"
        ? error.code.slice(0, 128)
        : undefined,
  };
}

async function markerMetadata(control: string, name: string) {
  try {
    const metadata = await lstat(name === "." ? control : join(control, name), { bigint: true });
    return {
      name,
      regular: metadata.isFile(),
      directory: metadata.isDirectory(),
      symbolicLink: metadata.isSymbolicLink(),
      nlink: String(metadata.nlink),
      dev: String(metadata.dev),
      ino: String(metadata.ino),
    };
  } catch (error) {
    return { name, unavailable: errorIdentity(error) };
  }
}

/** Failure-only metadata for this owned fixture; no request or command bytes. */
async function describeWindowsCleanupFailure(
  input: CleanupInput & { readonly cleanupFailure: unknown; readonly retirementPhase: string },
): Promise<string> {
  try {
    const control = input.control;
    const markers =
      control === undefined
        ? []
        : await Promise.all(
            [".", "request.json", "launched", "contained", "cancel"].map((name) =>
              markerMetadata(control, name),
            ),
          );
    return JSON.stringify({
      mode: input.mode,
      phase: input.phase,
      retirementPhase: input.retirementPhase,
      control: control?.slice(0, 4096),
      primaryFailure:
        input.primaryFailure === undefined
          ? undefined
          : {
              ...errorIdentity(input.primaryFailure.error),
              facts: readProcessFailureFacts(input.primaryFailure.error),
            },
      cleanupFailure: errorIdentity(input.cleanupFailure),
      settlement: input.settlement.settled
        ? {
            settled: true,
            facts: readProcessFailureFacts(input.settlement.error),
            result:
              input.settlement.value === undefined
                ? undefined
                : {
                    exitCode: input.settlement.value.exitCode,
                    signal: input.settlement.value.signal,
                  },
            error:
              input.settlement.error === undefined
                ? undefined
                : errorIdentity(input.settlement.error),
          }
        : { settled: false },
      remaining: input.remaining.slice(0, 4),
      markers,
    }).slice(0, 16_384);
  } catch (error) {
    return JSON.stringify({ observationUnavailable: errorIdentity(error) });
  }
}

export async function assertWindowsFixtureRetired(input: CleanupInput): Promise<void> {
  let retirementPhase = "pid-retirement";
  try {
    assert.ok(
      input.settlement.settled && input.remaining.every((value) => value.signalProbe === "missing"),
      JSON.stringify({
        phase: "Windows-fixture-retirement",
        settled: input.settlement.settled,
        observations: input.remaining,
        requirement: "ESRCH; EPERM is unproven",
      }),
    );
    if (input.control !== undefined) {
      retirementPhase = "control-retirement";
      await assert.rejects(
        lstat(input.control),
        { code: "ENOENT" },
        "Host must retire its native control directory",
      );
    }
  } catch (cleanupFailure) {
    const diagnostic = await describeWindowsCleanupFailure({
      ...input,
      cleanupFailure,
      retirementPhase,
    });
    throw new Error(`Windows fixture cleanup failed: ${diagnostic}`, { cause: cleanupFailure });
  }
}
