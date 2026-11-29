import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmdirSync, unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { processCensus, type ProcessIdentity, type ProcessReader } from "./processes.ts";
import { observationChildEnvironment } from "../ef70-managed-campaign/owned-root.ts";
import { executeCommand } from "../ef70-managed-campaign/campaign-io.ts";

// The fake-reader cases exercise procfs faults without inspecting or signalling a real process.
// Neither these cases nor the native census qualify a hosted adoption or recovery.
const consumerRoot = "/fixture/consumer";
const effectiveUid = 1001;

interface FakeProcess {
  readonly pid: number;
  readonly uid: number;
  readonly identities: readonly (ProcessIdentity | undefined)[];
  readonly realpath: string | Error;
  readonly readlink: string | Error;
}

function identity(pid: number, fields: Partial<ProcessIdentity> = {}): ProcessIdentity {
  return { pid, ppid: 42, state: "S", start: "1000", ...fields };
}

function fault(code: string): Error & { readonly code: string } {
  return Object.assign(new Error(`Synthetic procfs ${code}`), { code });
}

function fakeProc(entries: readonly FakeProcess[]) {
  const calls: string[] = [];
  const identitiesRead = new Map<number, number>();
  const entryFor = (pid: number): FakeProcess => {
    const entry = entries.find((value) => value.pid === pid);
    assert(entry !== undefined, "Fixture must declare every inspected process");
    return entry;
  };
  const cwd = (pid: number, operation: "realpath" | "readlink"): string => {
    calls.push(`${operation}:${pid}`);
    const reply = entryFor(pid)[operation];
    if (reply instanceof Error) {
      throw reply;
    }
    return reply;
  };
  const reader: ProcessReader = {
    effectiveUid,
    names: () => entries.map(({ pid }) => String(pid)),
    uid: (pid) => entryFor(pid).uid,
    identity: (pid) => {
      const observations = entryFor(pid).identities;
      assert(observations.length > 0);
      const count = identitiesRead.get(pid) ?? 0;
      identitiesRead.set(pid, count + 1);
      return observations[Math.min(count, observations.length - 1)];
    },
    realpathCwd: (pid) => cwd(pid, "realpath"),
    readlinkCwd: (pid) => cwd(pid, "readlink"),
  };
  return { reader, calls };
}

test("EF70 adoption census records a foreign UID without reading its inaccessible cwd", () => {
  const foreign = identity(1016);
  const fixture = fakeProc([
    {
      pid: foreign.pid,
      uid: 2002,
      identities: [foreign],
      realpath: fault("EACCES"),
      readlink: fault("EACCES"),
    },
  ]);
  const observed = processCensus([consumerRoot], [], fixture.reader);
  assert.deepEqual(observed.foreignUid, [{ pid: 1016, uid: 2002 }]);
  assert.deepEqual(observed.livePrior, []);
  assert.deepEqual(observed.ownedCwd, []);
  assert.deepEqual(observed.unknown, []);
  assert.deepEqual(observed.cwdReadFailures, []);
  assert.deepEqual(fixture.calls, []);
});

test("EF70 adoption permission-denied realpath observes a stable outside cwd through readlink", () => {
  for (const code of ["EACCES", "EPERM"]) {
    const outside = identity(1016);
    const fixture = fakeProc([
      {
        pid: outside.pid,
        uid: effectiveUid,
        identities: [outside],
        realpath: fault(code),
        readlink: "/fixture/consumer-neighbour",
      },
    ]);
    const observed = processCensus([consumerRoot], [], fixture.reader);
    assert.deepEqual(observed.livePrior, []);
    assert.deepEqual(observed.ownedCwd, []);
    assert.deepEqual(observed.unknown, []);
    assert.deepEqual(observed.foreignUid, []);
    assert.deepEqual(observed.cwdReadFailures, [
      { process: outside, observedDirectoryUid: effectiveUid, operation: "realpath", code },
    ]);
    assert.deepEqual(fixture.calls, ["realpath:1016", "readlink:1016"]);
  }
});

