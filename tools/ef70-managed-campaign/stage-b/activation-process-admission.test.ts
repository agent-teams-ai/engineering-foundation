import assert from "node:assert/strict";
import test from "node:test";
import { row } from "../campaign-io.ts";
import type { ProcessIdentity } from "../cold-processes.ts";
import { hostedCwd } from "../hosted-cwd.ts";
import { sample } from "./activation-observation.ts";
import {
  assertActivationProcesses,
  type ActivationProcessIO,
} from "./activation-process-admission.ts";

type HelperIO = NonNullable<Parameters<typeof hostedCwd>[1]>;
type HelperResult = ReturnType<HelperIO["run"]>;
const consumer = "/synthetic/consumer";
const processIdentity: ProcessIdentity = {
  pid: 1112,
  ppid: 1,
  pgid: 1112,
  session: 1112,
  state: "S",
  start: "1608",
};
const prior: ProcessIdentity = { ...processIdentity, pid: 9001, start: "1000" };

function fault(code: string): Error & { readonly code: string } {
  return Object.assign(new Error("Synthetic " + code), { code });
}

function fixture() {
  const state: {
    current: ProcessIdentity | undefined;
    priorCurrent: ProcessIdentity | undefined;
    processes: readonly ProcessIdentity[];
    realUID: number;
    uid: number;
    directoryUID: number;
    clock: number;
    realpath: string | undefined;
    readlink: string | undefined;
    readlinkError: string;
    result: Partial<HelperResult>;
  } = {
    current: processIdentity,
    priorCurrent: undefined,
    processes: [processIdentity],
    realUID: 2002,
    uid: 1001,
    directoryUID: 1001,
    clock: 0,
    realpath: undefined,
    readlink: undefined,
    readlinkError: "EACCES",
    result: {},
  };
  const counts = { table: 0, identity: 0, realpath: 0, readlink: 0, helper: 0 };
  const hooks: {
    identity?: (pid: number) => void;
    readlink?: () => void;
    helper?: () => void;
    writing?: (name: string) => void;
    written?: (name: string) => void;
  } = {};
  const records = new Map<string, unknown>();
  const environment: Record<string, string> = {
    EF70_HOSTED_CWD_READLINK: "1",
    GITHUB_ACTIONS: "true",
    RUNNER_ENVIRONMENT: "github-hosted",
    GITHUB_EVENT_NAME: "push",
    GITHUB_REPOSITORY: "agent-teams-ai/engineering-foundation",
    GITHUB_REPOSITORY_ID: "1316243988",
    GITHUB_REF: "refs/heads/test/ef70-managed-campaign",
  };
  const helper: HelperIO = {
    platform: "linux",
    environment,
    effectiveUid: () => 1001,
    directoryUid: () => state.directoryUID,
    binary: (path) => ({ canonical: path, regular: true, uid: 0, mode: 0o100755 }),
    run: () => {
      counts.helper += 1;
      hooks.helper?.();
      return {
        pid: 4321,
        status: 0,
        signal: null,
        error: null,
        stdout: Buffer.from("/\0"),
        stderr: Buffer.alloc(0),
        ...state.result,
      };
    },
  };
  const io: ActivationProcessIO = {
    effectiveUID: 1001,
    table: () => {
      counts.table += 1;
      return state.processes;
    },
    identity: (pid) => {
      counts.identity += 1;
      hooks.identity?.(pid);
      if (pid === prior.pid) {
        return state.priorCurrent;
      }
      return state.current === undefined ? undefined : { ...state.current, pid };
    },
    status: () => "Uid:\t" + state.realUID + "\t" + state.uid + "\t1001\t1001\n",
    realpathCwd: () => {
      counts.realpath += 1;
      if (state.realpath !== undefined) {
        return state.realpath;
      }
      throw fault("EACCES");
    },
    readlinkCwd: () => {
      counts.readlink += 1;
      hooks.readlink?.();
      if (state.readlink !== undefined) {
        return state.readlink;
      }
      throw fault(state.readlinkError);
    },
    hostedCwd: (pid, beforeCommand) => hostedCwd(pid, helper, beforeCommand),
    now: () => state.clock,
    record: (name, value) => {
      hooks.writing?.(name);
      assert.equal(records.has(name), false);
      records.set(name, structuredClone(value));
      hooks.written?.(name);
    },
  };
  return {
    state,
    counts,
    hooks,
    helper,
    environment,
    io,
    records,
    run: (selected = io, priorValues: unknown = [prior], ownerValue: unknown = prior) =>
      assertActivationProcesses(consumer, priorValues, ownerValue, selected),
  };
}

