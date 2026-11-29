import assert from "node:assert/strict";
import test from "node:test";
import { hostedCwd } from "../ef70-managed-campaign/hosted-cwd.ts";
import { ProcessObserverBudget } from "../ef70-managed-campaign/process-observer-budget.ts";
import { row } from "../ef70-managed-campaign/campaign-io.ts";
import {
  assertNoOwnedProcesses,
  isProcessCensusSettled,
  processCensus,
  requireSettled,
  type ProcessIdentity,
  type ProcessReader,
} from "./processes.ts";

type Dependencies = NonNullable<Parameters<typeof hostedCwd>[1]>;
type Result = ReturnType<Dependencies["run"]>;
const root = "/synthetic/consumer";
const original: ProcessIdentity = { pid: 6120, ppid: 1, state: "S", start: "1000" };

function unchangedClock(): void {}

function fault(code: string): Error & { readonly code: string } {
  return Object.assign(new Error("Synthetic " + code), { code });
}
function helper(result: Partial<Result> = {}, overrides: Partial<Dependencies> = {}) {
  const calls = { runs: 0 };
  const dependencies: Dependencies = {
    platform: "linux",
    environment: {
      EF70_HOSTED_CWD_READLINK: "1",
      GITHUB_ACTIONS: "true",
      RUNNER_ENVIRONMENT: "github-hosted",
      GITHUB_EVENT_NAME: "push",
      GITHUB_REPOSITORY: "agent-teams-ai/engineering-foundation",
      GITHUB_REPOSITORY_ID: "1316243988",
      GITHUB_REF: "refs/heads/test/ef70-canonical-adoption",
    },
    effectiveUid: () => 1001,
    directoryUid: () => 1001,
    binary: (path) => ({ canonical: path, regular: true, uid: 0, mode: 0o100755 }),
    run: () => {
      calls.runs += 1;
      return {
        pid: 4321,
        status: 0,
        signal: null,
        error: null,
        stdout: Buffer.from("/outside\0"),
        stderr: Buffer.alloc(0),
        ...result,
      };
    },
    ...overrides,
  };
  return { calls, dependencies };
}
function proc() {
  const state: {
    current: ProcessIdentity | undefined;
    uid: number;
    ordinary: boolean;
    names: string[];
    namesFailure: Error | undefined;
  } = {
    current: original,
    uid: 1001,
    ordinary: false,
    names: [String(original.pid)],
    namesFailure: undefined,
  };
  const cwd = (): string => {
    if (state.ordinary) {
      return "/outside";
    }
    throw fault("EACCES");
  };
  const reader: ProcessReader = {
    effectiveUid: 1001,
    names: () => {
      if (state.namesFailure !== undefined) {
        throw state.namesFailure;
      }
      return state.names;
    },
    uid: () => state.uid,
    identity: () => state.current,
    realpathCwd: cwd,
    readlinkCwd: cwd,
  };
  return { state, reader };
}
function settlement(reader: ProcessReader) {
  const clock = { value: 0 };
  const records = new Map<string, unknown>();
  const hooks: {
    writing?: (name: string) => void;
    written?: (name: string) => void;
    waited?: () => void;
  } = {};
  const evidence = {
    config: { consumer: root, roots: { root: "/synthetic/owner" } },
    record: (name: string, value: unknown) => {
      assert.equal(records.has(name), false, "Each observation keeps its original record");
      hooks.writing?.(name);
      records.set(name, JSON.parse(JSON.stringify(value)));
      hooks.written?.(name);
      return name;
    },
  };
  const dependencies = {
    reader,
    now: () => clock.value,
    wait: (milliseconds: number) => {
      clock.value += milliseconds;
      hooks.waited?.();
      return Promise.resolve();
    },
  };
  return {
    reader,
    clock,
    records,
    hooks,
    evidence,
    dependencies,
    run: (label = "synthetic", prior: readonly ProcessIdentity[] = []) =>
      requireSettled(evidence, prior, label, dependencies),
    retirement: (label = "retirement") =>
      assertNoOwnedProcesses(evidence, [root], label, dependencies),
    census: () => processCensus([root], [], reader, new ProcessObserverBudget(() => clock.value)),
  };
}
function failure(records: ReadonlyMap<string, unknown>, label = "synthetic") {
  return row(records.get(label + "-observer-failed"), "retained observer failure");
}
function observer(records: ReadonlyMap<string, unknown>, label = "synthetic") {
  return row(failure(records, label)["observer"], "observer");
}
function attempt(records: ReadonlyMap<string, unknown>, sequence = 1) {
  return row(row(records.get("synthetic-cwd-attempt-" + sequence), "attempt")["result"], "result");
}

