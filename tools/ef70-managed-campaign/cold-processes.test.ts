import assert from "node:assert/strict";
import { mkdtempSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { processObservation, type ProcessIdentity, type ProcessReader } from "./cold-processes.ts";

// The fake-reader cases exercise procfs faults without inspecting or signalling a real process.
// Neither these cases nor the native census qualify a hosted campaign or managed operation.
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
  return { pid, ppid: 42, pgid: 42, session: 42, state: "S", start: "1000", ...fields };
}

function fault(code: string): Error & { readonly code: string } {
  return Object.assign(new Error(`Synthetic procfs ${code}`), { code });
}

function fakeProc(entries: readonly FakeProcess[]) {
  const calls: string[] = [];
  const identitiesRead = new Map<number, number>();
  const entryFor = (pid: number): FakeProcess => {
    const entry = entries.find((value) => value.pid === pid);
    assert.notEqual(entry, undefined, "Fixture must declare every inspected process");
    assert(entry !== undefined);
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

test("EF70 process census records a foreign UID without reading its inaccessible cwd", () => {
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
  const observed = processObservation(consumerRoot, [], fixture.reader);
  assert.deepEqual(observed.foreignUid, [{ pid: 1016, uid: 2002 }]);
  assert.deepEqual(observed.livePrior, []);
  assert.deepEqual(observed.ownedCwd, []);
  assert.deepEqual(observed.unresolvedCwd, []);
  assert.deepEqual(observed.cwdReadFailures, []);
  assert.deepEqual(fixture.calls, []);
});

test("EF70 permission-denied realpath observes a stable outside cwd through readlink", () => {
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
    const observed = processObservation(consumerRoot, [], fixture.reader);
    assert.deepEqual(observed.livePrior, []);
    assert.deepEqual(observed.ownedCwd, []);
    assert.deepEqual(observed.unresolvedCwd, []);
    assert.deepEqual(observed.foreignUid, []);
    assert.deepEqual(observed.cwdReadFailures, [
      { process: outside, observedDirectoryUid: effectiveUid, operation: "realpath", code },
    ]);
    assert.deepEqual(fixture.calls, ["realpath:1016", "readlink:1016"]);
  }
});

test("EF70 readlink fallback retains an owned cwd including deleted roots and descendants", () => {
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
    const observed = processObservation(consumerRoot, [], fixture.reader);
    assert.deepEqual(observed.ownedCwd, [{ process: owned, cwd }]);
    assert.deepEqual(observed.unresolvedCwd, []);
    assert.deepEqual(observed.foreignUid, []);
  }
});

test("EF70 unreadable same-UID orphan remains unresolved outside recorded process groups", () => {
  for (const code of ["EACCES", "EPERM"]) {
    const orphan = identity(5080, { ppid: 1, pgid: 5080, session: 5080, start: "3000" });
    const fixture = fakeProc([
      {
        pid: orphan.pid,
        uid: effectiveUid,
        identities: [orphan],
        realpath: fault(code),
        readlink: fault(code),
      },
    ]);
    const observed = processObservation(consumerRoot, [], fixture.reader);
    assert.deepEqual(observed.livePrior, []);
    assert.deepEqual(observed.ownedCwd, []);
    assert.deepEqual(observed.foreignUid, []);
    assert.deepEqual(observed.unresolvedCwd, [orphan]);
    assert.deepEqual(observed.cwdReadFailures, [
      { process: orphan, observedDirectoryUid: effectiveUid, operation: "realpath", code },
      { process: orphan, observedDirectoryUid: effectiveUid, operation: "readlink", code },
    ]);
  }
});

