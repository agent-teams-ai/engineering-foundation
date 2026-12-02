import assert from "node:assert/strict";
import { execFile, spawnSync } from "node:child_process";
import fs from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { setImmediate } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import type { ExecuteWorkflowProcess } from "../../packages/engineering-foundation/dist/capabilities/repository-agent-workflow/application/ports/process-execution.js";
import { withoutGitRepositorySelectors } from "../../tools/git-environment.ts";

const run = promisify(execFile);
const actualExecute: ExecuteWorkflowProcess = async (command, args, options) => {
  const result = await run(command, [...args], {
    cwd: options.cwd,
    encoding: "utf8",
    env: { ...withoutGitRepositorySelectors(), ...options.environment },
    ...(options.signal === undefined ? {} : { signal: options.signal }),
  });
  return { exitCode: 0, stdout: result.stdout, stderr: result.stderr };
};

async function gitFixture(t: TestContext) {
  const root = await fs.mkdtemp(join(tmpdir(), "foundation-index-lifetime-"));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  await actualExecute("git", ["init", "--quiet"], { cwd: root });
  await fs.writeFile(join(root, "tracked.txt"), "tracked\n");
  await actualExecute("git", ["add", "--", "tracked.txt"], { cwd: root });
  const index = join(root, ".git", "index");
  const bytes = await fs.readFile(index);
  const metadata = await fs.lstat(index, { bigint: true });
  return { root, index, bytes, metadata };
}

function registerReadLifetimeCases(): void {
  void test("Git snapshot drains an admitted real Git read after a sibling rejects", async (t) => {
    const { withGitIndexSnapshot } =
      await import("../../packages/engineering-foundation/dist/capabilities/repository-agent-workflow/adapters/outbound/git/git-index-snapshot.js");
    const fixture = await gitFixture(t);
    const release = Promise.withResolvers<void>();
    const operationFailed = Promise.withResolvers<void>();
    const primary = new Error("controlled sibling failure");
    let count = 0;
    let owned = "";
    let retained: ExecuteWorkflowProcess | undefined;
    let delayed: ReturnType<ExecuteWorkflowProcess> | undefined;
    const execute: ExecuteWorkflowProcess = (command, args, options) => {
      const snapshot = options.environment?.GIT_INDEX_FILE;
      if (snapshot === undefined) {
        return actualExecute(command, args, options);
      }
      count += 1;
      owned = dirname(snapshot);
      if (count === 1) {
        delayed = release.promise.then(() => actualExecute(command, args, options));
        return delayed;
      }
      return Promise.reject(primary);
    };
    let settled = false;
    const outcome = withGitIndexSnapshot(execute, fixture.root, async (read) => {
      retained = read;
      try {
        const first = read("git", ["ls-files", "-z"], { cwd: fixture.root });
        assert.equal(first, delayed, "admission must return the original execution promise");
        return await Promise.all([first, read("git", ["ls-files", "-z"], { cwd: fixture.root })]);
      } catch (error) {
        operationFailed.resolve();
        throw error;
      }
    });
    void outcome.then(
      () => {
        settled = true;
        return true;
      },
      () => {
        settled = true;
      },
    );
    const rejected = assert.rejects(outcome, (error: unknown) => error === primary);
    try {
      await Promise.race([operationFailed.promise, outcome]);
      await setImmediate();
      assert.equal(settled, false, "the pending admitted read still owns the snapshot");
      assert.deepEqual(await fs.readFile(join(owned, "index")), fixture.bytes);
      assert.ok(retained !== undefined);
      await assert.rejects(retained("git", [], { cwd: fixture.root }), /already closing/u);
      assert.equal(count, 2, "closed admission must not call the executor");
      release.resolve();
      await rejected;
      assert.ok(delayed !== undefined);
      assert.equal((await delayed).stdout, "tracked.txt\0");
      await assert.rejects(fs.lstat(owned), { code: "ENOENT" });
      await assert.rejects(retained("git", [], { cwd: fixture.root }), /already closing/u);
      assert.equal(count, 2);
      assert.deepEqual(await fs.readFile(fixture.index), fixture.bytes);
      assert.equal(
        (await fs.lstat(fixture.index, { bigint: true })).mtimeNs,
        fixture.metadata.mtimeNs,
      );
    } finally {
      release.resolve();
      await Promise.allSettled([outcome, rejected, ...(delayed === undefined ? [] : [delayed])]);
      if (owned !== "") {
        await fs.rm(owned, { recursive: true, force: true });
      }
    }
  });

  for (const mode of ["return", "throw"] as const) {
    void test(`Git snapshot drains a rejected detached read before operation ${mode}`, async (t) => {
      const { withGitIndexSnapshot } =
        await import("../../packages/engineering-foundation/dist/capabilities/repository-agent-workflow/adapters/outbound/git/git-index-snapshot.js");
      const fixture = await gitFixture(t);
      const pending = Promise.withResolvers<Awaited<ReturnType<ExecuteWorkflowProcess>>>();
      const admitted = Promise.withResolvers<void>();
      const primary = new Error("original operation failure");
      const readFailure = new Error("later admitted read failure");
      let owned = "";
      let settled = false;
      const execute: ExecuteWorkflowProcess = (command, args, options) => {
        const snapshot = options.environment?.GIT_INDEX_FILE;
        if (snapshot === undefined) {
          return actualExecute(command, args, options);
        }
        owned = dirname(snapshot);
        admitted.resolve();
        return pending.promise;
      };
      const outcome = withGitIndexSnapshot(execute, fixture.root, async (read) => {
        assert.equal(read("git", [], { cwd: fixture.root }), pending.promise);
        if (mode === "throw") {
          throw primary;
        }
        return "original operation value";
      });
      void outcome.then(
        () => {
          settled = true;
          return true;
        },
        () => {
          settled = true;
        },
      );
      const observed =
        mode === "throw"
          ? assert.rejects(outcome, (error: unknown) => error === primary)
          : outcome.then((value) => assert.equal(value, "original operation value"));
      try {
        await Promise.race([admitted.promise, outcome]);
        await setImmediate();
        assert.equal(settled, false);
        assert.deepEqual(await fs.readFile(join(owned, "index")), fixture.bytes);
        pending.reject(readFailure);
        await assert.rejects(pending.promise, (error: unknown) => error === readFailure);
        await observed;
        await assert.rejects(fs.lstat(owned), { code: "ENOENT" });
        assert.deepEqual(await fs.readFile(fixture.index), fixture.bytes);
        assert.equal(
          (await fs.lstat(fixture.index, { bigint: true })).mtimeNs,
          fixture.metadata.mtimeNs,
        );
      } finally {
        pending.reject(readFailure);
        await Promise.allSettled([pending.promise, outcome, observed]);
        if (owned !== "") {
          await fs.rm(owned, { recursive: true, force: true });
        }
      }
    });
  }
}