test("EF70 adoption readlink fallback retains an owned cwd including deleted roots and descendants", () => {
  for (const cwd of [consumerRoot, `${consumerRoot} (deleted)`, `${consumerRoot}/child`]) {
    const owned = identity(5079);
    const fixture = fakeProc([
      {
        pid: owned.pid,
        uid: effectiveUid,
        identities: [owned],
        realpath: fault("EACCES"),
        readlink: cwd,
      },
    ]);
    const observed = processCensus([consumerRoot], [], fixture.reader);
    assert.deepEqual(observed.ownedCwd, [{ process: owned, cwd }]);
    assert.deepEqual(observed.unknown, []);
    assert.deepEqual(observed.foreignUid, []);
  }
});

test("EF70 adoption unreadable same-UID unrecorded orphan remains unknown", () => {
  for (const code of ["EACCES", "EPERM"]) {
    const orphan = identity(5080, { ppid: 1, start: "3000" });
    const fixture = fakeProc([
      {
        pid: orphan.pid,
        uid: effectiveUid,
        identities: [orphan],
        realpath: fault(code),
        readlink: fault(code),
      },
    ]);
    const observed = processCensus([consumerRoot], [], fixture.reader);
    assert.deepEqual(observed.livePrior, []);
    assert.deepEqual(observed.ownedCwd, []);
    assert.deepEqual(observed.foreignUid, []);
    assert.deepEqual(observed.unknown, [
      {
        pid: 5080,
        error: { name: "AssertionError", message: "A live owned-user cwd is unobservable" },
      },
    ]);
    assert.deepEqual(observed.cwdReadFailures, [
      { process: orphan, observedDirectoryUid: effectiveUid, operation: "realpath", code },
      { process: orphan, observedDirectoryUid: effectiveUid, operation: "readlink", code },
    ]);
  }
});

test("EF70 adoption recorded live PID and start remain attributed after its UID changes", () => {
  const owned = identity(5078, { start: "26478" });
  const fixture = fakeProc([
    {
      pid: owned.pid,
      uid: 2002,
      identities: [owned],
      realpath: fault("EACCES"),
      readlink: fault("EACCES"),
    },
  ]);
  const observed = processCensus([consumerRoot], [owned], fixture.reader);
  assert.deepEqual(observed.livePrior, [{ previous: owned, current: owned }]);
  assert.deepEqual(observed.foreignUid, [{ pid: 5078, uid: 2002 }]);
  assert.deepEqual(fixture.calls, []);
});

test("EF70 adoption mixed failures retain live replacement debt and release only gone or zombie PIDs", () => {
  const exited = identity(5081);
  for (const [current, count] of [
    [undefined, 0],
    [identity(5081, { state: "Z" }), 0],
    [identity(5081, { start: "2000" }), 1],
  ] as const) {
    for (const code of ["ENOENT", "ESRCH"]) {
      const fixture = fakeProc([
        {
          pid: exited.pid,
          uid: effectiveUid,
          identities: [exited, current],
          realpath: fault("EACCES"),
          readlink: fault(code),
        },
      ]);
      const observed = processCensus([consumerRoot], [], fixture.reader);
      assert.deepEqual(observed.livePrior, []);
      assert.deepEqual(observed.ownedCwd, []);
      assert.deepEqual(unknownProcesses(observed), count === 1 ? [current] : []);
      assert.deepEqual(fixture.calls, ["realpath:5081", "readlink:5081"]);
    }
  }
});

test("EF70 adoption PID reuse releases old attribution while an unreadable replacement stays unknown", () => {
  const previous = identity(5078, { start: "1000" });
  const replacement = identity(5078, { ppid: 1, start: "4000" });
  const fixture = fakeProc([
    {
      pid: replacement.pid,
      uid: effectiveUid,
      identities: [replacement],
      realpath: fault("EACCES"),
      readlink: fault("EACCES"),
    },
  ]);
  const observed = processCensus([consumerRoot], [previous], fixture.reader);
  assert.deepEqual(observed.rechecked, [{ previous, current: replacement }]);
  assert.deepEqual(observed.livePrior, []);
  assert.deepEqual(observed.unknown, [
    {
      pid: 5078,
      error: { name: "AssertionError", message: "A live owned-user cwd is unobservable" },
    },
  ]);
});

