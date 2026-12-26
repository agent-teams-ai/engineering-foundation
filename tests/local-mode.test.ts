import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { lstat, realpath, symlink, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { parseDocument } from "yaml";
import { LocalPackageLifecycle } from "../packages/engineering-foundation/dist/local-mode/application/service.js";
import { createNodeLocalPackageLifecyclePorts } from "../packages/engineering-foundation/dist/composition/local-mode-ports.js";
import {
  inspectConsumerManifest,
  inspectLockfile,
} from "../packages/engineering-foundation/dist/local-mode/application/consumer-policy.js";
import {
  FOUNDATION_PACKAGE_NAME,
  inspectFoundationMode,
} from "../packages/engineering-foundation/dist/local-mode/index.js";
import type { FoundationMode } from "../packages/engineering-foundation/dist/local-mode/index.js";
import { compileKnownFileTransactionPlan } from "../packages/repository-mutation/dist/index.js";
import { applyKnownFileTransaction } from "../packages/repository-mutation/dist/qualification/index.js";
import {
  COMMIT,
  createFixture,
  createPackage,
  writeJson,
  writeRegistryLock,
} from "./helpers/local-mode-fixture.ts";
import { registerLocalModeOwnedPortTests } from "./helpers/local-mode-owned-ports.mjs";

const strictDirectoryDurabilityTest = process.platform === "win32" ? test.skip : test;
const repositoryRoot = fileURLToPath(new URL("..", import.meta.url));
const cliPath = join(repositoryRoot, "packages", "engineering-foundation", "dist", "cli.js");

test("attaches, reports local evidence, and restores registry mode", async () => {
  const fixture = await createFixture();
  try {
    const unrelatedStatePath = join(
      fixture.consumerRoot,
      ".agent-teams-local",
      "unrelated-capability.json",
    );
    await writeJson(unrelatedStatePath, { ownedBy: "another-capability" });
    assert.equal((await fixture.service.status(fixture.consumerRoot)).mode, "REGISTRY");

    const attached = await fixture.service.attach(
      fixture.consumerRoot,
      fixture.targetRepositoryRoot,
    );
    assert.equal(attached.status.mode, "LOCAL");
    assert.equal(attached.status.linkState?.gitCommit, COMMIT);
    assert.equal(attached.status.linkState?.gitDirty, false);
    assert.equal(attached.status.sourceGitCommit, COMMIT);
    assert.equal(attached.status.sourceGitDirty, false);

    const exclude = await readFile(join(fixture.consumerRoot, ".git", "info", "exclude"), "utf8");
    assert.match(exclude, /^\.agent-teams-local\/$/mu);

    const restored = await fixture.service.detach(fixture.consumerRoot);
    assert.equal(restored.mode, "REGISTRY");
    assert.equal(restored.installedVersion, "1.2.3");
    assert.deepEqual(JSON.parse(await readFile(unrelatedStatePath, "utf8")), {
      ownedBy: "another-capability",
    });
    assert.equal(
      fixture.runner.requests.some((request) => request.command === "pnpm"),
      false,
    );
  } finally {
    await rm(fixture.root, { force: true, recursive: true });
  }
});

test("blocks attach and detach while a foreign Foundation transaction is pending", async () => {
  const fixture = await createFixture();
  try {
    const transactionPath = join(
      fixture.consumerRoot,
      ".agent-teams-local",
      "scaffolding-transaction.json",
    );
    await writeJson(transactionPath, {
      schemaVersion: 99,
      operationKind: "future-mutation",
    });
    const original = await readFile(transactionPath);
    await assert.rejects(
      fixture.service.attach(fixture.consumerRoot, fixture.targetRepositoryRoot),
      (error) => {
        assert.ok(error instanceof Error && "code" in error);
        assert.equal(error.code, "FOUNDATION_TRANSACTION_MANUAL_RECOVERY_REQUIRED");
        return true;
      },
    );
    await assert.rejects(fixture.service.detach(fixture.consumerRoot), (error) => {
      assert.ok(error instanceof Error && "code" in error);
      assert.equal(error.code, "FOUNDATION_TRANSACTION_MANUAL_RECOVERY_REQUIRED");
      return true;
    });
    assert.deepEqual(await readFile(transactionPath), original);
  } finally {
    await rm(fixture.root, { force: true, recursive: true });
  }
});

test("status JSON remains one parseable object when transaction recovery is required", async () => {
  const fixture = await createFixture();
  try {
    await writeJson(
      join(fixture.consumerRoot, ".agent-teams-local", "scaffolding-transaction.json"),
      { schemaVersion: 99, operationKind: "future-mutation" },
    );
    const result = spawnSync(
      process.execPath,
      [cliPath, "status", "--consumer", fixture.consumerRoot, "--json"],
      { encoding: "utf8" },
    );
    assert.equal(result.status, 1);
    assert.equal(result.stderr, "");
    const status = JSON.parse(result.stdout);
    assert.equal(status.mode, "INVALID");
    assert.equal(status.transaction.state, "manual-recovery-required");
    assert.doesNotMatch(result.stdout, /\nTransaction:/u);
  } finally {
    await rm(fixture.root, { force: true, recursive: true });
  }
});

strictDirectoryDurabilityTest(
  "Foundation status preserves leaf known-file evidence for explicit recovery",
  async () => {
    const fixture = await createFixture();
    try {
      const plan = compileKnownFileTransactionPlan({
        operations: [
          {
            path: "known-file-status-probe.txt",
            precondition: { state: "absent" },
            postimage: { bytes: Buffer.from("probe\n"), mode: 0o644 },
          },
        ],
      });
      await assert.rejects(
        applyKnownFileTransaction({
          consumerRoot: fixture.consumerRoot,
          plan,
          faultInjector(point) {
            if (point.phase === "after-journal-created") {
              throw new Error("status projection probe");
            }
          },
        }),
        /status projection probe/u,
      );

      const status = await inspectFoundationMode(fixture.consumerRoot);
      assert.equal(status.mode, "INVALID");
      assert.ok("transaction" in status);
      assert.partialDeepStrictEqual(status.transaction, {
        state: "pending",
        operationKind: "known-file-transaction",
        format: "known-file-transaction-envelope-v1",
        recovery: { commandId: "replace-known-file-recover" },
      });
      await readFile(
        join(fixture.consumerRoot, ".agent-teams-local", "scaffolding-transaction.json"),
      );
    } finally {
      await rm(fixture.root, { force: true, recursive: true });
    }
  },
);

test("serializes concurrent attaches before writing the local ignore rule", async () => {
  const fixture = await createFixture({ blockExcludeLookup: true });
  try {
    const firstAttach = fixture.service.attach(fixture.consumerRoot, fixture.targetRepositoryRoot);
    await fixture.runner.waitForExcludeLookup();

    const secondAttach = fixture.service.attach(fixture.consumerRoot, fixture.targetRepositoryRoot);
    await assert.rejects(
      secondAttach,
      /operation is active or its lock is not safely recoverable/u,
    );

    fixture.runner.releaseExcludeLookup();
    const attached = await firstAttach;
    assert.equal(attached.status.mode, "LOCAL");

    const exclude = await readFile(join(fixture.consumerRoot, ".git", "info", "exclude"), "utf8");
    assert.equal(
      exclude.split(/\r?\n/u).filter((line) => line === ".agent-teams-local/").length,
      1,
    );
    const status = await inspectFoundationMode(fixture.consumerRoot);
    assert.equal(status.mode, "LOCAL");
    assert.equal(status.linkState?.phase, "LOCAL");
  } finally {
    fixture.runner.releaseExcludeLookup();
    await rm(fixture.root, { force: true, recursive: true });
  }
});

test("detects a tampered local marker instead of guessing", async () => {
  const fixture = await createFixture();
  try {
    await fixture.service.attach(fixture.consumerRoot, fixture.targetRepositoryRoot);
    const markerPath = join(fixture.consumerRoot, ".agent-teams-local", "foundation-link.json");
    const marker = JSON.parse(await readFile(markerPath, "utf8"));
    marker.targetPackageRoot = join(fixture.root, "different-package");
    await writeJson(markerPath, marker);

    const status = await inspectFoundationMode(fixture.consumerRoot);
    assert.equal(status.mode, "INVALID");
    assert.ok(status.issues.includes("Installed foundation path does not match local state."));
  } finally {
    await rm(fixture.root, { force: true, recursive: true });
  }
});

test("rejects floating consumer dependency specifications", async () => {
  const fixture = await createFixture();
  try {
    const manifestPath = join(fixture.consumerRoot, "package.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.devDependencies[FOUNDATION_PACKAGE_NAME] = "^1.2.3";
    await writeJson(manifestPath, manifest);

    await assert.rejects(
      fixture.service.attach(fixture.consumerRoot, fixture.targetRepositoryRoot),
      /must be in valid registry mode/u,
    );
  } finally {
    await rm(fixture.root, { force: true, recursive: true });
  }
});

test("enforces an exact development-only consumer dependency", async () => {
  const fixture = await createFixture();
  try {
    const manifestPath = join(fixture.consumerRoot, "package.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
    manifest.dependencies = {
      [FOUNDATION_PACKAGE_NAME]: manifest.devDependencies[FOUNDATION_PACKAGE_NAME],
    };
    await writeJson(manifestPath, manifest);

    await assert.rejects(
      fixture.service.assertDevOnly(fixture.consumerRoot),
      /must not be declared in dependencies/u,
    );
    assert.equal((await inspectFoundationMode(fixture.consumerRoot)).mode, "INVALID");
  } finally {
    await rm(fixture.root, { force: true, recursive: true });
  }
});

test("rejects non-registry lockfile sources", async (context) => {
  for (const lockedVersion of [
    "file:../engineering-foundation.tgz",
    "link:../engineering-foundation",
    "workspace:../engineering-foundation",
    "git+https://github.com/agent-teams-ai/engineering-foundation.git#main",
    "https://example.test/engineering-foundation.tgz",
  ]) {
    await context.test(lockedVersion, async () => {
      const fixture = await createFixture();
      try {
        await writeRegistryLock(fixture.consumerRoot, "1.2.3", {
          lockedVersion,
        });
        const status = await inspectFoundationMode(fixture.consumerRoot);
        assert.equal(status.mode, "INVALID");
        assert.ok(
          status.issues.some((issue) =>
            issue.includes("specifier must equal the exact manifest version"),
          ),
        );
      } finally {
        await rm(fixture.root, { force: true, recursive: true });
      }
    });
  }
});

test("accepts exact registry versions with pnpm peer contexts", async (context) => {
  for (const lockedVersion of [
    "1.2.3(@types/node@24.13.3)",
    "1.2.3(@scope/peer@2.0.0(transitive-peer@3.0.0))",
  ]) {
    await context.test(lockedVersion, async () => {
      const fixture = await createFixture();
      try {
        await writeRegistryLock(fixture.consumerRoot, "1.2.3", {
          lockedVersion,
        });
        const status = await inspectFoundationMode(fixture.consumerRoot);
        assert.equal(status.mode, "REGISTRY");
      } finally {
        await rm(fixture.root, { force: true, recursive: true });
      }
    });
  }
});

test("rejects malformed pnpm peer contexts", async (context) => {
  for (const lockedVersion of [
    "1.2.30(@types/node@24.13.3)",
    "1.2.3()",
    "1.2.3(peer@2.0.0",
    "1.2.3(peer @2.0.0)",
  ]) {
    await context.test(lockedVersion, async () => {
      const fixture = await createFixture();
      try {
        await writeRegistryLock(fixture.consumerRoot, "1.2.3", {
          lockedVersion,
        });
        const status = await inspectFoundationMode(fixture.consumerRoot);
        assert.equal(status.mode, "INVALID");
        assert.ok(
          status.issues.some((issue) =>
            issue.includes("specifier must equal the exact manifest version"),
          ),
        );
      } finally {
        await rm(fixture.root, { force: true, recursive: true });
      }
    });
  }
});

test("rejects peer-context drift in the installed lockfile", async () => {
  const fixture = await createFixture();
  try {
    const rootVersion = "1.2.3(@types/node@24.13.3)";
    await writeRegistryLock(fixture.consumerRoot, "1.2.3", {
      lockedVersion: rootVersion,
    });
    const virtualStoreLockPath = join(fixture.consumerRoot, "node_modules", ".pnpm", "lock.yaml");
    await writeFile(
      virtualStoreLockPath,
      (await readFile(virtualStoreLockPath, "utf8")).replaceAll(
        rootVersion,
        "1.2.3(@types/node@24.14.0)",
      ),
      "utf8",
    );

    const status = await inspectFoundationMode(fixture.consumerRoot);
    assert.equal(status.mode, "INVALID");
    assert.ok(
      status.issues.some((issue) => issue.includes("root and installed pnpm lockfile provenance")),
    );
  } finally {
    await rm(fixture.root, { force: true, recursive: true });
  }
});

const INTEGRITY = `sha512-${"A".repeat(86)}==`;

/** The document pnpm 12 writes for itself, with one executable; text edits produce refusals. */
function leadingDocument(from = "", to = ""): string {
  const source = `---
lockfileVersion: '9.0'
importers:
  .:
    configDependencies: {}
    packageManagerDependencies:
      pnpm:
        specifier: 12.31.0
        version: 12.31.0
packages:
  '@pnpm/exe.linux-x64@12.31.0':
    resolution: {integrity: ${INTEGRITY}}
    cpu: [x64]
    os: [linux]
    libc: [glibc]
  pnpm@12.31.0:
    resolution: {integrity: ${INTEGRITY}}
    engines: {node: '>=18'}
    hasBin: true
snapshots:
  '@pnpm/exe.linux-x64@12.31.0':
    optional: true
  pnpm@12.31.0:
    optionalDependencies:
      '@pnpm/exe.linux-x64': 12.31.0
---
`;
  assert.ok(source.includes(from));
  return source.replace(from, to);
}

const REFUSED_LEADING_DOCUMENTS = [
  ["configDependencies: {}", "configDependencies: { policy: 1.0.0 }"],
  [`{integrity: ${INTEGRITY}}`, `{integrity: ${INTEGRITY}, tarball: https://example.test/p.tgz}`],
  [`{integrity: ${INTEGRITY}}`, "{directory: ../pnpm, type: directory}"],
  [`{integrity: ${INTEGRITY}}`, "{type: git, repo: https://example.test/p.git, commit: abc}"],
  [`{integrity: ${INTEGRITY}}`, "{integrity: sha1-AAAA}"],
  [`{integrity: ${INTEGRITY}}`, "{}"],
  ["    hasBin: true", "    hasBin: true\n    dependencies: { left-pad: 1.3.0 }"],
  ["snapshots:", "  left-pad@1.3.0:\n    resolution: {integrity: sha512-x}\nsnapshots:"],
  ["snapshots:", "snapshots:\n  left-pad@1.3.0: {}"],
  ["    optional: true", "    dependencies: { left-pad: 1.3.0 }"],
  ["'@pnpm/exe.linux-x64': 12.31.0", "left-pad: 1.3.0"],
  ["'@pnpm/exe.linux-x64': 12.31.0", "'@pnpm/exe.linux-x64': npm:left-pad@1.3.0"],
  ["specifier: 12.31.0", "specifier: ^12.31.0"],
  ["        version: 12.31.0", "        version: 12.30.0"],
  ["lockfileVersion: '9.0'", "lockfileVersion: '9.0'\noverrides: {}"],
] as const;

test("reads a pnpm 12 lockfile and refuses a leading document beyond the selected pnpm", async () => {
  const fixture = await createFixture();
  try {
    const manifestPath = join(fixture.consumerRoot, "package.json");
    const manifest = JSON.parse(await readFile(manifestPath, "utf8")) as Record<string, unknown>;
    const select = (packageManager: string) =>
      writeJson(manifestPath, { ...manifest, packageManager });
    const lockPath = join(fixture.consumerRoot, "pnpm-lock.yaml");
    const project = await readFile(lockPath, "utf8");
    const mode = async () => (await inspectFoundationMode(fixture.consumerRoot)).mode;

    await select("pnpm@12.31.0");
    await writeFile(lockPath, leadingDocument() + project, "utf8");
    assert.equal(await mode(), "REGISTRY");
    for (const [from, to] of REFUSED_LEADING_DOCUMENTS) {
      await writeFile(lockPath, leadingDocument(from, to) + project, "utf8");
      assert.equal(await mode(), "INVALID", to);
    }
    await writeFile(lockPath, leadingDocument() + project, "utf8");
    for (const other of ["pnpm@12.32.0", "pnpm@11.29.1"]) {
      await select(other);
      assert.equal(await mode(), "INVALID", other);
    }
  } finally {
    await rm(fixture.root, { force: true, recursive: true });
  }
});

test("rejects foundation lockfile overrides and patches", async (context) => {
  for (const option of [{ override: true }, { patch: true }]) {
    await context.test(JSON.stringify(option), async () => {
      const fixture = await createFixture();
      try {
        await writeRegistryLock(fixture.consumerRoot, "1.2.3", option);
        const status = await inspectFoundationMode(fixture.consumerRoot);
        assert.equal(status.mode, "INVALID");
        assert.ok(
          status.issues.some(
            (issue) => issue.includes("lockfile overrides") || issue.includes("lockfile patches"),
          ),
        );
      } finally {
        await rm(fixture.root, { force: true, recursive: true });
      }
    });
  }
});

test("rejects registry lock entries without sha512 integrity", async () => {
  const fixture = await createFixture();
  try {
    await writeRegistryLock(fixture.consumerRoot, "1.2.3", {
      integrity: "sha256-not-accepted",
    });
    const status = await inspectFoundationMode(fixture.consumerRoot);
    assert.equal(status.mode, "INVALID");
    assert.ok(status.issues.some((issue) => issue.includes("sha512 registry integrity")));
  } finally {
    await rm(fixture.root, { force: true, recursive: true });
  }
});

test("rejects a stale local install hidden by only rewriting the root lockfile", async () => {
  const fixture = await createFixture();
  try {
    await writeRegistryLock(fixture.consumerRoot, "1.2.3", {
      writeVirtualStore: false,
    });
    const virtualStoreLockPath = join(fixture.consumerRoot, "node_modules", ".pnpm", "lock.yaml");
    await writeFile(
      virtualStoreLockPath,
      (await readFile(virtualStoreLockPath, "utf8")).replace(
        /version: "1\.2\.3"/u,
        'version: "file:../engineering-foundation.tgz"',
      ),
      "utf8",
    );

    const status = await inspectFoundationMode(fixture.consumerRoot);
    assert.equal(status.mode, "INVALID");
    assert.ok(
      status.issues.some((issue) => issue.includes("installed pnpm virtual-store lockfile")),
    );
  } finally {
    await rm(fixture.root, { force: true, recursive: true });
  }
});

test("pure manifest and lockfile admission matches the Node reader diagnostics", async () => {
  const fixture = await createFixture();
  try {
    const { inspectFoundationDevOnly, inspectFoundationRegistryProvenance } =
      await import("../packages/engineering-foundation/dist/local-mode/index.js");
    for (const spec of ["1.2.3", "^1.2.3", "link:../target"]) {
      const path = join(fixture.consumerRoot, "package.json");
      const manifest = JSON.parse(await readFile(path, "utf8"));
      manifest.devDependencies[FOUNDATION_PACKAGE_NAME] = spec;
      await writeJson(path, manifest);
      assert.deepEqual(
        await inspectFoundationDevOnly(fixture.consumerRoot),
        inspectConsumerManifest(fixture.consumerRoot, manifest),
      );
      const lock = parseDocument(
        await readFile(join(fixture.consumerRoot, "pnpm-lock.yaml"), "utf8"),
      ).toJS();
      const root = inspectLockfile(lock, "consumer pnpm-lock.yaml", spec);
      const installed = inspectLockfile(lock, "installed pnpm virtual-store lockfile", spec);
      const actual = await inspectFoundationRegistryProvenance(fixture.consumerRoot, spec);
      assert.deepEqual(actual.issues, [...root.issues, ...installed.issues]);
    }
  } finally {
    await rm(fixture.root, { recursive: true, force: true });
  }
});

test("alternate inspection port preserves real directory and pnpm-link lifecycle bytes", async (context) => {
  for (const kind of ["directory", "symbolic-link"]) {
    await context.test(kind, async () => {
      const fixture = await createFixture();
      try {
        const installedPath = join(fixture.consumerRoot, "node_modules", FOUNDATION_PACKAGE_NAME);
        if (kind === "symbolic-link") {
          const packageRoot = join(
            fixture.consumerRoot,
            "node_modules/.pnpm/foundation/node_modules",
            FOUNDATION_PACKAGE_NAME,
          );
          await createPackage(packageRoot, "1.2.3");
          await rm(installedPath, { recursive: true, force: true });
          await symlink(
            packageRoot,
            installedPath,
            process.platform === "win32" ? "junction" : "dir",
          );
        }
        await writeFile(
          join(fixture.consumerRoot, "pnpm-workspace.yaml"),
          "# preserved workspace bytes\npackages: []\n",
          "utf8",
        );
        const protectedPaths = [
          "package.json",
          "pnpm-lock.yaml",
          "pnpm-workspace.yaml",
          "node_modules/.pnpm/lock.yaml",
        ];
        const before = await Promise.all(
          protectedPaths.map((path) => readFile(join(fixture.consumerRoot, path))),
        );
        const registryRoot = await realpath(installedPath);
        const ports = createNodeLocalPackageLifecyclePorts(fixture.runner);
        const observations: Array<{ mode: FoundationMode; ignoreLock: boolean }> = [];
        const alternate = new LocalPackageLifecycle({
          ports: {
            ...ports,
            inspection: {
              ...ports.inspection,
              async mode(path, options) {
                const status = await ports.inspection.mode(path, options);
                observations.push({
                  mode: status.mode,
                  ignoreLock: options?.ignoreOperationLock === true,
                });
                return structuredClone(status);
              },
            },
          },
          now: () => new Date("2026-07-29T12:00:00.000Z"),
        });
        const attached = await alternate.attach(fixture.consumerRoot, fixture.targetRepositoryRoot);
        assert.equal(attached.status.mode, "LOCAL");
        assert.ok(attached.status.linkState);
        assert.equal(attached.status.linkState.registryEntryKind, kind);
        assert.equal(await realpath(installedPath), fixture.targetPackageRoot);
        assert.equal((await alternate.detach(fixture.consumerRoot)).mode, "REGISTRY");
        assert.equal(await realpath(installedPath), registryRoot);
        assert.equal((await lstat(installedPath)).isSymbolicLink(), kind === "symbolic-link");
        assert.deepEqual(
          await Promise.all(
            protectedPaths.map((path) => readFile(join(fixture.consumerRoot, path))),
          ),
          before,
        );
        assert.deepEqual(
          observations.map(({ mode }) => mode),
          ["REGISTRY", "REGISTRY", "LOCAL", "LOCAL", "LOCAL", "REGISTRY"],
        );
        assert.deepEqual(
          observations.map(({ ignoreLock }) => ignoreLock),
          [true, true, true, false, true, false],
        );
        assert.equal(
          fixture.runner.requests.some(({ command }) => /(?:pnpm|npm)(?:\.cmd)?$/u.test(command)),
          false,
        );
      } finally {
        await rm(fixture.root, { recursive: true, force: true });
      }
    });
  }
});

registerLocalModeOwnedPortTests(test);
