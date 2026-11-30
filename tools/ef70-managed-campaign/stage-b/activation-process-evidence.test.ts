import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import test from "node:test";
import {
  ActivationProcessCapture,
  attributedProcesses,
  processObservationLimit,
} from "./activation-process-evidence.ts";
import {
  identity,
  nativeProcReader,
  procLimits,
  readProcField,
  type ProcFileIO,
  ProcLookupError,
  type ProcessIdentity,
  type ProcReader,
} from "./activation-proc-io.ts";
import {
  fieldEvidence,
  sample,
  type InstallerProcessSelection,
  type ProcessSample,
  type SamplingObservation,
} from "./activation-process-sample.ts";

const selected: ProcessIdentity = {
  pid: 7247,
  ppid: 7233,
  pgid: 7233,
  session: 7233,
  state: "S",
  start: "416680",
};
const knownArguments = ["/node26", "/corepack", "pnpm", "install", "--offline"];
const original: ProcessSample = {
  ...selected,
  effectiveUID: 1001,
  observedAt: "2026-11-29T13:00:00.000Z",
  executable: "/node26",
  cwd: "/consumer",
  arguments: knownArguments,
  selectedEnvironment: {
    pnpm_config_store_dir: "/empty",
    COREPACK_HOME: "/corepack-home",
    COREPACK_ENABLE_NETWORK: "0",
  },
};
function observation(value = original): SamplingObservation {
  return {
    selected: {
      pid: value.pid,
      start: value.start,
      state: value.state,
      ppid: value.ppid,
      pgid: value.pgid,
      session: value.session,
    },
    disposition: "sample",
    phase: "complete",
    identities: [],
    anchors: [],
    passes: [fieldEvidence(value), fieldEvidence(value)],
    sample: value,
  };
}
function journal(capture: ActivationProcessCapture) {
  const value = capture.samplingEvidence()["observations"];
  assert(Array.isArray(value));
  return value as readonly { count: number; observation: Record<string, unknown> }[];
}

test("EF70 capture never writes raw unknown argv and retains the three selected environment values", () => {
  const capture = new ActivationProcessCapture([knownArguments]);
  capture.select([selected]);
  capture.record(
    observation({
      ...original,
      arguments: ["/unknown", "private-argv-secret"],
      selectedEnvironment: { ...original.selectedEnvironment, PRIVATE_TOKEN: "private-env-secret" },
    }),
  );
  const value = capture.observations()[0]!;
  assert.equal(value["arguments"], undefined);
  assert.equal(value["argumentsDisclosure"], "digest-only");
  assert.equal(typeof value["argumentsDigest"], "string");
  assert.equal(JSON.stringify(capture.samplingEvidence()).includes("private-argv-secret"), false);
  assert.equal(JSON.stringify(capture.samplingEvidence()).includes("private-env-secret"), false);
  assert.deepEqual(value["selectedEnvironment"], original.selectedEnvironment);
  capture.record(observation());
  assert.deepEqual(capture.observations()[1]!["arguments"], knownArguments);
});

test("EF70 capture deduplicates repeated observations without timestamp growth", () => {
  const capture = new ActivationProcessCapture([knownArguments]);
  capture.select([selected]);
  for (let index = 0; index < 100; index += 1) {
    capture.record(observation({ ...original, observedAt: String(index) }));
  }
  assert.equal(journal(capture).length, 1);
  assert.equal(journal(capture)[0]!.count, 100);
  assert.equal(capture.observations().length, 1);
  assert.equal(capture.observations()[0]!["observedAt"], "0");
});

test("EF70 capture keys bind UID, lineage and every selected environment value", () => {
  const capture = new ActivationProcessCapture([knownArguments]);
  capture.select([selected]);
  const changes: readonly Partial<ProcessSample>[] = [
    {},
    { effectiveUID: 1002 },
    { ppid: 9000 },
    { pgid: 9000 },
    { session: 9000 },
    { selectedEnvironment: { ...original.selectedEnvironment, pnpm_config_store_dir: "/other" } },
    { selectedEnvironment: { ...original.selectedEnvironment, COREPACK_HOME: "/other" } },
    { selectedEnvironment: { ...original.selectedEnvironment, COREPACK_ENABLE_NETWORK: "1" } },
  ];
  for (const change of changes) {
    capture.record(observation({ ...original, ...change }));
  }
  assert.equal(capture.observations().length, changes.length);
  assert.equal(journal(capture).length, changes.length);
});

