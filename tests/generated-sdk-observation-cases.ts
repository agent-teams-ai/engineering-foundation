import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";

type CompareGeneratedSdk =
  typeof import("../packages/engineering-foundation/dist/sdk-generation.js").compareGeneratedSdkDirectories;

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "foundation-sdk-drift-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const expectedRoot = join(root, "expected");
  const regeneratedRoot = join(root, "regenerated");
  for (const directory of [expectedRoot, regeneratedRoot]) {
    await mkdir(directory);
  }
  return { expectedRoot, regeneratedRoot };
}

export function registerGeneratedSdkTests(compare: CompareGeneratedSdk): void {
  void test("generated SDK drift observes actual bytes and complete output membership", async (t) => {
    const input = await fixture(t);
    for (const directory of [input.expectedRoot, input.regeneratedRoot]) {
      await writeFile(join(directory, "record.pb.go"), "go output");
      await writeFile(join(directory, "record_pb.ts"), "ts output");
    }
    const { generationDrift: equal, ...clean } = await compare(input);
    assert.deepEqual(clean, { missingPaths: [], unexpectedPaths: [], changedPaths: [] });
    assert.equal(equal.expectedGeneratedOutputDigest, equal.observedGeneratedOutputDigest);
    await rm(join(input.regeneratedRoot, "record.pb.go"));
    await writeFile(join(input.regeneratedRoot, "record_pb.ts"), "changed output");
    await writeFile(join(input.regeneratedRoot, "extra.pb.go"), "unexpected output");
    const { generationDrift: unequal, ...drift } = await compare(input);
    assert.deepEqual(drift, {
      missingPaths: ["record.pb.go"],
      unexpectedPaths: ["extra.pb.go"],
      changedPaths: ["record_pb.ts"],
    });
    assert.notEqual(unequal.expectedGeneratedOutputDigest, unequal.observedGeneratedOutputDigest);
    assert.equal(await readFile(join(input.expectedRoot, "record_pb.ts"), "utf8"), "ts output");
  });

  void test("generated SDK observation rejects empty or overlapping output roots", async (t) => {
    const input = await fixture(t);
    await assert.rejects(compare(input), /expected SDK output is empty/u);
    await assert.rejects(
      compare({ ...input, regeneratedRoot: input.expectedRoot }),
      /must not overlap/u,
    );
    const nested = join(input.expectedRoot, "nested");
    await mkdir(nested);
    await assert.rejects(compare({ ...input, regeneratedRoot: nested }), /must not overlap/u);
  });

  void test("generated SDK observation rejects directory aliases and nonportable paths", async (t) => {
    const input = await fixture(t);
    await writeFile(join(input.expectedRoot, "client.ts"), "generated");
    const alias = join(input.regeneratedRoot, "alias");
    await symlink(input.expectedRoot, alias, "junction");
    await assert.rejects(compare(input), /symlink or special file/u);
    await assert.rejects(
      compare({ ...input, expectedRoot: alias }),
      /absolute, non-symlink directory/u,
    );
    await rm(alias);
    await writeFile(join(input.regeneratedRoot, "not portable.ts"), "generated");
    await assert.rejects(compare(input), /inventory or path profile/u);
  });

  void test("generated SDK observation enforces byte limits and preserves cancellation", async (t) => {
    const input = await fixture(t);
    const path = join(input.expectedRoot, "client.ts");
    await writeFile(path, Buffer.alloc(4 * 1024 * 1024));
    await compare(input);
    await writeFile(path, Buffer.alloc(4 * 1024 * 1024 + 1));
    await assert.rejects(compare(input), { name: "ContainedFileReadError", failure: "invalid" });
    await assert.rejects(compare({ ...input, signal: AbortSignal.abort() }), {
      problem: {
        code: "EXECUTION_CANCELLED",
        message: "Foundation check was cancelled.",
        phase: "execution",
        retryable: false,
      },
    });
  });
}