const windowsCases = [
  "complete",
  "partial",
  "absent-index",
  "operation-error",
  "copy-error",
  "utimes-error",
  "missing-root",
  "root-file",
  "root-link",
  "directory-leaf",
  "unknown-file",
  "unknown-directory",
  "unlink-error",
  "rmdir-error",
  "lstat-error",
  "nonerror-enoent",
] as const;
type CleanupCase = (typeof windowsCases)[number] | "posix";

async function runCleanupCase(scenario: CleanupCase): Promise<void> {
  const original = {
    copyFile: fs.copyFile,
    lstat: fs.lstat,
    rm: fs.rm,
    rmdir: fs.rmdir,
    unlink: fs.unlink,
    utimes: fs.utimes,
  };
  const platform = Object.getOwnPropertyDescriptor(process, "platform");
  assert.ok(platform !== undefined);
  const hostPlatform = process.platform;
  const root = await fs.mkdtemp(join(tmpdir(), "foundation-index-cleanup-"));
  const sourceIndex = join(root, "source-index");
  if (scenario !== "absent-index") {
    await fs.writeFile(sourceIndex, "original index");
  }
  const primary = new Error("original snapshot operation failure");
  const nativeFailure = Object.assign(new Error("injected filesystem refusal"), { code: "EACCES" });
  const untypedMissing = { code: "ENOENT" };
  const unlinks: string[] = [];
  let owned = "";
  let directoryRemovals = 0;
  let recursiveRemovals = 0;
  let observedNativeFailure: unknown;
  let operationCalled = false;
  try {
    // This isolated child selects the real Windows branch on every host. Native
    // Windows qualification still runs the same cases with its own filesystem.
    if (scenario !== "posix") {
      Object.defineProperty(process, "platform", { value: "win32" });
    }
    fs.copyFile = async (...args) => {
      owned = dirname(String(args[1]));
      await original.copyFile(...args);
      if (scenario === "copy-error") {
        throw primary;
      }
    };
    fs.utimes = async (...args) => {
      if (scenario === "utimes-error") {
        throw primary;
      }
      await original.utimes(...args);
    };
    fs.lstat = (async (...args: Parameters<typeof fs.lstat>) => {
      try {
        if (String(args[0]) === owned && scenario === "lstat-error") {
          throw nativeFailure;
        }
        return await original.lstat(...args);
      } catch (error) {
        if (String(args[0]) === owned) {
          observedNativeFailure = error;
        }
        throw error;
      }
    }) as typeof fs.lstat;
    fs.unlink = async (path) => {
      unlinks.push(String(path));
      try {
        if (scenario === "unlink-error") {
          throw nativeFailure;
        }
        if (scenario === "nonerror-enoent") {
          throw untypedMissing;
        }
        await original.unlink(path);
      } catch (error) {
        observedNativeFailure = error;
        throw error;
      }
    };
    fs.rmdir = async (path, options) => {
      directoryRemovals += 1;
      assert.equal(options?.recursive, undefined);
      try {
        if (scenario === "rmdir-error") {
          throw nativeFailure;
        }
        await original.rmdir(path, options);
      } catch (error) {
        observedNativeFailure = error;
        throw error;
      }
    };
    fs.rm = async (path, options) => {
      recursiveRemovals += 1;
      assert.equal(scenario, "posix", "Windows snapshot cleanup must not traverse the root");
      assert.deepEqual(options, { recursive: true });
      await original.rm(path, options);
    };
    syncBuiltinESMExports();
    if ("bun" in process.versions) {
      // Bun's built-in named exports require its documented module-mock API.
      const specifier = "bun:test";
      const testing: unknown = await import(specifier);
      assert.ok(typeof testing === "object" && testing !== null && "mock" in testing);
      const mock = testing.mock;
      assert.ok(
        typeof mock === "function" && "module" in mock && typeof mock.module === "function",
      );
      const mockedFs = fs;
      mock.module("node:fs/promises", () => ({ ...mockedFs, default: mockedFs }));
    }
    const { withGitIndexSnapshot } =
      await import("../../packages/engineering-foundation/dist/capabilities/repository-agent-workflow/adapters/outbound/git/git-index-snapshot.js");
    const execute: ExecuteWorkflowProcess = async (_command, _args, options) => {
      const snapshot = options.environment?.GIT_INDEX_FILE;
      if (snapshot !== undefined) {
        owned = dirname(snapshot);
        assert.equal(options.environment?.GIT_OPTIONAL_LOCKS, "0");
      }
      return { exitCode: 0, stdout: `${sourceIndex}\n`, stderr: "" };
    };
    let failure: unknown;
    let value: unknown;
    try {
      value = await withGitIndexSnapshot(execute, root, async (read) => {
        operationCalled = true;
        await read("git", [], { cwd: root });
        if (scenario === "complete" || scenario === "operation-error") {
          await fs.writeFile(join(owned, "index.lock"), "lock");
          await fs.writeFile(join(owned, "index~pid.lock"), "pid lock");
        } else if (scenario === "partial") {
          await original.unlink(join(owned, "index"));
          await fs.writeFile(join(owned, "index~pid.lock"), "pid lock");
        } else if (scenario === "missing-root" || scenario === "root-file") {
          await original.rm(owned, { recursive: true });
          if (scenario === "root-file") {
            await fs.writeFile(owned, "retained root file");
          }
        } else if (scenario === "root-link") {
          await fs.rename(owned, `${owned}.saved`);
          const target = join(root, "foreign");
          await fs.mkdir(target);
          await fs.writeFile(join(target, "index"), "retained foreign index");
          await fs.symlink(target, owned, hostPlatform === "win32" ? "junction" : "dir");
        } else if (scenario === "directory-leaf") {
          await original.unlink(join(owned, "index"));
          await fs.mkdir(join(owned, "index"));
          await fs.writeFile(join(owned, "index", "canary"), "retained child");
        } else if (scenario === "unknown-file") {
          await fs.writeFile(join(owned, "unknown"), "retained unknown file");
        } else if (scenario === "unknown-directory" || scenario === "posix") {
          await fs.mkdir(join(owned, "unknown"));
          await fs.writeFile(join(owned, "unknown", "canary"), "retained child");
        }
        if (scenario === "operation-error" || scenario === "unlink-error") {
          throw primary;
        }
        return "original operation value";
      });
    } catch (error) {
      failure = error;
    }
    assert.notEqual(owned, "", "the selected cleanup transport must be activated");
    if (["complete", "partial", "absent-index", "posix"].includes(scenario)) {
      assert.equal(failure, undefined);
      assert.equal(value, "original operation value");
      await assert.rejects(original.lstat(owned), { code: "ENOENT" });
    } else if (["operation-error", "copy-error", "utimes-error"].includes(scenario)) {
      assert.equal(failure, primary, "successful retirement preserves the original failure object");
      assert.equal(operationCalled, scenario === "operation-error");
      await assert.rejects(original.lstat(owned), { code: "ENOENT" });
    } else {
      assert.notEqual(failure, undefined);
      if (scenario === "root-file" || scenario === "root-link") {
        assert.ok(failure instanceof Error);
        assert.match(failure.message, /not a physical directory/u);
      } else {
        assert.equal(
          failure,
          observedNativeFailure,
          "retirement must preserve exact filesystem errors",
        );
      }
      if (scenario === "missing-root") {
        await assert.rejects(original.lstat(owned), { code: "ENOENT" });
      } else {
        assert.ok(await original.lstat(owned));
      }
      if (scenario === "root-file") {
        assert.equal(await fs.readFile(owned, "utf8"), "retained root file");
      }
      if (scenario === "root-link") {
        assert.ok((await original.lstat(owned)).isSymbolicLink());
        assert.equal(
          await fs.readFile(join(root, "foreign/index"), "utf8"),
          "retained foreign index",
        );
      }
      if (scenario === "directory-leaf" || scenario === "unknown-directory") {
        const name = scenario === "directory-leaf" ? "index" : "unknown";
        assert.equal(await fs.readFile(join(owned, name, "canary"), "utf8"), "retained child");
      }
      if (scenario === "unknown-file") {
        assert.equal(await fs.readFile(join(owned, "unknown"), "utf8"), "retained unknown file");
      }
      if (["unlink-error", "rmdir-error", "lstat-error"].includes(scenario)) {
        assert.equal(failure, nativeFailure);
      }
      if (scenario === "nonerror-enoent") {
        assert.equal(failure, untypedMissing);
      }
    }
    const noLeafAttempt = ["missing-root", "root-file", "root-link", "lstat-error"].includes(
      scenario,
    );
    const firstLeafFailure = ["directory-leaf", "unlink-error", "nonerror-enoent"].includes(
      scenario,
    );
    if (scenario === "posix") {
      assert.equal(recursiveRemovals, 1);
      assert.equal(directoryRemovals, 0);
      assert.deepEqual(unlinks, []);
    } else {
      assert.equal(recursiveRemovals, 0);
      const names = noLeafAttempt
        ? []
        : firstLeafFailure
          ? ["index"]
          : ["index", "index.lock", "index~pid.lock"];
      assert.deepEqual(
        unlinks,
        names.map((name) => join(owned, name)),
      );
      assert.equal(directoryRemovals, noLeafAttempt || firstLeafFailure ? 0 : 1);
    }
    if (scenario !== "absent-index") {
      assert.equal(await fs.readFile(sourceIndex, "utf8"), "original index");
    }
  } finally {
    Object.assign(fs, original);
    Object.defineProperty(process, "platform", platform);
    syncBuiltinESMExports();
    if (owned !== "") {
      await original.rm(owned, { recursive: true, force: true });
      await original.rm(`${owned}.saved`, { recursive: true, force: true });
    }
    await original.rm(root, { recursive: true, force: true });
  }
}

export function registerGitIndexSnapshotLifecycleCases(): void {
  registerReadLifetimeCases();
  const scenarios: readonly CleanupCase[] =
    process.platform === "win32" ? windowsCases : [...windowsCases, "posix"];
  for (const scenario of scenarios) {
    void test(`Git snapshot cleanup preserves owned boundaries: ${scenario}`, () => {
      const result = spawnSync(
        process.execPath,
        [fileURLToPath(import.meta.url), "--git-index-cleanup-case", scenario],
        {
          encoding: "utf8",
          timeout: 10_000,
        },
      );
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, "qualified-git-index-cleanup\n");
    });
  }
}

if (process.argv[2] === "--git-index-cleanup-case") {
  const scenario = process.argv[3];
  assert.ok(scenario === "posix" || windowsCases.some((candidate) => candidate === scenario));
  await runCleanupCase(scenario as CleanupCase);
  process.stdout.write("qualified-git-index-cleanup\n");
}
