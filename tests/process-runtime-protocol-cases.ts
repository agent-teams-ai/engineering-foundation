import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import filesystem, { readFile, rm, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";
import test from "node:test";
import { ProcessRuntimeError } from "node-or-bun";
import { SUPPORTED_NODE_VERSIONS } from "../packages/engineering-foundation/dist/process-execution/node-runtime-verifier.js";
import { executeManagedProcess } from "../packages/engineering-foundation/dist/process-execution/node-process-runner.js";
import { copyProcessLaunchFailureFacts } from "../packages/engineering-foundation/dist/process-execution/application/process-failure-policy.js";
import { describeManagedProcessLaunchFailure } from "../packages/engineering-foundation/dist/process-execution/windows-command-launch.js";
import {
  ProcessCancellationError,
  ProcessTimeoutError,
} from "../packages/engineering-foundation/dist/process-execution/api.js";
import {
  processFailureMessage,
  readProcessFailureFacts,
} from "../packages/engineering-foundation/dist/features/validation-reporting/process-failure-facts.js";

function assertLaunchStatus(error: unknown, status: string, message: RegExp): boolean {
  assert.ok(error instanceof Error);
  assert.match(error.message, message);
  assert.deepEqual(
    { ...readProcessFailureFacts(error) },
    { reason: "launch", launchStatus: status },
  );
  const initiating = new ProcessRuntimeError("launch", "Windows command launch failed.", {
    cause: error,
  });
  copyProcessLaunchFailureFacts(initiating, error);
  assert.equal(initiating.cause, error);
  assert.deepEqual(describeManagedProcessLaunchFailure(initiating, []), { launchStatus: status });
  assert.equal(
    processFailureMessage(error),
    `The process could not be started. [windows-launch=unknown;wrapper-phase=unreported;launch-status=${status}]`,
  );
  return true;
}

export function registerProcessRuntimeProtocolCases(
  fixtureRoot: string,
  childRuntime: string,
): void {
  // Public engines and the Host admission policy must evolve in the same change.
  void test("Node admission versions match both published and repository engines", async () => {
    const expected = SUPPORTED_NODE_VERSIONS.map(
      ({ major, minimumMinor }) => `^${major}.${minimumMinor}.0`,
    ).join(" || ");
    for (const path of ["../package.json", "../packages/engineering-foundation/package.json"]) {
      const manifest = JSON.parse(await readFile(new URL(path, import.meta.url), "utf8")) as {
        engines: { node: string };
      };
      assert.equal(manifest.engines.node, expected);
    }
  });

  // Trusted control markers, rather than the wrapper exit or captured stderr,
  // distinguish a command launch failure from an ordinary command failure.
  void test(
    "Windows launch handshake preserves exit-one commands and startup deadlines",
    {
      skip: process.platform !== "win32" ? "native Windows handshake" : false,
      timeout: 30_000,
    },
    async () => {
      const result = await executeManagedProcess({
        command: childRuntime,
        args: [
          "-e",
          "process.stderr.write('Managed command could not be started: FAILED');process.exitCode=1",
        ],
        cwd: fixtureRoot,
      });
      assert.equal(result.exitCode, 1);
      assert.equal(readProcessFailureFacts(result)?.reason, "exit");
      await assert.rejects(
        executeManagedProcess({
          command: childRuntime,
          args: ["-e", "setTimeout(()=>{},60000)"],
          cwd: fixtureRoot,
          timeoutMs: 10,
        }),
        ProcessTimeoutError,
      );
      const cancellation = new AbortController();
      const cancelTimer = setTimeout(() => {
        cancellation.abort(new Error("earlier Windows cancellation"));
      }, 1);
      try {
        await assert.rejects(
          executeManagedProcess({
            command: childRuntime,
            args: ["-e", "setTimeout(()=>{},60000)"],
            cwd: fixtureRoot,
            timeoutMs: 5,
            signal: cancellation.signal,
          }),
          ProcessCancellationError,
        );
      } finally {
        clearTimeout(cancelTimer);
      }
    },
  );

  void test("Windows command launch protocol validates markers and yields interrupted waits", async () => {
    const { waitForWindowsCommandLaunch } =
      await import("../packages/engineering-foundation/dist/process-execution/windows-command-launch.js");
    const root = mkdtempSync(join(fixtureRoot, "launch-protocol-"));
    const marker = join(root, "launched");
    const child = { exitCode: null, signalCode: null };
    await writeFile(marker, "STARTED");
    await waitForWindowsCommandLaunch(child, marker, () => false);
    await writeFile(marker, "FAILED");
    await assert.rejects(
      waitForWindowsCommandLaunch(child, marker, () => false),
      (error: unknown) => assertLaunchStatus(error, "command-rejected", /could not be started/u),
    );
    await writeFile(marker, "unrecognized");
    await assert.rejects(
      waitForWindowsCommandLaunch(child, marker, () => false),
      (error: unknown) =>
        assertLaunchStatus(error, "marker-invalid", /invalid launch confirmation/u),
    );
    await rm(marker);
    let polls = 0;
    await waitForWindowsCommandLaunch(child, marker, () => ++polls >= 2);
    assert.equal(polls, 2);
    await assert.rejects(
      waitForWindowsCommandLaunch({ exitCode: 1, signalCode: null }, marker, () => false),
      (error: unknown) =>
        assertLaunchStatus(
          error,
          "wrapper-exited-unconfirmed",
          /without a command launch confirmation/u,
        ),
    );
  });

  void test("Windows marker read diagnostics preserve the original failure without its message", async (t) => {
    const { waitForWindowsCommandLaunch } =
      await import("../packages/engineering-foundation/dist/process-execution/windows-command-launch.js");
    const failure = Object.assign(new Error("private marker path and provider message"), {
      code: "EIO",
    });
    const read = t.mock.method(filesystem, "readFile", async () => {
      throw failure;
    });
    syncBuiltinESMExports();
    try {
      await assert.rejects(
        waitForWindowsCommandLaunch(
          { exitCode: null, signalCode: null },
          join(fixtureRoot, "launched"),
          () => false,
        ),
        (error: unknown) => {
          assert.equal(error, failure);
          return assertLaunchStatus(error, "marker-read-failed", /private marker path/u);
        },
      );
    } finally {
      read.mock.restore();
      syncBuiltinESMExports();
    }
  });

  void test("Windows confirmation deadline has a finite observation and keeps interruption precedence", async (t) => {
    const { waitForWindowsCommandLaunch } =
      await import("../packages/engineering-foundation/dist/process-execution/windows-command-launch.js");
    const root = mkdtempSync(join(fixtureRoot, "launch-deadline-"));
    const marker = join(root, "launched");
    let reads = 0;
    const clock = t.mock.method(performance, "now", () => (reads++ === 0 ? 0 : 30_001));
    try {
      await assert.rejects(
        waitForWindowsCommandLaunch({ exitCode: null, signalCode: null }, marker, () => false),
        (error: unknown) =>
          assertLaunchStatus(error, "confirmation-timed-out", /confirmation timed out/u),
      );
      assert.equal(reads, 2, "one declared deadline and one expired observation; no retry");
      await writeFile(marker, "FAILED");
      await waitForWindowsCommandLaunch({ exitCode: 1, signalCode: null }, marker, () => true);
    } finally {
      clock.mock.restore();
      await rm(root, { recursive: true, force: true });
    }
  });
}
