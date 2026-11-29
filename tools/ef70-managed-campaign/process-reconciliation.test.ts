import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { settledProcesses, type ProcessIdentity, type ProcessReader } from "./cold-processes.ts";
import { hostedCwd } from "./hosted-cwd.ts";
import { row } from "./campaign-io.ts";

type Dependencies = NonNullable<Parameters<typeof hostedCwd>[1]>;
type Result = ReturnType<Dependencies["run"]>;
const root = "/synthetic/consumer";
const original: ProcessIdentity = {
  pid: 6120,
  ppid: 1,
  pgid: 6120,
  session: 6120,
  state: "S",
  start: "1000",
};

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
      GITHUB_REF: "refs/heads/test/ef70-managed-campaign",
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
    namesRead: number;
  } = { current: original, uid: 1001, ordinary: false, namesRead: 0 };
  const cwd = (): string => {
    if (state.ordinary) {
      return "/outside";
    }
    throw fault("EACCES");
  };
  const reader: ProcessReader = {
    effectiveUid: 1001,
    names: () => {
      state.namesRead += 1;
      return [String(original.pid)];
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
  const campaign = {
    record: (name: string, value: unknown) => {
      assert.equal(records.has(name), false, "Each actual observation has one retained name");
      hooks.writing?.(name);
      records.set(name, JSON.parse(JSON.stringify(value)));
      hooks.written?.(name);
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
    clock,
    records,
    hooks,
    dependencies,
    run: () => settledProcesses(campaign, { root }, "synthetic", [], dependencies),
  };
}
function failedObserver(records: ReadonlyMap<string, unknown>) {
  return row(row(records.get("synthetic-observer-failed"), "failure")["observer"], "observer");
}
function attemptResult(records: ReadonlyMap<string, unknown>, sequence: number) {
  return row(row(records.get("synthetic-cwd-attempt-" + sequence), "attempt")["result"], "result");
}

// Boundary IO is synthetic; no test here invokes sudo or signals an operating-system process.
test("EF70 helper failures retain observed PID and bounded byte-exact raw streams", () => {
  const stdout = Buffer.from([47, 255, 0]);
  const stderr = Buffer.alloc(65537, 255);
  const fixture = helper({ pid: 5678, error: fault("ENOBUFS"), stdout, stderr });
  const observed = hostedCwd(original.pid, fixture.dependencies);
  assert.equal(observed.pid, 5678);
  assert.equal(observed.custody, "uncertain");
  assert.equal(observed.transportError?.code, "ENOBUFS");
  assert.equal(observed.rawStreams?.stdout.base64, stdout.toString("base64"));
  assert.equal(observed.rawStreams?.stdout.truncated, false);
  assert.equal(observed.rawStreams?.stderr.observedBytes, 65537);
  assert.equal(observed.rawStreams?.stderr.capturedBytes, 65536);
  assert.equal(observed.rawStreams?.stderr.base64, stderr.subarray(0, 65536).toString("base64"));
  assert.equal(observed.rawStreams?.stderr.truncated, true);
  assert.equal(
    observed.rawStreams?.stderr.capturedSha256,
    createHash("sha256").update(stderr.subarray(0, 65536)).digest("hex"),
  );
  for (const pid of [null, 0, -1, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    const invalid = hostedCwd(original.pid, helper({ pid }).dependencies);
    assert.equal(invalid.pid, null);
    assert.equal(invalid.custody, "uncertain");
    assert.equal(invalid.outcome, "refused");
  }
});

test("EF70 completed nonzero helper refusal does not invent unsettled helper debt", async () => {
  const fixture = proc();
  const native = helper({ status: 1, stderr: Buffer.from("synthetic refusal\n") });
  const selected = settlement({
    ...fixture.reader,
    hostedCwd: (pid, beforeCommand) => hostedCwd(pid, native.dependencies, beforeCommand),
  });
  selected.hooks.waited = () => {
    fixture.state.current = undefined;
  };
  await selected.run();
  const result = attemptResult(selected.records, 1);
  assert.equal(result["status"], 1);
  assert.equal(result["outcome"], "refused");
  assert.equal(result["custody"], "completed");
  assert.equal(native.calls.runs, 1);
  const final = row(selected.records.get("synthetic-processes-final"), "final");
  assert.deepEqual(row(final["observer"], "observer")["unresolvedHelperAttempts"], []);
});

test("EF70 uncertain helper custody survives immediate target disappearance", async () => {
  const results: Partial<Result>[] = [
    { error: fault("ETIMEDOUT") },
    { error: fault("ENOBUFS") },
    { status: 124 },
    { status: 125 },
    { status: 137 },
    { signal: "SIGKILL", status: null },
    { pid: null },
  ];
  for (const result of results) {
    const fixture = proc();
    const native = helper(result);
    const selected = settlement({
      ...fixture.reader,
      hostedCwd: (pid, beforeCommand) => {
        const observed = hostedCwd(pid, native.dependencies, beforeCommand);
        fixture.state.current = undefined;
        return observed;
      },
    });
    await assert.rejects(selected.run(), /helper custody remains uncertain/u);
    assert.deepEqual(failedObserver(selected.records)["unresolvedHelperAttempts"], [1]);
    const final = row(selected.records.get("synthetic-processes-final"), "final");
    for (const key of ["livePrior", "ownedCwd", "unresolvedCwd"]) {
      assert.deepEqual(final[key], []);
    }
  }
});

test("EF70 intermediate helper uncertainty survives target transitions and later census failure", async () => {
  for (const transition of ["exit", "uid", "reuse", "io"]) {
    const fixture = proc();
    const laterError = fault("EIO");
    let reads = 0;
    let failedCensus = false;
    const selected = settlement({
      ...fixture.reader,
      names: () => {
        if (failedCensus) {
          throw laterError;
        }
        return fixture.reader.names();
      },
      realpathCwd: (pid) =>
        fixture.state.namesRead === 1 ? root : fixture.reader.realpathCwd(pid),
      hostedCwd: (pid, beforeCommand) => {
        reads += 1;
        const native = helper({
          pid: 4320 + reads,
          status: reads === 1 ? null : 1,
          error: reads === 1 ? fault("ETIMEDOUT") : null,
          stderr: Buffer.from("synthetic attempt " + reads),
        });
        return hostedCwd(pid, native.dependencies, beforeCommand);
      },
    });
    selected.hooks.waited = () => {
      if (reads !== 2) {
        return;
      }
      if (transition === "exit") {
        fixture.state.current = undefined;
      } else if (transition === "uid") {
        fixture.state.uid = 2002;
      } else if (transition === "io") {
        failedCensus = true;
      } else {
        fixture.state.current = { ...original, start: "2000" };
        fixture.state.ordinary = true;
      }
    };
    await assert.rejects(
      selected.run(),
      transition === "io" ? laterError : /helper custody remains uncertain/u,
    );
    if (transition === "io") {
      assert.equal(selected.records.has("synthetic-processes-final"), false);
    }
    const first = row(selected.records.get("synthetic-processes-first"), "first");
    assert.deepEqual(first["ownedCwd"], [{ process: original, cwd: root }]);
    assert.deepEqual(row(first["observer"], "first observer")["attempts"], []);
    assert.equal(reads, 2);
    assert.deepEqual(failedObserver(selected.records)["unresolvedHelperAttempts"], [1]);
    for (const sequence of [1, 2]) {
      const result = attemptResult(selected.records, sequence);
      const raw = row(row(result["rawStreams"], "streams")["stderr"], "stderr");
      assert.equal(raw["base64"], Buffer.from("synthetic attempt " + sequence).toString("base64"));
    }
    assert.equal(attemptResult(selected.records, 1)["custody"], "uncertain");
    assert.equal(attemptResult(selected.records, 2)["custody"], "completed");
    const history = failedObserver(selected.records)["attempts"];
    assert(Array.isArray(history));
    assert.equal(history.length, 2);
  }
});

test("EF70 disabled or unattempted observer plus target exit creates no child debt", async () => {
  for (const environment of [{}, { EF70_HOSTED_CWD_READLINK: "1" }]) {
    const fixture = proc();
    const native = helper({}, { environment });
    const selected = settlement({
      ...fixture.reader,
      hostedCwd: (pid, beforeCommand) => {
        const observed = hostedCwd(pid, native.dependencies, beforeCommand);
        fixture.state.current = undefined;
        return observed;
      },
    });
    await selected.run();
    assert.equal(native.calls.runs, 0);
    assert.equal(attemptResult(selected.records, 1)["attempted"], false);
    const final = row(selected.records.get("synthetic-processes-final"), "final");
    assert.deepEqual(row(final["observer"], "observer")["unresolvedHelperAttempts"], []);
  }
});

test("EF70 reconciliation deadline begins before the first census", async () => {
  const fixture = proc();
  const selected = settlement(fixture.reader);
  let reads = 0;
  selected.dependencies.now = () => (reads++ === 0 ? 0 : 10000);
  await assert.rejects(selected.run(), /deadline.*before-census/u);
  assert.equal(fixture.state.namesRead, 0);
  assert.equal(failedObserver(selected.records)["hostedSelections"], 0);
});

test("EF70 reconciliation budget is checked after binary admission before helper spawn", async () => {
  const fixture = proc();
  let selected: ReturnType<typeof settlement>;
  const native = helper(
    {},
    {
      binary: (path) => {
        if (path === "/usr/bin/readlink") {
          selected.clock.value = 10000;
        }
        return { canonical: path, regular: true, uid: 0, mode: 0o100755 };
      },
    },
  );
  selected = settlement({
    ...fixture.reader,
    hostedCwd: (pid, beforeCommand) => hostedCwd(pid, native.dependencies, beforeCommand),
  });
  await assert.rejects(selected.run(), /deadline.*before-hosted-command/u);
  assert.equal(native.calls.runs, 0);
  assert.equal(attemptResult(selected.records, 1)["attempted"], false);
  assert.deepEqual(failedObserver(selected.records)["unresolvedHelperAttempts"], []);
});

test("EF70 an empty final census cannot pass after its record exhausts the deadline", async () => {
  const fixture = proc();
  fixture.state.current = undefined;
  const selected = settlement(fixture.reader);
  selected.hooks.written = (name) => {
    if (name === "synthetic-processes-final") {
      selected.clock.value = 10000;
    }
  };
  await assert.rejects(selected.run(), /deadline.*after-final-record/u);
  assert(selected.records.has("synthetic-processes-final"));
  assert.equal(failedObserver(selected.records)["elapsedMs"], 10000);
});

test("EF70 a reconciliation admits at most 32 hosted read selections", async () => {
  const fixture = proc();
  let commands = 0;
  const selected = settlement({
    ...fixture.reader,
    names: () => Array.from({ length: 33 }, (_, index) => String(7000 + index)),
    identity: (pid) => ({ ...original, pid }),
    hostedCwd: (pid, beforeCommand) => {
      commands += 1;
      return hostedCwd(pid, helper({ pid: 8000 + commands }).dependencies, beforeCommand);
    },
  });
  await assert.rejects(selected.run(), /selection count exceeds 32/u);
  assert.equal(commands, 32);
  assert.equal(failedObserver(selected.records)["hostedSelections"], 32);
  assert.equal(
    [...selected.records.keys()].filter((name) => name.startsWith("synthetic-cwd-attempt-")).length,
    32,
  );
});

test("EF70 attempt-write ENOENT cannot masquerade as an absent occupied target", async () => {
  const fixture = proc();
  const native = helper({ stdout: Buffer.from(root + "\0") });
  const selected = settlement({
    ...fixture.reader,
    hostedCwd: (pid, beforeCommand) => hostedCwd(pid, native.dependencies, beforeCommand),
  });
  const retentionError = fault("ENOENT");
  selected.hooks.writing = (name) => {
    if (name === "synthetic-cwd-attempt-1") {
      throw retentionError;
    }
  };
  await assert.rejects(selected.run(), (error: unknown) => {
    assert(error instanceof Error);
    assert.equal(error.message, "Observer attempt evidence retention failed");
    assert.equal(error.cause, retentionError);
    return true;
  });
  assert.equal(native.calls.runs, 1);
  assert.equal(fixture.state.current, original);
  for (const name of ["cwd-attempt-1", "processes-first", "processes-final"]) {
    assert.equal(selected.records.has("synthetic-" + name), false);
  }
  const observer = failedObserver(selected.records);
  assert.deepEqual(observer["unresolvedHelperAttempts"], []);
  assert.equal(row(observer["retentionFailure"], "retention failure")["code"], "ENOENT");
  const history = observer["attempts"];
  assert(Array.isArray(history));
  assert.equal(history.length, 1);
  const attempt = row(history[0], "failed retained attempt");
  assert.equal(attempt["separatelyRetained"], false);
  const result = row(attempt["result"], "result");
  assert.equal(result["custody"], "completed");
  const stdout = row(row(result["rawStreams"], "raw streams")["stdout"], "stdout");
  assert.equal(stdout["base64"], Buffer.from(root + "\0").toString("base64"));
});
