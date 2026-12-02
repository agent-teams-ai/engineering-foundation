import assert from "node:assert/strict";
import { lstat, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { setImmediate } from "node:timers/promises";
import test from "node:test";

import { withGitIndexSnapshot } from "../../packages/engineering-foundation/dist/capabilities/repository-agent-workflow/adapters/outbound/git/git-index-snapshot.js";
import type {
  ExecuteWorkflowProcess,
  ProcessExecution,
} from "../../packages/engineering-foundation/dist/capabilities/repository-agent-workflow/application/ports/process-execution.js";

type Settlement<T> = { returned: true; value: T } | { returned: false; error: unknown };

function settle<T>(promise: Promise<T>): Promise<Settlement<T>> {
  return promise.then(
    (value): Settlement<T> => ({ returned: true, value }),
    (error: unknown): Settlement<T> => ({ returned: false, error }),
  );
}

export function registerGitIndexSnapshotLifecycleCases(): void {
  void test("Git index snapshots drain admitted reads and close admission before removal", async () => {
    const root = await mkdtemp(join(tmpdir(), "foundation-index-lifecycle-"));
    try {
      await writeFile(join(root, "index"), "private index fixture");
      const firstError = new Error("first admitted read failed");
      const heldError = new Error("held admitted read failed later");
      const held = Promise.withResolvers<ProcessExecution>();
      const heldSettlement = settle(held.promise);
      const operationFailed = Promise.withResolvers<void>();
      const entered = Promise.withResolvers<ExecuteWorkflowProcess>();
      let snapshot = "";
      let executions = 0;
      const result = { exitCode: 0, stdout: "", stderr: "" };
      const execute: ExecuteWorkflowProcess = (_command, args, options) => {
        if (args.includes("rev-parse")) {
          return Promise.resolve({ ...result, stdout: "index\n" });
        }
        executions += 1;
        snapshot = options.environment?.["GIT_INDEX_FILE"] ?? "";
        if (args[0] === "held") {
          return held.promise;
        }
        return args[0] === "fail" ? Promise.reject(firstError) : Promise.resolve(result);
      };
      const owner = settle(
        withGitIndexSnapshot(execute, root, async (read) => {
          entered.resolve(read);
          try {
            return await Promise.all([
              read("git", ["held"], { cwd: root }),
              read("git", ["fail"], { cwd: root }),
            ]);
          } catch (error) {
            operationFailed.resolve();
            throw error;
          }
        }),
      );
      let ownerSettled = false;
      void owner.then(() => {
        ownerSettled = true;
        return;
      });
      let pendingBeforeRelease = false;
      let indexBeforeRelease = false;
      let executionsBeforeLateRead = 0;
      let executionsAfterLateRead = 0;
      let late: Settlement<ProcessExecution> | undefined;
      let outcome: Awaited<typeof owner>;
      try {
        const ready = await Promise.race([
          operationFailed.promise.then(() => true),
          owner.then(() => false),
        ]);
        if (ready) {
          await setImmediate();
          pendingBeforeRelease = !ownerSettled;
          indexBeforeRelease = await lstat(snapshot).then(
            (metadata) => metadata.isFile(),
            () => false,
          );
          const read = await entered.promise;
          executionsBeforeLateRead = executions;
          late = await settle(read("git", ["late"], { cwd: root }));
          executionsAfterLateRead = executions;
        }
      } finally {
        held.reject(heldError);
        await heldSettlement;
        outcome = await owner;
      }
      assert.equal(pendingBeforeRelease, true);
      assert.equal(indexBeforeRelease, true);
      assert.equal(executionsBeforeLateRead, 2);
      assert.equal(executionsAfterLateRead, executionsBeforeLateRead);
      assert.ok(late !== undefined && !late.returned);
      assert.ok(late.error instanceof Error);
      assert.match(late.error.message, /snapshot is closed to new reads/u);
      assert.equal(outcome.returned, false);
      if (!outcome.returned) {
        assert.equal(outcome.error, firstError);
      }
      await assert.rejects(lstat(dirname(snapshot)), { code: "ENOENT" });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
}
