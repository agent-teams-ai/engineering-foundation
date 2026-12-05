import assert from "node:assert/strict";
import { PassThrough, Readable } from "node:stream";
import test from "node:test";
import { setImmediate as nextTurn } from "node:timers/promises";
import { ProcessRuntimeError } from "node-or-bun";
import { readProcessFailureFacts } from "../packages/engineering-foundation/dist/features/validation-reporting/process-failure-facts.js";
import {
  closeWrapperCaptureAfterDiagnostics,
  executeManagedProcess,
  terminatePosixProcessGroup,
} from "../packages/engineering-foundation/dist/process-execution/node-process-runner.js";
import {
  appendWrapperStderr,
  createWrapperStderrDiagnostics,
  describeManagedProcessCleanupFailure,
  observeWrapperStderr,
} from "../packages/engineering-foundation/dist/process-execution/windows-managed-process-diagnostics.js";

/** Register the original capture lifetime cases in the existing runtime delegation census. */
export function registerWrapperCaptureCleanupCases(
  fixtureRoot: string,
  childRuntime: string,
): void {
  registerNativeCleanupCase(fixtureRoot, childRuntime);
  registerBoundedWrapperDiagnosticCase();
  void test("launch diagnostics retain delayed pipe bytes before destructive capture closure", async () => {
    const stderr = new PassThrough({ autoDestroy: false });
    const diagnostics = createWrapperStderrDiagnostics();
    let closes = 0;
    const capture = {
      stderr,
      closeCapture: async () => {
        closes += 1;
        await new Promise<void>((resolve) => {
          stderr.once("close", resolve);
          stderr.destroy();
        });
      },
    };
    const closure = closeWrapperCaptureAfterDiagnostics(capture, diagnostics, new Error("launch"));
    stderr.write("Managed command could not be started: ");
    await nextTurn();
    assert.equal(closes, 0, "capture closure must not discard the pending diagnostic suffix");
    stderr.end("ENOENT\n");
    await closure;
    assert.equal(closes, 1);
    assert.equal(stderr.destroyed, true);
    assert.equal(
      Buffer.concat(diagnostics.chunks).toString("utf8"),
      "Managed command could not be started: ENOENT\n",
    );
  });

  void test(
    "a stalled diagnostic drain still permits successful capture closure",
    { timeout: 5_000 },
    async () => {
      const stderr = new PassThrough({ autoDestroy: false });
      const diagnostics = createWrapperStderrDiagnostics();
      let closes = 0;
      await closeWrapperCaptureAfterDiagnostics(
        {
          stderr,
          closeCapture: async () => {
            closes += 1;
            await new Promise<void>((resolve) => {
              stderr.once("close", resolve);
              stderr.destroy();
            });
          },
        },
        diagnostics,
        new Error("launch"),
      );
      assert.equal(closes, 1);
      assert.equal(stderr.destroyed, true);
      assert.equal(diagnostics.bytes, 0);
    },
  );

  void test("diagnostic read failure preserves the actual capture closure failure", async () => {
    const diagnostics = createWrapperStderrDiagnostics();
    const readFailure = new Error("diagnostic read failed");
    const closeFailure = new Error("capture closure failed");
    let closes = 0;
    await assert.rejects(
      closeWrapperCaptureAfterDiagnostics(
        {
          stderr: (async function* source() {
            yield Buffer.from("partial diagnostic");
            throw readFailure;
          })(),
          closeCapture: async () => {
            closes += 1;
            throw closeFailure;
          },
        },
        diagnostics,
        new Error("launch"),
      ),
      (error: unknown) => error === closeFailure,
    );
    assert.equal(closes, 1);
    assert.equal(Buffer.concat(diagnostics.chunks).toString("utf8"), "partial diagnostic");
  });

  void test(
    "capture closure retains its own bounded failure after diagnostic EOF",
    { timeout: 5_000 },
    async () => {
      const cause = new Error("initiating launch failure");
      await assert.rejects(
        closeWrapperCaptureAfterDiagnostics(
          {
            stderr: Readable.from([]),
            closeCapture: () => new Promise<void>(() => {}),
          },
          createWrapperStderrDiagnostics(),
          cause,
        ),
        (error: unknown) =>
          error instanceof Error &&
          error.message === "Windows launch capture closure timed out." &&
          error.cause === cause,
      );
    },
  );
}

