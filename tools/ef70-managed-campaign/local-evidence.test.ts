import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import filesystem, {
  constants,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  truncateSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { digest, fileDigest } from "./campaign-io.ts";
import { readStableLocalEvidenceFile } from "./stage-b/local-evidence-file.ts";
import {
  captureActivationLocalEvidence,
  captureRefusalLocalEvidence,
} from "./stage-b/local-evidence-tree.ts";

// Disposable observer-only fixtures, selected explicitly by the H1 source preflight.
// They execute no public managed operation and establish no hosted qualification.
function retainedJournalPair(root: string, size: number, second = false) {
  const temporaryToken = second
    ? "03ff0fcf-d214-45db-8e34-133558d5d237"
    : "03ff0fcf-d214-45db-8e34-133558d5d236";
  const completedToken = second
    ? "da21b178-de3c-4e16-9fb3-c32a0ba2daee"
    : "da21b178-de3c-4e16-9fb3-c32a0ba2daed";
  const names = [
    `.agent-teams-local/.foundation-retired-evidence-/${temporaryToken}/owned-temporary`,
    `.agent-teams-local/scaffolding-transaction.json.completed-known-file-evidence/${completedToken}/evidence`,
  ] as const;
  for (const name of names) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
  }
  const candidate = join(root, ".agent-teams-local/scaffolding-transaction.json.known-file.tmp");
  const canonical = join(root, ".agent-teams-local/scaffolding-transaction.json");
  writeFileSync(candidate, "", { flag: "wx", mode: 0o600 });
  truncateSync(candidate, size);
  linkSync(candidate, canonical);
  renameSync(candidate, join(root, names[0]));
  renameSync(canonical, join(root, names[1]));
  return names;
}

test("EF70 refusal capture retains both raw names at 128 MiB and rejects the next byte", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-refusal-capture-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const consumer = join(root, "consumer");
  const names = retainedJournalPair(consumer, 64 * 1024 * 1024);
  const retained: string[] = [];
  const entries = captureRefusalLocalEvidence(consumer, (name, content) => {
    const output = join(root, "captured", name);
    mkdirSync(dirname(output), { recursive: true });
    writeFileSync(output, content, { flag: "wx", mode: 0o600 });
    retained.push(name);
  });
  assert.deepEqual(retained.toSorted(), [...names].toSorted());
  const files = entries.filter((entry) => entry["state"] === "file");
  assert.equal(files.length, 2);
  assert.equal(
    files.reduce((sum, entry) => sum + Number(entry["bytes"]), 0),
    128 * 1024 * 1024,
  );
  for (const name of names) {
    const rawPath = join(root, "captured", name);
    const rawDigest = fileDigest(rawPath);
    assert.equal(lstatSync(rawPath).size, 64 * 1024 * 1024);
    assert.equal(rawDigest, fileDigest(join(consumer, name)));
    assert.deepEqual(
      files.find((entry) => entry["path"] === name),
      {
        path: name,
        state: "file",
        mode: 0o600,
        links: "2",
        bytes: 64 * 1024 * 1024,
        sha256: rawDigest,
      },
    );
  }
  const name = ".agent-teams-local/z-overflow";
  const path = join(consumer, name);
  writeFileSync(path, "x");
  const beforeOverflow: string[] = [];
  assert.throws(
    () =>
      captureRefusalLocalEvidence(consumer, (capturedName) => beforeOverflow.push(capturedName)),
    {
      message: `Local owner evidence exceeds byte bound: ${JSON.stringify({ path, name, capturedBytes: 128 * 1024 * 1024, selectedBytes: 1, maximumBytes: 128 * 1024 * 1024 })}`,
    },
  );
  assert.deepEqual(beforeOverflow.toSorted(), [...names].toSorted());
});

test("EF70 activation local capture preserves its entry and raw-path shapes through 64 MiB", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-activation-capture-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const names = retainedJournalPair(root, 32 * 1024 * 1024);
  const retained = new Map<string, { bytes: number; sha256: string }>();
  const entries = captureActivationLocalEvidence(root, (name, content) => {
    retained.set(name, { bytes: content.length, sha256: digest(content) });
  });
  assert.deepEqual(
    [...retained.keys()].toSorted(),
    names.map((name) => "root" + name.slice(".agent-teams-local".length)).toSorted(),
  );
  assert.equal(
    [...retained.values()].reduce((sum, entry) => sum + entry.bytes, 0),
    64 * 1024 * 1024,
  );
  for (const name of names) {
    const observed = lstatSync(join(root, name));
    assert.equal(observed.nlink, 2);
    const recordedName = "root" + name.slice(".agent-teams-local".length);
    assert.deepEqual(
      entries.find((entry) => entry["path"] === recordedName),
      {
        path: recordedName,
        kind: "file",
        mode: 0o600,
        dev: observed.dev,
        ino: observed.ino,
        bytes: 32 * 1024 * 1024,
        sha256: retained.get(recordedName)!.sha256,
      },
    );
  }
  writeFileSync(join(root, ".agent-teams-local/z-overflow"), "x");
  assert.throws(
    () => captureActivationLocalEvidence(root, () => {}),
    /"capturedBytes":67108864,"selectedBytes":1,"maximumBytes":67108864/u,
  );
  truncateSync(join(root, names[0]!), 32 * 1024 * 1024 + 1);
  assert.throws(
    () => captureActivationLocalEvidence(root, () => {}),
    /"size":"33554433"/u,
    "The local route must keep activation's original per-file bound before reading",
  );
});