test("EF70 adoption changed start identity cannot inherit an observed cwd", () => {
  const previous = identity(5082, { start: "1000" });
  const replacement = identity(5082, { start: "4000" });
  const fixture = fakeProc([
    {
      pid: previous.pid,
      uid: effectiveUid,
      identities: [previous, replacement],
      realpath: fault("EACCES"),
      readlink: consumerRoot,
    },
  ]);
  const observed = processCensus([consumerRoot], [], fixture.reader);
  assert.deepEqual(observed.ownedCwd, []);
  assert.deepEqual(unknownProcesses(observed), [replacement]);
});

test("EF70 adoption unexpected realpath or readlink IO failures remain unknown", () => {
  const unexpected = fault("EIO");
  const selected = identity(5083);
  for (const operation of ["realpath", "readlink"] as const) {
    const fixture = fakeProc([
      {
        pid: selected.pid,
        uid: effectiveUid,
        identities: [selected],
        realpath: operation === "realpath" ? unexpected : fault("EACCES"),
        readlink: unexpected,
      },
    ]);
    const observed = processCensus([consumerRoot], [], fixture.reader);
    assert.deepEqual(observed.unknown, [
      { pid: 5083, error: { name: "Error", message: "Synthetic procfs EIO" } },
    ]);
    assert.deepEqual(
      fixture.calls,
      operation === "realpath" ? ["realpath:5083"] : ["realpath:5083", "readlink:5083"],
    );
  }
});

test("EF70 adoption inaccessible zombie keeps prior attribution until reaped", () => {
  const zombie = identity(5084, { state: "Z" });
  for (const recorded of [false, true]) {
    const fixture = fakeProc([
      {
        pid: zombie.pid,
        uid: effectiveUid,
        identities: [zombie],
        realpath: fault("EACCES"),
        readlink: fault("EACCES"),
      },
    ]);
    const observed = processCensus([consumerRoot], recorded ? [zombie] : [], fixture.reader);
    assert.deepEqual(observed.unknown, []);
    assert.deepEqual(observed.ownedCwd, []);
    assert.deepEqual(observed.livePrior, recorded ? [{ previous: zombie, current: zombie }] : []);
  }
});

test("EF70 adoption native Linux census keeps an unused consumer free of unknown process debt", () => {
  assert.equal(process.platform, "linux", "This native adoption observer requires Linux procfs");
  const root = mkdtempSync(join(tmpdir(), "ef70-adoption-process-census-test-"));
  try {
    const observed = processCensus([root]);
    const diagnostics = JSON.stringify(observed);
    assert.deepEqual(observed.livePrior, [], diagnostics);
    assert.deepEqual(observed.ownedCwd, [], diagnostics);
    assert.deepEqual(observed.unknown, [], diagnostics);
  } finally {
    rmdirSync(root);
  }
});

function unknownProcesses(observed: ReturnType<typeof processCensus>): unknown[] {
  return observed.unknown.map((entry) => entry["process"]);
}

function deniedFixture(identities: readonly (ProcessIdentity | undefined)[] = [identity(6120)]) {
  return fakeProc([
    {
      pid: 6120,
      uid: effectiveUid,
      identities,
      realpath: fault("EACCES"),
      readlink: fault("EPERM"),
    },
  ]);
}

test("EF70 adoption hosted cwd is accepted only with stable process and UID observations", () => {
  const fixture = deniedFixture();
  let hostedCalls = 0;
  const reader: ProcessReader = {
    ...fixture.reader,
    hostedCwd: (pid) => {
      assert.equal(pid, 6120);
      hostedCalls += 1;
      return { outcome: "observed", cwd: "/outside/consumer" };
    },
  };
  const observed = processCensus([consumerRoot], [], reader);
  assert.equal(hostedCalls, 1);
  assert.deepEqual(observed.ownedCwd, []);
  assert.deepEqual(unknownProcesses(observed), []);
  assert.equal(observed.cwdReadFailures.length, 2);
  assert.equal(observed.hostedCwdReads.length, 1);
  assert.equal(observed.hostedCwdReads[0]?.accepted, true);
  assert.deepEqual(observed.hostedCwdReads[0]?.before, identity(6120));
  assert.deepEqual(observed.hostedCwdReads[0]?.after, identity(6120));
});

