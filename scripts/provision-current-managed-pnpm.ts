import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";

// Current and retained managers have separate, closed qualification roles.
const retained = process.argv[2] === "--retained-manager";
assert.ok(process.argv.length === 2 || (retained && process.argv.length === 3));
const version = retained ? "11.20.0" : "11.28.10";
const archiveSha256 = retained
  ? "34e198cb1e43237517ecedfd31f9ae26a6c0a3e5366ce58a2d05f4b21fb5f19a"
  : "4cc170b9f8b28abc79e1473af97cbe9dc44854aa3fc192ec56239f66921609a2";
const integrity = retained
  ? "sha512-mm8zCpW2ZEbqCI+vFSFAWooB8H/ecSTMmVjf7VLUu0NnN+ZbCPhfN7Rvy6N1CSVYrFEmK4FoRLIvY0Bu0Wa/7g=="
  : "sha512-ZyIW8G4VwQm4VHHUnT++0X5vA+rSWN8Iwr9bSlwzMh6/v1lHa86BMl762has4Kx4VI/Qv816UTaek5GCo91Q5A==";

async function downloadArchive(): Promise<Buffer> {
  const response = await fetch(`https://registry.npmjs.org/pnpm/-/pnpm-${version}.tgz`, {
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  assert.ok(response.ok, `Public pnpm archive download failed: ${response.status}`);
  assert.ok(response.body);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    assert.ok(size <= 20 * 1024 * 1024, "Public pnpm archive exceeds its byte limit");
    chunks.push(chunk);
  }
  const archive = Buffer.concat(chunks);
  assert.equal(createHash("sha256").update(archive).digest("hex"), archiveSha256);
  assert.equal(`sha512-${createHash("sha512").update(archive).digest("base64")}`, integrity);
  return archive;
}

function execute(command: string, args: readonly string[], cwd: string): string {
  const result = spawnSync(command, [...args], {
    cwd,
    env: {
      CI: "true",
      LANG: "C",
      HOME: cwd,
      PATH: dirname(process.execPath),
      SystemRoot: process.env.SystemRoot,
    },
    encoding: "utf8",
    timeout: 30_000,
    maxBuffer: 1024 * 1024,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

async function qualifyPackage(tools: string, archive: Buffer): Promise<string> {
  const packageRoot = join(tools, "pnpm");
  const archivePath = join(tools, "pnpm.tgz");
  await mkdir(packageRoot);
  await writeFile(archivePath, archive);
  const systemRoot = process.env.SystemRoot;
  if (process.platform === "win32") {
    assert.ok(systemRoot && isAbsolute(systemRoot));
  }
  execute(
    process.platform === "win32" ? join(systemRoot!, "System32", "tar.exe") : "/usr/bin/tar",
    [
      ...(process.platform === "win32" ? [] : ["--use-compress-program=/usr/bin/gzip"]),
      "-xf",
      archivePath,
      "-C",
      packageRoot,
      "--strip-components=1",
      "--no-same-owner",
      "--no-same-permissions",
    ],
    tools,
  );
  const manifest: unknown = JSON.parse(await readFile(join(packageRoot, "package.json"), "utf8"));
  assert.ok(typeof manifest === "object" && manifest !== null);
  assert.ok("name" in manifest && "version" in manifest && "bin" in manifest);
  assert.equal(manifest.name, "pnpm");
  assert.equal(manifest.version, version);
  assert.ok(typeof manifest.bin === "object" && manifest.bin !== null && "pnpm" in manifest.bin);
  assert.equal(manifest.bin.pnpm, "bin/pnpm.mjs");
  const entrypoint = join(packageRoot, "bin/pnpm.mjs");
  assert.equal(await realpath(entrypoint), entrypoint);
  assert.equal(execute(process.execPath, [entrypoint, "--version"], tools), version);
  await rm(archivePath);
  return packageRoot;
}

async function main(): Promise<void> {
  assert.ok(process.platform === "linux" || (retained && process.platform === "win32"));
  assert.equal(process.arch, "x64");
  assert.equal(process.versions.node, "26.12.1");
  const temporary = process.env.RUNNER_TEMP;
  const output = process.env.GITHUB_ENV;
  assert.ok(temporary && isAbsolute(temporary) && !/[\r\n]/u.test(temporary));
  assert.equal(await realpath(temporary), resolve(temporary));
  assert.ok(output && isAbsolute(output));
  const archive = await downloadArchive();
  const tools = await mkdtemp(
    join(temporary, retained ? "retained-managed-pnpm-" : "current-managed-pnpm-"),
  );
  try {
    const packageRoot = await qualifyPackage(tools, archive);
    await writeFile(
      join(tools, "identity.json"),
      `${JSON.stringify(
        {
          ...(retained ? { profile: "retained-managed-pnpm" } : { policyVersion: "3.3.0" }),
          pnpm: version,
          node: process.versions.node,
          archiveSha256,
          integrity,
        },
        null,
        2,
      )}\n`,
    );
    const variable = retained
      ? "RETAINED_MANAGED_TEST_PNPM_ROOT"
      : "CURRENT_MANAGED_TEST_PNPM_ROOT";
    await appendFile(output, `${variable}=${packageRoot}\n`);
    console.log(
      `Qualified ${retained ? "retained" : "current"} managed pnpm ${version} from the pinned public archive.`,
    );
  } catch (error) {
    await rm(tools, { recursive: true, force: true });
    throw error;
  }
}

await main();
