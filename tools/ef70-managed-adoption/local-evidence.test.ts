import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import filesystem, {
  constants,
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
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
import test, { type TestContext } from "node:test";
import { readStableLocalEvidenceFile } from "../ef70-managed-campaign/stage-b/local-evidence-file.ts";
import {
  installedFiles,
  inventory,
  localEvidenceInventory,
  regularImage,
  sha256,
} from "./files.ts";

const temporaryToken = "03ff0fcf-d214-45db-8e34-133558d5d236";
const completedToken = "da21b178-de3c-4e16-9fb3-c32a0ba2daed";
const temporaryName = `.foundation-retired-evidence-/${temporaryToken}/owned-temporary`;
const completedName = `scaffolding-transaction.json.completed-known-file-evidence/${completedToken}/evidence`;

function fixture(t: TestContext) {
  const consumer = realpathSync(mkdtempSync(join(tmpdir(), "ef70-adoption-local-")));
  t.after(() => rmSync(consumer, { recursive: true, force: true }));
  const local = join(consumer, ".agent-teams-local");
  mkdirSync(local);
  return { consumer, local };
}
function publishedPair(t: TestContext) {
  const selected = fixture(t);
  const candidate = join(selected.local, "scaffolding-transaction.json.known-file.tmp");
  const canonical = join(selected.local, "scaffolding-transaction.json");
  const temporary = join(selected.local, temporaryName);
  const completed = join(selected.local, completedName);
  for (const path of [temporary, completed]) {
    mkdirSync(dirname(path), { recursive: true });
  }
  const content = Buffer.from("actual hardlink publication and terminal rename\n");
  writeFileSync(candidate, content, { mode: 0o600 });
  linkSync(candidate, canonical);
  renameSync(candidate, temporary);
  renameSync(canonical, completed);
  const before = lstatSync(temporary, { bigint: true });
  const after = lstatSync(completed, { bigint: true });
  assert.equal(before.ino, after.ino);
  assert.equal(before.dev, after.dev);
  assert.equal(before.nlink, 2n);
  assert.equal(after.nlink, 2n);
  return { ...selected, temporary, completed, content };
}
function restoreBuiltinMocks(t: TestContext): void {
  t.mock.restoreAll();
  syncBuiltinESMExports();
}

test("H2 local route reads both retained publication names while generic reads stay single-link", (t) => {
  const selected = publishedPair(t);
  const images = localEvidenceInventory(selected.consumer);
  assert.deepEqual(
    images,
    [temporaryName, completedName].toSorted().map((path) => ({
      path,
      kind: "file",
      mode: 0o600,
      bytes: selected.content.length,
      sha256: sha256(selected.content),
    })),
  );
  assert.deepEqual(localEvidenceInventory(selected.consumer), images);
  assert.throws(() => regularImage(selected.temporary));
  assert.throws(() => inventory(selected.local, false));
  assert.throws(() => installedFiles(selected.local));
  for (const path of [selected.temporary, selected.completed]) {
    assert.equal(lstatSync(path).nlink, 2);
  }
});

test("H2 local inventory retains ordinary active evidence for the unchanged idle classifier", (t) => {
  const selected = fixture(t);
  for (const name of ["foundation-operation.lock", "scaffolding-transaction.json", "ordinary"]) {
    writeFileSync(join(selected.local, name), "retained active evidence", { mode: 0o600 });
  }
  assert.deepEqual(localEvidenceInventory(selected.consumer), inventory(selected.local, false));
  assert.deepEqual(
    localEvidenceInventory(selected.consumer).map((image) => image.path),
    ["foundation-operation.lock", "ordinary", "scaffolding-transaction.json"],
  );
});

test("H2 local route refuses a third link to either exact retained owner name", (t) => {
  const selected = publishedPair(t);
  linkSync(selected.completed, join(selected.consumer, "third-link"));
  assert.equal(lstatSync(selected.temporary).nlink, 3);
  assert.throws(() => localEvidenceInventory(selected.consumer), /"nlink":"3"/u);
});

test("H2 local route refuses two-link near misses and active journal names", (t) => {
  const selected = fixture(t),
    retained = join(selected.consumer, "retained");
  writeFileSync(retained, "ordinary source", { mode: 0o600 });
  for (const name of [
    "unrelated/owned-temporary",
    "scaffolding-transaction.json",
    temporaryName.replace(temporaryToken, temporaryToken.toUpperCase()),
    temporaryName.replace("-45db-", "-55db-"),
    temporaryName.replace("-8e34-", "-7e34-"),
    temporaryName.replace("owned-temporary", "evidence"),
    temporaryName + ".extra",
    completedName.replace("scaffolding-transaction.json", "other.json"),
    completedName.replace(completedToken, completedToken.toUpperCase()),
    completedName.replace("-4e16-", "-5e16-"),
    completedName.replace("-9fb3-", "-7fb3-"),
    completedName.replace("/evidence", "/owned-temporary"),
    completedName + ".extra",
    completedName.replace("/evidence", "/nested/evidence"),
  ]) {
    const path = join(selected.local, name);
    mkdirSync(dirname(path), { recursive: true });
    linkSync(retained, path);
    assert.throws(() => localEvidenceInventory(selected.consumer), /"nlink":"2"/u);
    unlinkSync(path);
  }
});

test("H2 local route refuses file and directory aliases", (t) => {
  const selected = publishedPair(t);
  unlinkSync(selected.completed);
  symlinkSync(selected.temporary, selected.completed);
  assert.throws(() => localEvidenceInventory(selected.consumer));
  unlinkSync(selected.completed);
  symlinkSync(dirname(selected.temporary), join(selected.local, "linked-directory"));
  assert.throws(() => localEvidenceInventory(selected.consumer));
  unlinkSync(join(selected.local, "linked-directory"));
  const alias = join(selected.consumer, "consumer-alias");
  symlinkSync(selected.consumer, alias);
  assert.throws(() => localEvidenceInventory(alias));
});

test("H2 enforces its 32 MiB cap before descriptor reads and preserves the H1 default cap", (t) => {
  const selected = fixture(t),
    path = join(selected.local, "oversized");
  writeFileSync(path, "");
  truncateSync(path, 32 * 1024 * 1024 + 1);
  const defaultOversized = join(selected.local, "oversized-default");
  writeFileSync(defaultOversized, "");
  truncateSync(defaultOversized, 64 * 1024 * 1024 + 1);
  let opened = false;
  t.mock.method(filesystem, "openSync", () => {
    opened = true;
    throw new Error("Unexpected open");
  });
  syncBuiltinESMExports();
  try {
    assert.throws(() => localEvidenceInventory(selected.consumer), /"size":"33554433"/u);
    assert.equal(opened, false);
    assert.throws(
      () => readStableLocalEvidenceFile(defaultOversized, ".agent-teams-local/oversized-default"),
      /"size":"67108865"/u,
    );
    assert.equal(opened, false);
  } finally {
    restoreBuiltinMocks(t);
  }
  writeFileSync(path, "bounded");
  assert.equal(
    readStableLocalEvidenceFile(path, ".agent-teams-local/oversized").bytes.toString(),
    "bounded",
  );
  assert.throws(() => readStableLocalEvidenceFile(path, ".agent-teams-local/oversized", 6));
  for (const maximum of [-1, 1.5, Number.NaN, 64 * 1024 * 1024 + 1]) {
    assert.throws(
      () => readStableLocalEvidenceFile(path, ".agent-teams-local/oversized", maximum),
      RangeError,
    );
  }
});

test("H2 local inventory retains the 128 MiB aggregate bound", (t) => {
  const selected = fixture(t);
  for (let index = 0; index < 4; index += 1) {
    const path = join(selected.local, String(index));
    writeFileSync(path, "");
    truncateSync(path, 32 * 1024 * 1024);
  }
  assert.equal(localEvidenceInventory(selected.consumer).length, 4);
  writeFileSync(join(selected.local, "overflow"), "x");
  assert.throws(() => localEvidenceInventory(selected.consumer), /Inventory exceeds byte bound/u);
});

test("H2 local route refuses replacement of the observed inode before open", (t) => {
  const selected = fixture(t),
    path = join(selected.local, "changing");
  writeFileSync(path, "original");
  const originalOpen = filesystem.openSync;
  let replaced = false;
  t.mock.method(filesystem, "openSync", (...args: Parameters<typeof originalOpen>) => {
    if (args[0] === path && !replaced) {
      replaced = true;
      renameSync(path, path + ".old");
      writeFileSync(path, "original");
    }
    return originalOpen(...args);
  });
  syncBuiltinESMExports();
  try {
    assert.throws(
      () => localEvidenceInventory(selected.consumer),
      /Local owner evidence changed before its read/u,
    );
    assert.equal(replaced, true);
  } finally {
    restoreBuiltinMocks(t);
  }
});

test("H2 local route refuses an inode changed during descriptor reading", (t) => {
  const selected = publishedPair(t),
    originalRead = filesystem.readSync;
  let changed = false;
  t.mock.method(filesystem, "readSync", (...args: Parameters<typeof originalRead>) => {
    const count = originalRead(...args);
    if (!changed) {
      changed = true;
      writeFileSync(selected.temporary, "changed after read");
    }
    return count;
  });
  syncBuiltinESMExports();
  try {
    assert.throws(
      () => localEvidenceInventory(selected.consumer),
      /Local owner evidence changed during its read/u,
    );
    assert.equal(changed, true);
  } finally {
    restoreBuiltinMocks(t);
  }
});

test("H2 local route refuses a parent alias introduced during descriptor reading", (t) => {
  const selected = fixture(t),
    originalRead = filesystem.readSync;
  writeFileSync(join(selected.local, "changing"), "retained evidence");
  let changed = false;
  t.mock.method(filesystem, "readSync", (...args: Parameters<typeof originalRead>) => {
    const count = originalRead(...args);
    if (!changed) {
      changed = true;
      const moved = join(selected.consumer, "local-evidence-moved");
      renameSync(selected.local, moved);
      symlinkSync(moved, selected.local);
    }
    return count;
  });
  syncBuiltinESMExports();
  try {
    assert.throws(
      () => localEvidenceInventory(selected.consumer),
      /Local evidence traverses an alias/u,
    );
    assert.equal(changed, true);
  } finally {
    restoreBuiltinMocks(t);
  }
});

test("H2 local reads are nonblocking and reject a real regular-to-FIFO substitution", (t) => {
  const selected = fixture(t),
    path = join(selected.local, "changing");
  writeFileSync(path, "original");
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
      () => localEvidenceInventory(selected.consumer),
      /Local owner evidence changed before its read/u,
    );
    assert.equal(replaced, true);
  } finally {
    restoreBuiltinMocks(t);
  }
});
