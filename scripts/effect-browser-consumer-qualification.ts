import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { dirname, join, sep } from "node:path";
import { parse, stringify } from "yaml";
import { assertExplicitSourceGitAuthority } from "../tools/profile-root.mts";
import {
  assertInstalledEffectFixtureDependencies,
  type EffectBrowserInputs,
  type EffectFixtureDependencies,
} from "./effect-fixture-dependencies.ts";
import { readEffectFixtureRegularFile } from "./effect-fixture-payload.ts";
import { readQualifiedReleaseArtifact } from "./pack-artifact-archive.mjs";
import { captureFailure, createPnpmRunner, runCommand } from "./pack-test-support.mjs";
import type { QualifiedArchives } from "./package-artifact-custody.mts";
import {
  verifyInstalledTargetPayload,
  verifyPnpmTargetIntegrity,
} from "./registry-installed-package-qualification.mjs";

const fixturePrefix = "tests/fixtures/effect-consumer/";
const artifactNames = [
  "@agent-teams/engineering-foundation",
  "@agent-teams/document-authoring",
  "@agent-teams/repository-mutation",
  "stack-toolchain",
] as const;

interface QualificationInput {
  readonly artifacts: QualifiedArchives;
  readonly repositoryRoot: string;
  readonly temporaryRoot: string;
  readonly packageManager: string;
  readonly effectDependencies: EffectFixtureDependencies;
  readonly browserInputs: EffectBrowserInputs;
  readonly registry?: { readonly url: string; readonly userConfigPath: string };
}

function record(value: unknown): Record<string, unknown> {
  assert.ok(value !== null && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
}

function records(value: unknown): Record<string, unknown>[] {
  assert.ok(Array.isArray(value));
  return value.map(record);
}

function json(text: string): Record<string, unknown> {
  return record(JSON.parse(text));
}

function digest(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

export async function copyEffectBrowserFixture(
  root: string,
  repositoryRoot: string,
  requestedSourceRoot: string,
) {
  // Use the existing Git authority, not inherited repository selectors or a
  // source-root argument to the shared process runner.
  const authority = await assertExplicitSourceGitAuthority(requestedSourceRoot);
  const sourceRoot = authority.sourceRoot;
  const listing = await runCommand(
    "git",
    ["ls-files", "-z", "--", fixturePrefix],
    sourceRoot,
    { environment: authority.environment },
  );
  assert.equal(typeof listing.stdout, "string");
  const stdout: string = listing.stdout;
  const paths = stdout.split("\0").filter(Boolean).toSorted();
  assert.ok(paths.length > 0 && paths.length <= 100);
  assert.equal(new Set(paths).size, paths.length);
  const inventory = [];
  for (const path of paths) {
    assert.ok(path.startsWith(fixturePrefix));
    const leaf = path.slice(fixturePrefix.length);
    assert.ok(leaf.split("/").every((part) => part !== "" && part !== "." && part !== ".."));
    const source = join(repositoryRoot, path);
    const original = join(sourceRoot, path);
    const bytes = await readEffectFixtureRegularFile(source);
    assert.deepEqual(
      bytes,
      await readEffectFixtureRegularFile(original),
      "Projected browser fixture differs from source",
    );
    const destination = join(root, leaf);
    await mkdir(dirname(destination), { recursive: true });
    await writeFile(destination, bytes, { flag: "wx" });
    inventory.push({ path: leaf, sha256: digest(bytes) });
  }
  assert.ok(inventory.some(({ path }) => path === "scripts/check-runtime.ts"));
  return inventory;
}

async function prepareManifest(root: string, input: QualificationInput) {
  const manifestPath = join(root, "package.json");
  const manifest = json((await readEffectFixtureRegularFile(manifestPath)).toString("utf8"));
  const dev = record(manifest["devDependencies"]);
  const overrides: Record<string, string> = {};
  const targets = [];
  for (const name of artifactNames) {
    const artifact = input.artifacts[name];
    assert.ok(artifact, "Missing qualified candidate: " + name);
    const target = await readQualifiedReleaseArtifact(artifact, {
      name,
      version: artifact.packageVersion,
    });
    targets.push(target);
    dev[name] = artifact.packageVersion;
    if (input.registry === undefined) {
      overrides[name] = "file:" + artifact.archivePath;
    }
  }
  manifest["packageManager"] = input.packageManager;
  manifest["devDependencies"] = {
    ...dev,
    ...input.browserInputs.pins,
    eslint: "10.16.0",
  };
  for (const [name, version] of Object.entries(input.effectDependencies.pins)) {
    assert.equal(record(manifest["dependencies"])[name] ?? dev[name], version);
  }
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  // pnpm accepts JSON as YAML. Only this disposable consumer owns these overrides.
  const workspace = {
    packages: [],
    // Keep generated bin entries verifiable as links to the admitted package files.
    preferSymlinkedExecutables: true,
    ...(input.registry === undefined ? { overrides } : {}),
  };
  await writeFile(join(root, "pnpm-workspace.yaml"), JSON.stringify(workspace, null, 2) + "\n");
  return targets;
}

function runner(root: string, input: QualificationInput) {
  const environment = {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([name]) => !/^(?:node_path|node_options|playwright_.*|npm_config_registry)$/iu.test(name),
      ),
    ),
    ...(input.registry === undefined
      ? {}
      : {
          NPM_CONFIG_REGISTRY: input.registry.url,
          NPM_CONFIG_USERCONFIG: input.registry.userConfigPath,
        }),
    PLAYWRIGHT_BROWSERS_PATH: input.browserInputs.browsersPath,
    FOUNDATION_EFFECT_BROWSER_RECEIPT: join(root, ".browser-qualification.json"),
  };
  const pnpm = createPnpmRunner();
  return (args: readonly string[]) => pnpm([...args], root, { environment, timeoutMs: 360_000 });
}

