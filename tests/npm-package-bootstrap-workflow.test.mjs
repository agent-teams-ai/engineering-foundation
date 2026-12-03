import { assertOrdered } from "./support/npm-bootstrap-recovery-fixtures.ts";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

import { parse as parseYaml } from "yaml";

import { reconcileGithubTagRelease } from "../scripts/github-release-reconciliation.mjs";
import { PUBLISHABLE_PACKAGE_CATALOG } from "../scripts/publishable-packages.mjs";
import { repositorySourceRoot } from "./support/repository-source.ts";

const repositoryRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const pnpmHooks = createRequire(import.meta.url)("../.pnpmfile.cjs").hooks;

test("bootstrap CLI runs before build in a clean source checkout", async (context) => {
  const created = await mkdtemp(join(tmpdir(), "TEST-bootstrap-no-dist #"));
  context.after(() => rm(created, { recursive: true, force: true }));
  const temporary = await realpath(created);
  await cp(join(repositoryRoot, "scripts"), join(temporary, "scripts"), { recursive: true });
  // Tracked private source remains available before any dependency installation.
  await mkdir(join(temporary, "tools"));
  for (const path of ["git-environment.ts", "profile-root.mts", "runtime-policy.mts"]) {
    await cp(join(repositoryRoot, "tools", path), join(temporary, "tools", path));
  }
  await assert.rejects(readdir(join(temporary, "node_modules")), { code: "ENOENT" });
  for (const { root, manifestPath } of PUBLISHABLE_PACKAGE_CATALOG) {
    await mkdir(join(temporary, root), { recursive: true });
    await cp(join(repositoryRoot, manifestPath), join(temporary, manifestPath));
    assert.deepEqual(await readdir(join(temporary, root)), ["package.json"]);
  }
  const catalogPath = "architecture/foundation/npm-package-bootstrap.json";
  const catalog = JSON.parse(await readFile(join(repositoryRoot, catalogPath), "utf8"));
  const approved = structuredClone(catalog.packages[0]);
  // Test-only authority: the real release handler must reject before any fetch or audit.
  const candidate = catalog.packages[0];
  candidate.state = "candidate";
  candidate.approval = null;
  await mkdir(dirname(join(temporary, catalogPath)), { recursive: true });
  await writeFile(join(temporary, catalogPath), JSON.stringify(catalog));
  await cp(
    join(repositoryRoot, "tests/fixtures/npm-package-bootstrap/scripts/deny-external-io.mjs"),
    join(temporary, "deny-external-io.mjs"),
  );
  const run = (args) =>
    spawnSync(
      process.execPath,
      [
        "--import",
        pathToFileURL(join(temporary, "deny-external-io.mjs")).href,
        join(temporary, "scripts/npm-package-bootstrap-cli.mjs"),
        ...args,
      ],
      {
        cwd: temporary,
        encoding: "utf8",
        env: { HOME: temporary, PATH: "", SystemRoot: process.env.SystemRoot ?? "" },
        timeout: 10_000,
        maxBuffer: 1024 * 1024,
      },
    );
  await context.test("token-window succeeds without generated packages", () => {
    const result = run([
      "token-window",
      "2026-09-07T00:00:00Z",
      "2026-09-08T00:00:00Z",
      "2026-09-07T12:00:00Z",
    ]);
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr, "");
  });
  await context.test("check-release refuses a candidate before external I/O", () => {
    const result = run(["check-release"]);
    assert.equal(result.error, undefined);
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, "");
    assert.ok(
      result.stderr.includes(
        `Error: npm package bootstrap refused: ${candidate.name} cannot advance beyond ` +
          `${candidate.bootstrapVersion} before reviewed bootstrap approval.`,
      ),
      result.stderr,
    );
    assert.doesNotMatch(result.stderr, /ERR_MODULE_NOT_FOUND|TEST external I\/O/u);
  });
  await context.test("prepare succeeds before dependencies are installed", async () => {
    const preparationCatalog = structuredClone(catalog);
    preparationCatalog.packages[0] = { ...approved, state: "approved" };
    await writeFile(join(temporary, catalogPath), JSON.stringify(preparationCatalog));
    const manifestPath = join(temporary, approved.manifestPath);
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    await writeFile(
      manifestPath,
      JSON.stringify({ ...manifest, version: approved.bootstrapVersion }),
    );
    const outputPath = join(temporary, "prepared.env");
    const result = run(["prepare", approved.id, outputPath, "a".repeat(40)]);
    assert.equal(result.error, undefined);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr, "");
    assert.match(await readFile(outputPath, "utf8"), /version=0\.0\.0\n/u);
    await assert.rejects(readdir(join(temporary, "node_modules")), { code: "ENOENT" });
  });
});