test("EF70 local tree routes reject active or unrelated hardlinks and preserve alias observations", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-local-routes-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const names = retainedJournalPair(root, 8);
  const retired = join(root, names[0]);
  const completed = join(root, names[1]);
  const canonical = join(root, ".agent-teams-local/scaffolding-transaction.json");
  const unrelated = join(root, ".agent-teams-local/unrelated");
  for (const capture of [captureRefusalLocalEvidence, captureActivationLocalEvidence]) {
    renameSync(completed, canonical);
    assert.throws(
      () => capture(root, () => {}),
      /"name":"\.agent-teams-local\/scaffolding-transaction\.json".*"nlink":"2"/u,
    );
    renameSync(canonical, completed);
    linkSync(retired, unrelated);
    assert.throws(() => capture(root, () => {}), /"nlink":"3"/u);
    unlinkSync(completed);
    assert.throws(
      () => capture(root, () => {}),
      /"name":"\.agent-teams-local\/unrelated".*"nlink":"2"/u,
    );
    unlinkSync(unrelated);
    linkSync(retired, completed);
  }
  const alias = join(root, ".agent-teams-local/alias");
  symlinkSync(root, alias);
  assert.throws(() => captureRefusalLocalEvidence(root, () => {}), /contains a symlink/u);
  const aliases = captureActivationLocalEvidence(root, () => {}).filter(
    (entry) => entry["kind"] === "symlink",
  );
  const stat = lstatSync(alias);
  assert.deepEqual(aliases, [
    {
      path: "root/alias",
      kind: "symlink",
      mode: stat.mode & 0o777,
      dev: stat.dev,
      ino: stat.ino,
      target: root,
    },
  ]);
});

