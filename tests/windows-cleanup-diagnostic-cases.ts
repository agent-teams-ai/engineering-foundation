import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { foundationCommandFailure } from "../packages/engineering-foundation/dist/features/command-host/adapters/inbound/cli/command-error.js";
import {
  describeManagedProcessCleanupFailure,
  managedProcessCleanupFailure,
} from "../packages/engineering-foundation/dist/process-execution/windows-managed-process-diagnostics.js";

function flatControlRootFixture(scenario: string): string {
  return `
    import assert from "node:assert/strict";
    import fs from "node:fs";
    import fsPromises from "node:fs/promises";
    import childProcess from "node:child_process";
    import { EventEmitter } from "node:events";
    import { syncBuiltinESMExports } from "node:module";
    import { dirname, join } from "node:path";
    const scenario = ${JSON.stringify(scenario)};
    const remove = fs.rmdirSync;
    const discard = fs.rmSync;
    const discardAsync = fsPromises.rm;
    const spawn = childProcess.spawn;
    let controlRoot;
    let child;
    let rootRemovals = 0;
    let memberRemovals = 0;
    let refuseRemoval = scenario === "noop-root-delete";
    childProcess.spawn = () => {
      child = new EventEmitter();
      child.stdin = new EventEmitter();
      child.stdin.end = input => { controlRoot = dirname(JSON.parse(input).requestPath); };
      child.exitCode = 0;
      child.signalCode = null;
      child.pid = 123;
      child.kill = () => true;
      return child;
    };
    fs.rmSync = () => { throw new Error("Unexpected recursive control removal"); };
    fsPromises.rm = async () => { throw new Error("Unexpected recursive control removal"); };
    fs.rmdirSync = (path, options) => {
      assert.equal(options?.recursive, undefined);
      if (path === controlRoot) {
        rootRemovals += 1;
        if (refuseRemoval) return;
      } else if (path === join(controlRoot, "cancel")) memberRemovals += 1;
      return remove(path, options);
    };
    syncBuiltinESMExports();
    const { spawnWindowsManagedProcess, waitForWindowsManagedProcessContainment } = await import(
      "./packages/engineering-foundation/dist/process-execution/windows-managed-process.js"
    );
    try {
      spawnWindowsManagedProcess({
        command: process.execPath, args: [], cwd: process.cwd(),
        launcherEnvironment: { SystemRoot: ${JSON.stringify("C:\\Windows")} }
      });
      if (scenario === "partial") fs.unlinkSync(join(controlRoot, "request.json"));
      else for (const name of ["launched", "cancel", "contained.tmp"]) {
        fs.writeFileSync(join(controlRoot, name), "owned protocol fixture");
      }
      fs.writeFileSync(join(controlRoot, "contained"), "CONTAINED");
      const request = scenario === "root-link" ? fs.readFileSync(join(controlRoot, "request.json")) : null;
      if (scenario === "unexpected") fs.writeFileSync(join(controlRoot, "unexpected"), "retained stranger");
      if (scenario === "nonempty-member") {
        fs.unlinkSync(join(controlRoot, "cancel"));
        fs.mkdirSync(join(controlRoot, "cancel"));
        fs.writeFileSync(join(controlRoot, "cancel", "kept"), "retained nested file");
      }
      if (scenario === "root-link") {
        fs.renameSync(controlRoot, controlRoot + ".saved");
        fs.symlinkSync(controlRoot + ".saved", controlRoot, process.platform === "win32" ? "junction" : "dir");
      }
      let failure;
      try { await waitForWindowsManagedProcessContainment(child); }
      catch (error) { failure = error; }
      if (scenario === "members" || scenario === "partial") {
        assert.equal(failure, undefined);
        assert.equal(rootRemovals, 1);
      } else {
        assert.equal(failure?.message, "Windows native control directory could not be retired.");
        assert.equal(fs.existsSync(controlRoot), true);
        if (scenario === "unexpected") {
          assert.equal(failure.cause.code, "ENOTEMPTY");
          assert.equal(rootRemovals, 4);
          assert.equal(fs.readFileSync(join(controlRoot, "unexpected"), "utf8"), "retained stranger");
          fs.unlinkSync(join(controlRoot, "unexpected"));
        } else if (scenario === "nonempty-member") {
          assert.equal(failure.cause.code, "ENOTEMPTY");
          assert.equal(rootRemovals, 0);
          assert.equal(memberRemovals, 4);
          assert.equal(fs.readFileSync(join(controlRoot, "cancel", "kept"), "utf8"), "retained nested file");
          fs.unlinkSync(join(controlRoot, "cancel", "kept"));
        } else if (scenario === "root-link") {
          assert.match(failure.cause.message, /not a physical directory/u);
          assert.equal(rootRemovals, 0);
          assert.equal(fs.lstatSync(controlRoot).isSymbolicLink(), true);
          assert.deepEqual(fs.readFileSync(join(controlRoot + ".saved", "request.json")), request);
          fs.unlinkSync(controlRoot);
          fs.renameSync(controlRoot + ".saved", controlRoot);
        } else {
          assert.match(failure.cause.message, /remains after removal/u);
          assert.equal(rootRemovals, 1);
          refuseRemoval = false;
        }
        // A failed retirement must retain ownership for this explicit recovery.
        fs.writeFileSync(join(controlRoot, "contained"), "CONTAINED");
        await waitForWindowsManagedProcessContainment(child);
      }
      assert.equal(fs.existsSync(controlRoot), false);
      await assert.rejects(waitForWindowsManagedProcessContainment(child), /not owned/u);
      process.stdout.write("qualified-flat");
    } finally {
      fs.rmdirSync = remove;
      fs.rmSync = discard;
      fsPromises.rm = discardAsync;
      childProcess.spawn = spawn;
      syncBuiltinESMExports();
      if (controlRoot) {
        discard(controlRoot, { force: true, recursive: true });
        discard(controlRoot + ".saved", { force: true, recursive: true });
      }
    }
  `;
}

