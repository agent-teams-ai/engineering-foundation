import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, mkdir, readFile, realpath, writeFile } from "node:fs/promises";
import { isAbsolute, join, resolve } from "node:path";
import { assertExplicitSourceGitAuthority } from "./profile-root.mts";
import { resolveQualificationExecutables } from "./executable-policy.mts";
import { resolvePnpmInvocation } from "./pnpm-command.mts";
import { assertBunRootProjection, readRepositoryRuntimePolicy } from "./runtime-policy.mts";

const expectedBase = "714c772eb945f8718cbb611924cd19546f467a78";
const expectedRef = "refs/heads/prep/docs-policy33-locks-20261202";
const workflowPath = ".github/workflows/docs-policy33-lock-preparation.yml";
const preparedPaths = [
  workflowPath,
  "architecture/foundation/repository-runtime.json",
  "package.json",
  "pnpm-workspace.yaml",
  "tools/prepare-policy33-locks.ts",
  "tools/runtime-policy.mts",
  "tsconfig.ci-tooling.json",
].toSorted();
const lockPaths = ["bun.lock", "pnpm-lock.yaml"] as const;
const sha256 = (bytes: Uint8Array): string => createHash("sha256").update(bytes).digest("hex");

function record(value: unknown): Record<string, unknown> {
  assert.ok(value !== null && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
}

function paths(output: string): string[] {
  return output.split("\n").filter(Boolean).toSorted();
}

async function context() {
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.GITHUB_REPOSITORY, "agent-teams-ai/engineering-foundation");
  assert.equal(process.env.GITHUB_EVENT_NAME, "push");
  assert.equal(process.env.GITHUB_REF, expectedRef);
  assert.equal(process.env.GITHUB_RUN_ATTEMPT, "1");
  assert.equal(
    process.env.GITHUB_WORKFLOW_REF,
    "agent-teams-ai/engineering-foundation/" + workflowPath + "@" + expectedRef,
  );
  assert.equal(process.env.GITHUB_WORKFLOW_SHA, process.env.GITHUB_SHA);
  assert.equal(process.versions.node, "26.12.1");
  assert.equal(process.platform, "linux");
  assert.equal(process.arch, "x64");
  const sourceRoot = await realpath(process.cwd());
  const authority = await assertExplicitSourceGitAuthority(sourceRoot);
  assert.equal(authority.sourceCommit, process.env.GITHUB_SHA);
  const gitBytes = (args: readonly string[]): Buffer =>
    execFileSync("git", [...args], { cwd: sourceRoot, env: authority.environment });
  const git = (args: readonly string[]): string => gitBytes(args).toString("utf8").trim();
  assert.equal(git(["rev-parse", "refs/remotes/origin/main"]), expectedBase);
  git(["merge-base", "--is-ancestor", expectedBase, authority.sourceCommit]);
  assert.deepEqual(
    paths(git(["diff", "--name-only", expectedBase, authority.sourceCommit])),
    preparedPaths,
  );
  git(["diff", "--cached", "--quiet"]);
  await assertBunRootProjection(sourceRoot);
  const policy = await readRepositoryRuntimePolicy(sourceRoot);
  assert.equal(policy.toolchain.pnpm.version, "11.28.10");
  assert.equal(policy.toolchain.bun.version, "1.4.3");
  const runtimes = await resolveQualificationExecutables("bun");
  const bun = runtimes.bun;
  assert.ok(bun !== undefined);
  assert.equal(await realpath(process.execPath), runtimes.node);
  const pnpm = await resolvePnpmInvocation(runtimes.node, policy.toolchain.pnpm.version);
  assert.equal(pnpm.kind, "native");
  const temporary = process.env.RUNNER_TEMP;
  assert.ok(temporary !== undefined && isAbsolute(temporary) && !/[\r\n]/u.test(temporary));
  assert.equal(await realpath(temporary), resolve(temporary));
  const output = join(temporary, "policy33-lock-preparation");
  const runId = process.env.GITHUB_RUN_ID;
  assert.ok(runId !== undefined && /^[1-9][0-9]*$/u.test(runId));
  return {
    sourceRoot,
    authority,
    git,
    gitBytes,
    node: runtimes.node,
    bun,
    output,
    identity: {
      repository: process.env.GITHUB_REPOSITORY,
      sourceCommit: authority.sourceCommit,
      sourceTree: git(["rev-parse", "HEAD^{tree}"]),
      expectedBase,
      sourceRef: expectedRef,
      workflowPath,
      runId,
      attempt: 1,
      nodeVersion: process.versions.node,
      bunVersion: policy.toolchain.bun.version,
      pnpmVersion: policy.toolchain.pnpm.version,
    },
  };
}

