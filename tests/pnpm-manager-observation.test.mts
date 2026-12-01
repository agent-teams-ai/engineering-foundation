import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { resolvePnpmInvocation } from "../tools/pnpm-command.mts";

const repositoryRoot = resolve(fileURLToPath(new URL("..", import.meta.url)));

async function isFile(path: string): Promise<boolean> {
  return stat(path).then(
    (metadata) => metadata.isFile(),
    () => false,
  );
}

void test("manager admission survives injected npm config env-replacement noise", async (context) => {
  const manager = await resolvePnpmInvocation(process.execPath, "11.20.0");
  const pnpm = manager.kind === "javascript" ? manager.args[0] : manager.command;
  assert.ok(pnpm);
  if (!(await isFile(pnpm))) {
    context.skip("owned pnpm TEST toolchain is unavailable");
    return;
  }
  const parent = resolve(repositoryRoot, ".worker-tmp/profiles");
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(join(parent, "pnpm-config-noise-"));
  try {
    // setup-node registry scaffolding leaves an unresolvable ${NODE_AUTH_TOKEN} in
    // the injected user config; pnpm reports it to stderr and manager admission
    // must not treat that caller-config noise as entrypoint identity.
    const userNpmrc = join(root, "user.npmrc");
    await writeFile(
      userNpmrc,
      "registry=https://registry.npmjs.org/\n//registry.npmjs.org/:_authToken=${NODE_AUTH_TOKEN}\n",
      "utf8",
    );
    const result = spawnSync(
      process.execPath,
      [resolve(repositoryRoot, "tools/pnpm-command.mts"), "--version"],
      {
        cwd: root,
        encoding: "utf8",
        timeout: 30_000,
        env: {
          ...process.env,
          AGENT_TEAMS_FOUNDATION_NODE_EXECUTABLE: process.execPath,
          AGENT_TEAMS_FOUNDATION_PNPM_ENTRYPOINT: pnpm,
          NPM_CONFIG_USERCONFIG: userNpmrc,
          npm_config_userconfig: userNpmrc,
        },
      },
    );
    assert.equal(result.status, 0, `${result.stdout}${result.stderr}`);
    assert.equal(result.stdout.trim(), "11.20.0");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

void test("pinned pnpm install port admits only the exact Windows copy operation", async (context) => {
  const manager = await resolvePnpmInvocation(process.execPath, "11.20.0");
  const entrypoint = manager.kind === "javascript" ? manager.args[0] : manager.command;
  assert.ok(entrypoint);
  const parent = resolve(repositoryRoot, ".worker-tmp/profiles");
  await mkdir(parent, { recursive: true });
  const root = await mkdtemp(join(parent, "pnpm-install-port-"));
  context.after(() =>
    rm(root, {
      recursive: true,
      force: true,
      maxRetries: process.platform === "win32" ? 50 : 0,
      retryDelay: 100,
    }),
  );
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({
      name: "TEST-pnpm-install-port",
      version: "1.0.0",
      private: true,
      packageManager: "pnpm@11.20.0",
      scripts: { preinstall: "node --foundation-install-script-must-not-run" },
    }),
  );
  await writeFile(join(root, "pnpm-workspace.yaml"), "packages: []\n");
  const invoke = (args: readonly string[], selected = entrypoint) =>
    spawnSync(process.execPath, [resolve(repositoryRoot, "tools/pnpm-command.mts"), ...args], {
      cwd: root,
      encoding: "utf8",
      timeout: 60_000,
      env: {
        ...process.env,
        AGENT_TEAMS_FOUNDATION_NODE_EXECUTABLE: process.execPath,
        AGENT_TEAMS_FOUNDATION_PNPM_ENTRYPOINT: selected,
      },
    });
  const locked = invoke(["install", "--lockfile-only", "--ignore-scripts", "--engine-strict"]);
  assert.equal(locked.error, undefined);
  assert.equal(locked.status, 0, locked.stdout + locked.stderr);
  const lockfile = await readFile(join(root, "pnpm-lock.yaml"), "utf8");
  const frozen = ["install", "--frozen-lockfile", "--ignore-scripts", "--engine-strict"];
  const installed = invoke(frozen);
  assert.equal(installed.error, undefined);
  assert.equal(installed.status, 0, installed.stdout + installed.stderr);
  const copyOption = "--package-import-method=copy";
  const copied = [...frozen, copyOption];
  if (process.platform === "win32") {
    const copiedInstall = invoke(copied);
    assert.equal(copiedInstall.error, undefined);
    assert.equal(copiedInstall.status, 0, copiedInstall.stdout + copiedInstall.stderr);
  }
  for (const args of [
    [...frozen, "--package-import-method=hardlink"],
    [...copied, "--package-import-method=copy"],
    [...copied, "--ignore-scripts=false"],
    ["install", "--lockfile-only", "--ignore-scripts", "--engine-strict", copyOption],
    ["install", "--frozen-lockfile", "--engine-strict", copyOption],
    ["install", "--frozen-lockfile", "--ignore-scripts", copyOption],
    ...(process.platform === "win32" ? [] : [copied]),
  ]) {
    const rejected = invoke(args, join(root, "unavailable-manager.cjs"));
    assert.equal(rejected.error, undefined);
    assert.equal(rejected.status, 1, rejected.stdout + rejected.stderr);
    assert.equal(rejected.signal, null);
    assert.match(rejected.stderr, /closed pinned pnpm operations/u);
  }
  assert.equal(await readFile(join(root, "pnpm-lock.yaml"), "utf8"), lockfile);
});