function registerFlatControlRootCases(): void {
  for (const scenario of [
    "members",
    "partial",
    "unexpected",
    "nonempty-member",
    "root-link",
    "noop-root-delete",
  ]) {
    void test(`retires only the flat Windows control inventory: ${scenario}`, () => {
      const result = spawnSync(
        process.execPath,
        ["--input-type=module", "-e", flatControlRootFixture(scenario)],
        {
          cwd: process.cwd(),
          encoding: "utf8",
          timeout: 10_000,
        },
      );
      assert.equal(result.status, 0, result.stderr);
      assert.equal(result.stdout, "qualified-flat");
    });
  }
}

function registerAwaitedControlRetirementCases(): void {
  for (const [failureCode, failures, expectedAttempts] of [
    ["EBUSY", 1, 2],
    ["EBUSY", 100, 4],
    ["EACCES", 100, 1],
    ["EFAULT", 100, 1],
  ] as const) {
    for (const path of ["contained", "forced", "unconfirmed"] as const) {
      void test(`awaits ${path} Windows control retirement after ${String(failures)} ${failureCode} failure(s)`, () => {
        // This isolated ESM fixture replaces native acquisition/removal only.
        // The actual adapter must preserve protocol and filesystem failures.
        const source = `
        import assert from "node:assert/strict";
        import fs from "node:fs";
        import childProcess from "node:child_process";
        import { EventEmitter } from "node:events";
        import { syncBuiltinESMExports } from "node:module";
        import { dirname, join } from "node:path";
        const remove = fs.rmdirSync;
        const discard = fs.rmSync;
        const spawn = childProcess.spawn;
        const nativeFailure = Object.assign(new Error("injected retirement failure"), {
          code: ${JSON.stringify(failureCode)}
        });
        const path = ${JSON.stringify(path)};
        let attempts = 0;
        let controlRoot;
        let child;
        childProcess.spawn = () => {
          child = new EventEmitter();
          child.stdin = new EventEmitter();
          child.stdin.end = (input) => {
            controlRoot = dirname(JSON.parse(input).requestPath);
          };
          child.exitCode = path === "forced" ? null : 0;
          child.signalCode = null;
          child.pid = 123;
          child.kill = () => { child.exitCode = 0; return true; };
          return child;
        };
        fs.rmdirSync = (root, options) => {
          if (root !== controlRoot) return remove(root, options);
          assert.equal(root, controlRoot);
          attempts += 1;
          if (attempts <= ${String(failures)}) throw nativeFailure;
          return remove(root, options);
        };
        syncBuiltinESMExports();
        const {
          spawnWindowsManagedProcess,
          waitForWindowsManagedProcessContainment,
          requestWindowsManagedProcessTermination,
          describeManagedProcessCleanupFailure,
        } = await import("./packages/engineering-foundation/dist/process-execution/windows-managed-process.js");
        try {
          spawnWindowsManagedProcess({
            command: process.execPath,
            args: [],
            cwd: process.cwd(),
            launcherEnvironment: { SystemRoot: "C:\\\\Windows" }
          });
          if (path === "contained") fs.writeFileSync(join(controlRoot, "contained"), "CONTAINED");
          if (path === "forced") fs.mkdirSync(join(controlRoot, "cancel"));
          let outcome;
          try {
            if (path === "forced") await requestWindowsManagedProcessTermination(child);
            else await waitForWindowsManagedProcessContainment(child, 1);
          } catch (error) {
            outcome = error;
          }
          const retained = ${String(failures > expectedAttempts)};
          if (path === "contained" && !retained) {
            assert.equal(outcome, undefined);
          } else if (retained) {
            const retirement = path === "contained" ? outcome : outcome.errors[1];
            assert.equal(retirement.message, "Windows native control directory could not be retired.");
            assert.equal(retirement.cause, nativeFailure);
            assert.equal(
              describeManagedProcessCleanupFailure(retirement, [], true),
              "could not clean up its process tree after exit. [windows-containment=control-retirement;control-code=${failureCode};wrapper-phase=unreported]"
            );
            if (path !== "contained") {
              assert.ok(outcome instanceof AggregateError);
              assert.equal(outcome.errors.length, 2);
              assert.equal(outcome.cause, retirement);
            }
          } else {
            assert.ok(outcome instanceof Error);
            assert.equal(outcome instanceof AggregateError, false);
          }
          if (path !== "contained") {
            const protocol = retained ? outcome.errors[0] : outcome;
            if (path === "forced") assert.ok(["EISDIR", "EPERM"].includes(protocol.code));
            else assert.match(protocol.message, /exited before it confirmed process containment/u);
          }
          assert.equal(attempts, ${String(expectedAttempts)});
          assert.equal(fs.existsSync(controlRoot), retained);
          if (retained) {
            // Permanent refusal must retain ownership for a later explicit cleanup.
            fs.rmdirSync = remove;
            syncBuiltinESMExports();
            fs.writeFileSync(join(controlRoot, "contained"), "CONTAINED");
            await waitForWindowsManagedProcessContainment(child);
            assert.equal(fs.existsSync(controlRoot), false);
          }
          process.stdout.write("qualified");
        } finally {
          fs.rmdirSync = remove;
          childProcess.spawn = spawn;
          syncBuiltinESMExports();
          if (controlRoot) discard(controlRoot, { force: true, recursive: true });
        }
      `;
        const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
          cwd: process.cwd(),
          encoding: "utf8",
          timeout: 10_000,
        });
        assert.equal(result.status, 0, result.stderr);
        assert.equal(result.stdout, "qualified");
      });
    }
  }
}