test("EF70 retains every selected identity when one descendant cannot be sampled", () => {
  const controller = { ...selected, pid: 7233, start: "416674", ppid: 7169 };
  const capture = new ActivationProcessCapture([knownArguments]);
  capture.select([controller, selected]);
  const fault = Object.assign(new Error("Synthetic EACCES"), { code: "EACCES" });
  const values = Array<string>(50).fill("0");
  values[0] = selected.state;
  values[1] = String(selected.ppid);
  values[2] = String(selected.pgid);
  values[3] = String(selected.session);
  values[19] = selected.start;
  assert.throws(
    () =>
      sample(selected, (value) => capture.record(value), {
        read: (pid, field) => {
          if (field === "stat") {
            return Buffer.from(pid + " (fixture) " + values.join(" ") + "\n");
          }
          throw new ProcLookupError(pid, field, fault);
        },
      }),
    ProcLookupError,
  );
  assert.deepEqual(capture.identities(), [controller, selected]);
  assert.equal(journal(capture)[0]!.observation["disposition"], "refused");
  // This is the unchanged PID/start settlement input, not a terminal-process exemption.
  assert.deepEqual(attributedProcesses(capture.identities(), [controller]), [controller, selected]);
});

test("EF70 attributed union preserves the first selection and distinct starts for one PID", () => {
  const replacement = { ...selected, start: "416681" };
  const stopped = { ...selected, state: "Z", ppid: 1 };
  assert.deepEqual(attributedProcesses([selected, stopped, replacement], [stopped]), [
    selected,
    replacement,
  ]);
  assert.throws(() => attributedProcesses([selected], [replacement]), /original selection/u);
  assert.throws(() => attributedProcesses([], [selected]), /requires selections/u);
  assert.throws(() => attributedProcesses([selected], []), /requires selections/u);
  const capture = new ActivationProcessCapture([knownArguments]);
  assert.throws(() => capture.record(observation()), /preceded by/u);
});

test("EF70 selection and settlement union stop at the existing 2048 identity budget", () => {
  const values = Array.from({ length: processObservationLimit + 1 }, (_, index) => ({
    ...selected,
    pid: index + 1,
  }));
  const capture = new ActivationProcessCapture([]);
  assert.throws(() => capture.select(values), /2048-record/u);
  assert.equal(capture.identities().length, processObservationLimit);
  assert.throws(() => attributedProcesses(values, [values[0]!]), /2048-record/u);
  const exact = new ActivationProcessCapture([]);
  exact.select(values.slice(0, -1));
  exact.select(values.slice(0, -1));
  assert.equal(exact.identities().length, processObservationLimit);
});

test("EF70 samples and non-witness dispositions share one bounded retained journal", () => {
  const capture = new ActivationProcessCapture([knownArguments]);
  capture.select([selected]);
  for (let index = 0; index < processObservationLimit; index += 1) {
    capture.record({
      selected,
      disposition: "incoherent",
      phase: "pass-2-after",
      identities: [{ phase: "observed", current: { ...selected, ppid: index } }],
      anchors: [],
      passes: [],
    });
  }
  assert.equal(journal(capture).length, processObservationLimit);
  assert.throws(() => capture.record(observation()), /2048-record/u);
  assert.equal(capture.observations().length, 0);
  capture.record({
    selected,
    disposition: "incoherent",
    phase: "pass-2-after",
    identities: [{ phase: "observed", current: { ...selected, ppid: 0 } }],
    anchors: [],
    passes: [],
  });
  assert.equal(journal(capture)[0]!.count, 2);
});

test("EF70 capture refuses oversized diagnostic projections before retaining a sample", () => {
  const capture = new ActivationProcessCapture([knownArguments]);
  capture.select([selected]);
  assert.throws(
    () =>
      capture.record(
        observation({
          ...original,
          selectedEnvironment: { COREPACK_HOME: "x".repeat(64 * 1024) },
        }),
      ),
    /diagnostic projection/u,
  );
  assert.equal(journal(capture).length, 0);
  assert.equal(capture.observations().length, 0);
});

