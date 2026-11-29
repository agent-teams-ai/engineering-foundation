import assert from "node:assert/strict";
import {
  chmodSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  rmdirSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { processObservation, type ProcessIdentity, type ProcessReader } from "./cold-processes.ts";
import { committedSourceImagesPresent } from "./stage-b/cold-committed-images.ts";
import { observationChildEnvironment } from "./owned-root.ts";
import { executeCommand } from "./campaign-io.ts";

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
  assert.deepEqual(observed.unresolvedCwd, [replacement]);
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
    assert.deepEqual(observed.observer.unresolvedHelperAttempts, [], diagnostics);
  } finally {
    rmdirSync(root);
  }
});

function deniedFixture(
  identities: readonly (ProcessIdentity | undefined)[] = [identity(6120)],
  failures: readonly [string, string] = ["EACCES", "EPERM"],
) {
  return fakeProc([
    {
      pid: 6120,
      uid: effectiveUid,
      identities,
      realpath: fault(failures[0]),
      readlink: fault(failures[1]),
    },
  ]);
}

test("EF70 hosted cwd is accepted only with stable process and UID observations", () => {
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
  const observed = processObservation(consumerRoot, [], reader);
  assert.equal(hostedCalls, 1);
  assert.deepEqual(observed.ownedCwd, []);
  assert.deepEqual(observed.unresolvedCwd, []);
  assert.equal(observed.cwdReadFailures.length, 2);
  assert.equal(observed.hostedCwdReads.length, 1);
  assert.equal(observed.hostedCwdReads[0]?.accepted, true);
  assert.deepEqual(observed.hostedCwdReads[0]?.before, identity(6120));
  assert.deepEqual(observed.hostedCwdReads[0]?.after, identity(6120));
});

test("EF70 hosted cwd retains occupied, deleted and descendant consumer paths", () => {
  for (const cwd of [consumerRoot, consumerRoot + " (deleted)", consumerRoot + "/child"]) {
    const fixture = deniedFixture();
    const observed = processObservation(consumerRoot, [], {
      ...fixture.reader,
      hostedCwd: () => ({ outcome: "observed", cwd }),
    });
    assert.deepEqual(observed.ownedCwd, [{ process: identity(6120), cwd }]);
    assert.deepEqual(observed.unresolvedCwd, []);
  }
});

test("EF70 disabled or refused hosted observations keep a stable live process unresolved", () => {
  for (const outcome of ["disabled", "refused"] as const) {
    const fixture = deniedFixture();
    const observed = processObservation(consumerRoot, [], {
      ...fixture.reader,
      hostedCwd: () => ({ outcome }),
    });
    assert.deepEqual(observed.unresolvedCwd, [identity(6120)]);
    assert.deepEqual(observed.ownedCwd, []);
    assert.equal(observed.hostedCwdReads[0]?.accepted, false);
    assert.equal(observed.hostedCwdReads[0]?.result?.outcome, outcome);
  }
});

test("EF70 hosted metadata is never used for an ordinary disappearance observation", () => {
  for (const [realpathCode, readlinkCode] of [
    ["ENOENT", "EACCES"],
    ["EPERM", "ENOENT"],
  ]) {
    const fixture = deniedFixture([identity(6120)], [realpathCode!, readlinkCode!]);
    const observed = processObservation(consumerRoot, [], {
      ...fixture.reader,
      hostedCwd: () => {
        throw new Error("No privileged observation is eligible for ENOENT");
      },
    });
    assert.deepEqual(observed.unresolvedCwd, [identity(6120)]);
    assert.deepEqual(observed.hostedCwdReads, []);
  }
});

test("EF70 mixed cwd failures retain a live replacement before final binding", () => {
  const original = identity(6120),
    replacement = identity(6120, { start: "4000" });
  const failures = [
    ["EACCES", "ENOENT"],
    ["EPERM", "ENOENT"],
    ["ENOENT", "EACCES"],
    ["ENOENT", "ENOENT"],
  ] as const;
  for (const [realpathCode, readlinkCode] of failures) {
    const fixture = deniedFixture([original, replacement], [realpathCode, readlinkCode]);
    const observed = processObservation(consumerRoot, [], {
      ...fixture.reader,
      hostedCwd: () => {
        throw new Error("Mixed disappearance failures must not select privileged observation");
      },
    });
    assert.deepEqual(observed.livePrior, []);
    assert.deepEqual(observed.ownedCwd, []);
    assert.deepEqual(observed.unresolvedCwd, [replacement]);
    assert.deepEqual(observed.hostedCwdReads, []);
  }
});

test("EF70 PID reuse before or after a hosted read cannot prove an outside cwd", () => {
  const original = identity(6120),
    reused = identity(6120, { start: "2000" });
  for (const phase of ["before", "after"] as const) {
    const fixture = deniedFixture(
      phase === "before" ? [original, reused] : [original, original, reused],
    );
    let hostedCalls = 0;
    const observed = processObservation(consumerRoot, [], {
      ...fixture.reader,
      hostedCwd: () => {
        hostedCalls += 1;
        return { outcome: "observed", cwd: "/outside/consumer" };
      },
    });
    assert.equal(hostedCalls, phase === "before" ? 0 : 1);
    assert.deepEqual(observed.unresolvedCwd, [reused]);
    assert.deepEqual(observed.ownedCwd, []);
    assert.equal(observed.hostedCwdReads[0]?.accepted, false);
  }
});