test("EF70 a recorded live PID and start remain attributed after its UID changes", () => {
  const owned = identity(5078, { pgid: 5078, session: 5078, start: "26478" });
  const fixture = fakeProc([
    {
      pid: owned.pid,
      uid: 2002,
      identities: [owned],
      realpath: fault("EACCES"),
      readlink: fault("EACCES"),
    },
  ]);
  const observed = processObservation(consumerRoot, [owned], fixture.reader);
  assert.deepEqual(observed.livePrior, [{ previous: owned, current: owned }]);
  assert.deepEqual(observed.foreignUid, [{ pid: 5078, uid: 2002 }]);
  assert.deepEqual(fixture.calls, []);
});

test("EF70 a process disappearing during denied cwd observation leaves no live identity", () => {
  const exited = identity(5081);
  const fixture = fakeProc([
    {
      pid: exited.pid,
      uid: effectiveUid,
      identities: [exited, undefined],
      realpath: fault("EACCES"),
      readlink: fault("ENOENT"),
    },
  ]);
  const observed = processObservation(consumerRoot, [], fixture.reader);
  assert.deepEqual(observed.livePrior, []);
  assert.deepEqual(observed.ownedCwd, []);
  assert.deepEqual(observed.unresolvedCwd, []);
  assert.deepEqual(fixture.calls, ["realpath:5081", "readlink:5081"]);
});

test("EF70 PID reuse releases the old attribution while an unreadable replacement stays unresolved", () => {
  const previous = identity(5078, { start: "1000" });
  const replacement = identity(5078, { ppid: 1, pgid: 5078, session: 5078, start: "4000" });
  const fixture = fakeProc([
    {
      pid: replacement.pid,
      uid: effectiveUid,
      identities: [replacement],
      realpath: fault("EACCES"),
      readlink: fault("EACCES"),
    },
  ]);
  const observed = processObservation(consumerRoot, [previous], fixture.reader);
  assert.deepEqual(observed.rechecked, [{ previous, current: replacement }]);
  assert.deepEqual(observed.livePrior, []);
  assert.deepEqual(observed.unresolvedCwd, [replacement]);
});

test("EF70 a changed start identity cannot inherit an observed cwd", () => {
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
  const observed = processObservation(consumerRoot, [], fixture.reader);
  assert.deepEqual(observed.ownedCwd, []);
  assert.deepEqual(observed.unresolvedCwd, []);
});

test("EF70 unexpected realpath or readlink IO failures remain errors", () => {
  const unexpected = fault("EIO");
  const process = identity(5083);
  for (const operation of ["realpath", "readlink"] as const) {
    const fixture = fakeProc([
      {
        pid: process.pid,
        uid: effectiveUid,
        identities: [process],
        realpath: operation === "realpath" ? unexpected : fault("EACCES"),
        readlink: unexpected,
      },
    ]);
    assert.throws(() => processObservation(consumerRoot, [], fixture.reader), unexpected);
    assert.deepEqual(
      fixture.calls,
      operation === "realpath" ? ["realpath:5083"] : ["realpath:5083", "readlink:5083"],
    );
  }
});

test("EF70 an inaccessible zombie keeps prior attribution until reaped", () => {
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
    const observed = processObservation(consumerRoot, recorded ? [zombie] : [], fixture.reader);
    assert.deepEqual(observed.unresolvedCwd, []);
    assert.deepEqual(observed.ownedCwd, []);
    assert.deepEqual(observed.livePrior, recorded ? [{ previous: zombie, current: zombie }] : []);
  }
});

test("EF70 native Linux census keeps an unused consumer free of unresolved process debt", () => {
  assert.equal(process.platform, "linux", "This native H1 observer requires Linux procfs");
  const root = mkdtempSync(join(tmpdir(), "ef70-process-census-test-"));
  try {
    const observed = processObservation(root, []);
    const diagnostics = JSON.stringify(observed);
    assert.deepEqual(observed.livePrior, [], diagnostics);
    assert.deepEqual(observed.ownedCwd, [], diagnostics);
    assert.deepEqual(observed.unresolvedCwd, [], diagnostics);
  } finally {
    rmdirSync(root);
  }
});