function outputObjects(stdout: string): Record<string, unknown>[] {
  // Public CLI reports are either one JSON line or a pretty-printed object.
  const lines = stdout.split("\n");
  const results: Record<string, unknown>[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    if (line === undefined || !line.startsWith("{")) {
      continue;
    }
    if (line !== "{") {
      try {
        results.push(json(line));
      } catch {
        // Ignore non-report output.
      }
      continue;
    }
    const end = lines.indexOf("}", index + 1);
    if (end < 0) {
      continue;
    }
    try {
      results.push(json(lines.slice(index, end + 1).join("\n")));
      index = end;
    } catch {
      // Ignore non-report output.
    }
  }
  return results;
}

type Run = ReturnType<typeof runner>;

async function failedCommand(run: Run, args: readonly string[]): Promise<string> {
  const failure: unknown = await captureFailure(() => run(args));
  const error = record(failure);
  assert.equal(error["code"], 1, "Expected a real nonzero consumer check, not a process failure");
  assert.equal(error["timedOut"], false);
  assert.equal(error["terminationConfirmed"], true);
  assert.equal(typeof error["stdout"], "string");
  assert.equal(typeof error["stderr"], "string");
  return String(error["stdout"]) + "\n" + String(error["stderr"]);
}

function failedRun(run: Run, script: string): Promise<string> {
  return failedCommand(run, ["run", script]);
}

const qualityDiagnosticArgs = [
  "exec",
  "agent-teams-foundation",
  "quality",
  "check",
  "--consumer",
  ".",
  "--format",
  "json",
] as const;

async function runPositiveCheck(run: Run) {
  try {
    return await run(["run", "check"]);
  } catch (error) {
    // Preserve the required literal route and observe structured lint evidence only on failure.
    if (
      error instanceof Error &&
      "stdout" in error &&
      typeof error.stdout === "string" &&
      error.stdout.includes("quality.source-coverage: violations")
    ) {
      try {
        process.stderr.write(await failedCommand(run, qualityDiagnosticArgs));
      } catch (diagnosticError) {
        throw new AggregateError([error, diagnosticError], "Consumer check and diagnostic failed", {
          cause: diagnosticError,
        });
      }
    }
    throw error;
  }
}

async function withMutation(
  root: string,
  path: string,
  change: (source: string) => string,
  action: () => Promise<void>,
) {
  const filename = join(root, path);
  const original = await readEffectFixtureRegularFile(filename);
  const next = change(original.toString("utf8"));
  assert.notEqual(next, original.toString("utf8"));
  await writeFile(filename, next);
  try {
    await action();
  } finally {
    await writeFile(filename, original);
    assert.deepEqual(await readEffectFixtureRegularFile(filename), original);
  }
}

function alterJson(source: string, action: (data: Record<string, unknown>) => void): string {
  const data = json(source);
  action(data);
  return JSON.stringify(data, null, 2) + "\n";
}

function gateReport(stdout: string) {
  // Distinguish QGR from other Foundation report schemas sharing version 1.
  const reports = outputObjects(stdout).filter(
    (item) =>
      item["reportSchemaVersion"] === 1 &&
      item["profileId"] === "full" &&
      Array.isArray(item["tasks"]),
  );
  const report = reports[0];
  assert.equal(reports.length, 1, "Expected exactly one mandatory full gate report");
  assert.ok(report);
  return report;
}

function qualityFindings(stdout: string) {
  const report = outputObjects(stdout).find((item) => Array.isArray(item["capabilities"]));
  assert.ok(report, "Quality gate did not emit its capability report");
  assert.notEqual(report["outcome"], "passed");
  return records(report["capabilities"]).flatMap((item) => records(item["diagnostics"]));
}

