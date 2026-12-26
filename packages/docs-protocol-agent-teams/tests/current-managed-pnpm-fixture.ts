import assert from "node:assert/strict";
import {
  lstat,
  mkdir,
  mkdtemp,
  readFile,
  realpath,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import type { TestContext } from "node:test";
import { fileURLToPath } from "node:url";

export const isCurrentManagedTestRuntime =
  process.versions.node === "26.15.1" && process.platform === "linux" && process.arch === "x64";

type PnpmFixture = {
  readonly root: string;
  readonly manifest: string;
  readonly environment: NodeJS.ProcessEnv;
};

async function selectedPnpmEntry(current: boolean): Promise<string> {
  const packageRoot = current
    ? process.env.CURRENT_MANAGED_TEST_PNPM_ROOT
    : join(
        process.env.MANAGED_TEST_TOOLS_ROOT ??
          fileURLToPath(new URL("../../../.local/node-tools/", import.meta.url)),
        "pnpm/node_modules/pnpm",
      );
  assert.ok(
    packageRoot !== undefined && isAbsolute(packageRoot),
    "Current target pnpm root must be explicitly provisioned.",
  );
  const canonicalRoot = await realpath(packageRoot);
  if (current) {
    assert.equal(canonicalRoot, packageRoot);
  }
  const manifest: unknown = JSON.parse(await readFile(join(canonicalRoot, "package.json"), "utf8"));
  assert.ok(typeof manifest === "object" && manifest !== null);
  assert.ok("name" in manifest && "version" in manifest && "bin" in manifest);
  assert.equal(manifest.name, "pnpm");
  assert.equal(manifest.version, current ? "12.31.0" : "11.20.0");
  assert.ok(typeof manifest.bin === "object" && manifest.bin !== null && "pnpm" in manifest.bin);
  assert.equal(manifest.bin.pnpm, current ? "pnpm" : "bin/pnpm.mjs");
  // pnpm 12 ships a native program; its JavaScript entry is for Corepack and is not executable.
  const entry = current
    ? join(canonicalRoot, "pnpm-native")
    : join(canonicalRoot, "bin", "pnpm.mjs");
  assert.equal((await lstat(entry)).isFile(), true);
  assert.equal(await realpath(entry), entry);
  return entry;
}

export async function createManagedPnpmFixture(
  t: TestContext,
  name: string,
  packageManager: "bun@1.4.3" | "pnpm@12.31.0",
  current = true,
): Promise<PnpmFixture> {
  const root = await mkdtemp(join(tmpdir(), `${name}-`));
  t.after(() => rm(root, { recursive: true, force: true }));
  const manifest = `${JSON.stringify({ name, private: true, packageManager })}\n`;
  await writeFile(join(root, "package.json"), manifest);
  await writeFile(join(root, "pnpm-workspace.yaml"), "packages: []\n");
  const environment = { ...process.env };
  if (isCurrentManagedTestRuntime) {
    const entry = await selectedPnpmEntry(current);
    const bin = join(root, "bin");
    await mkdir(bin);
    await symlink(entry, join(bin, "pnpm"));
    environment.PATH = [bin, dirname(process.execPath), environment.PATH ?? ""].join(delimiter);
  }
  return { root, manifest, environment };
}

/** Changes process state only during one synchronous public observation. */
export function observeAtManagedPnpmFixture<T>(fixture: PnpmFixture, observe: () => T): T {
  const originalDirectory = process.cwd();
  const originalPath = process.env.PATH;
  try {
    process.chdir(fixture.root);
    if (fixture.environment.PATH === undefined) {
      delete process.env.PATH;
    } else {
      process.env.PATH = fixture.environment.PATH;
    }
    return observe();
  } finally {
    process.chdir(originalDirectory);
    if (originalPath === undefined) {
      delete process.env.PATH;
    } else {
      process.env.PATH = originalPath;
    }
  }
}