function observed(f: ReturnType<typeof fixture>, failed = false) {
  return row(
    f.records.get(failed ? "prior-process-recheck-failed.json" : "prior-process-recheck.json"),
    "admission observation",
  );
}
function observer(f: ReturnType<typeof fixture>) {
  return row(observed(f, true)["observer"], "observer");
}
function attempt(f: ReturnType<typeof fixture>) {
  return row(row(f.records.get("prior-process-cwd-attempt-1.json"), "attempt")["result"], "result");
}

// Boundary IO is synthetic. These cases invoke neither sudo nor a managed command.
test("EF70 activation admits denied cwd through the bounded hosted observer", () => {
  const f = fixture();
  f.run();
  assert.equal(f.counts.table, 1);
  assert.equal(f.counts.helper, 1);
  assert.deepEqual(observed(f)["freshCwdCensus"], [
    { pid: 1112, start: "1608", effectiveUID: 1001, cwd: "/" },
  ]);
  assert.deepEqual(observed(f)["unresolvedCwd"], []);
  assert.deepEqual(
    observed(f)["bindingChecks"],
    ["census-selection", "before-hosted", "after-hosted", "final-cwd"].map((phase) => ({
      phase,
      process: processIdentity,
      expectedEffectiveUID: 1001,
      checked: { current: processIdentity, effectiveUID: 1001 },
      final: processIdentity,
    })),
  );
  const failures = observed(f)["cwdReadFailures"];
  assert(Array.isArray(failures));
  assert.deepEqual(
    failures.map((value) => row(value, "failure")["code"]),
    ["EACCES", "EACCES"],
  );
  assert.equal(attempt(f)["custody"], "completed");
  assert.equal(attempt(f)["outcome"], "observed");
  assert.equal(row(row(attempt(f)["rawStreams"], "streams")["stdout"], "stdout")["base64"], "LwA=");
});

test("EF70 activation selects the second status UID, not real or directory UID", () => {
  const f = fixture();
  f.state.realUID = 1001;
  f.state.uid = 2002;
  f.state.directoryUID = 1001;
  f.run();
  assert.equal(observed(f)["foreignUIDCount"], 1);
  assert.equal(f.counts.realpath, 0);
  assert.equal(f.counts.helper, 0);
});

test("EF70 activation retains unknown cwd for a nondumpable same-effective-UID process", () => {
  const f = fixture();
  f.state.directoryUID = 0;
  assert.throws(() => f.run(), /cwd remains unknown/u);
  assert.equal(observed(f, true)["foreignUIDCount"], 0);
  assert.equal(f.counts.helper, 0);
  assert.equal(attempt(f)["attempted"], false);
  assert.deepEqual(observed(f, true)["unresolvedCwd"], [processIdentity]);
});

test("EF70 activation immediately refuses a retained prior PID/start, including zombies", () => {
  for (const state of ["S", "Z"]) {
    const f = fixture();
    f.state.priorCurrent = { ...prior, state };
    assert.throws(() => f.run(), /observed prior process remains/u);
    assert.equal(f.counts.table, 0);
    assert.equal(f.counts.helper, 0);
    assert.deepEqual(observed(f, true)["priorRecheck"], [{ prior, current: { ...prior, state } }]);
  }
});

test("EF70 activation requires the actual cold owner in its retained process capture", () => {
  const f = fixture();
  assert.throws(() => f.run(f.io, [prior], { ...prior, start: "1001" }), /actual owner/u);
  assert.equal(f.counts.identity, 0);
  assert.equal(f.counts.table, 0);
});

test("EF70 activation tries ordinary readlink before requesting a hosted read", () => {
  const f = fixture();
  f.state.readlink = "/outside";
  f.run();
  assert.equal(f.counts.realpath, 1);
  assert.equal(f.counts.readlink, 1);
  assert.equal(f.counts.helper, 0);
});

