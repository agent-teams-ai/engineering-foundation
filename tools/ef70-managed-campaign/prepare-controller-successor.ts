import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { installedFiles } from "./installed-controller-inventory.ts";
import { observationChildEnvironment, ownedDirectory } from "./owned-root.ts";
import {
  admitSuccessorLock,
  invokeSuccessorOwner as invoke,
  observeSuccessorRegistry,
  successorContained as contained,
  successorCoordinates as coordinates,
  successorHash as hash,
  successorJson as json,
  successorProducerBase as producerBase,
  successorRecord as record,
  successorRepository as repository,
  successorRow as row,
  successorText as text,
  type SuccessorRow as Row,
} from "./controller-successor-inputs.ts";

const producerRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

type SuccessorCommand = (
  label: string,
  executable: string,
  args: readonly string[],
  cwd: string,
) => Buffer;
interface SuccessorContext {
  readonly raw: string;
  readonly candidate: string;
  readonly installation: string;
  readonly packages: Row;
  readonly audit: Row;
  readonly releaseOwner: Row;
  readonly archiveOwner: Row;
  readonly command: SuccessorCommand;
}

async function authenticateSuccessorCoordinate(
  context: SuccessorContext,
  coordinate: (typeof coordinates)[number],
  index: number,
): Promise<Row> {
  const { raw, candidate, installation, packages, audit, releaseOwner, archiveOwner, command } =
    context;
  const locked = row(packages["node_modules/" + coordinate.name], "Locked managed package");
  assert.equal(locked["version"], coordinate.version);
  const metadata = row(
    JSON.parse(
      (
        await observeSuccessorRegistry(
          raw,
          "https://registry.npmjs.org/" +
            encodeURIComponent(coordinate.name) +
            "/" +
            coordinate.version,
          "controller-" + index + "-metadata",
        )
      ).toString("utf8"),
    ),
    "Published metadata",
  );
  assert.equal(metadata["name"], coordinate.name);
  assert.equal(metadata["version"], coordinate.version);
  const dist = row(metadata["dist"], "Published distribution");
  assert.equal(dist["tarball"], locked["resolved"]);
  assert.equal(dist["integrity"], locked["integrity"]);
  const bytes = await observeSuccessorRegistry(
    raw,
    text(dist["tarball"], "Published archive"),
    "controller-" + index + "-archive",
  );
  invoke(releaseOwner, "assertDownloadedTarballIntegrity", [
    bytes,
    dist["integrity"],
    coordinate.name,
  ]);
  const provenance = row(
    invoke(releaseOwner, "verifiedProvenanceFromNpmAudit", [
      audit,
      { ...coordinate, integrity: dist["integrity"] },
      {
        repository,
        workflow: ".github/workflows/release.yml",
        ref: "refs/heads/main",
        expectedInvocation: repository + "/actions/runs/" + coordinate.run + "/attempts/1",
      },
    ]),
    "Verified published provenance",
  );
  assert.equal(provenance["commit"], coordinate.commit);
  command(
    "publisher-ancestry-" + index,
    "git",
    ["merge-base", "--is-ancestor", coordinate.commit, producerBase],
    producerRoot,
  );
  const inspection = row(
    invoke(archiveOwner, "inspectCompressedTarArchive", [bytes, coordinate.name]),
    "Authenticated archive census",
  );
  const entries = inspection["entries"];
  assert(Array.isArray(entries));
  const archiveFiles = entries
    .map((entry: unknown) => row(entry, "Archive member"))
    .filter((entry) => entry["type"] === "0")
    .map((entry) => {
      const name = text(entry["name"], "Archive member path");
      assert(name.startsWith("package/") && Buffer.isBuffer(entry["data"]));
      return {
        path: name.slice("package/".length),
        bytes: entry["size"],
        sha256: hash(entry["data"]),
      };
    })
    .toSorted((a, b) => (a.path < b.path ? -1 : 1));
  const files = installedFiles(join(installation, "node_modules", coordinate.name));
  assert.deepEqual(
    files.map(({ path, bytes: fileBytes, sha256 }) => ({ path, bytes: fileBytes, sha256 })),
    archiveFiles,
    "Installed bytes/census differ from authenticated published archive",
  );
  const installedManifest = json(
    join(installation, "node_modules", coordinate.name, "package.json"),
  );
  assert.equal(installedManifest["name"], coordinate.name);
  assert.equal(installedManifest["version"], coordinate.version);
  const leaf = coordinate.name.split("/").at(-1)!;
  const inventory = record(candidate, "installed-" + leaf + "-inventory", {
    name: coordinate.name,
    version: coordinate.version,
    archiveSha256: hash(bytes),
    files,
  });
  return {
    name: coordinate.name,
    version: coordinate.version,
    url: dist["tarball"],
    integrity: dist["integrity"],
    bytes: bytes.length,
    sha256: hash(bytes),
    provenance,
    workflowRun: coordinate.run,
    inventory: relative(candidate, inventory),
    inventorySha256: hash(readFileSync(inventory)),
    installedFileCount: files.length,
  };
}

