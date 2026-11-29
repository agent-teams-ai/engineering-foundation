import assert from "node:assert/strict";
import {
  chmodSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  assertCommittedSourceImageMode,
  committedSourceImagesPresent,
} from "./cold-committed-images.ts";

test("EF70 committed image mode validation is strict and bounded", () => {
  assertCommittedSourceImageMode(0o644);
  for (const value of [
    Number.NaN,
    Number.POSITIVE_INFINITY,
    -1,
    0o1000,
    0.5,
    Number.MAX_SAFE_INTEGER + 1,
    "420",
    null,
  ]) {
    assert.throws(
      () => assertCommittedSourceImageMode(value),
      /Committed source image selection is not bounded/u,
    );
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