test("EF70 activation refuses owned or deleted consumer cwd on every admitted read route", () => {
  for (const path of [consumer, consumer + "/child", consumer + " (deleted)"]) {
    for (const route of ["realpath", "readlink", "hosted"]) {
      const f = fixture();
      if (route === "realpath") {
        f.state.realpath = path;
      } else if (route === "readlink") {
        f.state.readlink = path;
      } else {
        f.state.result = { stdout: Buffer.from(path + "\0") };
      }
      assert.throws(() => f.run(), /still uses this disposable consumer/u);
      assert.equal(f.counts.table, 1);
      assert.equal(f.records.has("prior-process-recheck.json"), false);
    }
  }
});

test("EF70 activation refuses unknown cwd after disabled and nonzero helpers", () => {
  for (const disabled of [true, false]) {
    const f = fixture();
    if (disabled) {
      f.environment["EF70_HOSTED_CWD_READLINK"] = "0";
    } else {
      f.state.result = { status: 1, stderr: Buffer.from("denied\n") };
    }
    assert.throws(() => f.run(), /cwd remains unknown/u);
    assert.deepEqual(observed(f, true)["unresolvedCwd"], [processIdentity]);
    assert.deepEqual(observer(f)["unresolvedHelperAttempts"], []);
  }
});

test("EF70 activation retains PID and effective-UID changes around a hosted read", () => {
  for (const phase of ["before", "after"]) {
    for (const change of ["pid", "uid"]) {
      const f = fixture();
      const changeBinding = () => {
        if (change === "pid") {
          f.state.current = { ...processIdentity, start: "1700" };
        } else {
          f.state.uid = 2002;
        }
      };
      if (phase === "before") {
        f.hooks.readlink = changeBinding;
      } else {
        f.hooks.helper = changeBinding;
      }
      assert.throws(() => f.run(), /cwd remains unknown/u);
      assert.equal(f.counts.helper, phase === "before" ? 0 : 1);
      const unknown = observed(f, true)["unresolvedCwd"];
      assert(Array.isArray(unknown) && unknown.length > 0);
    }
  }
});

test("EF70 activation rejects final PID reuse after an accepted hosted read", () => {
  const f = fixture();
  let afterReads = 0;
  f.hooks.helper = () => {
    f.hooks.identity = () => {
      afterReads += 1;
      if (afterReads === 3) {
        f.state.current = { ...processIdentity, start: "1700" };
      }
    };
  };
  assert.throws(() => f.run(), /cwd remains unknown/u);
  assert.deepEqual(observed(f, true)["freshCwdCensus"], []);
  const bindings = observed(f, true)["bindingChecks"];
  assert(Array.isArray(bindings));
  const final = row(bindings.at(-1), "final binding");
  assert.equal(final["phase"], "final-cwd");
  assert.deepEqual(final["checked"], {
    current: { ...processIdentity, start: "1700" },
    effectiveUID: 1001,
  });
  assert.deepEqual(final["final"], { ...processIdentity, start: "1700" });
  assert.deepEqual(observed(f, true)["unresolvedCwd"], [{ ...processIdentity, start: "1700" }]);
});

test("EF70 activation mixed access and ENOENT reads retain a live replacement", () => {
  const f = fixture();
  f.state.readlinkError = "ENOENT";
  f.hooks.readlink = () => {
    f.state.current = { ...processIdentity, start: "1700" };
  };
  assert.throws(() => f.run(), /cwd remains unknown/u);
  assert.equal(f.counts.helper, 0);
  assert.deepEqual(observed(f, true)["unresolvedCwd"], [{ ...processIdentity, start: "1700" }]);
});

test("EF70 activation retains helper debt after target exit, zombie or replacement", () => {
  for (const transition of ["exit", "zombie", "replacement"]) {
    const f = fixture();
    f.state.result = { status: null, error: fault("ETIMEDOUT"), stderr: Buffer.from("retained\n") };
    f.hooks.helper = () => {
      f.state.current =
        transition === "exit"
          ? undefined
          : {
              ...processIdentity,
              ...(transition === "zombie" ? { state: "Z" } : { start: "1700" }),
            };
    };
    assert.throws(() => f.run(), /cwd remains unknown|helper custody remains uncertain/u);
    assert.deepEqual(observer(f)["unresolvedHelperAttempts"], [1]);
    assert.equal(attempt(f)["custody"], "uncertain");
    const streams = row(attempt(f)["rawStreams"], "streams");
    assert.equal(row(streams["stderr"], "stderr")["base64"], "cmV0YWluZWQK");
    assert.equal(f.counts.helper, 1);
  }
});