test("EF70 adoption hosted cwd retains occupied, deleted and descendant consumer paths", () => {
  for (const cwd of [consumerRoot, consumerRoot + " (deleted)", consumerRoot + "/child"]) {
    const fixture = deniedFixture();
    const observed = processCensus([consumerRoot], [], {
      ...fixture.reader,
      hostedCwd: () => ({ outcome: "observed", cwd }),
    });
    assert.deepEqual(observed.ownedCwd, [{ process: identity(6120), cwd }]);
    assert.deepEqual(unknownProcesses(observed), []);
  }
});

test("EF70 adoption unusable hosted observations keep a stable live process unknown", () => {
  for (const outcome of ["disabled", "refused", "observed"] as const) {
    const fixture = deniedFixture();
    const observed = processCensus([consumerRoot], [], {
      ...fixture.reader,
      hostedCwd: () => ({ outcome }),
    });
    assert.deepEqual(unknownProcesses(observed), [identity(6120)]);
    assert.deepEqual(observed.ownedCwd, []);
    assert.equal(observed.hostedCwdReads[0]?.accepted, false);
    assert.equal(observed.hostedCwdReads[0]?.result?.outcome, outcome);
  }
});

test("EF70 adoption hosted metadata is never used for ENOENT or ESRCH", () => {
  for (const absentCode of ["ENOENT", "ESRCH"]) {
    for (const phase of ["realpath", "readlink"]) {
      const fixture = fakeProc([
        {
          pid: 6120,
          uid: effectiveUid,
          identities: [identity(6120)],
          realpath: fault(phase === "realpath" ? absentCode : "EPERM"),
          readlink: fault(phase === "readlink" ? absentCode : "EACCES"),
        },
      ]);
      let hostedCalls = 0;
      const observed = processCensus([consumerRoot], [], {
        ...fixture.reader,
        hostedCwd: () => {
          hostedCalls += 1;
          return { outcome: "observed", cwd: "/outside/consumer" };
        },
      });
      assert.equal(hostedCalls, 0);
      assert.equal(observed.unknown.length, 1);
      assert.deepEqual(observed.hostedCwdReads, []);
    }
  }
});

test("EF70 adoption PID reuse before or after a hosted read cannot prove an outside cwd", () => {
  const original = identity(6120),
    reused = identity(6120, { start: "2000" });
  for (const phase of ["before", "after"] as const) {
    const fixture = deniedFixture(
      phase === "before" ? [original, reused] : [original, original, reused],
    );
    let hostedCalls = 0;
    const observed = processCensus([consumerRoot], [], {
      ...fixture.reader,
      hostedCwd: () => {
        hostedCalls += 1;
        return { outcome: "observed", cwd: "/outside/consumer" };
      },
    });
    assert.equal(hostedCalls, phase === "before" ? 0 : 1);
    assert.deepEqual(unknownProcesses(observed), [reused]);
    assert.deepEqual(observed.ownedCwd, []);
    assert.equal(observed.hostedCwdReads[0]?.accepted, false);
  }
});

test("EF70 adoption changing UID before or after a hosted read keeps live identity unresolved", () => {
  for (const phase of ["before", "after"] as const) {
    const fixture = deniedFixture();
    const uids = phase === "before" ? [effectiveUid, 2002] : [effectiveUid, effectiveUid, 2002];
    let uidReads = 0,
      hostedCalls = 0;
    const observed = processCensus([consumerRoot], [], {
      ...fixture.reader,
      uid: () => uids[Math.min(uidReads++, uids.length - 1)]!,
      hostedCwd: () => {
        hostedCalls += 1;
        return { outcome: "observed", cwd: "/outside/consumer" };
      },
    });
    assert.equal(hostedCalls, phase === "before" ? 0 : 1);
    assert.deepEqual(unknownProcesses(observed), [identity(6120)]);
    assert.equal(observed.hostedCwdReads[0]?.accepted, false);
  }
});

test("EF70 adoption a PID replacement at final binding remains unresolved after a stable hosted read", () => {
  const original = identity(6120),
    replacement = identity(6120, { start: "3000" });
  const fixture = deniedFixture([original, original, original, replacement]);
  const observed = processCensus([consumerRoot], [], {
    ...fixture.reader,
    hostedCwd: () => ({ outcome: "observed", cwd: "/outside/consumer" }),
  });
  assert.equal(observed.hostedCwdReads[0]?.accepted, true);
  assert.deepEqual(observed.ownedCwd, []);
  assert.deepEqual(unknownProcesses(observed), [replacement]);
});