async function positive(root: string, run: Run) {
  const receiptPath = join(root, ".browser-qualification.json");
  await rm(receiptPath, { force: true });
  const result = await runPositiveCheck(run);
  const report = gateReport(result.stdout);
  assert.equal(report["outcome"], "passed");
  assert.deepEqual(
    records(report["tasks"])
      .map((task) => String(task["id"]) + ":" + String(task["outcome"]))
      .toSorted(),
    [
      "architecture:check:passed",
      "effect:check:passed",
      "runtime:check:passed",
      "typecheck:passed",
    ],
  );
  const receipt = json((await readEffectFixtureRegularFile(receiptPath)).toString("utf8"));
  await rm(receiptPath);
  assert.equal(receipt["driver"], "playwright-core@1.65.1");
  assert.equal(receipt["outcome"], "passed");
  assert.equal(receipt["browser"], "159.0.8154.6");
  assert.equal(Array.isArray(receipt["cases"]) && receipt["cases"].length, 14);
  return receipt;
}

async function checkOmission(root: string, run: Run) {
  await withMutation(
    root,
    "toolchain.config.json",
    (source) =>
      alterJson(source, (data) => {
        const typecheck = record(data["typecheck"]);
        assert.ok(Array.isArray(typecheck["projects"]));
        typecheck["projects"] = typecheck["projects"].filter(
          (project) => project !== "frontend/tsconfig.json",
        );
      }),
    async () => {
      // Remove the orphaned config too, not any of the retained production sources.
      const projectPath = join(root, "frontend/tsconfig.json");
      const project = await readEffectFixtureRegularFile(projectPath);
      await rm(projectPath);
      try {
        await failedRun(run, "check");
        const findings = qualityFindings(await failedCommand(run, qualityDiagnosticArgs));
        for (const path of ["frontend/client.ts", "frontend/index.ts", "frontend/session.ts"]) {
          assert.ok(
            findings.some(
              (finding) =>
                finding["ruleId"] === "quality.source-coverage.type-context" &&
                record(finding["location"])["path"] === path,
            ),
            "Missing production coverage rejection for " + path,
          );
        }
      } finally {
        await writeFile(projectPath, project, { flag: "wx" });
        assert.deepEqual(await readEffectFixtureRegularFile(projectPath), project);
      }
    },
  );
}

async function checkRoutes(root: string, run: Run) {
  await withMutation(
    root,
    "architecture/gates.yaml",
    (source) => {
      const data = record(parse(source));
      const profile = records(data["profiles"])[0];
      assert.ok(profile);
      profile["tasks"] = records(profile["tasks"]).filter((task) => task["id"] !== "effect:check");
      return stringify(data);
    },
    async () => assert.match(await failedRun(run, "check"), /Missing mandatory consumer gate/u),
  );
  for (const noOp of [false, true]) {
    await withMutation(
      root,
      "package.json",
      (source) =>
        alterJson(source, (data) => {
          const scripts = record(data["scripts"]);
          if (noOp) {
            scripts["effect:check"] = 'node -e "process.exit(0)"';
          } else {
            delete scripts["effect:check"];
          }
        }),
      async () =>
        assert.match(
          await failedRun(run, "check"),
          /Required consumer route changed: effect:check/u,
        ),
    );
  }
}

function requireFailedTask(stdout: string, id: string) {
  const tasks = records(gateReport(stdout)["tasks"]);
  assert.equal(tasks.find((task) => task["id"] === id)?.["outcome"], "failed");
  assert.equal(tasks.find((task) => task["id"] === "runtime:check")?.["outcome"], "blocked");
}

async function checkSourceBoundaries(root: string, run: Run) {
  for (const target of [
    { path: "../backend/sessions.ts", symbol: "prepareSessions" },
    { path: "../sdk/contract.ts", symbol: "sessionId" },
  ]) {
    await withMutation(
      root,
      "frontend/index.ts",
      (source) =>
        source + `\nexport { ${target.symbol} as forbiddenBoundary } from "${target.path}";\n`,
      async () => {
        const failed = await failedRun(run, "check");
        requireFailedTask(failed, "architecture:check");
        const observed = await failedRun(run, "architecture:check");
        const report = outputObjects(observed).find((item) => Array.isArray(item["capabilities"]));
        assert.ok(report);
        const diagnostics = records(report["capabilities"]).flatMap((item) =>
          records(item["diagnostics"]),
        );
        assert.ok(
          diagnostics.some((item) => record(item["location"])["path"] === "frontend/index.ts"),
        );
        assert.ok(observed.includes(target.path) || observed.includes(target.symbol));
      },
    );
  }
}

