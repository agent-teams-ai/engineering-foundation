import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  rmdir,
  symlink,
  unlink,
  writeFile,
} from "node:fs/promises";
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
  registerSnapshotCleanupCases();
  registerSnapshotCleanupFailureCases();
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

async function checkSnapshotCleanup(
  prepare: (owned: string, root: string) => Promise<void>,
  check: (outcome: Settlement<string>, owned: string, root: string) => Promise<void>,
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "foundation-index-cleanup-"));
  let owned = "";
  const execute: ExecuteWorkflowProcess = (_command, args, options) => {
    if (args.includes("rev-parse")) {
      return Promise.resolve({ exitCode: 0, stdout: "index\n", stderr: "" });
    }
    const snapshot = options.environment?.["GIT_INDEX_FILE"];
    assert.ok(typeof snapshot === "string" && snapshot.length > 0);
    owned = dirname(snapshot);
    return Promise.resolve({ exitCode: 0, stdout: "", stderr: "" });
  };
  try {
    await writeFile(join(root, "index"), "private index fixture");
    const outcome = await settle(
      withGitIndexSnapshot(execute, root, async (read) => {
        await read("git", ["observe"], { cwd: root });
        await prepare(owned, root);
        return "snapshot-complete";
      }),
    );
    assert.notEqual(owned, "");
    await check(outcome, owned, root);
  } finally {
    if (owned !== "") {
      await rm(owned, { recursive: true, force: true });
    }
    await rm(root, { recursive: true, force: true });
  }
}

function registerSnapshotCleanupCases(): void {
  for (const state of ["complete", "index-only", "lock-only", "pid-only", "empty", "missing"]) {
    void test(`Git index snapshot cleanup removes ${state} owned entries`, async () => {
      await checkSnapshotCleanup(
        async (owned) => {
          if (state !== "complete" && state !== "index-only") {
            await unlink(join(owned, "index"));
          }
          const names =
            state === "complete"
              ? ["index.lock", "index~pid.lock"]
              : state === "lock-only"
                ? ["index.lock"]
                : state === "pid-only"
                  ? ["index~pid.lock"]
                  : [];
          for (const name of names) {
            await writeFile(join(owned, name), "owned lock fixture");
          }
          if (state === "missing") {
            await rmdir(owned);
          }
        },
        async (outcome, owned) => {
          assert.deepEqual(outcome, { returned: true, value: "snapshot-complete" });
          await assert.rejects(lstat(owned), { code: "ENOENT" });
        },
      );
    });
  }
  for (const kind of ["file", "directory"]) {
    void test(`Git index snapshot cleanup retains an unknown ${kind}`, async () => {
      await checkSnapshotCleanup(
        async (owned) => {
          const unknown = join(owned, "unrelated");
          if (kind === "directory") {
            await mkdir(unknown);
          }
          await writeFile(
            kind === "directory" ? join(unknown, "sentinel") : unknown,
            "unrelated evidence",
          );
        },
        async (outcome, owned) => {
          assert.equal(outcome.returned, false);
          if (!outcome.returned) {
            assert.ok(outcome.error instanceof Error);
            assert.equal("code" in outcome.error && outcome.error.code, "ENOTEMPTY");
          }
          assert.equal((await lstat(owned)).isDirectory(), true);
          const unknown = join(owned, "unrelated");
          assert.equal(
            await readFile(kind === "directory" ? join(unknown, "sentinel") : unknown, "utf8"),
            "unrelated evidence",
          );
        },
      );
    });
  }
  registerInvalidSnapshotRootCases();
}

function registerInvalidSnapshotRootCases(): void {
  for (const kind of ["file", "symlink"]) {
    void test(`Git index snapshot cleanup refuses a ${kind} root`, async () => {
      await checkSnapshotCleanup(
        async (owned, root) => {
          await unlink(join(owned, "index"));
          await rmdir(owned);
          if (kind === "file") {
            await writeFile(owned, "unrelated root evidence");
            return;
          }
          const target = join(root, "target");
          await mkdir(target);
          await writeFile(join(target, "index"), "unrelated target evidence");
          await symlink(target, owned, process.platform === "win32" ? "junction" : "dir");
        },
        async (outcome, owned, root) => {
          assert.equal(outcome.returned, false);
          if (!outcome.returned) {
            assert.ok(outcome.error instanceof Error);
            assert.match(outcome.error.message, /physical directory/u);
          }
          if (kind === "file") {
            assert.equal(await readFile(owned, "utf8"), "unrelated root evidence");
            return;
          }
          assert.equal((await lstat(owned)).isSymbolicLink(), true);
          assert.equal(
            await readFile(join(root, "target", "index"), "utf8"),
            "unrelated target evidence",
          );
        },
      );
    });
  }
}

function registerSnapshotCleanupFailureCases(): void {
  const ownerUrl = new URL(
    "../../packages/engineering-foundation/dist/capabilities/repository-agent-workflow/adapters/outbound/git/git-index-snapshot.js",
    import.meta.url,
  ).href;
  for (const operation of ["unlink", "rmdir"]) {
    void test(`Git index snapshot cleanup preserves ${operation} failure without retry`, () => {
      const source = `
        import assert from "node:assert/strict";
        import fs from "node:fs";
        import { syncBuiltinESMExports } from "node:module";
        import { tmpdir } from "node:os";
        import { dirname, join } from "node:path";
        const root = fs.mkdtempSync(join(tmpdir(), "foundation-index-removal-"));
        const operation = ${JSON.stringify(operation)};
        const original = fs.promises[operation];
        const failure = Object.assign(new Error("injected snapshot removal failure"), { code: "EFAULT" });
        let owned = "", attempts = 0, rejected = false;
        try {
          fs.writeFileSync(join(root, "index"), "private index fixture");
          fs.promises[operation] = async (path, ...args) => {
            if (owned !== "" && path === (operation === "unlink" ? join(owned, "index") : owned)) {
              attempts += 1;
              throw failure;
            }
            return original(path, ...args);
          };
          syncBuiltinESMExports();
          const { withGitIndexSnapshot } = await import(${JSON.stringify(ownerUrl)});
          const execute = async (_command, args, options) => {
            if (args.includes("rev-parse")) return { exitCode: 0, stdout: "index\\n", stderr: "" };
            owned = dirname(options.environment.GIT_INDEX_FILE);
            return { exitCode: 0, stdout: "", stderr: "" };
          };
          try {
            await withGitIndexSnapshot(execute, root, async (read) => {
              await read("git", ["observe"], { cwd: root });
              return "snapshot-complete";
            });
          } catch (error) {
            rejected = true;
            assert.equal(error, failure);
          }
          assert.equal(rejected, true);
          assert.equal(attempts, 1);
          assert.equal(fs.existsSync(owned), true);
          assert.equal(fs.existsSync(join(owned, "index")), operation === "unlink");
          process.stdout.write(JSON.stringify({ attempts, rejected }));
        } finally {
          fs.promises[operation] = original;
          syncBuiltinESMExports();
          if (owned !== "") fs.rmSync(owned, { recursive: true, force: true });
          fs.rmSync(root, { recursive: true, force: true });
        }
      `;
      const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
        cwd: process.cwd(),
        encoding: "utf8",
        timeout: 10_000,
      });
      assert.equal(result.status, 0, result.stderr);
      assert.deepEqual(JSON.parse(result.stdout), { attempts: 1, rejected: true });
    });
  }
}
