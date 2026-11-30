import assert from "node:assert/strict";
import {
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import {
  captureLocalEvidence,
  captureReport,
  retainedJournalFixture,
  sparseReportFixture,
} from "./support/ef70-managed-campaign-budget-fixtures.ts";
import { readStableLocalEvidenceFile } from "../tools/ef70-managed-campaign/stage-b/local-evidence-file.ts";

const mebibyte = 1024 * 1024;

test("EF70 snapshots only the exact retained owner hardlink without following links", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-local-evidence-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const localRoot = join(root, ".agent-teams-local");
  const token = "03ff0fcf-d214-45db-8e34-133558d5d236";
  const retiredRoot = join(localRoot, ".foundation-retired-evidence-");
  const retiredDirectory = join(retiredRoot, token);
  mkdirSync(retiredDirectory, { recursive: true });
  const retained = join(root, "published-image");
  const observed = join(retiredDirectory, "owned-temporary");
  const relativePath = `.agent-teams-local/.foundation-retired-evidence-/${token}/owned-temporary`;
  writeFileSync(retained, "same immutable inode bytes", { mode: 0o600 });
  linkSync(retained, observed);

  const before = readStableLocalEvidenceFile(observed, relativePath);
  assert.equal(before.bytes.toString(), "same immutable inode bytes");
  assert.equal(before.mode, 0o600);
  assert.equal(before.links, "2");
  assert.deepEqual(readStableLocalEvidenceFile(observed, relativePath), before);

  unlinkSync(observed);
  const unrelatedDirectory = join(localRoot, "unrelated");
  mkdirSync(unrelatedDirectory);
  const unrelated = join(unrelatedDirectory, "owned-temporary");
  linkSync(retained, unrelated);
  assert.throws(
    () => readStableLocalEvidenceFile(unrelated, ".agent-teams-local/unrelated/owned-temporary"),
    /admitted link count/u,
  );
  unlinkSync(unrelated);

  linkSync(retained, observed);
  linkSync(retained, unrelated);
  assert.throws(() => readStableLocalEvidenceFile(observed, relativePath), /admitted link count/u);
  unlinkSync(unrelated);

  unlinkSync(observed);
  symlinkSync(retained, observed);
  assert.throws(() => readStableLocalEvidenceFile(observed, relativePath), /admitted link count/u);
});

test("EF70 snapshots both retained names of a published then completed known-file journal", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-completed-evidence-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const localRoot = join(root, ".agent-teams-local");
  const temporaryToken = "03ff0fcf-d214-45db-8e34-133558d5d236";
  const completedToken = "da21b178-de3c-4e16-9fb3-c32a0ba2daed";
  const temporaryName = `.agent-teams-local/.foundation-retired-evidence-/${temporaryToken}/owned-temporary`;
  const completedName = `.agent-teams-local/scaffolding-transaction.json.completed-known-file-evidence/${completedToken}/evidence`;
  mkdirSync(join(localRoot, ".foundation-retired-evidence-", temporaryToken), { recursive: true });
  mkdirSync(
    join(localRoot, "scaffolding-transaction.json.completed-known-file-evidence", completedToken),
    { recursive: true },
  );
  const candidate = join(localRoot, "scaffolding-transaction.json.known-file.tmp");
  const canonical = join(localRoot, "scaffolding-transaction.json");
  const temporary = join(root, temporaryName);
  const completed = join(root, completedName);
  const content = "same completed journal inode bytes";
  writeFileSync(candidate, content, { mode: 0o600 });
  linkSync(candidate, canonical);
  renameSync(candidate, temporary);
  renameSync(canonical, completed);
  assert.equal(
    lstatSync(temporary, { bigint: true }).ino,
    lstatSync(completed, { bigint: true }).ino,
  );
  for (const name of [temporaryName, completedName]) {
    const snapshot = readStableLocalEvidenceFile(join(root, name), name);
    assert.equal(snapshot.bytes.toString(), content);
    assert.equal(snapshot.mode, 0o600);
    assert.equal(snapshot.links, "2");
    assert.deepEqual(readStableLocalEvidenceFile(join(root, name), name), snapshot);
  }

  const unrelated = join(localRoot, "unrelated");
  linkSync(completed, unrelated);
  for (const name of [temporaryName, completedName]) {
    assert.throws(() => readStableLocalEvidenceFile(join(root, name), name), /"nlink":"3"/u);
  }
  unlinkSync(temporary);
  assert.throws(
    () => readStableLocalEvidenceFile(unrelated, ".agent-teams-local/unrelated"),
    /"nlink":"2"/u,
  );
  unlinkSync(unrelated);
  linkSync(completed, temporary);
  unlinkSync(completed);
  symlinkSync(temporary, completed);
  assert.throws(() => readStableLocalEvidenceFile(completed, completedName), /"kind":"symlink"/u);
});

