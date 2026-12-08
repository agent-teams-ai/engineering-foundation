import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readdir, realpath } from "node:fs/promises";
import { basename, join, relative } from "node:path";
import { readStableRegularFile, sameFileState } from "./pack-stage-stable-file.ts";

export interface PayloadFile {
  readonly path: string;
  readonly size: number;
  readonly sha256: string;
  readonly executable: boolean;
}

export interface EffectFixtureDependencyRoot {
  readonly identity: string;
  readonly root: string;
  readonly manifest: Readonly<Record<string, unknown>>;
  readonly integrity: string;
  readonly files: readonly PayloadFile[];
}

/** Read the observed regular input using the existing bounded, same-handle custody. */
export async function readEffectFixtureRegularFile(path: string, maximumBytes?: number) {
  const metadata = await lstat(path);
  assert.ok(metadata.isFile(), "Effect fixture input must be a regular file");
  const { bytes } = await readStableRegularFile(
    path,
    { bytes: 0 },
    "Effect fixture input",
    { physical: await realpath(path), pathname: metadata, metadata },
    maximumBytes,
  );
  return bytes;
}

// Only the browser consumer's pnpm profile admits installer-created self-bin links.
// The upstream archive inventory and every other nested dependency remain strict.
async function verifySelfBins(root: string, expected: EffectFixtureDependencyRoot): Promise<void> {
  const nested = join(root, "node_modules");
  const bins = join(nested, ".bin");
  const message = "Effect fixture has an unadmitted nested dependency tree: " + expected.identity;
  assert.ok((await lstat(nested)).isDirectory(), message);
  assert.deepEqual(await readdir(nested), [".bin"], message);
  assert.ok((await lstat(bins)).isDirectory(), message);
  const value = expected.manifest["bin"] ?? {};
  assert.ok(value !== null && typeof value === "object" && !Array.isArray(value), message);
  const declared = value as Record<string, unknown>;
  assert.deepEqual((await readdir(bins)).toSorted(), Object.keys(declared).toSorted(), message);
  for (const [name, target] of Object.entries(declared)) {
    assert.ok(typeof target === "string", message);
    assert.ok(name === basename(name) && name !== "." && name !== "..", message);
    const member = target.replace(/^\.\//u, "");
    assert.ok(
      expected.files.some((file) => file.path === member && file.executable),
      message,
    );
    const link = join(bins, name);
    assert.ok((await lstat(link)).isSymbolicLink(), message);
    assert.equal(await realpath(link), join(root, member), message);
  }
}

export async function readEffectFixturePayload(
  root: string,
  pnpmSelfBins?: EffectFixtureDependencyRoot,
): Promise<PayloadFile[]> {
  const files: PayloadFile[] = [];
  const directories = [root];
  let bytes = 0;
  let entries = 0;
  for (const directory of directories) {
    assert.ok(relative(root, directory).split(/[\\/]/u).length <= 64);
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      assert.ok(++entries <= 50_000, "Effect fixture payload exceeds its entry bound");
      if (entry.name === "node_modules" && directory === root && pnpmSelfBins !== undefined) {
        await verifySelfBins(root, pnpmSelfBins);
        continue;
      }
      assert.notEqual(
        entry.name,
        "node_modules",
        "Effect fixture contains an unadmitted nested dependency tree",
      );
      const path = join(directory, entry.name);
      const state = await lstat(path);
      assert.ok(!state.isSymbolicLink(), "Effect fixture package contains a link");
      if (state.isDirectory()) {
        directories.push(path);
        continue;
      }
      assert.ok(state.isFile(), "Effect fixture payload is not a regular file");
      bytes += state.size;
      assert.ok(bytes <= 512 * 1024 * 1024, "Effect fixture payload exceeds its byte bound");
      const hash = createHash("sha256");
      let observedBytes = 0;
      for await (const chunk of createReadStream(path)) {
        observedBytes += chunk.length;
        assert.ok(observedBytes <= state.size, "Effect fixture payload grew while being read");
        hash.update(chunk);
      }
      const after = await lstat(path);
      assert.equal(observedBytes, state.size);
      assert.ok(sameFileState(state, after), "Effect fixture payload changed while being read");
      files.push({
        path: relative(root, path).replaceAll("\\", "/"),
        size: state.size,
        sha256: hash.digest("hex"),
        executable: (state.mode & 0o111) !== 0,
      });
    }
  }
  return files.toSorted((left, right) =>
    left.path < right.path ? -1 : left.path > right.path ? 1 : 0,
  );
}
