import { createHash } from "node:crypto";
import { row, digest, type Row } from "./campaign-io.ts";
import {
  preparationIdentity,
  targetPreparationBranch,
  targetPreparationCaller,
  targetPreparationJob,
  targetPreparationSteps,
  targetPreparationWorkflow,
  type TargetPreparationSelection,
} from "./target-installation-contract.ts";
import { successorPolicy } from "./successor-selection.ts";
import type { TargetInstallationWitness } from "./target-installation-provider.ts";

/** Synthetic contract fixtures only. No network, package installation or authority receipt. */
export function targetSelectionFixture(): TargetPreparationSelection {
  return {
    schemaVersion: 1,
    producerRevision: "a".repeat(40),
    preflightRunId: "11",
    authorityRevision: "b".repeat(40),
    authorityTree: "c".repeat(40),
    cohortId: "docs-2026-12-01-stable38",
    candidateDigest: "sha256:" + "1".repeat(64),
    recordDigest: "sha256:" + "2".repeat(64),
    qualificationEventDigest: "sha256:" + "3".repeat(64),
    closureDigest: "sha256:" + "4".repeat(64),
    selectedLockDigest: digest("synthetic selected lock\n"),
  };
}
export function targetWitnessFixture(): TargetInstallationWitness {
  return {
    selection: targetSelectionFixture(),
    callerRevision: "d".repeat(40),
    runId: "12",
    artifactId: "13",
    artifactDigest: "sha256:" + "5".repeat(64),
  };
}
export function targetProviderFixture() {
  const witness = targetWitnessFixture();
  const repository = { id: 1316243988, full_name: "agent-teams-ai/engineering-foundation" };
  const run: Row = {
    id: 12,
    run_attempt: 1,
    workflow_id: 14,
    check_suite_id: 15,
    status: "completed",
    conclusion: "success",
    event: "push",
    head_sha: witness.callerRevision,
    head_branch: targetPreparationBranch,
    path: targetPreparationCaller,
    html_url: "https://github.com/agent-teams-ai/engineering-foundation/actions/runs/12",
    repository,
    head_repository: repository,
    referenced_workflows: [
      {
        sha: witness.selection.producerRevision,
        path:
          "agent-teams-ai/engineering-foundation/" +
          targetPreparationWorkflow +
          "@" +
          witness.selection.producerRevision,
      },
    ],
  };
  const job: Row = {
    id: 16,
    name: "prepare-target / " + targetPreparationJob,
    status: "completed",
    conclusion: "success",
    head_sha: witness.callerRevision,
    run_id: 12,
    run_attempt: 1,
    html_url: "https://github.com/agent-teams-ai/engineering-foundation/actions/runs/12/job/16",
    check_run_url:
      "https://api.github.com/repos/agent-teams-ai/engineering-foundation/check-runs/17",
    steps: targetPreparationSteps.map((name) => ({
      name,
      status: "completed",
      conclusion: "success",
    })),
  };
  const check: Row = {
    id: 17,
    name: job["name"],
    head_sha: witness.callerRevision,
    status: "completed",
    conclusion: "success",
    details_url: job["html_url"],
    check_suite: { id: 15 },
    app: { id: 15368, slug: "github-actions", owner: { id: 9919, login: "github" } },
  };
  const artifact: Row = {
    id: 13,
    expired: false,
    digest: witness.artifactDigest,
    size_in_bytes: 100,
    name: "ef70-target-installation-" + witness.callerRevision + "-12-1",
    workflow_run: {
      id: 12,
      head_sha: witness.callerRevision,
      head_branch: targetPreparationBranch,
      repository_id: 1316243988,
      head_repository_id: 1316243988,
    },
  };
  return {
    witness,
    observed: {
      run,
      jobs: { total_count: 1, jobs: [job] },
      checks: { total_count: 1, check_runs: [check] },
      artifact,
      archive: { digest: witness.artifactDigest, bytes: 100 },
    },
    job,
    check,
  };
}
export function targetProjectionFixture(): Row {
  const selection = targetSelectionFixture();
  return {
    schemaVersion: 3,
    cohortId: selection.cohortId,
    candidateDigest: selection.candidateDigest,
    recordDigest: selection.recordDigest,
    qualificationEventDigest: selection.qualificationEventDigest,
    lifecycleState: "QUALIFIED",
    canaryRepositoryIds: ["1333298097"],
    runtime: {
      policy: successorPolicy,
      qualificationRuntime: {
        nodeVersion: "26.12.1",
        pnpmVersion: "11.24.0",
        platform: "linux",
        architecture: "x64",
      },
      runtimeClosure: { digest: selection.closureDigest },
    },
  };
}
interface FixtureStore {
  readonly files: Map<string, Buffer>;
  retain(name: string, value: unknown): void;
}
function fixturePackages(store: FixtureStore): Row[] {
  const image = {
    path: "package.json",
    mode: 0o644,
    bytes: 2,
    sha256: createHash("sha256").update("{}").digest("hex"),
  };
  const names = [
    "repository-mutation",
    "document-authoring",
    "docs-protocol",
    "docs-protocol-agent-teams",
    "engineering-foundation",
  ];
  const versions = ["0.5.2", "0.3.9", "0.7.1", "0.10.1", "4.2.1"];
  const shims = [
    [],
    ["yaml"],
    ["yaml"],
    ["agent-teams-docs", "docs-protocol", "yaml"],
    ["tsc", "yaml"],
  ];
  const coordinates = names.map((name, index) => {
    const bytes = Buffer.from("synthetic archive " + name),
      integrity = "sha512-" + createHash("sha512").update(bytes).digest("base64");
    const coordinate = { name: "@agent-teams/" + name, version: versions[index], integrity };
    store.files.set("raw/target-archive-" + index + ".raw", bytes);
    store.retain("archive-" + index + "-inventory.json", {
      ...coordinate,
      digest: digest(bytes),
      bytes: bytes.length,
      files: [image],
    });
    return coordinate;
  });
  store.retain("qualified-record.json", { packages: coordinates });
  return coordinates.map((coordinate, index) => ({
    name: coordinate.name,
    version: coordinate.version,
    files: [
      image,
      ...shims[index]!.map((name) => ({
        path: "node_modules/.bin/" + name,
        mode: 0o755,
        bytes: 10,
        sha256: "6".repeat(64),
      })),
    ],
  }));
}
function fixtureInstallations(store: FixtureStore): void {
  const fixture = "/tmp/test-target/fixture",
    entry = "/tmp/test-pnpm/bin/pnpm.mjs",
    node = "/tmp/test-node/bin/node";
  const managed = fixturePackages(store);
  const installed = {
    fixture,
    packages: managed.map((item) => item["name"]),
    installedPackageCount: 5,
    managed,
    installedLockDigest: digest("installed\n"),
  };
  for (const phase of ["online", "offline"]) {
    store.retain(phase + "-installation.json", installed);
    store.files.set(phase + "-installed-lock.yaml", Buffer.from("installed\n"));
  }
  const images = Array.from({ length: 452 }, (_, index) => ({
    path: "synthetic-" + index,
    mode: 0o644,
    bytes: 2,
    sha256: "7".repeat(64),
  }));
  for (const phase of ["staging", "online", "offline"]) {
    store.retain(phase + "-fixture-images.json", images);
  }
  store.retain("physical-manager.json", {
    pnpm: "11.24.0",
    entry,
    node,
    archiveSha256: "d1eab2433172661cc36a18ec85fce93f771db1962717329cc01ec9c2824ca24f",
  });
  store.retain("retirement-complete.json", {
    freshOffline: true,
    retainedStore: true,
    roots: [{ root: fixture + "/node_modules" }],
  });
  const args = [
    entry,
    "install",
    "--frozen-lockfile",
    "--ignore-scripts",
    "--ignore-pnpmfile",
    "--package-import-method=copy",
    "--verify-store-integrity",
    "--config.engine-strict=true",
    "--strict-peer-dependencies",
    "--store-dir=/tmp/test-target/store",
    "--reporter=append-only",
  ];
  for (const phase of ["online", "offline"]) {
    const stem = "raw/installation-" + phase + "-install",
      streams: Row = {};
    for (const stream of ["stdout", "stderr"]) {
      const path = stem + "." + stream,
        bytes = Buffer.from(stream === "stdout" ? "synthetic success\n" : "");
      store.files.set(path, bytes);
      streams[stream] = { path, bytes: bytes.length, digest: digest(bytes) };
    }
    store.retain(stem + ".json", {
      executable: node,
      cwd: fixture,
      args: phase === "online" ? args : [...args, "--offline"],
      status: 0,
      signal: null,
      error: null,
      streams,
    });
  }
}
function fixtureCentral(store: FixtureStore, witness: TargetInstallationWitness): void {
  const central = "/tmp/test-central",
    entry = "/tmp/test-central-manager/bin/pnpm.cjs",
    node = "/tmp/test-node/bin/node",
    cache = "/tmp/test-central-store";
  const lock = Buffer.from("synthetic Central lock\n");
  const images = [
    {
      path: "pnpm-lock.yaml",
      bytes: lock.length,
      mode: 0o644,
      sha256: createHash("sha256").update(lock).digest("hex"),
    },
  ];
  for (const phase of ["before", "after"]) {
    store.retain("central-" + phase + "-images.json", images);
  }
  store.files.set("central-source-lock.yaml", lock);
  store.files.set("central-installed-lock.yaml", lock);
  store.retain("central-installation.json", {
    authorityRevision: witness.selection.authorityRevision,
    authorityTree: witness.selection.authorityTree,
    packageManager: "pnpm@11.18.0",
    exitCode: 0,
    trackedImagesUnchanged: true,
    actualOwnerImportAndSchemaValidation: true,
    sourceImageCount: images.length,
    installedLockDigest: digest(lock),
    central,
    store: cache,
  });
  store.retain("central-owner-runtime.json", {
    actualOwnerImportAndSchemaValidation: true,
    packageManager: "pnpm@11.18.0",
    ajvEntry: central + "/node_modules/.pnpm/ajv@8.20.0/node_modules/ajv/dist/2020.js",
  });
  store.retain("central-manager.json", {
    packageManager: "pnpm@11.18.0",
    nativeFormat: "ELF",
    entry,
    node,
  });
  store.files.set("raw/authority-central-manager-version.stdout", Buffer.from("11.18.0\n"));
  const stem = "raw/authority-central-metadata-install",
    streams: Row = {};
  for (const stream of ["stdout", "stderr"]) {
    const path = stem + "." + stream,
      bytes = Buffer.from(stream === "stdout" ? "synthetic Central install\n" : "");
    store.files.set(path, bytes);
    streams[stream] = { path, bytes: bytes.length, digest: digest(bytes) };
  }
  store.retain(stem + ".json", {
    executable: entry,
    cwd: central,
    status: 0,
    signal: null,
    error: null,
    streams,
    args: [
      "install",
      "--frozen-lockfile",
      "--ignore-scripts",
      "--ignore-pnpmfile",
      "--package-import-method=copy",
      "--verify-store-integrity",
      "--config.engine-strict=true",
      "--strict-peer-dependencies",
      "--store-dir=" + cache,
      "--reporter=append-only",
    ],
  });
}
export function targetEvidenceFixture() {
  const witness = targetWitnessFixture(),
    files = new Map<string, Buffer>();
  const retain = (name: string, value: unknown): void => {
    files.set(name, Buffer.from(JSON.stringify(value)));
  };
  fixtureInstallations({ files, retain });
  fixtureCentral({ files, retain }, witness);
  files.set("pnpm-lock.yaml", Buffer.from("synthetic selected lock\n"));
  retain("qualified-projection.json", targetProjectionFixture());
  const complete: Row = {
    schemaVersion: 1,
    state: "SOURCE_BOUND_INSTALLATION_OBSERVED",
    ...preparationIdentity(witness.selection),
    runId: witness.runId,
    attempt: 1,
    callerRevision: witness.callerRevision,
    authorityRevision: witness.selection.authorityRevision,
    cohortId: witness.selection.cohortId,
    selectedLockDigest: witness.selection.selectedLockDigest,
    installedPackageCount: 5,
    onlineExitCode: 0,
    offlineExitCode: 0,
  };
  const seal = (): void => {
    complete["retainedFiles"] = [...files]
      .filter(([path]) => path !== "target-installation-complete.json")
      .map(([path, bytes]) => ({ path, bytes: bytes.length, digest: digest(bytes) }));
    retain("target-installation-complete.json", complete);
  };
  const mutateJson = (path: string, change: (value: Row) => void): void => {
    const value = row(JSON.parse(files.get(path)!.toString("utf8")), path);
    change(value);
    retain(path, value);
  };
  seal();
  return {
    witness,
    files,
    complete,
    seal,
    mutateJson,
    archive: {
      get members() {
        return [...files.keys()].map((name) => "ef70-evidence-12-1/" + name);
      },
      read(name: string) {
        return files.get(name.slice("ef70-evidence-12-1/".length))!;
      },
    },
  };
}