test("EF70 changing UID before or after a hosted read keeps live identity unresolved", () => {
  for (const phase of ["before", "after"] as const) {
    const fixture = deniedFixture();
    const uids = phase === "before" ? [effectiveUid, 2002] : [effectiveUid, effectiveUid, 2002];
    let uidReads = 0,
      hostedCalls = 0;
    const observed = processObservation(consumerRoot, [], {
      ...fixture.reader,
      uid: () => uids[Math.min(uidReads++, uids.length - 1)]!,
      hostedCwd: () => {
        hostedCalls += 1;
        return { outcome: "observed", cwd: "/outside/consumer" };
      },
    });
    assert.equal(hostedCalls, phase === "before" ? 0 : 1);
    assert.deepEqual(observed.unresolvedCwd, [identity(6120)]);
    assert.equal(observed.hostedCwdReads[0]?.accepted, false);
  }
});

test("EF70 a PID replacement at final binding remains unresolved after a stable hosted read", () => {
  const original = identity(6120),
    replacement = identity(6120, { start: "3000" });
  const fixture = deniedFixture([original, original, original, replacement]);
  const observed = processObservation(consumerRoot, [], {
    ...fixture.reader,
    hostedCwd: () => ({ outcome: "observed", cwd: "/outside/consumer" }),
  });
  assert.equal(observed.hostedCwdReads[0]?.accepted, true);
  assert.deepEqual(observed.ownedCwd, []);
  assert.deepEqual(observed.unresolvedCwd, [replacement]);
});

test("EF70 UID drift at final binding remains unresolved after a stable hosted read", () => {
  const fixture = deniedFixture();
  const uids = [effectiveUid, effectiveUid, effectiveUid, 2002];
  let reads = 0;
  const observed = processObservation(consumerRoot, [], {
    ...fixture.reader,
    uid: () => uids[Math.min(reads++, uids.length - 1)]!,
    hostedCwd: () => ({ outcome: "observed", cwd: "/outside/consumer" }),
  });
  assert.equal(observed.hostedCwdReads[0]?.accepted, true);
  assert.deepEqual(observed.ownedCwd, []);
  assert.deepEqual(observed.unresolvedCwd, [identity(6120)]);
});

test("EF70 a process disappearing during hosted read leaves no attributed cwd result", () => {
  const fixture = deniedFixture([identity(6120), identity(6120), undefined]);
  const observed = processObservation(consumerRoot, [], {
    ...fixture.reader,
    hostedCwd: () => ({ outcome: "observed", cwd: consumerRoot }),
  });
  assert.deepEqual(observed.unresolvedCwd, []);
  assert.deepEqual(observed.ownedCwd, []);
  assert.equal(observed.hostedCwdReads[0]?.after, null);
  assert.equal(observed.hostedCwdReads[0]?.accepted, false);
});

test("EF70 an observed outside cwd never releases a still-live recorded child", () => {
  const fixture = deniedFixture();
  const observed = processObservation(consumerRoot, [identity(6120)], {
    ...fixture.reader,
    hostedCwd: () => ({ outcome: "observed", cwd: "/outside/consumer" }),
  });
  assert.equal(observed.livePrior.length, 1);
  assert.deepEqual(observed.ownedCwd, []);
  assert.deepEqual(observed.unresolvedCwd, []);
});

test("EF70 production child environments omit hosted observer selection and credentials", () => {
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

test("EF70 direct production commands receive neither observer selection nor credentials", () => {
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

test("EF70 committed inverse waits for the controller's exact two-link restore CAS to retire", () => {
  const root = mkdtempSync(join(tmpdir(), "ef70-committed-image-cas-"));
  const directory = join(root, ".github", "workflows");
  const destination = join(directory, "docs-protocol.yml");
  const rollback = join(root, "rollback");
  const content = Buffer.from("name: Documentation Protocol\n");
  const images = [{ path: ".github/workflows/docs-protocol.yml", bytes: content, mode: 0o644 }];
  try {
    mkdirSync(directory, { recursive: true });
    writeFileSync(destination, content);
    chmodSync(destination, 0o644);
    assert.equal(committedSourceImagesPresent(root, images), true);
    linkSync(destination, rollback);
    assert.equal(committedSourceImagesPresent(root, images), false);
    unlinkSync(rollback);
    assert.equal(committedSourceImagesPresent(root, images), true);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("EF70 committed inverse does not accept excess hard links or symlink images", () => {
  const root = mkdtempSync(join(tmpdir(), "ef70-committed-image-invalid-"));
  const destination = join(root, "docs-protocol.yml");
  const first = join(root, "first-link");
  const second = join(root, "second-link");
  const symbolic = join(root, "symbolic-link");
  const content = Buffer.from("name: Documentation Protocol\n");
  const image = { path: "docs-protocol.yml", bytes: content, mode: 0o644 };
  try {
    writeFileSync(destination, content);
    chmodSync(destination, 0o644);
    linkSync(destination, first);
    linkSync(destination, second);
    assert.throws(() => committedSourceImagesPresent(root, [image]), /Unexpected hard-link count/u);
    unlinkSync(first);
    unlinkSync(second);
    symlinkSync(destination, symbolic);
    assert.throws(
      () => committedSourceImagesPresent(root, [{ ...image, path: "symbolic-link" }]),
      /not a bounded regular file/u,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("EF70 committed inverse treats missing or nonmatching source images as not ready", () => {
  const root = mkdtempSync(join(tmpdir(), "ef70-committed-image-not-ready-"));
  const destination = join(root, "docs-protocol.yml");
  const expected = Buffer.from("name: Documentation Protocol\n");
  const image = { path: "docs-protocol.yml", bytes: expected, mode: 0o644 };
  try {
    assert.equal(committedSourceImagesPresent(root, [image]), false);
    writeFileSync(destination, Buffer.from("name: Different\n"));
    chmodSync(destination, 0o644);
    assert.equal(committedSourceImagesPresent(root, [image]), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
