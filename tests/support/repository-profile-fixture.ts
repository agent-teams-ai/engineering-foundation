import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { withoutGitRepositorySelectors } from "../../tools/git-environment.ts";

interface ProfileObservation {
  readonly operation: string;
  readonly profileRoot: string;
  readonly sourceRoot: string;
  readonly sourceSha: string;
  readonly runtime: string;
  readonly node: string;
  readonly cwd: string;
  readonly selectors: readonly string[];
  readonly preserved: string;
  readonly nxDaemon: string;
}

export async function changedProfileFixture(t: TestContext) {
  const root = await realpath(await mkdtemp(join(tmpdir(), "foundation-changed-profile-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  const source = fileURLToPath(new URL("../..", import.meta.url));
  for (const path of [
    "tools/check-changed-repository.ts",
    "tools/executable-policy.mts",
    "tools/git-environment.ts",
    "tools/profile-root.mts",
    "tools/runtime-policy.mts",
    "packages/engineering-foundation/src/process-execution/node-runtime-verifier.ts",
  ]) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await copyFile(join(source, path), join(root, path));
  }
  await writeFile(join(root, "package.json"), '{"type":"module"}\n');
  await writeFile(join(root, ".gitignore"), ".worker-tmp/\nobservations.jsonl\n");
  // The boundary probe observes the real wrapper's child requests. Actual projection
  // receipts and package installation remain covered by the existing profile-owner tests.
  await writeFile(
    join(root, "tools/dev.mts"),
    [
      'import assert from "node:assert/strict";',
      'import { appendFile, readFile, rm, mkdir, symlink, writeFile } from "node:fs/promises";',
      'import { join } from "node:path";',
      'const operation = process.argv[4], profileRoot = process.env["AGENT_TEAMS_FOUNDATION_PROFILE_ROOT"];',
      'assert.deepEqual(process.argv.slice(2), ["--profile", "node", operation]);',
      'await appendFile("observations.jsonl", JSON.stringify({ operation, profileRoot,',
      'sourceRoot: process.env["AGENT_TEAMS_FOUNDATION_SOURCE_ROOT"], sourceSha: process.env["AGENT_TEAMS_FOUNDATION_SOURCE_SHA"],',
      'runtime: process.env["AGENT_TEAMS_FOUNDATION_RUNTIME_PROFILE"], node: process.env["AGENT_TEAMS_FOUNDATION_NODE_EXECUTABLE"],',
      "cwd: process.cwd(), selectors: Object.keys(process.env).filter(key => /^(?:GIT_DIR|GIT_WORK_TREE|GIT_INDEX_FILE|GIT_CONFIG_(?:COUNT|KEY_0|VALUE_0))$/u.test(key)),",
      'preserved: process.env["C1_TEST_PRESERVED"], nxDaemon: process.env["NX_DAEMON"] }) + "\\n");',
      "process.stdout.write(`observed ${operation}\\n`);",
      'if (operation === "install") {',
      "await rm(profileRoot, { recursive: true, force: true }); await mkdir(profileRoot);",
      'await writeFile(join(profileRoot, "installed.marker"), "installed by boundary probe");',
      'await writeFile(join(profileRoot, "generated-source.ts"), "export const temporary = true;\\n");',
      'await symlink(join(process.cwd(), ".worker-tmp/profiles/operator-profile"), join(profileRoot, "generated-link"), process.platform === "win32" ? "junction" : "dir");',
      'if (process.env["C1_TEST_WAIT_FOR_SIGNAL"] === "1") {',
      // Signal listeners do not keep Node alive while its top-level await is pending.
      "const keepAlive = setInterval(() => {}, 1_000);",
      "try {",
      'await new Promise(fulfill => { process.once("SIGTERM", fulfill); process.stdout.write("ready\\n"); });',
      "} finally { clearInterval(keepAlive); }",
      '} else if (process.env["C1_TEST_INSTALL_SIGNAL"] === "1") { process.kill(process.pid, "SIGTERM"); }',
      'process.exitCode = Number(process.env["C1_TEST_INSTALL_STATUS"] ?? 0);',
      "} else {",
      'assert.equal(await readFile(join(profileRoot, "installed.marker"), "utf8"), "installed by boundary probe");',
      'if (process.env["C1_TEST_LARGE_OUTPUT"] === "1") { process.stdout.write("x".repeat(2 * 1024 * 1024)); }',
      'if (process.env["C1_TEST_UNSAFE_PROFILE"] === "1") {',
      "await rm(profileRoot, { recursive: true, force: true });",
      'await symlink(join(process.cwd(), ".worker-tmp/profiles/operator-profile"), profileRoot, process.platform === "win32" ? "junction" : "dir");',
      "}",
      'process.exitCode = Number(process.env["C1_TEST_CHECK_STATUS"] ?? 0);',
      "}",
    ].join("\n"),
  );
  const git = (...args: string[]) => {
    const result = spawnSync("git", args, {
      cwd: root,
      encoding: "utf8",
      env: withoutGitRepositorySelectors(),
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  git("init", "--quiet", "--initial-branch=main");
  git("add", "--all");
  git(
    "-c",
    "user.name=Foundation TEST",
    "-c",
    "user.email=test@agent-teams.invalid",
    "commit",
    "-qm",
    "test: initialize",
  );
  const sourceSha = git("rev-parse", "HEAD");
  const existing = join(root, ".worker-tmp/profiles/operator-profile");
  await mkdir(existing, { recursive: true });
  await writeFile(join(existing, "operator.marker"), "do not replace");
  const environment = {
    ...withoutGitRepositorySelectors(),
    AGENT_TEAMS_FOUNDATION_PROFILE_ROOT: existing,
    AGENT_TEAMS_FOUNDATION_SOURCE_ROOT: join(root, "foreign-source"),
    AGENT_TEAMS_FOUNDATION_SOURCE_SHA: "0".repeat(40),
    AGENT_TEAMS_FOUNDATION_RUNTIME_PROFILE: "bun",
    AGENT_TEAMS_FOUNDATION_NODE_EXECUTABLE: process.execPath,
    GIT_DIR: join(root, "foreign.git"),
    GIT_WORK_TREE: join(root, "foreign-source"),
    GIT_INDEX_FILE: join(root, "foreign-index"),
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "core.worktree",
    GIT_CONFIG_VALUE_0: join(root, "foreign-source"),
    C1_TEST_PRESERVED: "keep",
    NX_DAEMON: "true",
  };
  const entry = join(root, "tools/check-changed-repository.ts");
  const observations = async (): Promise<ProfileObservation[]> =>
    (await readFile(join(root, "observations.jsonl"), "utf8"))
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as ProfileObservation);
  return { root, entry, sourceSha, existing, environment, observations };
}

export function runChangedProfile(
  fixture: Awaited<ReturnType<typeof changedProfileFixture>>,
  overrides: NodeJS.ProcessEnv = {},
): Promise<number | null> {
  return new Promise((_resolve, reject) => {
    const child = spawn(process.execPath, [fixture.entry], {
      cwd: fixture.root,
      env: { ...fixture.environment, ...overrides },
      stdio: ["ignore", "pipe", "pipe"],
    });
    let stderr = "";
    child.stdout.resume();
    child.stderr.setEncoding("utf8").on("data", (text: string) => {
      stderr += text;
    });
    child.once("error", reject);
    child.once("exit", (code, signal) => {
      assert.equal(signal, null, stderr);
      _resolve(code);
    });
  });
}
