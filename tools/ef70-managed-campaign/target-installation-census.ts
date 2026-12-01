import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { row, digest, type Row } from "./campaign-io.ts";
import { list, regularImage, text } from "../ef70-managed-adoption/files.ts";
import { installedFiles } from "./installed-controller-inventory.ts";
import { invokeSuccessorOwner, observeSuccessorRegistry } from "./controller-successor-inputs.ts";
import { ownedDirectory } from "./owned-root.ts";
import { TargetPreparationIO, targetJson, targetProducerRoot } from "./target-installation-io.ts";

const shimNames: Readonly<Record<string, readonly string[]>> = {
  "@agent-teams/repository-mutation": [],
  "@agent-teams/document-authoring": ["node_modules/.bin/yaml"],
  "@agent-teams/docs-protocol": ["node_modules/.bin/yaml"],
  "@agent-teams/docs-protocol-agent-teams": [
    "node_modules/.bin/agent-teams-docs",
    "node_modules/.bin/docs-protocol",
    "node_modules/.bin/yaml",
  ],
  "@agent-teams/engineering-foundation": ["node_modules/.bin/tsc", "node_modules/.bin/yaml"],
};
export interface TargetPublishedArchive {
  readonly name: string;
  readonly version: string;
  readonly digest: string;
  readonly integrity: string;
  readonly files: readonly Row[];
}
const archiveModesScript = [
  "import json,sys,tarfile",
  "with tarfile.open(sys.argv[1],mode='r:gz') as archive:",
  " entries=archive.getmembers()",
  " if len(entries)>4096: raise ValueError('Archive census bound')",
  " print(json.dumps([{'path':x.name[8:],'mode':x.mode} for x in entries if x.isfile()]))",
].join("\n");
export async function observeTargetArchives(
  io: TargetPreparationIO,
  record: Row,
): Promise<TargetPublishedArchive[]> {
  const archiveOwner = row(
    await import(pathToFileURL(join(targetProducerRoot, "scripts/pack-artifact-archive.mjs")).href),
    "Qualified producer archive owner",
  );
  const coordinates = list(record["packages"], "Actual qualified packages").map((item) =>
    row(item, "Package"),
  );
  const archives: TargetPublishedArchive[] = [];
  for (const [index, coordinate] of coordinates.entries()) {
    const name = text(coordinate["name"], "Package name");
    const version = text(coordinate["version"], "Package version");
    assert(Object.hasOwn(shimNames, name));
    assert.equal(coordinate["registry"], "https://registry.npmjs.org/");
    const provenance = row(coordinate["provenance"], "Qualified published provenance");
    assert.equal(provenance["signature_verified"], true);
    assert.equal(provenance["source_repository_id"], 1316243988);
    assert.equal(provenance["source_repository"], "agent-teams-ai/engineering-foundation");
    assert.equal(provenance["source_workflow"], ".github/workflows/release.yml");
    assert.equal(provenance["workflow_run_attempt"], 1);
    const raw = join(io.root, "raw");
    const metadata = row(
      JSON.parse(
        (
          await observeSuccessorRegistry(
            raw,
            "https://registry.npmjs.org/" + encodeURIComponent(name) + "/" + version,
            "target-metadata-" + index,
          )
        ).toString("utf8"),
      ),
      "Original registry metadata",
    );
    assert.equal(metadata["name"], name);
    assert.equal(metadata["version"], version);
    const dist = row(metadata["dist"], "Original published distribution");
    assert.equal(dist["integrity"], coordinate["integrity"]);
    const integrity = text(dist["integrity"], "Accepted published integrity");
    assert.match(integrity, /^sha512-[A-Za-z0-9+/]+={0,2}$/u);
    const url =
      "https://registry.npmjs.org/" + name + "/-/" + name.split("/")[1]! + "-" + version + ".tgz";
    assert.equal(dist["tarball"], url);
    const content = await observeSuccessorRegistry(raw, url, "target-archive-" + index);
    assert.equal("sha512-" + createHash("sha512").update(content).digest("base64"), integrity);
    const inspection = row(
      invokeSuccessorOwner(archiveOwner, "inspectCompressedTarArchive", [content, name]),
      "Complete owner archive census",
    );
    const modes = list(
      JSON.parse(
        io
          .command(
            "archive-modes-" + index,
            "/usr/bin/python3",
            ["-I", "-c", archiveModesScript, join(raw, "target-archive-" + index + ".raw")],
            targetProducerRoot,
          )
          .toString("utf8"),
      ),
      "Archive modes",
    ).map((item) => row(item, "Archive mode"));
    const entries = list(inspection["entries"], "Complete archive entries").map((item) =>
      row(item, "Archive entry"),
    );
    const files = entries
      .filter((entry) => entry["type"] === "0")
      .map((entry) => {
        const path = text(entry["name"], "Archive path").slice("package/".length);
        assert(String(entry["name"]).startsWith("package/") && Buffer.isBuffer(entry["data"]));
        const selectedModes = modes.filter((mode) => mode["path"] === path);
        assert.equal(selectedModes.length, 1);
        const mode = selectedModes[0]!["mode"];
        assert(mode === 0o644 || mode === 0o755, "Unexpected published file permissions");
        return {
          path,
          bytes: entry["size"],
          mode,
          sha256: createHash("sha256").update(entry["data"]).digest("hex"),
        };
      })
      .toSorted((a, b) => a.path.localeCompare(b.path, "en"));
    assert.equal(modes.length, files.length);
    const archive = { name, version, digest: digest(content), integrity, files };
    io.record("archive-" + index + "-inventory", {
      ...archive,
      bytes: content.length,
      provenance,
      provenanceScope:
        "Reused from the actual protected qualified Central record; archive bytes and full file inventory independently rechecked here.",
    });
    archives.push(archive);
  }
  return archives;
}
export function assertInstalledTargetPackage(
  files: readonly Row[],
  archive: TargetPublishedArchive,
): void {
  const expectedShims = shimNames[archive.name];
  assert(expectedShims !== undefined);
  const shims = files.filter((file) => expectedShims.includes(String(file["path"])));
  assert.deepEqual(shims.map((file) => file["path"]).toSorted(), [...expectedShims].toSorted());
  for (const shim of shims) {
    assert.equal(shim["mode"], 0o755);
    assert(typeof shim["bytes"] === "number" && shim["bytes"] > 0 && shim["bytes"] <= 64 * 1024);
  }
  const ordinary = files
    .filter((file) => !expectedShims.includes(String(file["path"])))
    .toSorted((a, b) => String(a["path"]).localeCompare(String(b["path"]), "en"));
  assert.deepEqual(ordinary, archive.files, "Installed full published bytes/modes/census changed");
}
export function observeTargetInstallation(
  io: TargetPreparationIO,
  fixture: string,
  phase: "online" | "offline",
  archives: readonly TargetPublishedArchive[],
): Row {
  const modules = join(fixture, "node_modules"),
    virtual = join(modules, ".pnpm");
  ownedDirectory(modules);
  ownedDirectory(virtual);
  const packages = readdirSync(virtual)
    .filter((name) => name !== "node_modules" && lstatSync(join(virtual, name)).isDirectory())
    .toSorted();
  assert(packages.length > 0 && packages.length <= 4096);
  for (const name of packages) {
    ownedDirectory(join(virtual, name));
  }
  const managed = archives.map((archive) => {
    const packageRoot = join(
      virtual,
      archive.name.replace("/", "+") + "@" + archive.version,
      "node_modules",
      archive.name,
    );
    assert.equal(realpathSync(packageRoot), packageRoot);
    const manifest = targetJson(join(packageRoot, "package.json"));
    assert.equal(manifest["name"], archive.name);
    assert.equal(manifest["version"], archive.version);
    const files = installedFiles(packageRoot).map((file) => ({ ...file }));
    assertInstalledTargetPackage(files, archive);
    for (const shim of shimNames[archive.name]!) {
      assert(readFileSync(join(packageRoot, shim), "utf8").startsWith("#!/bin/sh\n"));
    }
    return { name: archive.name, version: archive.version, files };
  });
  io.retain(phase + "-modules.yaml", readFileSync(join(modules, ".modules.yaml")));
  io.retain(phase + "-installed-lock.yaml", readFileSync(join(virtual, "lock.yaml")));
  const result = {
    fixture,
    installedPackageCount: packages.length,
    packages,
    managed,
    installedLockDigest: "sha256:" + regularImage(join(virtual, "lock.yaml")).sha256,
  };
  io.record(phase + "-installation", result);
  return result;
}