// Boundary IO is synthetic. These cases never invoke sudo, signal a process,
// remove installation files, or assert actual hosted adoption.
test("H2 uncertain helper custody survives immediate target disappearance or zombie state", async () => {
  const results: Partial<Result>[] = [
    { error: fault("ETIMEDOUT") },
    { error: fault("ENOBUFS") },
    { status: 124 },
    { status: 125 },
    { status: 137 },
    { signal: "SIGKILL", status: null },
    { pid: null },
  ];
  for (const terminal of ["gone", "zombie"] as const) {
    for (const result of results) {
      const fixture = proc();
      const native = helper(result);
      const selected = settlement({
        ...fixture.reader,
        hostedCwd: (pid, beforeCommand) => {
          const observed = hostedCwd(pid, native.dependencies, beforeCommand);
          fixture.state.current = terminal === "gone" ? undefined : { ...original, state: "Z" };
          return observed;
        },
      });
      await assert.rejects(selected.run(), /helper custody remains uncertain/u);
      const final = row(selected.records.get("synthetic-processes-final"), "final census");
      assert.deepEqual(final["ownedCwd"], []);
      assert.deepEqual(final["livePrior"], []);
      assert.equal(Array.isArray(final["unknown"]) && final["unknown"].length > 0, true);
      assert.deepEqual(observer(selected.records)["unresolvedHelperAttempts"], [1]);
      assert.equal(native.calls.runs, 1);
    }
  }
});

test("H2 failed settlement cannot become a settled fresh census or permit module retirement", async () => {
  const fixture = proc();
  const native = helper({
    error: fault("ETIMEDOUT"),
    stdout: Buffer.from("partial\0"),
    stderr: Buffer.from("original helper failure"),
  });
  const selected = settlement({
    ...fixture.reader,
    hostedCwd: (pid, beforeCommand) => {
      const observed = hostedCwd(pid, native.dependencies, beforeCommand);
      fixture.state.current = undefined;
      return observed;
    },
  });
  await assert.rejects(selected.run(), /helper custody remains uncertain/u);
  const originalAttempt = structuredClone(attempt(selected.records));
  fixture.state.names = [];
  selected.clock.value = 60_000;
  const census = selected.census();
  assert.equal(census.observer.hostedSelections, 0);
  assert.equal(census.observer.violation, null);
  assert.deepEqual(census.observer.unresolvedHelperAttempts, []);
  assert.deepEqual(census.retainedHelperObserver?.unresolvedHelperAttempts, [1]);
  assert.equal(isProcessCensusSettled(census), false);
  assert.ok(census.unknown.length > 0);
  let retired = false;
  assert.throws(() => {
    selected.retirement();
    retired = true;
  }, /helper custody remains uncertain/u);
  assert.equal(retired, false);
  assert.equal(native.calls.runs, 1);
  assert.deepEqual(attempt(selected.records), originalAttempt);
  assert.deepEqual(
    row(failure(selected.records, "retirement")["retainedHelperObserver"], "retained")[
      "unresolvedHelperAttempts"
    ],
    [1],
  );
});

test("H2 direct census retains an uncertain helper across PID reuse and UID changes without new helpers", () => {
  const fixture = proc();
  const native = helper({ status: 137 });
  const selected = settlement({
    ...fixture.reader,
    hostedCwd: (pid, beforeCommand) => hostedCwd(pid, native.dependencies, beforeCommand),
  });
  const first = selected.census();
  assert.equal(isProcessCensusSettled(first), false);
  assert.deepEqual(first.retainedHelperObserver?.unresolvedHelperAttempts, [1]);
  fixture.state.current = { ...original, start: "2000" };
  const reused = selected.census();
  assert.equal(isProcessCensusSettled(reused), false);
  assert.equal(
    native.calls.runs,
    1,
    "Retained uncertainty cannot launch another privileged helper",
  );
  fixture.state.uid = 1002;
  const foreign = selected.census();
  assert.deepEqual(foreign.foreignUid, [{ pid: original.pid, uid: 1002 }]);
  assert.equal(isProcessCensusSettled(foreign), false);
  fixture.state.current = undefined;
  fixture.state.names = [];
  const empty = selected.census();
  assert.equal(isProcessCensusSettled(empty), false);
  assert.deepEqual(empty.retainedHelperObserver, first.retainedHelperObserver);
  assert.equal(native.calls.runs, 1);
});