function registerNativeCleanupCase(fixtureRoot: string, childRuntime: string): void {
  void test(
    "maps cleanup failure once with initiating cause and incomplete custody",
    {
      skip: process.platform === "win32" ? "POSIX group cleanup is the focused seam" : false,
      timeout: 15_000,
    },
    async (t) => {
      const originalKillDescriptor = Object.getOwnPropertyDescriptor(process, "kill");
      assert.ok(originalKillDescriptor !== undefined);
      const invokeOriginalKill = process.kill.bind(process);
      const processGroups = new Set<number>();
      let successfulTerminations = 0;
      let deniedProbes = 0;
      const restoreKill = () => {
        Object.defineProperty(process, "kill", originalKillDescriptor);
      };
      t.after(async () => {
        restoreKill();
        for (const group of processGroups) {
          await terminatePosixProcessGroup(group);
        }
      });
      Object.defineProperty(process, "kill", {
        configurable: true,
        value: (pid: number, signal?: NodeJS.Signals | number) => {
          if (pid < 0) {
            processGroups.add(-pid);
            if (signal === 0) {
              deniedProbes += 1;
            } else {
              try {
                invokeOriginalKill(pid, signal);
                successfulTerminations += 1;
              } catch (error) {
                if (!(error instanceof Error && "code" in error && error.code === "ESRCH")) {
                  throw error;
                }
              }
            }
            throw Object.assign(new Error("synthetic group cleanup failure"), { code: "EPERM" });
          }
          return invokeOriginalKill(pid, signal);
        },
      });
      try {
        await assert.rejects(
          executeManagedProcess({
            command: childRuntime,
            args: ["-e", "setInterval(()=>{},1000)"],
            cwd: fixtureRoot,
            timeoutMs: 25,
          }),
          (error: unknown) => {
            assert.equal(readProcessFailureFacts(error)?.reason, "cleanup");
            const runtimeCause = (error as Error).cause;
            assert.ok(runtimeCause instanceof ProcessRuntimeError);
            assert.equal(runtimeCause.code, "cleanup");
            assert.equal(runtimeCause.incompleteCustody, true);
            assert.ok(runtimeCause.initiatingError instanceof ProcessRuntimeError);
            assert.equal(runtimeCause.initiatingError.code, "timeout");
            return true;
          },
        );
        assert.ok(
          successfulTerminations > 0,
          "the cleanup fault must follow actual process-group termination",
        );
        if (process.platform === "darwin") {
          assert.ok(deniedProbes > 0, "Darwin absence observations must remain denied");
        }
      } finally {
        restoreKill();
        t.diagnostic(
          `cleanup fault witness: ${JSON.stringify({ successfulTerminations, deniedProbes })}`,
        );
      }
    },
  );
}

function registerBoundedWrapperDiagnosticCase(): void {
  void test("wrapper diagnostics forward once and retain a sliding copied last 64KiB", async () => {
    const diagnostics = createWrapperStderrDiagnostics();
    const prefix = Buffer.alloc(64 * 1024 - 1);
    for (let index = 0; index < prefix.length; index += 1) {
      prefix[index] = index % 251;
    }
    const middle = Buffer.from("middle\n");
    const late = Buffer.from(
      "Windows Job Object runner failed [phase=managed-run]: late diagnostic\n",
    );
    const chunks = [prefix, middle, late];
    const observed: Uint8Array[] = [];
    for await (const chunk of observeWrapperStderr(
      (async function* source() {
        yield* chunks;
      })(),
      diagnostics,
    )) {
      observed.push(chunk);
    }
    assert.ok(observed.every((chunk, index) => chunk === chunks[index]));
    assert.deepEqual(observed, chunks);
    assert.equal(diagnostics.bytes, 64 * 1024);
    const suffix = Buffer.concat(diagnostics.chunks);
    assert.equal(suffix.length, 64 * 1024);
    assert.ok(suffix.subarray(0, prefix.length - 76).equals(prefix.subarray(76)));
    assert.ok(suffix.includes(late));

    const backing = new Uint8Array(128 * 1024);
    backing.fill(0x62, 0, 64 * 1024 + 32);
    backing.set(Buffer.from("last-marker\n"), 64 * 1024 + 32);
    const oversized = backing.subarray(0, 64 * 1024 + 44);
    appendWrapperStderr(diagnostics, oversized);
    const latest = Buffer.concat(diagnostics.chunks);
    assert.equal(latest.length, 64 * 1024);
    assert.ok(latest.includes(Buffer.from("last-marker\n")));
    assert.notEqual(diagnostics.chunks[0]?.buffer, backing.buffer);
    assert.equal(
      describeManagedProcessCleanupFailure(new Error("failed"), diagnostics.chunks, true).includes(
        "wrapper-phase=unreported",
      ),
      true,
    );
  });
}
