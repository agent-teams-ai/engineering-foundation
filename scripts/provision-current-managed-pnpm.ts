import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";

// Current and retained managers have separate, closed qualification roles.
const retained = process.argv[2] === "--retained-manager";
assert.ok(process.argv.length === 2 || (retained && process.argv.length === 3));
interface PinnedArchive {
  readonly path: string;
  readonly sha256: string;
  readonly integrity: string;
}

const version = retained ? "11.20.0" : "12.31.0";
const wrapper: PinnedArchive = retained
  ? {
      path: `pnpm/-/pnpm-${version}.tgz`,
      sha256: "34e198cb1e43237517ecedfd31f9ae26a6c0a3e5366ce58a2d05f4b21fb5f19a",
      integrity:
        "sha512-mm8zCpW2ZEbqCI+vFSFAWooB8H/ecSTMmVjf7VLUu0NnN+ZbCPhfN7Rvy6N1CSVYrFEmK4FoRLIvY0Bu0Wa/7g==",
    }
  : {
      path: `pnpm/-/pnpm-${version}.tgz`,
      sha256: "0045ff5d89d8c9f0318cf50bf96618817ec78f4a6c1213f5570a714c347f8488",
      integrity:
        "sha512-kM3+6MZe+YIIFSUmk7DKFNFrsVKD+1cp2Cs33DPEb2mg3CU5wMyop/c3paHiCjUdYwYRzggJUE+CTap+NvS50A==",
    };
// pnpm 12 is a native program. Its JavaScript entry runs this pinned binary instead of downloading one.
const native: PinnedArchive | undefined = retained
  ? undefined
  : {
      path: `@pnpm/exe.linux-x64/-/exe.linux-x64-${version}.tgz`,
      sha256: "00ba7af7b68c4d5ad38960cfd746c41b543991542e1c3462a0fc83e0aefd926a",
      integrity:
        "sha512-FbXjzFxWxRxmNgeD6M6/YIHQuA+z3/hyvlPqCvrfe8aN0vekv+QUp7FrutIwqd2iqhOSuZWQHCTulRdCV/Qz6g==",
    };

async function downloadArchive(pinned: PinnedArchive): Promise<Buffer> {
  const response = await fetch(`https://registry.npmjs.org/${pinned.path}`, {
    redirect: "error",
    signal: AbortSignal.timeout(60_000),
  });
  assert.ok(response.ok, `Public pnpm archive download failed: ${response.status}`);
  assert.ok(response.body);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    assert.ok(size <= 64 * 1024 * 1024, "Public pnpm archive exceeds its byte limit");
    chunks.push(chunk);
  }
  const archive = Buffer.concat(chunks);
  assert.equal(createHash("sha256").update(archive).digest("hex"), pinned.sha256);
  assert.equal(`sha512-${createHash("sha512").update(archive).digest("base64")}`, pinned.integrity);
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

async function extract(tools: string, directory: string, archive: Buffer): Promise<string> {
  const root = join(tools, directory);
  const archivePath = join(tools, `${directory}.tgz`);
  await mkdir(root);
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
      root,
      "--strip-components=1",
      "--no-same-owner",
      "--no-same-permissions",
    ],
    tools,
  );
  await rm(archivePath);
  return root;
}

async function qualifyPackage(
  tools: string,
  archive: Buffer,
  nativeArchive: Buffer | undefined,
): Promise<string> {
  const packageRoot = await extract(tools, "pnpm", archive);
  if (nativeArchive !== undefined) {
    const nativeRoot = await extract(tools, "native", nativeArchive);
    await rename(join(nativeRoot, "pnpm"), join(packageRoot, "pnpm-native"));
    await rm(nativeRoot, { recursive: true });
  }
  const manifest: unknown = JSON.parse(await readFile(join(packageRoot, "package.json"), "utf8"));
  assert.ok(typeof manifest === "object" && manifest !== null);
  assert.ok("name" in manifest && "version" in manifest && "bin" in manifest);
  assert.equal(manifest.name, "pnpm");
  assert.equal(manifest.version, version);
  assert.ok(typeof manifest.bin === "object" && manifest.bin !== null && "pnpm" in manifest.bin);
  assert.equal(manifest.bin.pnpm, retained ? "bin/pnpm.mjs" : "pnpm");
  const entrypoint = join(packageRoot, "bin/pnpm.mjs");
  assert.equal(await realpath(entrypoint), entrypoint);
  assert.equal(execute(process.execPath, [entrypoint, "--version"], tools), version);
  return packageRoot;
}

async function main(): Promise<void> {
  assert.ok(process.platform === "linux" || (retained && process.platform === "win32"));
  assert.equal(process.arch, "x64");
  assert.equal(process.versions.node, "26.15.1");
  const temporary = process.env.RUNNER_TEMP;
  const output = process.env.GITHUB_ENV;
  assert.ok(temporary && isAbsolute(temporary) && !/[\r\n]/u.test(temporary));
  assert.equal(await realpath(temporary), resolve(temporary));
  assert.ok(output && isAbsolute(output));
  const archive = await downloadArchive(wrapper);
  const nativeArchive = native === undefined ? undefined : await downloadArchive(native);
  const tools = await mkdtemp(
    join(temporary, retained ? "retained-managed-pnpm-" : "current-managed-pnpm-"),
  );
  try {
    const packageRoot = await qualifyPackage(tools, archive, nativeArchive);
    await writeFile(
      join(tools, "identity.json"),
      `${JSON.stringify(
        {
          ...(retained ? { profile: "retained-managed-pnpm" } : { policyVersion: "3.4.0" }),
          pnpm: version,
          node: process.versions.node,
          archiveSha256: wrapper.sha256,
          integrity: wrapper.integrity,
          ...(native === undefined ? {} : { nativeArchiveSha256: native.sha256 }),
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