test(
  "EF70 native Linux terminal child is retained as a non-witness and explicitly reaped",
  {
    skip: process.platform !== "linux",
    timeout: 10_000,
  },
  async () => {
    const child = spawn(process.execPath, ["--input-type=module", "-e", "process.exit(0)"], {
      shell: false,
      stdio: "ignore",
    });
    const completed = once(child, "close");
    const pid = child.pid;
    assert(pid !== undefined);
    let terminal: ProcessIdentity | undefined;
    let terminationRequested = false;
    try {
      // Hold this Node event loop briefly so its owned child remains waitable. No
      // foreign process is signalled, and the finally block always lets libuv reap it.
      const wait = new Int32Array(new SharedArrayBuffer(4));
      const deadline = performance.now() + 4_000;
      while (performance.now() < deadline) {
        const current = identity(pid);
        if (current?.state === "Z") {
          terminal = current;
          break;
        }
        Atomics.wait(wait, 0, 0, 5);
      }
      assert(terminal, "Owned child must reach an observable terminal state");
      const capture = new ActivationProcessCapture([]);
      capture.select([terminal]);
      let sensitiveReads = 0;
      assert.equal(
        sample(terminal, (value) => capture.record(value), {
          read: (selectedPid, field) => {
            if (field !== "stat") {
              sensitiveReads += 1;
            }
            return nativeProcReader.read(selectedPid, field);
          },
        }),
        undefined,
      );
      assert.equal(sensitiveReads, 0);
      assert.equal(journal(capture)[0]!.observation["disposition"], "terminal");
      assert.deepEqual(capture.identities(), [terminal]);
    } finally {
      if (terminal === undefined) {
        terminationRequested = child.kill("SIGKILL");
      }
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
      }, 2_000);
      try {
        const [code, signal] = await completed;
        if (!terminationRequested) {
          assert.equal(code, 0);
          assert.equal(signal, null);
        }
      } finally {
        clearTimeout(timer);
      }
    }
    assert.equal(identity(pid), undefined, "Owned child must be reaped, not merely a zombie");
  },
);

function fileFixture(bytes: Buffer) {
  let offset = 0;
  let closed = 0;
  const io: ProcFileIO = {
    open: () => 17,
    read: (_fd, target, start, length) => {
      const count = Math.min(length, bytes.length - offset);
      bytes.copy(target, start, offset, offset + count);
      offset += count;
      return count;
    },
    close: () => {
      closed += 1;
    },
    link: () => bytes,
  };
  return { io, counts: () => ({ offset, closed }) };
}

test("EF70 proc descriptor reads stop at limit plus one and close both admitted and oversized files", () => {
  for (const field of ["stat", "status", "cmdline", "environ"] as const) {
    for (const extra of [0, 1, 100]) {
      const size = procLimits[field] + extra;
      const f = fileFixture(Buffer.alloc(size, 65));
      if (extra === 0) {
        assert.equal(readProcField(selected.pid, field, f.io).length, size);
      } else {
        assert.throws(() => readProcField(selected.pid, field, f.io), /byte bound/u);
      }
      assert.equal(f.counts().closed, 1);
      assert.equal(f.counts().offset, Math.min(size, procLimits[field] + 1));
    }
  }
});

test("EF70 validates native proc PID paths and rejects oversized links", () => {
  const f = fileFixture(Buffer.alloc(0));
  let opened = false;
  f.io.open = () => {
    opened = true;
    return 17;
  };
  for (const pid of [-1, 0, 1.5, Number.MAX_SAFE_INTEGER + 1]) {
    assert.throws(() => readProcField(pid, "stat", f.io), /PID/u);
  }
  assert.equal(opened, false);
  for (const field of ["exe", "cwd"] as const) {
    const overlong = fileFixture(Buffer.alloc(procLimits[field] + 1));
    assert.throws(() => readProcField(selected.pid, field, overlong.io), /byte bound/u);
  }
  assert.throws(
    () =>
      identity(selected.pid, {
        read: () => {
          throw Object.assign(new Error("Synthetic ENOENT"), { code: "ENOENT" });
        },
      }),
    /ENOENT/u,
  );
});

