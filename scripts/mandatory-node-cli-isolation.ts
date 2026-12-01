import assert from "node:assert/strict";
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";

const broadRoots = [
  ["dist/composition/command-host.js", "FOUNDATION_CLI_HOST_POISON"],
  ["dist/capabilities/quality-gate-runner/module.js", "FOUNDATION_CLI_CAPABILITY_POISON"],
] as const;
const completed = "Mandatory Node tests: 1 required identities completed or exactly excepted\n";

function mandatoryCliArguments(command: string): string[] {
  return [command, "--contract", "contract.json", "--", "case.test.mjs"];
}

async function qualifyNestedCli(
  root: string,
  commandArgs: readonly string[],
  environment: NodeJS.ProcessEnv,
): Promise<void> {
  const preload = join(root, "preload.mjs");
  await writeFile(
    preload,
    "process.env.EF_CLI_ISOLATION_PRELOADS = String(Number(process.env.EF_CLI_ISOLATION_PRELOADS ?? 0) + 1);\n",
  );
  await writeFile(
    join(root, "parent.test.mjs"),
    `import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
test('packed public CLI child-v8', () => {
  assert.equal(process.env.NODE_TEST_CONTEXT, 'child-v8');
  assert.ok(Number(process.env.EF_CLI_ISOLATION_PRELOADS) > 0);
  const result = spawnSync(process.execPath, ${JSON.stringify(commandArgs)}, {
    cwd: process.cwd(), encoding: 'utf8', timeout: 30000,
    env: { ...process.env, EF_CLI_ISOLATION_EXPECTED_PRELOADS:
      String(Number(process.env.EF_CLI_ISOLATION_PRELOADS) + 2) }
  });
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(result.stdout, ${JSON.stringify(completed)});
  assert.equal(result.stderr, '');
  assert.equal(process.env.NODE_TEST_CONTEXT, 'child-v8');
  console.log('FOUNDATION_CLI_NESTED_COMPLETED');
});\n`,
  );
  const nodeOptions = `${process.env.NODE_OPTIONS ?? ""} --import=${pathToFileURL(preload).href}`;
  const parent = spawnSync(process.execPath, ["--test", "--test-reporter=tap", "parent.test.mjs"], {
    cwd: root,
    encoding: "utf8",
    timeout: 60_000,
    maxBuffer: 1024 * 1024,
    env: {
      ...environment,
      NODE_OPTIONS: nodeOptions,
      EF_CLI_ISOLATION_EXPECTED_OPTIONS: nodeOptions,
      EF_CLI_ISOLATION_PRELOADS: "0",
      EF_CLI_ISOLATION_INPUT: "preserved",
    },
  });
  assert.equal(parent.error, undefined, parent.error?.message);
  assert.equal(parent.signal, null, parent.stderr);
  assert.equal(parent.status, 0, parent.stdout + parent.stderr);
  assert.match(parent.stdout, /FOUNDATION_CLI_NESTED_COMPLETED/u);
}