async function lockDigests(sourceRoot: string) {
  return Object.fromEntries(
    await Promise.all(
      lockPaths.map(async (path) => {
        const bytes = await readFile(join(sourceRoot, path));
        return [path, { bytes: bytes.length, sha256: sha256(bytes) }] as const;
      }),
    ),
  );
}

async function readInput(current: Awaited<ReturnType<typeof context>>) {
  const before = record(
    JSON.parse(await readFile(join(current.output, "before.json"), "utf8")) as unknown,
  );
  assert.deepEqual(Object.keys(before).toSorted(), ["identity", "locks", "schemaVersion"]);
  assert.equal(before["schemaVersion"], 1);
  assert.deepEqual(before["identity"], current.identity);
  const committed = Object.fromEntries(
    lockPaths.map((path) => {
      const bytes = current.gitBytes(["show", "HEAD:" + path]);
      return [path, { bytes: bytes.length, sha256: sha256(bytes) }] as const;
    }),
  );
  assert.deepEqual(before["locks"], committed);
  return before;
}

function assertOnlyGeneratedChanges(current: Awaited<ReturnType<typeof context>>): string[] {
  const changedPaths = paths(current.git(["diff", "--name-only"]));
  assert.deepEqual(changedPaths, [...lockPaths].toSorted());
  current.git(["diff", "--cached", "--quiet"]);
  assert.equal(current.git(["rev-parse", "HEAD"]), current.identity.sourceCommit);
  return changedPaths;
}

async function capture(): Promise<void> {
  const current = await context();
  current.git(["diff", "--quiet"]);
  await mkdir(current.output, { mode: 0o700 });
  await writeFile(
    join(current.output, "before.json"),
    JSON.stringify(
      {
        schemaVersion: 1,
        identity: current.identity,
        locks: await lockDigests(current.sourceRoot),
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
}

async function refresh(): Promise<void> {
  const current = await context();
  const before = await readInput(current);
  const changedBefore = paths(current.git(["diff", "--name-only"]));
  assert.ok(changedBefore.every((path) => path === "bun.lock"));
  // Import after the ordinary patched Bun profile has installed the owner dependencies.
  const { refreshVersionLocks } = await import("./release-profile.mts");
  const generated = await refreshVersionLocks({
    sourceRoot: current.sourceRoot,
    sourceSha: current.authority.sourceCommit,
    node: current.node,
    bun: current.bun,
  });
  const after = await lockDigests(current.sourceRoot);
  assert.equal(after["bun.lock"]?.sha256, generated.bunLockSha256);
  assert.equal(after["pnpm-lock.yaml"]?.sha256, generated.pnpmLockSha256);
  const changedPaths = assertOnlyGeneratedChanges(current);
  for (const path of lockPaths) {
    await copyFile(
      join(current.sourceRoot, path),
      join(current.output, path),
      constants.COPYFILE_EXCL,
    );
  }
  await writeFile(
    join(current.output, "custody.json"),
    JSON.stringify(
      {
        schemaVersion: 1,
        kind: "ordinary-owner-lock-preparation",
        identity: current.identity,
        inputLocks: before["locks"],
        outputLocks: after,
        changedPaths,
        owner: "tools/release-profile.mts::refreshVersionLocks",
        generated,
        packagePublication: false,
        sourceQualification: false,
        acceptedTarget: null,
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
}

async function verify(): Promise<void> {
  const current = await context();
  const before = await readInput(current);
  const custody = record(
    JSON.parse(await readFile(join(current.output, "custody.json"), "utf8")) as unknown,
  );
  assert.deepEqual(custody["identity"], current.identity);
  assert.deepEqual(custody["inputLocks"], before["locks"]);
  assert.deepEqual(custody["changedPaths"], assertOnlyGeneratedChanges(current));
  const sourceLocks = await lockDigests(current.sourceRoot);
  assert.deepEqual(custody["outputLocks"], sourceLocks);
  assert.deepEqual(await lockDigests(current.output), sourceLocks);
  assert.equal(custody["packagePublication"], false);
  assert.equal(custody["sourceQualification"], false);
  assert.equal(custody["acceptedTarget"], null);
}

const [operation] = process.argv.slice(2);
assert.equal(process.argv.length, 3);
if (operation === "capture") {
  await capture();
} else if (operation === "refresh") {
  await refresh();
} else if (operation === "verify") {
  await verify();
} else {
  throw new Error("Usage: prepare-policy33-locks.ts (capture|refresh|verify)");
}