function installerProbe() {
  const state = {
    argv: knownArguments as readonly string[],
    exe: "/node26",
    cwd: "/consumer",
    denyEnvironment: false,
    drift: false,
    beforeRead: undefined as ((field: "stat" | "exe", count: number) => void) | undefined,
  };
  const counts = { stat: 0, cmdline: 0, environ: 0, exe: 0 };
  const records: SamplingObservation[] = [];
  const reader: ProcReader = {
    read: (pid, field) => {
      assert.equal(pid, selected.pid);
      if (field === "stat") {
        counts.stat += 1;
        state.beforeRead?.(field, counts.stat);
        const columns = Array<string>(50).fill("0");
        columns[0] = selected.state;
        columns[1] = String(selected.ppid);
        columns[2] = String(selected.pgid);
        columns[3] = String(selected.session);
        columns[19] = selected.start;
        return Buffer.from(pid + " (fixture) " + columns.join(" ") + "\n");
      }
      if (field === "status") {
        return Buffer.from("Uid:\t9000\t1001\t1001\t1001\n");
      }
      if (field === "cmdline") {
        counts.cmdline += 1;
        const args = state.drift && counts.cmdline === 2 ? ["/node26", "other"] : state.argv;
        return Buffer.from(args.join("\0") + "\0");
      }
      if (field === "exe") {
        counts.exe += 1;
        state.beforeRead?.(field, counts.exe);
        return Buffer.from(state.exe);
      }
      if (field === "cwd") {
        return Buffer.from(state.cwd);
      }
      counts.environ += 1;
      if (state.denyEnvironment) {
        throw new ProcLookupError(
          pid,
          field,
          Object.assign(new Error("Access denied"), { code: "EACCES" }),
        );
      }
      return Buffer.from(
        "pnpm_config_store_dir=/empty\0COREPACK_HOME=/corepack-home\0COREPACK_ENABLE_NETWORK=0\0",
      );
    },
  };
  const installer: InstallerProcessSelection = {
    controllerPid: selected.ppid,
    executable: "/node26",
    cwd: "/consumer",
    arguments: knownArguments,
  };
  return {
    state,
    counts,
    records,
    installer,
    run: (expected = installer) =>
      sample(
        selected,
        (value) => {
          records.push(value);
        },
        reader,
        expected,
      ),
  };
}

test("EF70 excludes coherent nonwitness environments while retaining two passes", () => {
  for (const dimension of ["parent", "argv", "exe", "cwd"]) {
    const f = installerProbe();
    if (dimension === "argv") {
      f.state.argv = ["/node26", "other"];
    }
    if (dimension === "exe") {
      f.state.exe = "/other";
    }
    if (dimension === "cwd") {
      f.state.cwd = "/other";
    }
    const expected = dimension === "parent" ? { ...f.installer, controllerPid: 1 } : f.installer;
    const observed = f.run(expected);
    assert(observed);
    assert.equal(observed.environmentScope, "non-witness-no-environ");
    assert.deepEqual(observed.selectedEnvironment, {});
    assert.equal(f.counts.environ, 0);
    assert.equal(f.records[0]?.passes.length, 2);
    assert.equal(f.records[0]?.disposition, "sample");
  }
});

test("EF70 denies inaccessible exact installer environment", () => {
  const f = installerProbe();
  f.state.denyEnvironment = true;
  assert.throws(() => f.run(), ProcLookupError);
  assert.equal(f.counts.environ, 1);
  assert.equal(f.records[0]?.disposition, "refused");
  assert.deepEqual(f.records[0]?.lookupFailure, { field: "environ", code: "EACCES" });
});

test("EF70 refuses candidate drift across two process passes", () => {
  const f = installerProbe();
  f.state.drift = true;
  assert.equal(f.run(), undefined);
  assert.equal(f.records[0]?.disposition, "incoherent");
  assert.equal(f.records[0]?.passes.length, 2);
  assert.equal(f.counts.environ, 1);
});

test("EF70 refuses live executable ENOENT after all bounded rechecks", () => {
  const f = installerProbe();
  const enoent = Object.assign(new Error("Synthetic ENOENT"), { code: "ENOENT" });
  f.state.beforeRead = (field) => {
    if (field === "exe") {
      throw new ProcLookupError(selected.pid, field, enoent);
    }
  };
  assert.throws(() => f.run(), ProcLookupError);
  assert.equal(f.counts.stat, 6);
  assert.equal(f.records[0]?.disposition, "refused");
  assert.deepEqual(f.records[0]?.lookupFailure, { field: "exe", code: "ENOENT" });
});