test("H2 later census failure retains the first helper history and original cause", async () => {
  const fixture = proc();
  const native = helper({ error: fault("ENOBUFS"), stderr: Buffer.from("first exact cause") });
  const selected = settlement({
    ...fixture.reader,
    hostedCwd: (pid, beforeCommand) => hostedCwd(pid, native.dependencies, beforeCommand),
  });
  await assert.rejects(selected.run(), /helper custody remains uncertain/u);
  const originalAttempt = structuredClone(attempt(selected.records));
  fixture.state.namesFailure = fault("EIO");
  await assert.rejects(selected.run("later"), /Synthetic EIO/u);
  const retained = row(failure(selected.records, "later")["retainedHelperObserver"], "retained");
  assert.deepEqual(retained["unresolvedHelperAttempts"], [1]);
  assert.equal(
    row(failure(selected.records, "later")["error"], "error")["message"],
    "Synthetic EIO",
  );
  assert.deepEqual(attempt(selected.records), originalAttempt);
  assert.equal(row(originalAttempt["transportError"], "transport")["code"], "ENOBUFS");
  assert.equal(native.calls.runs, 1);
});

test("H2 completed nonzero and unattempted helper refusals do not latch custody", async () => {
  for (const kind of ["completed-refusal", "unattempted"] as const) {
    const fixture = proc();
    const native = helper(
      { status: 1, stderr: Buffer.from("completed refusal") },
      kind === "unattempted" ? { platform: "darwin" } : {},
    );
    const selected = settlement({
      ...fixture.reader,
      hostedCwd: (pid, beforeCommand) => hostedCwd(pid, native.dependencies, beforeCommand),
    });
    selected.hooks.waited = () => {
      fixture.state.current = undefined;
    };
    await selected.run();
    assert.equal(
      attempt(selected.records)["custody"],
      kind === "unattempted" ? "not-attempted" : "completed",
    );
    assert.equal(native.calls.runs, kind === "unattempted" ? 0 : 1);
    assert.equal(isProcessCensusSettled(selected.census()), true);
  }
});

test("H2 a completed observation permits later independent reconciliation with a fresh deadline", async () => {
  const fixture = proc();
  fixture.state.ordinary = true;
  const selected = settlement(fixture.reader);
  await selected.run();
  selected.clock.value = 2 * 60 * 60_000;
  await selected.run("later");
  assert.equal(isProcessCensusSettled(selected.census()), true);
});

test("H2 the hosted selection budget is shared across reconciliation censuses", async () => {
  const fixture = proc();
  const native = helper({ status: 1 });
  const selected = settlement({
    ...fixture.reader,
    hostedCwd: (pid, beforeCommand) => hostedCwd(pid, native.dependencies, beforeCommand),
  });
  await assert.rejects(selected.run(), /selection count exceeds 32/u);
  assert.equal(native.calls.runs, 32);
  assert.equal(observer(selected.records)["hostedSelections"], 32);
  assert.equal(observer(selected.records)["maximumHostedSelections"], 32);
  assert.deepEqual(observer(selected.records)["unresolvedHelperAttempts"], []);
  assert.equal(failure(selected.records)["retainedHelperObserver"], null);
});

test("H2 the monotonic deadline starts before the first census", async () => {
  const fixture = proc();
  let elapsed = unchangedClock;
  const selected = settlement({
    ...fixture.reader,
    names: () => {
      elapsed();
      return [];
    },
  });
  elapsed = () => {
    selected.clock.value = 10_000;
  };
  await assert.rejects(selected.run(), /deadline|monotonic/u);
  assert.equal(selected.records.has("synthetic-processes-first"), false);
  assert.equal(observer(selected.records)["elapsedMs"], 10_000);
});

test("H2 the final pre-command guard prevents launch after slow binary admission", async () => {
  const fixture = proc();
  let elapsed = unchangedClock;
  const native = helper(
    {},
    {
      binary: (path) => {
        if (path === "/usr/bin/readlink") {
          elapsed();
        }
        return { canonical: path, regular: true, uid: 0, mode: 0o100755 };
      },
    },
  );
  const selected = settlement({
    ...fixture.reader,
    hostedCwd: (pid, beforeCommand) => hostedCwd(pid, native.dependencies, beforeCommand),
  });
  elapsed = () => {
    selected.clock.value = 10_000;
  };
  await assert.rejects(selected.run(), /deadline|monotonic/u);
  assert.equal(native.calls.runs, 0);
  assert.equal(attempt(selected.records)["attempted"], false);
  assert.equal(failure(selected.records)["retainedHelperObserver"], null);
});

test("H2 first and final record writes remain inside the same monotonic budget", async () => {
  for (const record of ["synthetic-processes-first", "synthetic-processes-final"]) {
    const fixture = proc();
    fixture.state.names = [];
    const selected = settlement(fixture.reader);
    selected.hooks.written = (name) => {
      if (name === record) {
        selected.clock.value = 10_000;
      }
    };
    await assert.rejects(selected.run(), /deadline|monotonic/u);
    assert.equal(selected.records.has(record), true);
    assert.equal(observer(selected.records)["elapsedMs"], 10_000);
  }
});