async function checkEffectDiagnostics(root: string, run: Run) {
  for (const mutation of [
    {
      path: "backend/index.ts",
      project: "backend/tsconfig.json",
      code: 377136,
      source:
        '\nimport { get as unstableGet } from "effect/http/HttpClient";\nexport const forbiddenUse: boolean = Boolean(unstableGet("https://example.invalid"));\n',
    },
    {
      path: "sdk/index.ts",
      project: "sdk/tsconfig.json",
      code: 377137,
      source:
        '\nimport type { HttpClient } from "effect/http/HttpClient";\n' +
        "/** @stability stable */\n" +
        "export interface ForbiddenLeak { readonly client: HttpClient; }\n",
    },
  ]) {
    await withMutation(
      root,
      mutation.path,
      (source) => source + mutation.source,
      async () => {
        requireFailedTask(await failedRun(run, "check"), "effect:check");
        const observed = await failedRun(run, "effect:check");
        const report = outputObjects(observed).find((item) => item["command"] === "effect:check");
        assert.ok(report);
        const details = record(report["details"]);
        assert.equal(details["outcome"], "diagnostics");
        const project = records(details["projects"]).find(
          (item) => item["project"] === mutation.project,
        );
        assert.ok(project, "Expected rejected compiler project");
        assert.equal(project["status"], "diagnostics");
        assert.ok(
          Array.isArray(project["diagnosticCodes"]) &&
            project["diagnosticCodes"].includes(mutation.code),
        );
      },
    );
  }
}

/** The existing packed/registry owners must call this for Linux x64 qualification. */
export async function qualifyEffectBrowserConsumer(input: QualificationInput): Promise<void> {
  assert.equal(process.platform, "linux");
  assert.equal(process.arch, "x64");
  assert.match(input.packageManager, /^pnpm@\d+\.\d+\.\d+$/u);
  const root = await mkdtemp(join(input.temporaryRoot, "effect-browser-consumer-"));
  const sourceRoot = process.env["AGENT_TEAMS_FOUNDATION_SOURCE_ROOT"];
  assert.ok(sourceRoot, "Browser qualification needs the exact tracked repository source");
  const inventory = await copyEffectBrowserFixture(root, input.repositoryRoot, sourceRoot);
  const targets = await prepareManifest(root, input);
  const run = runner(root, input);
  const args = [
    "install",
    "--ignore-scripts",
    "--strict-peer-dependencies",
    ...(input.registry === undefined
      ? []
      : ["--registry", input.registry.url, "--config.userconfig=" + input.registry.userConfigPath]),
  ];
  await run([...args, "--no-frozen-lockfile"]);
  const lock = await readEffectFixtureRegularFile(join(root, "pnpm-lock.yaml"));
  await run([...args, "--offline", "--frozen-lockfile"]);
  assert.deepEqual(await readEffectFixtureRegularFile(join(root, "pnpm-lock.yaml")), lock);
  const modules = await realpath(join(root, "node_modules"));
  for (const name of [
    ...Object.keys(input.effectDependencies.pins),
    ...Object.keys(input.browserInputs.pins),
  ]) {
    const resolved = await realpath(join(modules, ...name.split("/")));
    assert.ok(resolved.startsWith(modules + sep), "Fixture dependency escaped installed consumer");
  }
  for (const target of targets) {
    const name = String(record(target.manifest)["name"]);
    const installed = await realpath(join(modules, ...name.split("/")));
    assert.ok(installed.startsWith(modules + sep), "Artifact resolved outside consumer");
    await verifyInstalledTargetPayload(installed, target);
    if (input.registry !== undefined) {
      await verifyPnpmTargetIntegrity(root, target);
    }
  }
  await assertInstalledEffectFixtureDependencies(root, input.effectDependencies);
  await assertInstalledEffectFixtureDependencies(root, input.browserInputs, "pnpm-self-bins");
  await positive(root, run);
  await checkOmission(root, run);
  await checkRoutes(root, run);
  await checkSourceBoundaries(root, run);
  await checkEffectDiagnostics(root, run);
  const browser = await positive(root, run);
  assert.deepEqual(await readEffectFixtureRegularFile(join(root, "pnpm-lock.yaml")), lock);
  process.stdout.write(
    JSON.stringify({
      event: "effect-browser-consumer-qualification",
      mode: input.registry === undefined ? "packed" : "registry",
      sourceInventory: inventory,
      lockSha256: digest(lock),
      browser,
      negativeControls: [
        "omitted-frontend",
        "removed-task",
        "deleted-script",
        "no-op-script",
        "backend-edge",
        "sdk-deep-import",
        "unstable-use",
        "public-type-leak",
      ],
    }) + "\n",
  );
}