export function registerWindowsCleanupDiagnosticCases(): void {
  registerFlatControlRootCases();
  registerAwaitedControlRetirementCases();
  // A one-shot EBUSY or EPERM turns red with single-attempt cleanup, including
  // after a delayed wrapper exit. Persistent EBUSY turns red for unbounded
  // retries or a forgotten root. EACCES turns red if a permanent error is retried.
  for (const [failureCode, failures, expectedAttempts, expectedRootExists] of [
    ["EBUSY", 1, 2, false],
    ["EPERM", 1, 2, false],
    ["ENOTEMPTY", 1, 2, false],
    ["EBUSY", 100, 4, true],
    ["EACCES", 100, 1, true],
    ["EFAULT", 100, 1, true],
  ]) {
    for (const path of ["immediate", "deferred"]) {
      void test(`bounds ${path} Windows control-root cleanup after ${String(failures)} ${failureCode} failure(s)`, () => {
        const source = `
        import fs from "node:fs";
        import childProcess from "node:child_process";
        import { EventEmitter } from "node:events";
        import { syncBuiltinESMExports } from "node:module";
        const remove = fs.rmdirSync;
        const discard = fs.rmSync;
        const spawn = childProcess.spawn;
        let attempts = 0;
        let controlRoot;
        let child;
        fs.rmdirSync = (path, options) => {
          controlRoot = path;
          attempts += 1;
          if (attempts <= ${String(failures)}) {
            throw Object.assign(new Error("injected cleanup failure"), { code: ${JSON.stringify(failureCode)} });
          }
          return remove(path, options);
        };
        if (${JSON.stringify(path)} === "deferred") {
          childProcess.spawn = () => {
            child = new EventEmitter();
            child.stdin = null;
            child.exitCode = null;
            child.signalCode = null;
            child.pid = 123;
            child.kill = () => true;
            return child;
          };
        }
        syncBuiltinESMExports();
        const { spawnWindowsManagedProcess } = await import(
          "./packages/engineering-foundation/dist/process-execution/windows-managed-process.js"
        );
        try {
          spawnWindowsManagedProcess({
            command: process.execPath,
            args: [],
            cwd: process.cwd(),
            launcherEnvironment: { SystemRoot: ${JSON.stringify(path === "immediate" ? "relative-system-root" : "C:\\Windows")} }
          });
          throw new Error("expected launch failure");
        } catch (error) {
          if (!String(error).includes(${JSON.stringify(path === "immediate" ? "SystemRoot must be an absolute Windows path" : "did not expose its bootstrap input")})) {
            throw error;
          }
        }
        if (child) {
          child.exitCode = 0;
          child.emit("exit", 0, null);
        }
        fs.rmdirSync = remove;
        childProcess.spawn = spawn;
        syncBuiltinESMExports();
        const rootExists = fs.existsSync(controlRoot);
        if (rootExists) discard(controlRoot, { force: true, recursive: true });
        process.stdout.write(JSON.stringify({ attempts, rootExists }));
      `;
        const result = spawnSync(process.execPath, ["--input-type=module", "-e", source], {
          cwd: process.cwd(),
          encoding: "utf8",
          timeout: 10_000,
        });
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(JSON.parse(result.stdout), {
          attempts: expectedAttempts,
          rootExists: expectedRootExists,
        });
      });
    }
  }

  void test("reports bounded Windows cleanup diagnostics without exposing wrapper output", () => {
    const timeout = new Error(
      "Windows Job Object wrapper did not confirm containment within 30000 ms.",
    );
    const diagnostic = describeManagedProcessCleanupFailure(
      new AggregateError([new Error("outer cleanup failure"), timeout], "cleanup failed"),
      [
        Buffer.from(
          [
            "private child output",
            "Windows Job Object runner failed [phase=managed-run]: private failure detail",
          ].join("\n"),
        ),
      ],
      true,
    );
    assert.equal(
      diagnostic,
      "could not clean up its process tree after exit. [windows-containment=wrapper-confirmation-timeout;wrapper-phase=managed-run]",
    );
    assert.doesNotMatch(diagnostic, /private/u);
  });

  void test("classifies allowlisted Windows confirmation read codes only", () => {
    const busy = Object.assign(new Error("private control path"), { code: "EBUSY" });
    assert.equal(
      describeManagedProcessCleanupFailure(busy, [Buffer.from("arbitrary output")], true),
      "could not clean up its process tree after exit. [windows-containment=confirmation-read-EBUSY;wrapper-phase=unreported]",
    );
    const privateCode = Object.assign(new Error("private failure"), { code: "SECRET" });
    assert.equal(
      describeManagedProcessCleanupFailure(privateCode, [Buffer.from("private output")], true),
      "could not clean up its process tree after exit. [windows-containment=unknown;wrapper-phase=unreported]",
    );
    assert.equal(
      describeManagedProcessCleanupFailure(privateCode, [Buffer.from("private output")], false),
      "could not clean up its process tree after exit.",
    );
    const retirement = new Error("Windows native control directory could not be retired.", {
      cause: busy,
    });
    assert.equal(
      describeManagedProcessCleanupFailure(retirement, [Buffer.from("private output")], true),
      "could not clean up its process tree after exit. [windows-containment=control-retirement;control-code=EBUSY;wrapper-phase=unreported]",
    );
  });

  void test("keeps retirement classification when its immediate native code is unavailable", () => {
    const nativeFailure = Object.assign(new Error("private path"), { code: "EPERM" });
    const throwingCode = Object.defineProperty(new Error("private failure"), "code", {
      get() {
        throw new Error("private throwing code");
      },
    });
    const causes: readonly unknown[] = [
      undefined,
      Object.assign(new Error("private failure"), { code: "SECRET" }),
      Object.assign(new Error("private failure"), { code: 123 }),
      { code: "EPERM" },
      new Error("private intermediate failure", { cause: nativeFailure }),
      new AggregateError([nativeFailure], "private aggregate"),
      throwingCode,
    ];
    const failures = causes.map(
      (cause) => new Error("Windows native control directory could not be retired.", { cause }),
    );
    failures.push(
      Object.defineProperty(
        new Error("Windows native control directory could not be retired."),
        "cause",
        {
          get() {
            throw new Error("private throwing cause");
          },
        },
      ),
    );
    for (const failure of failures) {
      assert.equal(
        describeManagedProcessCleanupFailure(failure, [Buffer.from("private output")], true),
        "could not clean up its process tree after exit. [windows-containment=control-retirement;wrapper-phase=unreported]",
      );
    }
  });

  void test("reports EFAULT only as a bounded control-retirement diagnostic", () => {
    const nativeFailure = Object.assign(new Error("private native failure"), { code: "EFAULT" });
    const retirement = new Error("Windows native control directory could not be retired.", {
      cause: nativeFailure,
    });
    assert.equal(
      describeManagedProcessCleanupFailure(retirement, [], true),
      "could not clean up its process tree after exit. [windows-containment=control-retirement;control-code=EFAULT;wrapper-phase=unreported]",
    );
    assert.equal(
      describeManagedProcessCleanupFailure(nativeFailure, [], true),
      "could not clean up its process tree after exit. [windows-containment=unknown;wrapper-phase=unreported]",
    );
  });

  void test("bounds hostile cleanup diagnostics and selects the final wrapper phase", () => {
    const cycle = new AggregateError([], "cycle");
    cycle.errors.push(cycle);
    Object.defineProperty(cycle, "cause", {
      get() {
        throw new Error("private throwing cause");
      },
    });
    const throwingErrors = new AggregateError([], "private aggregate");
    Object.defineProperty(throwingErrors, "errors", {
      get() {
        throw new Error("private throwing errors");
      },
    });
    assert.equal(
      describeManagedProcessCleanupFailure(
        new AggregateError([cycle, throwingErrors], "private root"),
        [
          Buffer.from(
            [
              "Windows Job Object runner failed [phase=helper-compile]: child spoof",
              "Windows Job Object runner failed [phase=managed-run]: wrapper failure",
            ].join("\n"),
          ),
        ],
        true,
      ),
      "could not clean up its process tree after exit. [windows-containment=unknown;wrapper-phase=managed-run]",
    );
  });

  void test("preserves bounded Windows cleanup diagnostics in the command envelope", () => {
    const cleanupFailure = managedProcessCleanupFailure(
      { command: "private-command".repeat(100), args: [], cwd: process.cwd() },
      new Error("Windows Job Object wrapper exited before it confirmed process containment."),
      [],
      true,
    );
    const failure = foundationCommandFailure(cleanupFailure);
    assert.equal(failure.envelope.error.message.length, 1000);
    assert.match(
      failure.envelope.error.message,
      /^could not clean up its process tree after exit\. \[windows-containment=wrapper-exited-before-confirmation;wrapper-phase=unreported\]/u,
    );
  });
}
