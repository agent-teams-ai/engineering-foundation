import assert from "node:assert/strict";
import test from "node:test";
import {
  procLimits,
  ProcLookupError,
  readProcField,
  type ProcField,
  type ProcFileIO,
  type ProcReader,
  type ProcessIdentity,
} from "./activation-proc-io.ts";
import {
  sample,
  type InstallerProcessSelection,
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
const install = ["/node26", "/corepack", "pnpm", "install", "--offline"];
function fault(code: string): Error & { code: string } {
  return Object.assign(new Error("Synthetic " + code), { code });
}
function stat(value: ProcessIdentity): Buffer {
  const values = Array<string>(50).fill("0");
  values[0] = value.state;
  values[1] = String(value.ppid);
  values[2] = String(value.pgid);
  values[3] = String(value.session);
  values[19] = value.start;
  return Buffer.from(value.pid + " (fixture ) name) " + values.join(" ") + "\n");
}
function fixture() {
  const state: {
    current: ProcessIdentity | undefined;
    statOverride: Buffer | undefined;
    beforeRead: ((field: ProcField, count: number) => void) | undefined;
  } = { current: { ...selected }, statOverride: undefined, beforeRead: undefined };
  const values: Record<Exclude<ProcField, "stat">, Buffer> = {
    status: Buffer.from("Uid:\t9000\t1001\t1001\t1001\n"),
    cmdline: Buffer.from(install.join("\0") + "\0"),
    environ: Buffer.from(
      "pnpm_config_store_dir=/empty\0COREPACK_HOME=/corepack-home\0" +
        "COREPACK_ENABLE_NETWORK=0\0PRIVATE_TOKEN=never-retain-this-secret\0",
    ),
    exe: Buffer.from("/node26"),
    cwd: Buffer.from("/consumer"),
  };
  const counts: Record<ProcField, number> = {
    stat: 0,
    status: 0,
    cmdline: 0,
    environ: 0,
    exe: 0,
    cwd: 0,
  };
  const records: SamplingObservation[] = [];
  const reader: ProcReader = {
    read: (pid, field) => {
      assert.equal(pid, selected.pid);
      counts[field] += 1;
      state.beforeRead?.(field, counts[field]);
      if (field === "stat") {
        if (state.statOverride) {
          return state.statOverride;
        }
        if (!state.current) {
          throw new ProcLookupError(pid, field, fault("ENOENT"));
        }
        return stat(state.current);
      }
      return values[field];
    },
  };
  return {
    state,
    values,
    counts,
    records,
    reader,
    run: (
      retain = (value: SamplingObservation) => {
        records.push(structuredClone(value));
      },
      installer?: InstallerProcessSelection,
    ) => sample(selected, retain, reader, installer),
  };
}

test("EF70 samples two coherent process images with the effective UID and only selected environment", () => {
  const f = fixture();
  const result = f.run();
  assert(result);
  assert.equal(result.effectiveUID, 1001);
  assert.deepEqual(result.arguments, install);
  assert.deepEqual(result.selectedEnvironment, {
    pnpm_config_store_dir: "/empty",
    COREPACK_HOME: "/corepack-home",
    COREPACK_ENABLE_NETWORK: "0",
  });
  assert.deepEqual(f.counts, { stat: 8, status: 4, cmdline: 2, environ: 2, exe: 2, cwd: 2 });
  assert.equal(f.records[0]!.disposition, "sample");
  assert.equal(f.records[0]!.anchors.length, 4);
  assert.equal(f.records[0]!.passes.length, 2);
  assert.equal(JSON.stringify(f.records).includes("never-retain-this-secret"), false);
});

test("EF70 treats an initially absent or same-start terminal process only as a non-witness", () => {
  for (const state of [undefined, "Z", "X"]) {
    const f = fixture();
    f.state.current = state === undefined ? undefined : { ...selected, state };
    assert.equal(f.run(), undefined);
    assert.equal(f.records[0]!.disposition, state === undefined ? "absent" : "terminal");
    assert.equal(f.counts.stat, 1);
    assert.equal(
      Object.entries(f.counts)
        .filter(([field]) => field !== "stat")
        .every(([, count]) => count === 0),
      true,
    );
  }
});

test("EF70 never substitutes an initially reused PID, including a terminal replacement", () => {
  for (const state of ["S", "Z", "X"]) {
    const f = fixture();
    f.state.current = { ...selected, start: "416681", state };
    assert.throws(() => f.run(), /identity was replaced/u);
    assert.equal(f.records[0]!.disposition, "refused");
    assert.equal(f.records[0]!.identities[0]!.current!.start, "416681");
    assert.equal(f.counts.cmdline, 0);
  }
});

test("EF70 classifies each proc lookup errno only after fresh original absence or terminal identity", () => {
  for (const field of ["cmdline", "environ", "exe", "cwd"] as const) {
    for (const code of ["ENOENT", "EACCES", "EPERM", "ESRCH"]) {
      for (const after of ["absent", "Z", "X", "live", "reused", "unknown"] as const) {
        const f = fixture();
        f.state.beforeRead = (operation) => {
          if (operation === field) {
            f.state.current =
              after === "absent"
                ? undefined
                : {
                    ...selected,
                    state: after === "unknown" ? "?" : after === "Z" || after === "X" ? after : "S",
                    start: after === "reused" ? "416681" : selected.start,
                  };
            throw new ProcLookupError(selected.pid, field, fault(code));
          }
        };
        const admissible = after === "absent" || after === "Z" || after === "X";
        if (admissible) {
          assert.equal(f.run(), undefined, field + "/" + code + "/" + after);
        } else {
          assert.throws(() => f.run(), Error, field + "/" + code + "/" + after);
        }
        assert.deepEqual(f.records[0]!.lookupFailure, { field, code });
        assert.equal(
          f.records[0]!.disposition,
          admissible ? (after === "absent" ? "absent" : "terminal") : "refused",
        );
        assert.equal(f.records[0]!.sample, undefined);
      }
    }
  }
});

test("EF70 retains EIO and unknown read failures even when the selected process then disappears", () => {
  for (const code of ["EIO", "EBADF", "unexpected"]) {
    for (const field of ["cmdline", "environ", "exe", "cwd"] as const) {
      const f = fixture();
      f.state.beforeRead = (operation) => {
        if (operation === field) {
          f.state.current = undefined;
          throw new ProcLookupError(selected.pid, field, fault(code));
        }
      };
      assert.throws(() => f.run(), ProcLookupError);
      assert.equal(f.records[0]!.disposition, "refused");
      assert.equal(f.counts.stat, 2);
      assert.deepEqual(f.records[0]!.lookupFailure, { field, code });
    }
  }
});

test("EF70 never applies the proc exception to an unrelated error carrying ENOENT", () => {
  const f = fixture();
  const expected = fault("ENOENT");
  f.state.beforeRead = (field) => {
    if (field === "environ") {
      f.state.current = undefined;
      throw expected;
    }
  };
  assert.throws(
    () => f.run(),
    (error) => error === expected,
  );
  assert.equal(f.records[0]!.disposition, "refused");
  assert.equal(f.records[0]!.lookupFailure, undefined);
});

test("EF70 refuses malformed or unreadable fresh stat instead of synthesizing terminal absence", () => {
  const invalid = [
    Buffer.from("7247 (truncated) Z 1 1\n"),
    stat({ ...selected, state: "?" }),
    stat({ ...selected, start: "not-a-start" }),
    stat({ ...selected, ppid: -1 }),
    stat({ ...selected, pgid: Number.MAX_SAFE_INTEGER + 1 }),
    stat({ ...selected, session: -1 }),
    stat({ ...selected, pid: 7248 }),
    Buffer.alloc(procLimits.stat + 1),
    Buffer.from([0xff]),
  ];
  for (const raw of invalid) {
    const f = fixture();
    f.state.statOverride = raw;
    assert.throws(() => f.run());
    assert.equal(f.records[0]!.disposition, "refused");
  }
  const f = fixture();
  f.state.beforeRead = (field) => {
    if (field === "stat") {
      throw new ProcLookupError(selected.pid, field, fault("EACCES"));
    }
  };
  assert.throws(() => f.run(), ProcLookupError);
});

test("EF70 keeps successful field reads from qualifying a process that becomes terminal afterwards", () => {
  for (const pass of [1, 2]) {
    for (const state of ["Z", "X"]) {
      const f = fixture();
      f.state.beforeRead = (field, count) => {
        if (field === "cwd" && count === pass) {
          f.state.current = { ...selected, state };
        }
      };
      assert.equal(f.run(), undefined);
      assert.equal(f.records[0]!.disposition, "terminal");
      assert.equal(f.records[0]!.passes.length, pass);
    }
  }
});

test("EF70 refuses an exec, cwd, argv or selected-environment drift under the same PID/start", () => {
  for (const field of ["exe", "cwd", "cmdline", "environ"] as const) {
    const f = fixture();
    f.state.beforeRead = (operation, count) => {
      if (operation === field && count === 2) {
        f.values[field] = Buffer.from(
          field === "environ"
            ? "COREPACK_ENABLE_NETWORK=1\0"
            : field === "cmdline"
              ? "/node26\0different-command\0"
              : "/different",
        );
      }
    };
    assert.equal(f.run(), undefined);
    assert.equal(f.records[0]!.disposition, "incoherent");
    assert.equal(f.records[0]!.passes.length, 2);
  }
});

test("EF70 brackets both passes with UID and lineage without treating R/S transitions as drift", () => {
  for (const count of [2, 3, 4]) {
    const f = fixture();
    f.state.beforeRead = (field, observed) => {
      if (field === "status" && observed === count) {
        f.values.status = Buffer.from("Uid:\t1001\t2002\t1001\t1001\n");
      }
    };
    assert.equal(f.run(), undefined);
    assert.equal(f.records[0]!.disposition, "incoherent");
  }
  for (const field of ["ppid", "pgid", "session"] as const) {
    const f = fixture();
    f.state.beforeRead = (operation, count) => {
      if (operation === "stat" && count === 2) {
        f.state.current = { ...selected, [field]: 9000 };
      }
    };
    assert.equal(f.run(), undefined);
    assert.equal(f.records[0]!.disposition, "incoherent");
  }
  const f = fixture();
  f.state.beforeRead = (field, count) => {
    if (field === "stat") {
      f.state.current = { ...selected, state: count % 2 === 0 ? "S" : "R" };
    }
  };
  assert(f.run());
});

test("EF70 keeps field validation failures fatal when the process subsequently disappears", () => {
  const cases: readonly [Exclude<ProcField, "stat">, Buffer][] = [
    ["status", Buffer.from("Uid:\t1\tunknown\t1\t1\n")],
    ["status", Buffer.from("Uid:\t1\t1\t1\t1\nUid:\t1\t1\t1\t1\n")],
    ["status", Buffer.from("Uid:\t1\t4294967296\t1\t1\n")],
    ["cmdline", Buffer.from([0xff, 0])],
    ["cmdline", Buffer.from("unterminated")],
    ["environ", Buffer.from([0xff, 0])],
    ["environ", Buffer.from("COREPACK_HOME=/a\0COREPACK_HOME=/b\0")],
    ["exe", Buffer.from("relative")],
    ["cwd", Buffer.from("/bad\0path")],
    ["environ", Buffer.alloc(procLimits.environ + 1)],
  ];
  for (const [field, raw] of cases) {
    const f = fixture();
    f.values[field] = raw;
    f.state.beforeRead = (operation) => {
      if (operation === field) {
        f.state.current = undefined;
      }
    };
    assert.throws(() => f.run());
    assert.equal(f.records[0]!.disposition, "refused");
    assert.equal(f.records[0]!.sample, undefined);
  }
});

test("EF70 preserves empty argv entries and literal deleted paths instead of fabricating the install witness", () => {
  for (const argumentValues of [
    ["", ...install],
    [install[0]!, "", ...install.slice(1)],
    [...install, ""],
  ]) {
    const f = fixture();
    f.values.cmdline = Buffer.from(argumentValues.join("\0") + "\0");
    f.values.exe = Buffer.from("/node26 (deleted)");
    const result = f.run();
    assert(result);
    assert.deepEqual(result.arguments, argumentValues);
    assert.equal(result.executable, "/node26 (deleted)");
    assert.notDeepEqual(result.arguments, install);
  }
});

test("EF70 propagates evidence-write errors and preserves both sampling and retention failures", () => {
  for (const code of ["ENOENT", "EACCES", "EIO"]) {
    const f = fixture();
    const error = fault(code);
    assert.throws(
      () =>
        f.run(() => {
          throw error;
        }),
      (value) => value === error,
    );
  }
  const f = fixture();
  const primary = new ProcLookupError(selected.pid, "environ", fault("EIO"));
  const retention = fault("ENOENT");
  f.state.beforeRead = (field) => {
    if (field === "environ") {
      throw primary;
    }
  };
  assert.throws(
    () =>
      f.run(() => {
        throw retention;
      }),
    (error) => {
      assert(error instanceof AggregateError);
      assert.deepEqual(error.errors, [primary, retention]);
      return true;
    },
  );
});

test("EF70 proc close failures cannot be mistaken for target disappearance and retain both errors", () => {
  const readFailure = fault("ESRCH");
  const closeFailure = fault("EBADF");
  const io: ProcFileIO = {
    open: () => 17,
    read: () => {
      throw readFailure;
    },
    close: () => {
      throw closeFailure;
    },
    link: () => Buffer.alloc(0),
  };
  let compound: unknown;
  assert.throws(
    () => readProcField(selected.pid, "environ", io),
    (error) => {
      assert(error instanceof AggregateError);
      assert(error.errors[0] instanceof ProcLookupError);
      assert.equal(error.errors[0].cause, readFailure);
      assert.equal(error.errors[1], closeFailure);
      compound = error;
      return true;
    },
  );
  const captured = fixture();
  captured.state.beforeRead = (field) => {
    if (field === "environ") {
      captured.state.current = undefined;
      throw compound;
    }
  };
  assert.throws(() => captured.run(), AggregateError);
  assert.deepEqual(captured.records[0]!.failures, [
    { kind: "proc-lookup", pid: selected.pid, field: "environ", code: "ESRCH" },
    { kind: "Error", code: "EBADF" },
  ]);
  assert.equal(captured.records[0]!.disposition, "refused");
});

test("EF70 preserves a UTF8 BOM rather than normalizing exact process field bytes", () => {
  const bom = Buffer.from([0xef, 0xbb, 0xbf]);
  const argv = fixture();
  argv.values.cmdline = Buffer.concat([bom, argv.values.cmdline]);
  const value = argv.run();
  assert(value);
  assert.notEqual(value.arguments[0], install[0]);
  assert.equal(value.arguments[0], "\ufeff" + install[0]);
  const env = fixture();
  env.values.environ = Buffer.concat([bom, env.values.environ]);
  assert.equal(env.run()!.selectedEnvironment["pnpm_config_store_dir"], undefined);
  for (const field of ["stat", "status", "exe", "cwd"] as const) {
    const f = fixture();
    if (field === "stat") {
      f.state.statOverride = Buffer.concat([bom, stat(selected)]);
    } else {
      f.values[field] = Buffer.concat([bom, f.values[field]]);
    }
    assert.throws(() => f.run());
    assert.equal(f.records[0]!.disposition, "refused");
  }
});

test("EF70 validates each successful field before a later terminal lookup can suppress a different error", () => {
  for (const [field, next] of [
    ["cmdline", "environ"],
    ["environ", "exe"],
    ["exe", "cwd"],
  ] as const) {
    const f = fixture();
    f.values[field] = Buffer.from([0xff]);
    f.state.beforeRead = (operation) => {
      if (operation === next) {
        f.state.current = undefined;
        throw new ProcLookupError(selected.pid, next, fault("EACCES"));
      }
    };
    assert.throws(() => f.run());
    assert.equal(f.counts[next], 0);
    assert.equal(f.records[0]!.disposition, "refused");
    assert.equal(f.records[0]!.lookupFailure, undefined);
  }
});

test("EF70 accepts optional environment terminal NUL and rejects duplicate selected keys without last-value-wins", () => {
  const selectedEnvironment = {
    pnpm_config_store_dir: "/empty",
    COREPACK_HOME: "/corepack-home",
    COREPACK_ENABLE_NETWORK: "0",
  };
  const entries = Object.entries(selectedEnvironment).map(([key, value]) => key + "=" + value);
  for (const ending of ["", "\0"]) {
    const f = fixture();
    f.values.environ = Buffer.from(entries.join("\0") + ending);
    assert.deepEqual(f.run()!.selectedEnvironment, selectedEnvironment);
  }
  for (const [key, value] of Object.entries(selectedEnvironment)) {
    for (const duplicate of [value, "different"]) {
      const f = fixture();
      f.values.environ = Buffer.from([...entries, key + "=" + duplicate].join("\0"));
      assert.throws(() => f.run(), /ambiguous key/u);
      assert.equal(f.records[0]!.disposition, "refused");
    }
  }
});

test("EF70 retains two coherent non-witness passes without reading its environment", () => {
  const exact: InstallerProcessSelection = {
    controllerPid: selected.ppid,
    executable: "/node26",
    cwd: "/consumer",
    arguments: install,
  };
  for (const difference of ["parent", "argv", "exe", "cwd"]) {
    const f = fixture();
    const candidate =
      difference === "parent" ? { ...exact, controllerPid: selected.ppid + 1 } : exact;
    if (difference === "argv") f.values.cmdline = Buffer.from("/node26\0not-installer\0");
    if (difference === "exe") f.values.exe = Buffer.from("/other-node");
    if (difference === "cwd") f.values.cwd = Buffer.from("/other-consumer");
    f.state.beforeRead = (field) => {
      if (field === "environ") assert.fail("Excluded process must not disclose its environment");
    };
    const result = f.run(undefined, candidate);
    assert(result);
    assert.equal(result.environmentScope, "non-witness-no-environ");
    assert.deepEqual(result.selectedEnvironment, {});
    assert.equal(f.counts.environ, 0);
    assert.equal(f.records[0]?.disposition, "sample");
    assert.equal(f.records[0]?.passes.length, 2);
    assert.equal(f.records[0]?.passes[0]?.environmentScope, "non-witness-no-environ");
    assert.equal(f.records[0]?.passes[1]?.environmentScope, "non-witness-no-environ");
  }
});

test("EF70 retains actual installer environ refusal after a coherent candidate match", () => {
  const f = fixture();
  const exact: InstallerProcessSelection = {
    controllerPid: selected.ppid,
    executable: "/node26",
    cwd: "/consumer",
    arguments: install,
  };
  f.state.beforeRead = (field) => {
    if (field === "environ") {
      throw new ProcLookupError(selected.pid, field, fault("EACCES"));
    }
  };
  assert.throws(() => f.run(undefined, exact), ProcLookupError);
  assert.equal(f.counts.environ, 1);
  assert.equal(f.records[0]?.disposition, "refused");
  assert.deepEqual(f.records[0]?.lookupFailure, { field: "environ", code: "EACCES" });
});

test("EF70 refuses a process that switches from candidate to non-witness between passes", () => {
  const f = fixture();
  const exact: InstallerProcessSelection = {
    controllerPid: selected.ppid,
    executable: "/node26",
    cwd: "/consumer",
    arguments: install,
  };
  f.state.beforeRead = (field, count) => {
    if (field === "cmdline" && count === 2) f.values.cmdline = Buffer.from("/node26\0other\0");
  };
  assert.equal(f.run(undefined, exact), undefined);
  assert.equal(f.records[0]?.disposition, "incoherent");
  assert.equal(f.records[0]?.passes.length, 2);
  assert.equal(f.counts.environ, 1);
});
