import assert from "node:assert/strict";
import { existsSync, lstatSync, mkdirSync, readFileSync, realpathSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { row, digest, type Row } from "./campaign-io.ts";
import { list, inventory } from "../ef70-managed-adoption/files.ts";
import { validateFollowupPreflight } from "../ef70-managed-adoption/followup-preflight.ts";
import { invokeSuccessorOwner, successorRow } from "./controller-successor-inputs.ts";
import { readPreparedSuccessorInputs } from "./successor-selection.ts";
import {
  assertPreparationRun,
  preparationIdentity,
  renderTargetPreparationCaller,
  targetPreparationCaller,
  validateTargetProjection,
} from "./target-installation-contract.ts";
import {
  hostedPreparation,
  requiredTargetEnvironment,
  targetJson,
  targetProducerRoot,
  unchangedCheckout,
} from "./target-installation-io.ts";

import { ownedDirectory } from "./owned-root.ts";

export type HostedTargetPreparation = ReturnType<typeof hostedPreparation>;
export async function authenticateTargetPreparation(
  context: HostedTargetPreparation,
  label: string,
): Promise<Row> {
  const { io, selection, callerRevision, runId, source, central, caller } = context;
  const { frame } = readPreparedSuccessorInputs();
  unchangedCheckout(io, label + "-producer", targetProducerRoot, selection.producerRevision);
  unchangedCheckout(io, label + "-caller", caller, callerRevision);
  unchangedCheckout(
    io,
    label + "-source",
    source,
    String(frame["sourceRevision"]),
    String(frame["sourceTree"]),
  );
  unchangedCheckout(
    io,
    label + "-central",
    central,
    selection.authorityRevision,
    selection.authorityTree,
  );
  assert.equal(
    readFileSync(join(caller, targetPreparationCaller), "utf8"),
    renderTargetPreparationCaller(selection),
    "Original caller bytes are not the reviewed immutable selection",
  );
  io.git(label + "-caller-ancestry", caller, [
    "merge-base",
    "--is-ancestor",
    selection.producerRevision,
    callerRevision,
  ]);
  const main = await io.github("engineering-foundation/branches/main", label + "-producer-main");
  assert.equal(main["name"], "main");
  assert.equal(main["protected"], true);
  const mainRevision = String(row(main["commit"], "Current producer main")["sha"]);
  assert.match(mainRevision, /^[0-9a-f]{40}$/u);
  io.git(label + "-producer-main-ancestry", targetProducerRoot, [
    "merge-base",
    "--is-ancestor",
    mainRevision,
    selection.producerRevision,
  ]);
  const centralMain = await io.github(".github/branches/main", label + "-central-main");
  assert.equal(centralMain["name"], "main");
  assert.equal(centralMain["protected"], true);
  assert.equal(
    row(centralMain["commit"], "Current protected authority")["sha"],
    selection.authorityRevision,
  );
  const run = await io.github(
    "engineering-foundation/actions/runs/" + runId + "/attempts/1",
    label + "-current-run",
  );
  assertPreparationRun(run, callerRevision, runId, selection, false);
  const prefix = "engineering-foundation/actions/runs/" + selection.preflightRunId + "/attempts/1";
  const preflightRun = await io.github(prefix, label + "-preflight-run");
  const preflightJobs = await io.github(prefix + "/jobs?per_page=100", label + "-preflight-jobs");
  const preflightChecks = await io.github(
    "engineering-foundation/commits/" +
      selection.producerRevision +
      "/check-runs?filter=all&per_page=100",
    label + "-preflight-checks",
  );
  const preflight = validateFollowupPreflight(preflightRun, preflightJobs, preflightChecks, {
    runId: selection.preflightRunId,
    harnessRevision: selection.producerRevision,
  });
  const images = inventory(source);
  assert.equal(images.length, frame["sourceTrackedFileCount"]);
  assert.equal(
    digest(readFileSync(join(source, "package.json"))),
    "sha256:" + String(frame["sourceManifestSha256"]),
  );
  assert.equal(
    digest(readFileSync(join(source, "pnpm-lock.yaml"))),
    "sha256:" + String(frame["sourceLockSha256"]),
  );
  io.record(label + "-source-inventory", images);
  const result = {
    ...preparationIdentity(selection),
    callerRevision,
    runId,
    attempt: 1,
    producerMain: mainRevision,
    producerTree: io.git(label + "-producer-tree", targetProducerRoot, [
      "rev-parse",
      "HEAD^{tree}",
    ]),
    source,
    central,
    caller,
    preflight,
  };
  io.record(label + "-authenticated", result);
  return result;
}
export async function observeQualifiedTarget(
  context: HostedTargetPreparation,
): Promise<{ record: Row; projection: Row }> {
  const { central, selection, io } = context;
  const owner = successorRow(
    await import(pathToFileURL(join(central, "scripts/docs-cohort-policy.mjs")).href),
    "Accepted Central owner",
  );
  const registry = targetJson(join(central, "governance/docs-qualified-cohorts.json"));
  const schema = targetJson(join(central, "governance/docs-qualified-cohorts.schema.json"));
  invokeSuccessorOwner(owner, "validateDocsQualifiedCohorts", [registry, schema]);
  const matches = list(registry["cohorts"], "Actual records")
    .map((item) => row(item, "Record"))
    .filter((item) => item["cohort_id"] === selection.cohortId);
  assert.equal(matches.length, 1);
  const record = matches[0]!;
  const projection = row(
    invokeSuccessorOwner(owner, "qualifiedCohortProjection", [registry, selection.cohortId]),
    "Actual qualified projection",
  );
  validateTargetProjection(projection, selection);
  assert.equal(
    invokeSuccessorOwner(owner, "isDocsCohortSelectableForRepository", [
      record,
      projection["lifecycleState"],
      1333298097,
    ]),
    true,
  );
  const packages = list(record["packages"], "Actual five-package record").map((item) =>
    row(item, "Qualified package"),
  );
  assert.equal(packages.length, 5);
  assert.deepEqual(
    Object.fromEntries(packages.map((item) => [item["name"], item["version"]])),
    readPreparedSuccessorInputs().frame["expectedPackages"],
  );
  io.record("qualified-projection", projection);
  io.record("qualified-record", record);
  return { record, projection };
}

/** Observe the real owner graph through that checkout's own ordinary physical installation. */
export async function inspectCentralOwnerRuntime(central: string): Promise<Row> {
  ownedDirectory(central);
  assert(!process.env["NODE_PATH"], "Central owner resolution must not use NODE_PATH");
  const modules = join(central, "node_modules");
  ownedDirectory(modules);
  const manifest = targetJson(join(central, "package.json"));
  assert.equal(manifest["packageManager"], "pnpm@11.18.0");
  const ownerPath = join(central, "scripts/docs-cohort-policy.mjs");
  const resolveDependency = createRequire(pathToFileURL(ownerPath));
  const ajvEntry = realpathSync(resolveDependency.resolve("ajv/dist/2020.js"));
  assert(ajvEntry.startsWith(modules + "/"), "Central policy must resolve its own installed AJV");
  const ajvManifest = targetJson(join(dirname(dirname(ajvEntry)), "package.json"));
  assert.equal(ajvManifest["name"], "ajv");
  assert.equal(
    ajvManifest["version"],
    row(manifest["devDependencies"], "Central dependencies")["ajv"],
  );
  const owner = successorRow(
    await import(pathToFileURL(ownerPath).href),
    "Actual installed Central owner graph",
  );
  invokeSuccessorOwner(owner, "validateDocsQualifiedCohorts", [
    targetJson(join(central, "governance/docs-qualified-cohorts.json")),
    targetJson(join(central, "governance/docs-qualified-cohorts.schema.json")),
  ]);
  assert.equal(typeof owner["qualifiedCohortProjection"], "function");
  return {
    ownerPath,
    ownerDigest: digest(readFileSync(ownerPath)),
    runtimePolicyDigest: digest(
      readFileSync(join(central, "scripts/docs-managed-runtime-policy.ts")),
    ),
    packageManager: manifest["packageManager"],
    ajvVersion: ajvManifest["version"],
    ajvEntry,
    ajvEntryDigest: digest(readFileSync(ajvEntry)),
    actualOwnerImportAndSchemaValidation: true,
  };
}
export async function installQualifiedAuthorityDependencies(
  context: HostedTargetPreparation,
): Promise<void> {
  const { io, central, selection, runnerTemp, runId } = context;
  assert(
    !existsSync(join(central, "node_modules")),
    "Fresh Central metadata installation required",
  );
  const manifest = targetJson(join(central, "package.json"));
  assert.equal(manifest["packageManager"], "pnpm@11.18.0");
  const entry = realpathSync(requiredTargetEnvironment("EF70_CENTRAL_PNPM_ENTRYPOINT"));
  assert.equal(dirname(entry), join(runnerTemp, "ef70-central-pnpm-" + runId + "-1"));
  ownedDirectory(dirname(entry));
  const entryStat = lstatSync(entry);
  assert(
    entryStat.isFile() &&
      !entryStat.isSymbolicLink() &&
      entryStat.size > 0 &&
      entryStat.size <= 256 * 1024 * 1024,
  );
  assert.equal(entryStat.uid, process.geteuid?.());
  assert.equal(entryStat.mode & 0o111, 0o111);
  const binary = readFileSync(entry);
  assert.equal(
    binary.subarray(0, 4).toString("hex"),
    "7f454c46",
    "Pinned pnpm/setup supplies its native Linux executable",
  );
  assert.equal(
    io.command("central-manager-version", entry, ["--version"], central).toString("utf8").trim(),
    "11.18.0",
  );
  const images = inventory(central);
  io.record("central-before-images", images);
  io.retain("central-source-lock.yaml", readFileSync(join(central, "pnpm-lock.yaml")));
  const store = join(runnerTemp, "ef70-central-store-" + runId + "-1");
  mkdirSync(store, { mode: 0o700 });
  ownedDirectory(store);
  io.record("central-manager", {
    packageManager: "pnpm@11.18.0",
    nativeFormat: "ELF",
    entry,
    entryDigest: digest(binary),
    node: process.execPath,
    source:
      "Explicit pinned pnpm/setup action; this is Central's own manager, independent from target pnpm11.24.0.",
  });
  io.command(
    "central-metadata-install",
    entry,
    [
      "install",
      "--frozen-lockfile",
      "--ignore-scripts",
      "--ignore-pnpmfile",
      "--package-import-method=copy",
      "--verify-store-integrity",
      "--config.engine-strict=true",
      "--strict-peer-dependencies",
      "--store-dir=" + store,
      "--reporter=append-only",
    ],
    central,
  );
  const after = inventory(central);
  assert.deepEqual(after, images, "Central metadata install changed accepted tracked source");
  io.record("central-after-images", after);
  const runtime = await inspectCentralOwnerRuntime(central);
  io.record("central-owner-runtime", runtime);
  io.retain(
    "central-installed-lock.yaml",
    readFileSync(join(central, "node_modules/.pnpm/lock.yaml")),
  );
  io.record("central-installation", {
    authorityRevision: selection.authorityRevision,
    authorityTree: selection.authorityTree,
    central,
    sourceImageCount: images.length,
    packageManager: "pnpm@11.18.0",
    store,
    installedLockDigest: digest(readFileSync(join(central, "node_modules/.pnpm/lock.yaml"))),
    exitCode: 0,
    trackedImagesUnchanged: true,
    actualOwnerImportAndSchemaValidation: true,
  });
}