test("EF70 snapshots retained pairs at the observed 112-journal scale above 64 MiB", (t) => {
  const runner = realpathSync(mkdtempSync(join(tmpdir(), "ef70-local-budget-")));
  t.after(() => rmSync(runner, { recursive: true, force: true }));
  const root = join(runner, "fixture");
  const expected = retainedJournalFixture(root, 112);
  const captured = captureLocalEvidence(runner, root);
  assert.equal(captured.error, undefined);
  assert.equal(captured.status, 0, captured.stderr);
  const parsed: unknown = JSON.parse(captured.stdout);
  assert(Array.isArray(parsed));
  let bytes = 0;
  const observed = new Map<string, string>();
  for (const value of parsed) {
    assert(value && typeof value === "object" && !Array.isArray(value));
    const entry = value as Record<string, unknown>;
    if (entry["state"] !== "file") {
      continue;
    }
    assert.equal(entry["mode"], 0o600);
    assert.equal(entry["links"], "2");
    assert.equal(entry["bytes"], 443_761);
    assert.equal(typeof entry["path"], "string");
    assert.equal(typeof entry["sha256"], "string");
    observed.set(entry["path"] as string, entry["sha256"] as string);
    bytes += 443_761;
  }
  assert.deepEqual(observed, expected);
  assert.equal(bytes, 99_402_464);
  assert(bytes > 64 * mebibyte && bytes < 128 * mebibyte);
});

test("EF70 still refuses a retained-journal census above the finite 128 MiB budget", (t) => {
  const runner = realpathSync(mkdtempSync(join(tmpdir(), "ef70-local-over-budget-")));
  t.after(() => rmSync(runner, { recursive: true, force: true }));
  const root = join(runner, "fixture");
  retainedJournalFixture(root, 152);
  const captured = captureLocalEvidence(runner, root);
  assert.equal(captured.error, undefined);
  assert.notEqual(captured.status, 0);
  assert.match(captured.stderr, /Local owner evidence exceeds byte bound/u);
});

test("EF70 reports more than 512 MiB raw evidence without expanding capsule selection", (t) => {
  const runner = realpathSync(mkdtempSync(join(tmpdir(), "ef70-report-budget-")));
  t.after(() => rmSync(runner, { recursive: true, force: true }));
  const root = sparseReportFixture(runner, 72);
  const captured = captureReport(runner, root);
  assert.equal(captured.error, undefined);
  assert.equal(captured.status, 0, captured.stderr);
  const line = captured.stdout
    .split("\n")
    .find((value) => value.startsWith("EF70_EVIDENCE_CAPSULE "));
  assert(line);
  const metadata: unknown = JSON.parse(line.slice("EF70_EVIDENCE_CAPSULE ".length));
  assert(metadata && typeof metadata === "object" && !Array.isArray(metadata));
  const actual = metadata as Record<string, unknown>;
  assert.equal(actual["fileCount"], 73);
  assert.equal(actual["transportedFileCount"], 1);
  assert.equal(actual["capturedBytes"], 72 * 16 * mebibyte + 30);
  assert.equal(actual["selectedBytes"], 30);
  assert.equal(actual["allCapturedMetadataUnchangedDuringRead"], true);
});

test("EF70 report still refuses more than 1280 MiB raw evidence", (t) => {
  const runner = realpathSync(mkdtempSync(join(tmpdir(), "ef70-report-over-budget-")));
  t.after(() => rmSync(runner, { recursive: true, force: true }));
  const root = sparseReportFixture(runner, 81);
  const captured = captureReport(runner, root);
  assert.equal(captured.error, undefined);
  assert.notEqual(captured.status, 0);
  assert.match(captured.stderr, /Evidence census exceeds total byte bound/u);
});