test("pnpm packing canonicalizes publish-manifest key order", () => {
  const input = {
    version: "0.0.0",
    name: "@fixture/package",
    dependencies: { zeta: "1.0.0", alpha: "1.0.0", "@fixture/core": "1.0.0" },
  };
  const packed = pnpmHooks.beforePacking(input);

  assert.deepEqual(Object.keys(packed), ["dependencies", "name", "version"]);
  assert.deepEqual(Object.keys(packed.dependencies), ["@fixture/core", "alpha", "zeta"]);
  assert.deepEqual(Object.keys(input.dependencies), ["zeta", "alpha", "@fixture/core"]);
});

async function workflow(name) {
  return parseYaml(await readFile(join(repositoryRoot, ".github", "workflows", name), "utf8"));
}

function assertBootstrapExecution({
  job,
  install,
  publish,
  reuseProof,
  postconditions,
  quarantineProof,
  quarantinePostconditions,
  reconcile,
  registrySource,
  cliSource,
  packTestSupportSource,
}) {
  assert.equal(job["timeout-minutes"], 45);
  assert.equal(job.steps.filter(({ run }) => run === "pnpm check").length, 0);
  assert.equal(
    job.steps[install + 1].run,
    "pnpm --filter @agent-teams/engineering-foundation build",
  );
  assert.equal(
    job.steps[install + 1].if,
    "${{ steps.authority.outputs.mode == 'existing-artifact-only' }}",
  );
  assert.equal(job.steps[install + 2].run, "pnpm build");
  assert.equal(
    job.steps[install + 2].if,
    "${{ steps.authority.outputs.mode == 'publish-capable' }}",
  );
  assert.equal(
    job.steps.find(({ id }) => id === "pack").if,
    "${{ steps.authority.outputs.mode == 'publish-capable' }}",
  );
  assert.match(
    job.steps.find(({ id }) => id === "pack").run,
    /node scripts\/prepare-package\.mjs[\s\S]*pnpm --filter/u,
  );
  assert.equal(
    job.steps.find(({ id }) => id === "pack")["working-directory"],
    ".worker-tmp/profiles/node-${{ inputs.expected_commit }}",
  );
  assert.equal(
    job.if,
    "${{ vars.NPM_PACKAGE_BOOTSTRAP_ENABLED == 'true' && github.ref == 'refs/heads/main' && github.sha == inputs.expected_commit }}",
  );
  assert.equal(job.env.NPM_TOKEN, undefined);
  assert.equal(job.env.NODE_AUTH_TOKEN, undefined);
  assert.equal(publish.env.NODE_AUTH_TOKEN, "${{ secrets.NPM_PACKAGE_BOOTSTRAP_TOKEN }}");
  assert.equal(job.steps.filter(({ env }) => env?.NODE_AUTH_TOKEN !== undefined).length, 1);
  assert.match(publish.run, /test "\$\{NODE_AUTH_TOKEN\}" != ""/u);
  assert.match(publish.run, /npm_token="\$\{NODE_AUTH_TOKEN\}"\s+unset NODE_AUTH_TOKEN/u);
  assert.match(publish.run, /NODE_AUTH_TOKEN="\$\{npm_token\}"[\s\\]+npm publish/u);
  assert.doesNotMatch(publish.run, /npm dist-tag/u);
  assert.match(publish.run, /NODE_AUTH_TOKEN="\$\{npm_token\}"[\s\\]+npm deprecate/u);
  assert.match(publish.run, /git ls-remote --exit-code origin refs\/heads\/main/u);
  assert.match(publish.run, /assert_token_window/u);
  assert.match(publish.run, /quarantine-final-proof/u);
  assert.match(
    publish.run,
    /npm publish "\$\{ARCHIVE_PATH\}" --tag bootstrap --provenance --ignore-scripts/u,
  );
  assert.match(publish.run, /mutation-proof/u);
  assert.match(publish.run, /npm deprecate "\$\{PACKAGE_TAG\}"/u);
  const quarantineBranch = publish.run.slice(
    publish.run.indexOf('if [[ "${OPERATION}" == "quarantine" ]]'),
    publish.run.indexOf('test "${OPERATION}" = "bootstrap"'),
  );
  const publishBranch = publish.run.slice(
    publish.run.indexOf(
      'elif [[ "${BOOTSTRAP_MODE}" == "publish-capable" && "${REGISTRY_ACTION}" == "publish" ]]',
    ),
    publish.run.indexOf('elif [[ "${REGISTRY_ACTION}" != "reuse" ]]'),
  );
  const postPublishBranch = publish.run.slice(publish.run.indexOf("mutation-proof"));
  assertOrdered(quarantineBranch, [
    "assert_fresh_main_bounded",
    "quarantine-final-proof",
    "assert_fresh_main",
    "assert_token_window",
    "npm deprecate",
  ]);
  assertOrdered(publishBranch, [
    "assert_fresh_main_bounded",
    "registry-final-preflight",
    "assert_fresh_main",
    "assert_token_window",
    "npm publish",
  ]);
  assertOrdered(postPublishBranch, [
    "mutation-proof",
    "assert_fresh_main_bounded",
    "quarantine-final-proof",
    "assert_fresh_main",
    "assert_token_window",
    "npm deprecate",
  ]);
  assert.match(
    cliSource,
    /"registry-final-preflight": \(args\) => registryPreflight\(args, \{ attempts: 1 \}\)/u,
  );
  assert.match(cliSource, /"quarantine-final-proof"[\s\S]*?\{ attempts: 1 \}/u);
  assert.match(reuseProof.if, /steps\.registry\.outputs\.action == 'reuse'/u);
  assert.equal(reuseProof.env.NODE_AUTH_TOKEN, undefined);
  assert.match(reuseProof.run, /reuse-proof/u);
  assert.ok(job.steps.indexOf(reuseProof) < job.steps.indexOf(publish));
  assert.match(quarantineProof.if, /inputs\.operation == 'quarantine'/u);
  assert.equal(quarantineProof.env.NODE_AUTH_TOKEN, undefined);
  assert.match(quarantineProof.run, /quarantine-proof/u);
  assert.ok(job.steps.indexOf(quarantineProof) < job.steps.indexOf(publish));
  assert.match(postconditions.run, /postconditions/u);
  assert.match(postconditions.if, /inputs\.operation == 'bootstrap'/u);
  assert.match(quarantinePostconditions.run, /quarantine-postconditions/u);
  assert.match(reconcile.if, /inputs\.operation == 'bootstrap'/u);
  assert.match(registrySource, /"audit", "signatures", "--json", "--include-attestations"/u);
  assert.match(registrySource, /`--@agent-teams:registry=\$\{registry\}`/u);
  assert.match(registrySource, /runNpmCommand/u);
  assert.doesNotMatch(registrySource, /execFile|npm\.cmd/u);
  assert.doesNotMatch(
    packTestSupportSource,
    /^import .*windows-managed-process/u,
    "pre-build release guards must not resolve built Windows adapters during module loading",
  );
  assert.match(
    packTestSupportSource,
    /process\.platform !== "win32"[\s\S]*?await import\([\s\S]*?windows-managed-process\.js/u,
  );
}

async function assertLocalWriterEvidence() {
  const localEvidenceSource = await readFile(
    join(repositoryRoot, "scripts", "npm-package-bootstrap-local-evidence.mjs"),
    "utf8",
  );
  assert.match(
    localEvidenceSource,
    /import \{ preparePackages \} from "\.\/prepare-package\.mjs";/u,
  );
  assert.match(localEvidenceSource, /await preparePackages\(\);/u);
  assert.match(localEvidenceSource, /npm-package-bootstrap-writer-evidence/u);
}

test("generic npm bootstrap is manual, token-bounded, idempotent, and provenance-verified", async () => {
  const bootstrap = await workflow("npm-package-bootstrap.yml");
  const source = await readFile(
    join(repositoryRoot, ".github", "workflows", "npm-package-bootstrap.yml"),
    "utf8",
  );
  const registrySource = await readFile(
    join(repositoryRoot, "scripts", "npm-package-bootstrap-registry.mjs"),
    "utf8",
  );
  const cliSource = await readFile(
    join(repositoryRoot, "scripts", "npm-package-bootstrap-cli.mjs"),
    "utf8",
  );
  const packTestSupportSource = await readFile(
    join(repositoryRoot, "scripts", "pack-test-support.mjs"),
    "utf8",
  );
  const ci = await workflow("ci.yml");
  const release = await workflow("release.yml");
  const repositoryManifest = JSON.parse(
    await readFile(join(await repositorySourceRoot(), "package.json"), "utf8"),
  );
  const job = bootstrap.jobs.bootstrap;
  const ciWriter = ci.jobs["linux-package"];
  const publish = job.steps.find(
    ({ name }) => name === "Publish, resume, or quarantine the exact bootstrap artifact",
  );
  const postconditions = job.steps.find(
    ({ name }) => name === "Prove registry postconditions and provenance",
  );
  const reuseProof = job.steps.find(
    ({ name }) => name === "Prove an existing artifact before reuse",
  );
  const quarantineProof = job.steps.find(
    ({ name }) => name === "Prove an exact uncertain artifact before quarantine",
  );
  const quarantinePostconditions = job.steps.find(
    ({ name }) => name === "Prove quarantine postconditions",
  );
  const reconcile = bootstrap.jobs["reconcile-github"];
  const reconcileStep = reconcile.steps.find(
    ({ name }) => name === "Create or reuse the exact tag and prerelease",
  );

  assert.deepEqual(Object.keys(bootstrap.on), ["workflow_dispatch"]);
  assert.equal(bootstrap.on.workflow_dispatch.inputs.package_id.type, "string");
  assert.equal(bootstrap.on.workflow_dispatch.inputs.package_id.options, undefined);
  assert.deepEqual(bootstrap.on.workflow_dispatch.inputs.operation.options, [
    "bootstrap",
    "quarantine",
  ]);
  assert.equal(bootstrap.on.workflow_dispatch.inputs.expected_commit.required, true);
  assert.equal(bootstrap.on.workflow_dispatch.inputs.token_created_at.required, true);
  assert.equal(bootstrap.on.workflow_dispatch.inputs.token_expires_at.required, true);
  assert.deepEqual(bootstrap.permissions, { contents: "read" });
  assert.deepEqual(job.permissions, { actions: "read", contents: "read", "id-token": "write" });
  assert.equal(job.environment, "npm-package-bootstrap");
  assert.equal(job["runs-on"], "ubuntu-24.04");
  assert.equal(ciWriter["runs-on"], job["runs-on"]);
  assert.equal(repositoryManifest.packageManager, "bun@1.4.3");
  const pnpmSetup = job.steps.find(({ uses }) => uses?.startsWith("pnpm/setup@"));
  const defaultNode = job.steps.find(
    ({ with: inputs }) => inputs?.["node-version-file"] === ".node-version",
  );
  assert.equal(pnpmSetup.with.version, "11.28.10");
  assert.equal(pnpmSetup.with.install, false);
  // CI also has an explicit Node 24 setup, so select its default setup-node step by its setting, not by index.
  const ciDefaultNode = ciWriter.steps.find(
    ({ uses, with: inputs }) =>
      uses?.startsWith("actions/setup-node@") && inputs?.["node-version-file"] === ".node-version",
  );
  assert.ok(
    ciDefaultNode,
    "CI writer must select the repository default Node through .node-version",
  );
  assert.equal(ciDefaultNode.with["node-version-file"], defaultNode.with["node-version-file"]);
  // The tests are not re-run in the privileged job: the exact commit must have a green CI run, proven before any install.
  const proof = job.steps.findIndex(
    ({ run }) => run === 'node scripts/npm-package-bootstrap-ci-proof-cli.mjs "${EXPECTED_COMMIT}"',
  );
  const install = job.steps.findIndex(
    ({ run }) => run === "node tools/dev.mts --profile node install",
  );
  const authority = job.steps.findIndex(({ id }) => id === "authority");
  assert.ok(authority >= 0 && authority < proof && proof < install);
  assert.equal(job.steps[proof].env.EXPECTED_COMMIT, "${{ inputs.expected_commit }}");
  assert.equal(job.steps[proof].env.GH_TOKEN, "${{ github.token }}");
  // The workflow token is exposed to the proof step only, never to the job or to another step.
  assert.equal(job.env.GH_TOKEN, undefined);
  assert.deepEqual(
    job.steps.flatMap(({ env }, index) => (env?.GH_TOKEN === undefined ? [] : [index])),
    [proof],
  );
  assertBootstrapExecution({
    job,
    install,
    publish,
    reuseProof,
    postconditions,
    quarantineProof,
    quarantinePostconditions,
    reconcile,
    registrySource,
    cliSource,
    packTestSupportSource,
  });
  assert.equal(reconcile.needs, "bootstrap");
  assert.equal(
    reconcile.if,
    "${{ vars.NPM_PACKAGE_BOOTSTRAP_ENABLED == 'true' && inputs.operation == 'bootstrap' && github.ref == 'refs/heads/main' && github.sha == inputs.expected_commit }}",
  );
  assert.deepEqual(reconcile.permissions, { contents: "write" });
  assert.match(reconcile.steps[0].uses, /^actions\/checkout@[a-f0-9]{40}$/u);
  assert.equal(reconcile.steps[0].with.ref, "${{ inputs.expected_commit }}");
  assert.equal(reconcile.steps[0].with["persist-credentials"], false);
  assert.match(reconcile.steps[1].uses, /^actions\/setup-node@[a-f0-9]{40}$/u);
  assert.equal(reconcile.steps[1].with["node-version-file"], ".node-version");
  assert.equal(reconcileStep.env.GH_TOKEN, "${{ github.token }}");
  assert.equal(reconcileStep.env.NODE_AUTH_TOKEN, undefined);
  assert.match(reconcileStep.run, /scripts\/github-release-reconciliation\.mjs/u);
  assert.match(
    reconcileStep.run,
    /"\$\{TAG\}" "\$\{TITLE\}" "\$\{BODY\}" true "\$\{PUBLISHED_COMMIT\}" "\$\{EXPECTED_COMMIT\}"/u,
  );
  assert.doesNotMatch(reconcileStep.run, /gh api|git\/ref\/tags|releases\/tags/u);
  assert.doesNotMatch(source, /on:\s*\n\s+push:/u);
  assert.doesNotMatch(source, /docs-protocol-bootstrap/u);
  assert.equal(
    release.jobs.release.steps.find(
      ({ name }) => name === "Guard public package bootstrap baselines",
    ).run,
    "node scripts/npm-package-bootstrap-cli.mjs check-release",
  );
  assert.ok(
    ci.jobs["linux-package"].steps.some(
      ({ run }) =>
        run ===
        'node scripts/npm-package-bootstrap-local-evidence.mjs --output "${RUNNER_TEMP}/npm-package-bootstrap-writer-evidence"',
    ),
  );
  assert.ok(
    ci.jobs["linux-package"].steps.some(
      ({ uses, if: condition }) =>
        uses?.startsWith("actions/upload-artifact@") && condition === "${{ always() }}",
    ),
  );
  const writerStep = ciWriter.steps.find(
    ({ name }) => name === "Verify approved bootstrap writer evidence",
  );
  assert.equal(writerStep.env.AGENT_TEAMS_FOUNDATION_SOURCE_ROOT, "${{ github.workspace }}");
  const packageCheckout = ciWriter.steps.find(({ uses }) => uses?.startsWith("actions/checkout@"));
  assert.equal(packageCheckout.with["fetch-depth"], 0);
  await assertLocalWriterEvidence();
});

test("shared reconciliation resolves annotated tags and re-reads final exact state", async () => {
  const commit = "a".repeat(40);
  const annotated = "b".repeat(40);
  const policy = {
    body: "Bootstrap-only artifact. Do not adopt.",
    prerelease: true,
    tag: "@agent-teams/docs-protocol-mcp@0.0.0",
    title: "@agent-teams/docs-protocol-mcp 0.0.0 bootstrap",
  };
  const ref = { object: { sha: annotated, type: "tag" } };
  const release = {
    body: policy.body,
    draft: false,
    name: policy.title,
    prerelease: true,
    tag_name: policy.tag,
  };
  let refReads = 0;
  let releaseReads = 0;
  const request = (args) => {
    const route = args[0];
    if (route.includes("/git/ref/tags/")) {
      refReads += 1;
      return ref;
    }
    if (route.endsWith(`/git/tags/${annotated}`)) {
      return { object: { sha: commit, type: "commit" } };
    }
    if (route.includes("/releases/tags/")) {
      releaseReads += 1;
      return release;
    }
    throw new Error(`Unexpected fake GitHub route: ${route}`);
  };

  assert.deepEqual(
    await reconcileGithubTagRelease(policy, commit, {
      expectedMainCommit: "c".repeat(40),
      repository: "agent-teams-ai/engineering-foundation",
      request,
    }),
    { ...policy, commit },
  );
  assert.equal(refReads, 2);
  assert.equal(releaseReads, 2);
});

test("shared reconciliation blocks a missing tag when protected main advanced", async () => {
  const commit = "a".repeat(40);
  let writes = 0;
  const request = (args) => {
    const route = args[0] === "--method" ? args[2] : args[0];
    if (route.includes("/git/ref/tags/")) {
      return;
    }
    if (route.endsWith("/git/ref/heads/main")) {
      return {
        object: { sha: "b".repeat(40), type: "commit" },
        ref: "refs/heads/main",
      };
    }
    if (args[0] === "--method") {
      writes += 1;
    }
    throw new Error(`Unexpected fake GitHub route: ${route}`);
  };

  await assert.rejects(
    reconcileGithubTagRelease(
      {
        body: "Bootstrap-only artifact. Do not adopt.",
        prerelease: true,
        tag: "@agent-teams/docs-protocol-mcp@0.0.0",
        title: "@agent-teams/docs-protocol-mcp 0.0.0 bootstrap",
      },
      commit,
      {
        expectedMainCommit: commit,
        repository: "agent-teams-ai/engineering-foundation",
        request,
      },
    ),
    /protected main advanced/u,
  );
  assert.equal(writes, 0);
});

test("shared reconciliation rejects tag drift on its final read", async () => {
  const commit = "a".repeat(40);
  let reads = 0;
  const policy = {
    body: "Bootstrap-only artifact. Do not adopt.",
    prerelease: true,
    tag: "@agent-teams/docs-protocol-mcp@0.0.0",
    title: "@agent-teams/docs-protocol-mcp 0.0.0 bootstrap",
  };
  const request = (args) => {
    const route = args[0];
    if (route.includes("/git/ref/tags/")) {
      reads += 1;
      return { object: { sha: reads === 1 ? commit : "b".repeat(40), type: "commit" } };
    }
    if (route.includes("/releases/tags/")) {
      return {
        body: policy.body,
        draft: false,
        name: policy.title,
        prerelease: true,
        tag_name: policy.tag,
      };
    }
    throw new Error(`Unexpected fake GitHub route: ${route}`);
  };

  await assert.rejects(
    reconcileGithubTagRelease(policy, commit, {
      repository: "agent-teams-ai/engineering-foundation",
      request,
    }),
    /Final .* not bound to the trusted release commit/u,
  );
  assert.equal(reads, 2);
});