/** Prepare authentic published inputs without invoking any consumer or managed operation. */
export async function prepareControllerSuccessor(
  input: string,
  npm: string,
  output: string,
): Promise<void> {
  assert.equal(process.version, "v26.12.1");
  ownedDirectory(input);
  assert(isAbsolute(npm) && resolve(npm) === npm && lstatSync(npm).isFile());
  assert(isAbsolute(output) && resolve(output) === output);
  ownedDirectory(dirname(output));
  assert(
    !contained(producerRoot, output) && !contained(input, output) && !contained(output, input),
  );
  const packages = admitSuccessorLock(input);
  mkdirSync(output, { mode: 0o700 });
  const raw = join(output, "raw"),
    candidate = join(output, "candidate"),
    installation = join(output, "controller");
  for (const path of [raw, candidate, installation]) {
    mkdirSync(path, { mode: 0o700 });
  }
  for (const name of ["package.json", "package-lock.json"]) {
    copyFileSync(join(input, name), join(installation, name));
    copyFileSync(join(input, name), join(candidate, "controller-" + name));
  }
  function command(
    label: string,
    executable: string,
    args: readonly string[],
    cwd: string,
  ): Buffer {
    const observed = spawnSync(executable, args, {
      cwd,
      shell: false,
      env: observationChildEnvironment(),
      timeout: 180_000,
      maxBuffer: 8 * 1024 * 1024,
    });
    writeFileSync(join(raw, label + ".stdout"), observed.stdout ?? Buffer.alloc(0), {
      flag: "wx",
      mode: 0o600,
    });
    writeFileSync(join(raw, label + ".stderr"), observed.stderr ?? Buffer.alloc(0), {
      flag: "wx",
      mode: 0o600,
    });
    record(raw, label, {
      executable,
      args,
      status: observed.status,
      signal: observed.signal,
      error: observed.error?.message ?? null,
    });
    assert.equal(observed.error, undefined, label + " transport failure");
    assert.equal(observed.signal, null, label + " interrupted");
    assert.equal(observed.status, 0, label + " failed");
    return observed.stdout;
  }
  command(
    "npm-ci",
    process.execPath,
    [
      npm,
      "ci",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      "--registry=https://registry.npmjs.org/",
    ],
    installation,
  );
  for (const name of ["package.json", "package-lock.json"]) {
    assert(
      readFileSync(join(input, name)).equals(readFileSync(join(installation, name))),
      "npm changed frozen input " + name,
    );
  }
  const auditBytes = command(
    "npm-signature-audit",
    process.execPath,
    [
      npm,
      "audit",
      "signatures",
      "--json",
      "--include-attestations",
      "--registry=https://registry.npmjs.org/",
    ],
    installation,
  );
  const audit = row(JSON.parse(auditBytes.toString("utf8")), "Actual npm signature audit");
  assert.deepEqual(audit["invalid"], []);
  assert.deepEqual(audit["missing"], []);
  writeFileSync(join(candidate, "controller-signature-audit.json"), auditBytes, {
    flag: "wx",
    mode: 0o600,
  });
  const releaseOwner = row(
    await import(
      pathToFileURL(join(producerRoot, "scripts/release-publish-ordered-runtime.mjs")).href
    ),
    "Release provenance owner",
  );
  const archiveOwner = row(
    await import(pathToFileURL(join(producerRoot, "scripts/pack-artifact-archive.mjs")).href),
    "Archive owner",
  );
  const archives: Row[] = [];
  const context = {
    raw,
    candidate,
    installation,
    packages,
    audit,
    releaseOwner,
    archiveOwner,
    command,
  };
  for (const [index, coordinate] of coordinates.entries()) {
    archives.push(await authenticateSuccessorCoordinate(context, coordinate, index));
  }
  record(candidate, "controller-archive-integrity", archives);
  record(candidate, "preparation", {
    schemaVersion: 1,
    state: "INPUTS_PREPARED_NOT_QUALIFIED",
    reviewedProducerBase: producerBase,
    acceptedCentralRevision: null,
    acceptedCohort: null,
    acceptedQualification: null,
    selectedTargetLockDigest: null,
    node: process.version,
    npm: command("npm-version", process.execPath, [npm, "--version"], installation)
      .toString("utf8")
      .trim(),
    auditSha256: hash(auditBytes),
    manifestSha256: hash(readFileSync(join(candidate, "controller-package.json"))),
    lockSha256: hash(readFileSync(join(candidate, "controller-package-lock.json"))),
    lockedPackageCount: Object.keys(packages).length - 1,
    managedInstalledFileCount: archives.reduce(
      (total, entry) => total + Number(entry["installedFileCount"]),
      0,
    ),
    scope:
      "Fresh frozen npm install with scripts disabled, successful signature audit, producer-verified SLSA, authenticated tarballs and complete installed bytes/census. Modes are observed after that genuine npm installation. No managed campaign or Central qualification was performed.",
    archives,
  });
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [input, npm, output] = process.argv.slice(2);
  assert(
    process.argv.length === 5 && input !== undefined && npm !== undefined && output !== undefined,
    "Usage: prepare-controller-successor.ts <input-lock-directory> <absolute-npm-entrypoint> <fresh-external-output-directory>",
  );
  await prepareControllerSuccessor(input, npm, output);
}