test("EF70 activation attempt-retention ENOENT cannot masquerade as target disappearance", () => {
  const f = fixture();
  const failure = fault("ENOENT");
  f.hooks.writing = (name) => {
    if (name === "prior-process-cwd-attempt-1.json") {
      throw failure;
    }
  };
  assert.throws(
    () => f.run(),
    (error: unknown) => {
      assert(error instanceof Error);
      assert.equal(error.cause, failure);
      assert.match(error.message, /attempt evidence retention failed/u);
      return true;
    },
  );
  assert.equal(row(observer(f)["retentionFailure"], "retention failure")["code"], "ENOENT");
  const attempts = observer(f)["attempts"];
  assert(Array.isArray(attempts) && attempts.length === 1);
  assert.equal(row(attempts[0], "attempt")["separatelyRetained"], false);
});

test("EF70 activation preserves the primary refusal when its failure evidence also fails", () => {
  const f = fixture();
  const primary = fault("EIO");
  const secondary = fault("ENOENT");
  f.io.status = () => {
    throw primary;
  };
  f.hooks.writing = () => {
    throw secondary;
  };
  assert.throws(
    () => f.run(),
    (error: unknown) => {
      assert(error instanceof AggregateError);
      assert.equal(error.cause, primary);
      assert.deepEqual(error.errors, [primary, secondary]);
      return true;
    },
  );
  assert.equal(f.counts.helper, 0);
});

test("EF70 activation budget starts before admission and includes the final evidence write", () => {
  for (const phase of ["before", "after-record"]) {
    const f = fixture();
    f.state.realpath = "/";
    if (phase === "before") {
      let reads = 0;
      f.io.now = () => (reads++ === 0 ? 0 : 10000);
    } else {
      f.hooks.written = (name) => {
        if (name === "prior-process-recheck.json") {
          f.state.clock = 10000;
        }
      };
    }
    assert.throws(() => f.run(), /deadline|monotonic clock/u);
    assert.equal(f.counts.table, phase === "before" ? 0 : 1);
  }
});

test("EF70 activation refuses a thirty-third hosted selection in its single census", () => {
  const f = fixture();
  f.state.processes = Array.from({ length: 33 }, (_, index) => ({
    ...processIdentity,
    pid: 7000 + index,
  }));
  assert.throws(() => f.run(), /selection count exceeds 32/u);
  assert.equal(f.counts.table, 1);
  assert.equal(f.counts.helper, 32);
  assert.equal(observer(f)["hostedSelections"], 32);
});

test("EF70 activation rechecks its budget after binary admission before the hosted command", () => {
  const f = fixture();
  f.helper.binary = (path) => {
    if (path === "/usr/bin/readlink") {
      f.state.clock = 10000;
    }
    return { canonical: path, regular: true, uid: 0, mode: 0o100755 };
  };
  assert.throws(() => f.run(), /deadline|monotonic clock/u);
  assert.equal(f.counts.helper, 0);
  assert.equal(attempt(f)["attempted"], false);
});

test("EF70 activation refuses unreadable or malformed effective UID", () => {
  for (const status of [
    fault("EACCES"),
    "Uid:\t1001\n",
    "Uid:\t1\t1001\t1\t1\nUid:\t1\t1001\t1\t1\n",
  ]) {
    const f = fixture();
    f.io.status = () => {
      if (status instanceof Error) {
        throw status;
      }
      return status;
    };
    assert.throws(() => f.run());
    assert.equal(observed(f, true)["foreignUIDCount"], 0);
    assert.equal(f.counts.helper, 0);
  }
});

// Procfs IO is synthetic: no ambient privileges or process mutations.
test("EF70 capture does not read a non-witness descendant environment", () => {
  const selected = { ...processIdentity, pid: 7247, ppid: 7233, pgid: 7233, session: 7233 };
  const witness = {
    controllerPid: 7233,
    executable: "/node26",
    cwd: "/consumer",
    arguments: ["/node26", "corepack", "pnpm", "install"],
  };
  const paths: string[] = [];
  const io = {
    read: (path: string) => {
      paths.push(path);
      if (path.endsWith("/cmdline")) {
        return Buffer.from("/node26\0other-command\0");
      }
      if (path.endsWith("/environ")) {
        throw fault("EACCES");
      }
      throw new Error("Unexpected read " + path);
    },
    realpath: (path: string) => (path.endsWith("/exe") ? "/node26" : "/consumer"),
    identity: () => selected,
  };
  const observed = sample(selected, witness, io);
  assert(observed);
  assert.equal(observed.environmentScope, "not-read-non-witness");
  assert.deepEqual(observed.selectedEnvironment, {});
  assert.deepEqual(paths, ["/proc/7247/cmdline"]);
  const foreignParent = { ...selected, ppid: 1 };
  const foreign = sample(foreignParent, witness, { ...io, identity: () => foreignParent });
  assert(foreign);
  assert.equal(foreign.environmentScope, "not-read-non-witness");
  assert.deepEqual(paths, ["/proc/7247/cmdline", "/proc/7247/cmdline"]);
});

