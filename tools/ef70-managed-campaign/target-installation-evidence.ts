import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { posix } from "node:path";
import { row, digest, type Row } from "./campaign-io.ts";
import { list, relativePath } from "../ef70-managed-adoption/files.ts";
import { preparationIdentity, validateTargetProjection } from "./target-installation-contract.ts";
import {
  assertInstalledTargetPackage,
  type TargetPublishedArchive,
} from "./target-installation-census.ts";
import type { TargetInstallationWitness } from "./target-installation-provider.ts";

export interface TargetEvidenceArchive {
  readonly members: readonly string[];
  read(name: string): Buffer;
}
function targetEvidenceReader(archive: TargetEvidenceArchive, witness: TargetInstallationWitness) {
  const prefix = "ef70-evidence-" + witness.runId + "-1/";
  const read = (path: string): Buffer => {
    relativePath(path);
    assert.equal(posix.normalize(path), path);
    assert(archive.members.includes(prefix + path), "Missing original target evidence: " + path);
    return archive.read(prefix + path);
  };
  const json = (path: string): Row => row(JSON.parse(read(path).toString("utf8")), path);
  return { prefix, read, json };
}
type TargetReader = ReturnType<typeof targetEvidenceReader>;
function validateCommandStreams(reader: TargetReader, files: readonly Row[]): void {
  for (const file of files) {
    const path = String(file["path"]);
    if (!/^raw\/(preflight|authority|installation)-.*\.json$/u.test(path)) {
      continue;
    }
    const value = reader.json(path);
    if (!Object.hasOwn(value, "streams")) {
      continue;
    }
    assert.equal(value["status"], 0, "Actual command did not succeed: " + path);
    assert.equal(value["signal"], null);
    assert.equal(value["error"], null);
    const streams = row(value["streams"], "Actual command stream custody");
    for (const stream of ["stdout", "stderr"]) {
      const image = row(streams[stream], "Original command stream");
      const content = reader.read(String(image["path"]));
      assert.equal(content.length, image["bytes"]);
      assert.equal(digest(content), image["digest"], "Raw command stream digest mismatch");
    }
  }
}
function validateActualInstallations(reader: TargetReader, complete: Row): void {
  const online = reader.json("online-installation.json"),
    offline = reader.json("offline-installation.json");
  assert.deepEqual(online, offline, "Original fresh offline observation differs from online");
  const packages = list(online["packages"], "Original physical package census");
  assert(packages.length > 0 && packages.length <= 4096);
  assert.equal(new Set(packages).size, packages.length);
  assert.equal(packages.length, online["installedPackageCount"]);
  assert.equal(packages.length, complete["installedPackageCount"]);
  const fixture = String(online["fixture"]);
  const manager = reader.json("physical-manager.json");
  assert.equal(manager["pnpm"], "11.24.0");
  assert.equal(
    manager["archiveSha256"],
    "d1eab2433172661cc36a18ec85fce93f771db1962717329cc01ec9c2824ca24f",
  );
  const onlineCommand = reader.json("raw/installation-online-install.json");
  const offlineCommand = reader.json("raw/installation-offline-install.json");
  const args = list(onlineCommand["args"], "Actual physical online argv");
  assert.equal(args.length, 11);
  assert.deepEqual(args.slice(0, 9), [
    manager["entry"],
    "install",
    "--frozen-lockfile",
    "--ignore-scripts",
    "--ignore-pnpmfile",
    "--package-import-method=copy",
    "--verify-store-integrity",
    "--config.engine-strict=true",
    "--strict-peer-dependencies",
  ]);
  assert.equal(args[9], "--store-dir=" + posix.join(posix.dirname(fixture), "store"));
  assert.equal(args[10], "--reporter=append-only");
  assert.deepEqual(offlineCommand["args"], [...args, "--offline"]);
  for (const command of [onlineCommand, offlineCommand]) {
    assert.equal(command["executable"], manager["node"]);
    assert.equal(command["cwd"], fixture);
    assert.equal(command["status"], 0);
    assert.equal(command["signal"], null);
    assert.equal(command["error"], null);
  }
  const retired = reader.json("retirement-complete.json");
  assert.equal(retired["freshOffline"], true);
  assert.equal(retired["retainedStore"], true);
  assert(list(retired["roots"], "Actual retired fixture roots").length > 0);
  const before: unknown = JSON.parse(reader.read("staging-fixture-images.json").toString("utf8"));
  assert.equal(
    list(before, "Actual frozen source image census").length,
    complete["sourceTrackedFileCount"],
  );
  for (const phase of ["online", "offline"]) {
    assert.deepEqual(
      JSON.parse(reader.read(phase + "-fixture-images.json").toString("utf8")),
      before,
    );
  }
  assert.equal(digest(reader.read("online-installed-lock.yaml")), online["installedLockDigest"]);
  assert(
    reader.read("offline-installed-lock.yaml").equals(reader.read("online-installed-lock.yaml")),
  );
}
function validateActualArchives(reader: TargetReader): void {
  const record = reader.json("qualified-record.json");
  const coordinates = list(record["packages"], "Qualified five-package coordinates").map((value) =>
    row(value, "Package"),
  );
  assert.equal(coordinates.length, 5);
  const managed = list(
    reader.json("online-installation.json")["managed"],
    "Full managed package inventories",
  ).map((value) => row(value, "Package inventory"));
  assert.equal(managed.length, coordinates.length);
  for (const [index, coordinate] of coordinates.entries()) {
    const original = reader.json("archive-" + index + "-inventory.json");
    assert.equal(original["name"], coordinate["name"]);
    assert.equal(original["version"], coordinate["version"]);
    assert.equal(original["integrity"], coordinate["integrity"]);
    const bytes = reader.read("raw/target-archive-" + index + ".raw");
    assert.equal(original["bytes"], bytes.length);
    assert.equal(digest(bytes), original["digest"]);
    assert.equal(
      "sha512-" + createHash("sha512").update(bytes).digest("base64"),
      coordinate["integrity"],
    );
    const files = list(original["files"], "Complete archive file inventory").map((value) =>
      row(value, "Archive file"),
    );
    const archive: TargetPublishedArchive = {
      name: String(original["name"]),
      version: String(original["version"]),
      digest: String(original["digest"]),
      integrity: String(original["integrity"]),
      files,
    };
    const installed = managed.filter(
      (value) => value["name"] === archive.name && value["version"] === archive.version,
    );
    assert.equal(installed.length, 1);
    assertInstalledTargetPackage(
      list(installed[0]!["files"], "Actual package files").map((value) => row(value, "File")),
      archive,
    );
  }
}
function validateCentralInstallation(
  reader: TargetReader,
  witness: TargetInstallationWitness,
): void {
  const observed = reader.json("central-installation.json");
  assert.equal(observed["authorityRevision"], witness.selection.authorityRevision);
  assert.equal(observed["authorityTree"], witness.selection.authorityTree);
  assert.equal(observed["packageManager"], "pnpm@11.18.0");
  assert.equal(observed["exitCode"], 0);
  assert.equal(observed["trackedImagesUnchanged"], true);
  assert.equal(observed["actualOwnerImportAndSchemaValidation"], true);
  const before = list(
    JSON.parse(reader.read("central-before-images.json").toString("utf8")),
    "Actual Central source images",
  );
  assert(before.length > 0 && before.length < 10000);
  assert.equal(before.length, observed["sourceImageCount"]);
  assert.deepEqual(JSON.parse(reader.read("central-after-images.json").toString("utf8")), before);
  const selectedLock = before
    .map((value) => row(value, "Source image"))
    .filter((value) => value["path"] === "pnpm-lock.yaml");
  assert.equal(selectedLock.length, 1);
  assert.equal(
    digest(reader.read("central-source-lock.yaml")),
    "sha256:" + String(selectedLock[0]!["sha256"]),
  );
  assert.equal(digest(reader.read("central-installed-lock.yaml")), observed["installedLockDigest"]);
  const manager = reader.json("central-manager.json");
  assert.equal(manager["packageManager"], "pnpm@11.18.0");
  assert.equal(
    reader.read("raw/authority-central-manager-version.stdout").toString("utf8").trim(),
    "11.18.0",
  );
  const command = reader.json("raw/authority-central-metadata-install.json");
  assert.equal(command["cwd"], observed["central"]);
  assert.equal(command["executable"], manager["entry"]);
  assert.equal(manager["nativeFormat"], "ELF");
  assert.equal(command["status"], 0);
  assert.equal(command["signal"], null);
  assert.equal(command["error"], null);
  assert.deepEqual(command["args"], [
    "install",
    "--frozen-lockfile",
    "--ignore-scripts",
    "--ignore-pnpmfile",
    "--package-import-method=copy",
    "--verify-store-integrity",
    "--config.engine-strict=true",
    "--strict-peer-dependencies",
    "--store-dir=" + String(observed["store"]),
    "--reporter=append-only",
  ]);
  const runtime = reader.json("central-owner-runtime.json");
  assert.equal(runtime["actualOwnerImportAndSchemaValidation"], true);
  assert.equal(runtime["packageManager"], "pnpm@11.18.0");
  assert(String(runtime["ajvEntry"]).startsWith(String(observed["central"]) + "/node_modules/"));
}
export function validateTargetInstallationEvidence(
  archive: TargetEvidenceArchive,
  witness: TargetInstallationWitness,
): Row {
  const reader = targetEvidenceReader(archive, witness);
  const complete = reader.json("target-installation-complete.json");
  assert.equal(complete["schemaVersion"], 1);
  assert.equal(complete["state"], "SOURCE_BOUND_INSTALLATION_OBSERVED");
  for (const [key, value] of Object.entries(preparationIdentity(witness.selection))) {
    assert.deepEqual(complete[key], value, "Original target identity: " + key);
  }
  for (const [key, value] of Object.entries({
    runId: witness.runId,
    attempt: 1,
    callerRevision: witness.callerRevision,
    authorityRevision: witness.selection.authorityRevision,
    cohortId: witness.selection.cohortId,
    selectedLockDigest: witness.selection.selectedLockDigest,
    onlineExitCode: 0,
    offlineExitCode: 0,
  })) {
    assert.equal(complete[key], value, "Original observed target field: " + key);
  }
  const files = list(complete["retainedFiles"], "Complete original evidence file census").map(
    (value) => row(value, "Original retained file"),
  );
  const paths = files.map((file) => String(file["path"]));
  assert.equal(new Set(paths).size, paths.length);
  const actual = archive.members
    .filter((name) => name.startsWith(reader.prefix) && !name.endsWith("/"))
    .map((name) => name.slice(reader.prefix.length))
    .filter((name) => name !== "target-installation-complete.json");
  assert.deepEqual(
    paths.toSorted(),
    actual.toSorted(),
    "Original evidence census is incomplete or foreign",
  );
  for (const file of files) {
    const content = reader.read(String(file["path"]));
    assert.equal(content.length, file["bytes"]);
    assert.equal(digest(content), file["digest"], "Retained original evidence digest mismatch");
  }
  validateCommandStreams(reader, files);
  validateCentralInstallation(reader, witness);
  validateTargetProjection(reader.json("qualified-projection.json"), witness.selection);
  assert.equal(digest(reader.read("pnpm-lock.yaml")), witness.selection.selectedLockDigest);
  validateActualInstallations(reader, complete);
  validateActualArchives(reader);
  return complete;
}
