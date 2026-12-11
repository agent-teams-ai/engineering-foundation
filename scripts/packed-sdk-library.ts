import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";
import { createPnpmRunner } from "./pack-test-support.mjs";
import { sdkDocumentedExample } from "./sdk-documented-example.ts";

/** Exercise the documented author's files through the native package workflow. */
export async function assertDocumentedLibrarySdk(): Promise<void> {
  const runPnpm = createPnpmRunner();
  const root = await mkdtemp(join(tmpdir(), "documented-library-sdk-"));
  const author = join(root, "sdk");
  const consumer = join(root, "consumer");
  try {
    await mkdir(join(author, "src"), { recursive: true });
    await mkdir(consumer);
    await writeFile(join(author, "package.json"), await sdkDocumentedExample("library-manifest"));
    await writeFile(join(author, "tsconfig.json"), await sdkDocumentedExample("library-project"));
    await writeFile(
      join(author, "src/index.ts"),
      await sdkDocumentedExample("library-implementation"),
    );
    await writeFile(
      join(consumer, "package.json"),
      await sdkDocumentedExample("library-consumer-manifest"),
    );
    await writeFile(join(consumer, "consumer.ts"), await sdkDocumentedExample("library-consumer"));
    await runPnpm(["install", "--ignore-scripts", "--no-frozen-lockfile"], author);
    const authorLock = await readFile(join(author, "pnpm-lock.yaml"));
    // Qualify each generated lock with pnpm's policy verifier before offline replay.
    await runPnpm(["install", "--ignore-scripts", "--frozen-lockfile"], author);
    await runPnpm(["install", "--ignore-scripts", "--frozen-lockfile", "--offline"], author);
    assert.deepEqual(await readFile(join(author, "pnpm-lock.yaml")), authorLock);
    await runPnpm(["sdk:check"], author);
    const installed = await realpath(join(consumer, "node_modules/@example/label-sdk"));
    const installedRelative = relative(consumer, installed);
    assert.ok(
      installedRelative !== "" &&
        !isAbsolute(installedRelative) &&
        installedRelative !== ".." &&
        !installedRelative.startsWith(`..${sep}`),
      "The SDK installation must remain inside its independent consumer.",
    );
    const expected = await readFile(join(author, "dist/index.js"));
    assert.deepEqual(await readFile(join(installed, "dist/index.js")), expected);
    const consumerLock = await readFile(join(consumer, "pnpm-lock.yaml"));
    await rm(join(author, "src"), { recursive: true });
    await rm(join(author, "dist"), { recursive: true });
    await runPnpm(["install", "--ignore-scripts", "--frozen-lockfile"], consumer);
    await runPnpm(["install", "--ignore-scripts", "--frozen-lockfile", "--offline"], consumer);
    assert.deepEqual(await readFile(join(consumer, "pnpm-lock.yaml")), consumerLock);
    await runPnpm(["check"], consumer);
    process.stdout.write(
      "Documented ordinary library built, packed and passed its isolated consumer.\n",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