export async function qualifyMandatoryNodeCliIsolation({
  packageRoot,
  manifest,
}: {
  readonly packageRoot: string;
  readonly manifest?: unknown;
}) {
  const pristineRoot = await realpath(packageRoot);
  const manifestBytes = await readFile(join(pristineRoot, "package.json"));
  const actualManifest: unknown = JSON.parse(manifestBytes.toString("utf8"));
  if (manifest !== undefined) {
    assert.deepEqual(actualManifest, manifest);
  }
  assert.ok(
    actualManifest !== null && typeof actualManifest === "object" && "bin" in actualManifest,
  );
  const bins = actualManifest.bin;
  assert.ok(bins !== null && typeof bins === "object" && "agent-teams-node-test" in bins);
  const bin = bins["agent-teams-node-test"];
  assert.equal(bin, "./dist/node-test-cli.js", "Qualification requires the actual public bin.");
  assert.equal(typeof bin, "string");
  const entry = String(bin);
  const paths = ["package.json", entry, ...broadRoots.map(([path]) => path)];
  const originals = await Promise.all(
    paths.map(async (path) => {
      assert.ok(
        (await lstat(join(pristineRoot, path))).isFile(),
        `${path} must be a regular file.`,
      );
      return [path, await readFile(join(pristineRoot, path))] as const;
    }),
  );
  const pristineSha256 = Object.fromEntries(
    originals.map(([path, bytes]) => [path, createHash("sha256").update(bytes).digest("hex")]),
  );
  const commandSource = await readFile(join(pristineRoot, entry), "utf8");
  const root = await mkdtemp(join(tmpdir(), "foundation-cli-isolation-"));
  const environment = { ...process.env };
  delete environment.NODE_TEST_CONTEXT;
  const execute = (args: string[]) =>
    spawnSync(process.execPath, args, {
      cwd: root,
      env: environment,
      encoding: "utf8",
      timeout: 60_000,
      maxBuffer: 1024 * 1024,
    });
  const expect = (result: SpawnSyncReturns<string>, status: number, diagnostic?: string) => {
    assert.equal(result.error, undefined, result.error?.message);
    assert.equal(result.signal, null, result.stderr);
    assert.equal(result.status, status, result.stdout + result.stderr);
    if (status === 0) {
      assert.equal(result.stdout, completed);
      assert.equal(result.stderr, "");
    } else {
      assert.ok(diagnostic !== undefined && result.stderr.includes(diagnostic), result.stderr);
      assert.doesNotMatch(result.stdout, /Mandatory Node tests:/u);
    }
  };
  const copyPackage = async (name: string) => {
    const copy = join(root, name);
    await mkdir(copy);
    await writeFile(join(copy, "package.json"), manifestBytes);
    // Copy bytes, never links into an installation/store. No consumer dependency tree is copied.
    await cp(join(pristineRoot, "dist"), join(copy, "dist"), {
      recursive: true,
      dereference: true,
      force: false,
      errorOnExist: true,
    });
    return copy;
  };
  // These bounded .mjs payloads exercise distributed Node ESM, child-v8 and preload semantics
  // without introducing TypeScript execution into the package consumer under qualification.
  const passing = `import assert from 'node:assert/strict';
import test from 'node:test';
test('required', () => {
  if (process.env.EF_CLI_ISOLATION_EXPECTED_OPTIONS !== undefined) {
    assert.equal(process.env.NODE_OPTIONS, process.env.EF_CLI_ISOLATION_EXPECTED_OPTIONS);
    assert.equal(process.env.EF_CLI_ISOLATION_PRELOADS, process.env.EF_CLI_ISOLATION_EXPECTED_PRELOADS);
    assert.equal(process.env.EF_CLI_ISOLATION_INPUT, 'preserved');
    assert.equal(process.env.NODE_TEST_CONTEXT, 'child-v8');
  }
});\n`;
  try {
    await writeFile(join(root, "case.test.mjs"), passing);
    await writeFile(
      join(root, "contract.json"),
      JSON.stringify({
        schemaVersion: 1,
        required: [{ file: "case.test.mjs", names: ["required"], kind: "test" }],
        exceptions: [],
      }),
    );
    const pristineCommand = join(pristineRoot, entry);
    expect(execute(mandatoryCliArguments(pristineCommand)), 0);
    await qualifyNestedCli(root, mandatoryCliArguments(pristineCommand), environment);

    for (const [index, [broadRoot, sentinel]] of broadRoots.entries()) {
      const poison = `throw new Error(${JSON.stringify(sentinel)});\n`;
      const copy = await copyPackage(`isolated-${index}`);
      await writeFile(join(copy, broadRoot), poison);
      const command = join(copy, entry);
      expect(execute(mandatoryCliArguments(command)), 0);
      for (const [source, reason] of [
        ["import test from 'node:test'; test.skip('required', () => {});\n", "skipped"],
        ["import test from 'node:test'; test('unrelated', () => {});\n", "omitted"],
      ]) {
        await writeFile(join(root, "case.test.mjs"), source);
        const result = execute(mandatoryCliArguments(command));
        expect(result, 1, "Node test execution contract: required execution failed:");
        assert.ok(result.stderr.includes(reason), result.stderr);
        assert.ok(!result.stderr.includes(sentinel), result.stderr);
      }
      await writeFile(join(root, "case.test.mjs"), passing);
      const mutant = await copyPackage(`edge-regression-${index}`);
      await writeFile(join(mutant, broadRoot), poison);
      const edge = `./${relative(dirname(join(mutant, entry)), join(mutant, broadRoot))
        .split(sep)
        .join("/")}`;
      const insertion = commandSource.startsWith("#!") ? commandSource.indexOf("\n") + 1 : 0;
      await writeFile(
        join(mutant, entry),
        `${commandSource.slice(0, insertion)}import ${JSON.stringify(edge)};\n${commandSource.slice(insertion)}`,
      );
      expect(execute(mandatoryCliArguments(join(mutant, entry))), 1, `Error: ${sentinel}`);
    }
    return { nodeVersion: process.version, entrypoint: entry, pristineSha256 };
  } finally {
    try {
      for (const [path, bytes] of originals) {
        assert.deepEqual(
          await readFile(join(pristineRoot, path)),
          bytes,
          `Pristine ${path} changed.`,
        );
      }
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  }
}