test("EF70 activation file metadata comes from the same stable descriptor as its raw bytes", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-activation-identity-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, ".agent-teams-local"));
  const path = join(root, ".agent-teams-local/changing");
  writeFileSync(path, "old-image", { mode: 0o600 });
  const old = lstatSync(path);
  const originalStat = filesystem.lstatSync;
  let replaced = false;
  t.mock.method(filesystem, "lstatSync", (...args: Parameters<typeof originalStat>) => {
    const observed = originalStat(...args);
    if (args[0] === path && !replaced) {
      replaced = true;
      renameSync(path, join(root, "retained-old-image"));
      writeFileSync(path, "new-image", { mode: 0o640 });
    }
    return observed;
  });
  syncBuiltinESMExports();
  const raw = new Map<string, Buffer>();
  try {
    const entries = captureActivationLocalEvidence(root, (name, content) => raw.set(name, content));
    const current = originalStat(path);
    assert.equal(replaced, true);
    assert.notEqual(current.ino, old.ino);
    assert.equal(raw.get("root/changing")?.toString(), "new-image");
    assert.deepEqual(
      entries.find((entry) => entry["path"] === "root/changing"),
      {
        path: "root/changing",
        kind: "file",
        mode: 0o640,
        dev: current.dev,
        ino: current.ino,
        bytes: Buffer.byteLength("new-image"),
        sha256: digest("new-image"),
      },
    );
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

test("EF70 local tree routes refuse a parent replaced by an outside alias before reading", (t) => {
  for (const capture of [captureRefusalLocalEvidence, captureActivationLocalEvidence]) {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-local-before-alias-")));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const consumer = join(root, "consumer");
    const parent = join(consumer, ".agent-teams-local/owner");
    const path = join(parent, "evidence");
    const outside = join(root, "outside");
    mkdirSync(parent, { recursive: true });
    mkdirSync(outside);
    writeFileSync(path, "owned");
    writeFileSync(join(outside, "evidence"), "outside");
    const originalStat = filesystem.lstatSync;
    let replaced = false;
    t.mock.method(filesystem, "lstatSync", (...args: Parameters<typeof originalStat>) => {
      if (args[0] === path && !replaced) {
        replaced = true;
        renameSync(parent, join(root, "retained-owned-parent"));
        symlinkSync(outside, parent, "dir");
      }
      return originalStat(...args);
    });
    syncBuiltinESMExports();
    const retained: string[] = [];
    try {
      assert.throws(() => capture(consumer, (name) => retained.push(name)), /traverses an alias/u);
      assert.equal(replaced, true);
      assert.equal(realpathSync(path), join(outside, "evidence"));
      assert.deepEqual(retained, []);
      assert.equal(readFileSync(join(outside, "evidence"), "utf8"), "outside");
    } finally {
      t.mock.restoreAll();
      syncBuiltinESMExports();
    }
  }
});

test("EF70 local tree routes refuse a same-inode parent alias introduced during descriptor reading", (t) => {
  for (const capture of [captureRefusalLocalEvidence, captureActivationLocalEvidence]) {
    const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-local-after-alias-")));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const consumer = join(root, "consumer");
    const parent = join(consumer, ".agent-teams-local/owner");
    const path = join(parent, "evidence");
    const retainedParent = join(root, "retained-owned-parent");
    mkdirSync(parent, { recursive: true });
    writeFileSync(path, "same owned bytes");
    const before = lstatSync(path, { bigint: true });
    const originalRead = filesystem.readSync;
    let replaced = false;
    t.mock.method(filesystem, "readSync", (...args: Parameters<typeof originalRead>) => {
      const count = originalRead(...args);
      if (!replaced) {
        replaced = true;
        renameSync(parent, retainedParent);
        symlinkSync(retainedParent, parent, "dir");
      }
      return count;
    });
    syncBuiltinESMExports();
    const retained: string[] = [];
    try {
      assert.throws(() => capture(consumer, (name) => retained.push(name)), /traverses an alias/u);
      assert.equal(replaced, true);
      assert.equal(lstatSync(path, { bigint: true }).ino, before.ino);
      assert.equal(realpathSync(path), join(retainedParent, "evidence"));
      assert.deepEqual(retained, []);
      assert.equal(readFileSync(join(retainedParent, "evidence"), "utf8"), "same owned bytes");
    } finally {
      t.mock.restoreAll();
      syncBuiltinESMExports();
    }
  }
});

test("EF70 descriptor identities reject lossy numerical conversion at the safe-integer boundary", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-identity-bounds-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "evidence");
  writeFileSync(path, "same bytes");
  let selectedDev = 0n;
  let selectedIno = 0n;
  const originalStat = filesystem.lstatSync;
  const originalDescriptorStat = filesystem.fstatSync;
  t.mock.method(filesystem, "lstatSync", (...args: Parameters<typeof originalStat>) => {
    const observed = originalStat(...args);
    assert(observed !== undefined);
    Object.defineProperties(observed, { dev: { value: selectedDev }, ino: { value: selectedIno } });
    return observed;
  });
  t.mock.method(filesystem, "fstatSync", (...args: Parameters<typeof originalDescriptorStat>) => {
    const observed = originalDescriptorStat(...args);
    Object.defineProperties(observed, { dev: { value: selectedDev }, ino: { value: selectedIno } });
    return observed;
  });
  syncBuiltinESMExports();
  try {
    for (const value of [0n, 9_007_199_254_740_991n]) {
      selectedDev = value;
      selectedIno = value;
      const observed = readStableLocalEvidenceFile(path, ".agent-teams-local/evidence");
      assert.equal(BigInt(observed.dev), value);
      assert.equal(BigInt(observed.ino), value);
      assert.equal(observed.bytes.toString(), "same bytes");
    }
    for (const [dev, ino] of [
      [-1n, 0n],
      [9_007_199_254_740_992n, 0n],
      [0n, -1n],
      [0n, 9_007_199_254_740_993n],
    ] as const) {
      selectedDev = dev;
      selectedIno = ino;
      assert.throws(() => readStableLocalEvidenceFile(path, ".agent-teams-local/evidence"), {
        message: `Local owner evidence identity exceeds safe numerical range: ${JSON.stringify({ path, dev: dev.toString(), ino: ino.toString() })}`,
      });
    }
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

test("EF70 local tree extraction retains the original entry and depth bounds", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-local-tree-bounds-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const directory = join(root, ".agent-teams-local");
  mkdirSync(directory);
  for (let index = 0; index < 2047; index += 1) {
    writeFileSync(join(directory, String(index)), "");
  }
  for (const capture of [captureRefusalLocalEvidence, captureActivationLocalEvidence]) {
    assert.equal(capture(root, () => {}).length, 2048);
  }
  writeFileSync(join(directory, "overflow"), "");
  for (const capture of [captureRefusalLocalEvidence, captureActivationLocalEvidence]) {
    assert.throws(() => capture(root, () => {}), /capture bounds/u);
  }
  rmSync(directory, { recursive: true });
  let deepest = directory;
  for (let depth = 0; depth < 16; depth += 1) {
    deepest = join(deepest, "level");
  }
  mkdirSync(deepest, { recursive: true });
  for (const capture of [captureRefusalLocalEvidence, captureActivationLocalEvidence]) {
    assert.equal(capture(root, () => {}).length, 17);
  }
  writeFileSync(join(deepest, "overflow"), "");
  for (const capture of [captureRefusalLocalEvidence, captureActivationLocalEvidence]) {
    assert.throws(() => capture(root, () => {}), /capture bounds/u);
  }
});

test("EF70 reused local reader cannot raise its file bound and refuses regular-to-FIFO replacement", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-nonblocking-evidence-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "changing");
  writeFileSync(path, "original");
  for (const maximum of [-1, 1.5, Number.NaN, 64 * 1024 * 1024 + 1]) {
    assert.throws(
      () => readStableLocalEvidenceFile(path, ".agent-teams-local/changing", maximum),
      /byte limit/u,
    );
  }
  const originalOpen = filesystem.openSync;
  let replaced = false;
  t.mock.method(filesystem, "openSync", (...args: Parameters<typeof originalOpen>) => {
    if (args[0] === path && !replaced) {
      assert.equal(typeof args[1], "number");
      assert.equal(Number(args[1]) & constants.O_NONBLOCK, constants.O_NONBLOCK);
      assert.equal(Number(args[1]) & constants.O_NOFOLLOW, constants.O_NOFOLLOW);
      replaced = true;
      renameSync(path, path + ".old");
      execFileSync("/usr/bin/mkfifo", [path]);
      assert(lstatSync(path).isFIFO());
    }
    return originalOpen(...args);
  });
  syncBuiltinESMExports();
  try {
    assert.throws(
      () => readStableLocalEvidenceFile(path, ".agent-teams-local/changing"),
      /changed before its read/u,
    );
    assert.equal(replaced, true);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

test("EF70 actual report counts every raw file through 1280 MiB and refuses the next byte", (t) => {
  const runner = realpathSync(mkdtempSync(join(tmpdir(), "ef70-report-budget-")));
  t.after(() => rmSync(runner, { recursive: true, force: true }));
  const root = join(runner, "ef70-evidence-1-1");
  mkdirSync(root);
  // Sparse independent files exercise the real census without allocating a GiB fixture.
  for (let index = 0; index < 40; index += 1) {
    const path = join(root, `raw-${String(index).padStart(2, "0")}.bin`);
    writeFileSync(path, "");
    truncateSync(path, 32 * 1024 * 1024);
  }
  const report = new URL("./report.ts", import.meta.url);
  const run = () =>
    spawnSync(process.execPath, [fileURLToPath(report), root], {
      env: {
        ...process.env,
        RUNNER_TEMP: runner,
        GITHUB_RUN_ID: "1",
        GITHUB_RUN_ATTEMPT: "1",
        GITHUB_REPOSITORY: "fixture/observer-budget",
      },
      encoding: "utf8",
      maxBuffer: 2 * 1024 * 1024,
      timeout: 30_000,
    });
  const exact = run();
  assert.equal(exact.error, undefined);
  assert.equal(exact.signal, null);
  assert.equal(exact.status, 0, exact.stderr);
  const metadata: unknown = JSON.parse(
    readFileSync(join(root, "evidence-capsule-manifest.json"), "utf8"),
  );
  assert(metadata !== null && typeof metadata === "object");
  assert.equal(Reflect.get(metadata, "capturedBytes"), 1280 * 1024 * 1024);
  assert.equal(Reflect.get(metadata, "fileCount"), 40);
  assert.equal(Reflect.get(metadata, "transportedFileCount"), 0);
  assert.equal(Reflect.get(metadata, "selectedBytes"), 0);
  assert.equal(Reflect.get(metadata, "allCapturedMetadataUnchangedDuringRead"), true);
  unlinkSync(join(root, "evidence-capsule-manifest.json"));
  writeFileSync(join(root, "z-overflow.bin"), "x");
  const overflow = run();
  assert.equal(overflow.error, undefined);
  assert.equal(overflow.signal, null);
  assert.notEqual(overflow.status, 0);
  assert.match(overflow.stderr, /Evidence census exceeds total byte bound/u);
  assert.doesNotMatch(overflow.stdout, /EF70_EVIDENCE_CAPSULE/u);
});
