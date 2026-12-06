import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

interface BunIndexOwnerObservationContext {
  readonly executable: string;
  readonly root: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
  readonly parent: string;
  readonly repositoryRoot: string;
}

type ObservationOutcome = "owner-fulfilled" | "owner-rejected" | "inconclusive";

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function observedCall(value: unknown): boolean {
  return (
    isRecord(value) &&
    (value["admitted"] === 0 || value["admitted"] === 1) &&
    (value["settled"] === 0 || value["settled"] === 1) &&
    value["settled"] <= value["admitted"]
  );
}

function indexOwnerObservationOutcome(probe: SpawnSyncReturns<string>): ObservationOutcome {
  if (probe.error !== undefined || probe.status !== 0 || probe.signal !== null) {
    return "inconclusive";
  }
  try {
    const stdout = probe.stdout ?? "";
    if (Buffer.byteLength(stdout, "utf8") > 16_384) {
      return "inconclusive";
    }
    const report: unknown = JSON.parse(stdout);
    if (!isRecord(report)) {
      return "inconclusive";
    }
    const runtime = report["runtime"];
    const recordedCalls = report["calls"];
    const flags = [
      "portRefused",
      "callbackEntered",
      "callbackSettled",
      "callbackFailed",
      "ownerReturned",
      "ownerFailed",
      "valueMatched",
    ];
    if (
      report["schemaVersion"] !== 1 ||
      report["observation"] !==
        "isolated post-failure owner control; not the original CLI cleanup" ||
      !isRecord(runtime) ||
      typeof runtime["bun"] !== "string" ||
      !isRecord(recordedCalls) ||
      flags.some((key) => typeof report[key] !== "boolean") ||
      report["portRefused"]
    ) {
      return "inconclusive";
    }
    const calls = [recordedCalls["lookup"], recordedCalls["read"]];
    if (calls.some((call) => !observedCall(call))) {
      return "inconclusive";
    }
    if (
      report["outcome"] === "owner-fulfilled" &&
      report["ownerReturned"] &&
      !report["ownerFailed"] &&
      report["valueMatched"] &&
      report["callbackEntered"] &&
      report["callbackSettled"] &&
      !report["callbackFailed"] &&
      calls.every((call) => isRecord(call) && call["admitted"] === 1 && call["settled"] === 1)
    ) {
      return "owner-fulfilled";
    }
    if (
      report["outcome"] === "owner-rejected" &&
      report["ownerFailed"] &&
      !report["ownerReturned"] &&
      Array.isArray(report["ownerError"])
    ) {
      return "owner-rejected";
    }
  } catch {
    // Invalid or incomplete child output cannot qualify the isolated control.
  }
  return "inconclusive";
}

export async function retainBunIndexOwnerObservation(
  context: BunIndexOwnerObservationContext,
): Promise<void> {
  try {
    const { executable, root, environment, parent, repositoryRoot } = context;
    const probe = spawnSync(
      executable,
      [join(repositoryRoot, "tests/support/git-index-snapshot-bun-observation.ts"), root],
      { cwd: root, encoding: "utf8", env: environment, timeout: 30_000, maxBuffer: 32_768 },
    );
    await writeFile(
      join(
        tmpdir(),
        `agent-workflow-configuration-${basename(parent)}-bun-index-owner-failure.json`,
      ),
      JSON.stringify({
        schemaVersion: 1,
        observation: "isolated post-failure owner control; not the original CLI cleanup",
        childOutcome: indexOwnerObservationOutcome(probe),
        status: probe.status,
        signal: probe.signal,
        spawnError:
          probe.error === undefined
            ? undefined
            : {
                name: probe.error.name.slice(0, 80),
                code:
                  isRecord(probe.error) && typeof probe.error["code"] === "string"
                    ? probe.error["code"].slice(0, 80)
                    : undefined,
                message: probe.error.message.slice(0, 512),
              },
        stdout: (probe.stdout ?? "").slice(0, 16_384),
        stderr: (probe.stderr ?? "").slice(0, 4096),
        stdoutLength: probe.stdout?.length ?? 0,
        stderrLength: probe.stderr?.length ?? 0,
      }),
      { flag: "wx", mode: 0o600 },
    );
  } catch {
    // The isolated control must not replace the original CLI failure.
  }
}