test("H2 a backwards clock fails without launching a helper", async () => {
  const fixture = proc();
  let backwards = unchangedClock;
  const selected = settlement({
    ...fixture.reader,
    names: () => {
      backwards();
      return [];
    },
  });
  backwards = () => {
    selected.clock.value = -1;
  };
  await assert.rejects(selected.run(), /monotonic/u);
  assert.equal(observer(selected.records)["hostedSelections"], 0);
});

test("H2 attempt retention ENOENT preserves raw helper evidence and cannot become target disappearance", async () => {
  const fixture = proc();
  const native = helper({ error: fault("ETIMEDOUT"), stdout: Buffer.from("original partial\0") });
  const writer = fault("ENOENT");
  const selected = settlement({
    ...fixture.reader,
    hostedCwd: (pid, beforeCommand) => {
      const observed = hostedCwd(pid, native.dependencies, beforeCommand);
      fixture.state.current = undefined;
      return observed;
    },
  });
  selected.hooks.writing = (name) => {
    if (name === "synthetic-cwd-attempt-1") {
      throw writer;
    }
  };
  await assert.rejects(selected.run(), (error: unknown) => {
    assert.ok(error instanceof Error);
    assert.equal(error.cause, writer);
    assert.match(error.message, /evidence retention failed/u);
    return true;
  });
  const failed = observer(selected.records);
  assert.equal(row(failed["retentionFailure"], "retention failure")["code"], "ENOENT");
  assert.ok(Array.isArray(failed["attempts"]));
  const raw = row(row(failed["attempts"][0], "attempt")["result"], "result");
  assert.equal(
    row(row(raw["rawStreams"], "raw streams")["stdout"], "stdout")["base64"],
    Buffer.from("original partial\0").toString("base64"),
  );
  assert.equal(isProcessCensusSettled(selected.census()), false);
});

test("H2 secondary failure-record rejection preserves both errors and the first helper debt", async () => {
  const fixture = proc();
  const native = helper({ error: fault("ETIMEDOUT") });
  const writer = fault("ENOENT");
  const secondary = fault("EACCES");
  const selected = settlement({
    ...fixture.reader,
    hostedCwd: (pid, beforeCommand) => hostedCwd(pid, native.dependencies, beforeCommand),
  });
  selected.hooks.writing = (name) => {
    if (name === "synthetic-cwd-attempt-1") {
      throw writer;
    }
    if (name === "synthetic-observer-failed") {
      throw secondary;
    }
  };
  await assert.rejects(selected.run(), (error: unknown) => {
    assert.ok(error instanceof AggregateError);
    assert.equal(error.errors.length, 2);
    assert.equal(error.cause, error.errors[0]);
    assert.ok(error.errors[0] instanceof Error);
    assert.equal(error.errors[0].cause, writer);
    assert.equal(error.errors[1], secondary);
    return true;
  });
  const later = selected.census();
  assert.equal(isProcessCensusSettled(later), false);
  assert.equal(later.retainedHelperObserver?.retentionFailure?.code, "ENOENT");
  assert.equal(native.calls.runs, 1);
});

test("H2 recorded PID/start attribution still blocks settlement after a UID change", async () => {
  const fixture = proc();
  fixture.state.uid = 1002;
  const selected = settlement(fixture.reader);
  selected.hooks.waited = () => {
    selected.clock.value = 10_000;
  };
  await assert.rejects(selected.run("synthetic", [original]), /deadline|monotonic/u);
  const first = row(selected.records.get("synthetic-processes-first"), "first");
  assert.ok(Array.isArray(first["livePrior"]));
  assert.equal(first["livePrior"].length, 1);
  assert.deepEqual(first["foreignUid"], [{ pid: original.pid, uid: 1002 }]);
});

test("H2 final settled classification independently refuses budget or helper custody failure", () => {
  const fixture = proc();
  fixture.state.names = [];
  const selected = settlement(fixture.reader);
  const empty = selected.census();
  assert.equal(isProcessCensusSettled(empty), true);
  const uncertain = structuredClone(empty);
  uncertain.observer.unresolvedHelperAttempts.push(1);
  assert.equal(isProcessCensusSettled(uncertain), false);
  const expired = structuredClone(empty);
  expired.observer.violation = "Synthetic deadline failure";
  assert.equal(isProcessCensusSettled(expired), false);
  const lost = structuredClone(empty);
  lost.observer.retentionFailure = {
    sequence: 1,
    code: "ENOENT",
    message: "Synthetic writer failure",
  };
  assert.equal(isProcessCensusSettled(lost), false);
  const retained = structuredClone(empty);
  retained.retainedHelperObserver = uncertain.observer;
  assert.equal(isProcessCensusSettled(retained), false);
});