test("EF70 capture reads the exact install witness environment and refuses denied access", () => {
  const selected = { ...processIdentity, pid: 7247, ppid: 7233, pgid: 7233, session: 7233 };
  const witness = {
    controllerPid: 7233,
    executable: "/node26",
    cwd: "/consumer",
    arguments: ["/node26", "corepack", "pnpm", "install"],
  };
  const paths: string[] = [];
  let deny = true;
  const io = {
    read: (path: string) => {
      paths.push(path);
      if (path.endsWith("/cmdline")) {
        return Buffer.from(witness.arguments.join("\0") + "\0");
      }
      if (path.endsWith("/environ")) {
        if (deny) {
          throw fault("EACCES");
        }
        return Buffer.from(
          "pnpm_config_store_dir=/cold\0COREPACK_HOME=/home\0COREPACK_ENABLE_NETWORK=0\0",
        );
      }
      throw new Error("Unexpected read " + path);
    },
    realpath: (path: string) => (path.endsWith("/exe") ? witness.executable : witness.cwd),
    identity: () => selected,
  };
  assert.throws(
    () => sample(selected, witness, io),
    (error: unknown) =>
      error instanceof Error && "code" in error && error.code === "EACCES",
  );
  assert(
    paths.includes("/proc/7247/environ"),
    "The matching witness must not bypass the environment read",
  );
  deny = false;
  const observed = sample(selected, witness, io);
  assert(observed);
  assert.equal(observed.environmentScope, "selected-keys");
  assert.deepEqual(observed.selectedEnvironment, {
    pnpm_config_store_dir: "/cold",
    COREPACK_HOME: "/home",
    COREPACK_ENABLE_NETWORK: "0",
  });
});

test("EF70 capture retains inaccessible non-witness metadata but refuses a potential witness", () => {
  const selected = { ...processIdentity, pid: 7247, ppid: 7233, pgid: 7233, session: 7233 };
  const witness = {
    controllerPid: 7233,
    executable: "/node26",
    cwd: "/consumer",
    arguments: ["/node26", "corepack", "pnpm", "install"],
  };
  let exactArgs = false;
  let denyCmdline = false;
  const io = {
    read: (path: string) => {
      if (path.endsWith("/cmdline")) {
        if (denyCmdline) {
          throw fault("EACCES");
        }
        return Buffer.from(
          (exactArgs ? witness.arguments : ["/node26", "other-command"]).join("\0") + "\0",
        );
      }
      throw new Error("No environment is readable in this fixture");
    },
    realpath: () => {
      throw fault("EACCES");
    },
    identity: () => selected,
  };
  const partial = sample(selected, witness, io);
  assert(partial);
  assert.equal(partial.executable, null);
  assert.equal(partial.cwd, null);
  assert.deepEqual(partial.arguments, ["/node26", "other-command"]);
  assert.deepEqual(partial.restricted, { operation: "exe", code: "EACCES" });
  assert.equal(partial.environmentScope, "not-read-non-witness");

  exactArgs = true;
  assert.throws(
    () => sample(selected, witness, io),
    (error: unknown) => error instanceof Error && "code" in error && error.code === "EACCES",
  );

  // The group/session mismatch proves this is not a direct install witness
  // even when cmdline itself is inaccessible. Retain the identity, not a fake argv.
  const foreign = { ...selected, ppid: 1 };
  denyCmdline = true;
  const foreignSample = sample(foreign, witness, { ...io, identity: () => foreign });
  assert(foreignSample);
  assert.equal(foreignSample.arguments, null);
  assert.deepEqual(foreignSample.restricted, { operation: "cmdline", code: "EACCES" });
  assert.throws(
    () => sample(selected, witness, io),
    (error: unknown) => error instanceof Error && "code" in error && error.code === "EACCES",
  );
});