test("EF70 adoption UID drift at final binding remains unresolved after a stable hosted read", () => {
  const fixture = deniedFixture();
  const uids = [effectiveUid, effectiveUid, effectiveUid, 2002];
  let reads = 0;
  const observed = processCensus([consumerRoot], [], {
    ...fixture.reader,
    uid: () => uids[Math.min(reads++, uids.length - 1)]!,
    hostedCwd: () => ({ outcome: "observed", cwd: "/outside/consumer" }),
  });
  assert.equal(observed.hostedCwdReads[0]?.accepted, true);
  assert.deepEqual(observed.ownedCwd, []);
  assert.deepEqual(unknownProcesses(observed), [identity(6120)]);
});

test("EF70 adoption a process disappearing during hosted read leaves no attributed cwd result", () => {
  const fixture = deniedFixture([identity(6120), identity(6120), undefined]);
  const observed = processCensus([consumerRoot], [], {
    ...fixture.reader,
    hostedCwd: () => ({ outcome: "observed", cwd: consumerRoot }),
  });
  assert.deepEqual(unknownProcesses(observed), []);
  assert.deepEqual(observed.ownedCwd, []);
  assert.equal(observed.hostedCwdReads[0]?.after, null);
  assert.equal(observed.hostedCwdReads[0]?.accepted, false);
});

test("EF70 adoption an observed outside cwd never releases a still-live recorded child", () => {
  const fixture = deniedFixture();
  const observed = processCensus([consumerRoot], [identity(6120)], {
    ...fixture.reader,
    hostedCwd: () => ({ outcome: "observed", cwd: "/outside/consumer" }),
  });
  assert.equal(observed.livePrior.length, 1);
  assert.deepEqual(observed.ownedCwd, []);
  assert.deepEqual(unknownProcesses(observed), []);
});

test("EF70 adoption production child environments omit hosted observer selection and credentials", () => {
  const child = observationChildEnvironment({
    EF70_HOSTED_CWD_READLINK: "1",
    EF70_GITHUB_READ_TOKEN: "observer-fixture",
    GITHUB_TOKEN: "github-fixture",
    NODE_AUTH_TOKEN: "npm-fixture",
    GITHUB_REPOSITORY: "agent-teams-ai/extension-foundation",
  });
  assert.equal(child["EF70_HOSTED_CWD_READLINK"], undefined);
  assert.equal(child["EF70_GITHUB_READ_TOKEN"], undefined);
  assert.equal(child["GITHUB_TOKEN"], undefined);
  assert.equal(child["NODE_AUTH_TOKEN"], undefined);
  assert.equal(child["GITHUB_REPOSITORY"], "agent-teams-ai/extension-foundation");
});

test("EF70 adoption direct production commands receive neither observer selection nor credentials", () => {
  const root = mkdtempSync(join(tmpdir(), "ef70-observer-env-test-"));
  const stem = join(root, "environment");
  const keys = [
    "EF70_HOSTED_CWD_READLINK",
    "EF70_GITHUB_READ_TOKEN",
    "EF_CAMPAIGN_GITHUB_TOKEN",
    "GITHUB_TOKEN",
    "GH_TOKEN",
    "NODE_AUTH_TOKEN",
  ];
  try {
    const result = executeCommand({
      label: "production-environment-probe",
      executable: process.execPath,
      args: [
        "--input-type=module",
        "--eval",
        `import assert from "node:assert/strict"; for (const key of ${JSON.stringify(keys)}) assert.equal(process.env[key], undefined); console.log("observer-free");`,
      ],
      cwd: root,
      environment: Object.fromEntries(keys.map((key) => [key, "synthetic-observer-value"])),
      accepted: [0],
      observer: false,
      stem,
      timeoutMs: 5000,
    });
    assert.equal(result.stdout.toString("utf8"), "observer-free\n");
  } finally {
    for (const suffix of [".stdout", ".stderr", ".json"]) {
      if (existsSync(stem + suffix)) {
        unlinkSync(stem + suffix);
      }
    }
    rmdirSync(root);
  }
});
