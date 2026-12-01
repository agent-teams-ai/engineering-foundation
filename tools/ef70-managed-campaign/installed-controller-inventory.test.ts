import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import {
  chmodSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { installedFiles } from "./installed-controller-inventory.ts";

const digest = (text: string) => createHash("sha256").update(text).digest("hex");

function fixture(run: (root: string) => void): void {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-controller-inventory-")));
  try {
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("controller inventory binds every installed regular file's bytes and mode", () => {
  fixture((root) => {
    mkdirSync(join(root, "dist"));
    writeFileSync(join(root, "package.json"), "{}\n");
    writeFileSync(join(root, "dist", "cli.js"), "console.log('controller');\n");
    chmodSync(join(root, "package.json"), 0o644);
    chmodSync(join(root, "dist", "cli.js"), 0o755);
    assert.deepEqual(installedFiles(root), [
      {
        path: "dist/cli.js",
        mode: 0o755,
        sha256: digest("console.log('controller');\n"),
        bytes: 27,
      },
      { path: "package.json", mode: 0o644, sha256: digest("{}\n"), bytes: 3 },
    ]);
    writeFileSync(join(root, "dist", "cli.js"), "console.log('tampered');\n");
    assert.notEqual(installedFiles(root)[0]?.sha256, digest("console.log('controller');\n"));
  });
});

test("controller inventory refuses a symlinked package, file, or directory", () => {
  fixture((root) => {
    mkdirSync(join(root, "actual"));
    writeFileSync(join(root, "actual", "package.json"), "{}\n");
    symlinkSync(join(root, "actual"), join(root, "linked"), "dir");
    assert.throws(() => installedFiles(join(root, "linked")));
    assert.throws(() => installedFiles(root), /Unexpected installed package link/u);
  });
  fixture((root) => {
    writeFileSync(join(root, "actual"), "value");
    symlinkSync(join(root, "actual"), join(root, "linked"));
    assert.throws(() => installedFiles(root), /Unexpected installed package link/u);
  });
});

test("controller inventory refuses shared hardlink custody", () => {
  fixture((root) => {
    writeFileSync(join(root, "first"), "value");
    linkSync(join(root, "first"), join(root, "second"));
    assert.throws(() => installedFiles(root));
  });
});
