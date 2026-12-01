import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { row, type Row } from "../ef70-managed-campaign/campaign-io.ts";
import { ownedDirectory } from "../ef70-managed-campaign/owned-root.ts";
import { list, regularImage, relativePath, text } from "./files.ts";

export interface ZipCommands {
  command(label: string, executable: string, args: readonly string[], cwd: string): Buffer;
  record(name: string, value: unknown): string;
}
export function archiveCommandEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
  const selected = { ...environment };
  for (const name of ["UNZIP", "UNZIPOPT", "ZIPINFO", "ZIPINFOOPT"]) {
    delete selected[name];
  }
  return selected;
}

// zipfile inspects only the original container. No archive path is ever extracted to disk.
const metadataScript = [
  "import json,stat,sys,zipfile",
  "with zipfile.ZipFile(sys.argv[1]) as archive:",
  " entries=archive.infolist()",
  " if len(entries)>40000: raise ValueError('ZIP entry census exceeds bound')",
  " if any(x.orig_filename!=x.filename for x in entries): raise ValueError('ZIP name truncation refused')",
  " print(json.dumps([{'name':x.filename,'bytes':x.file_size,'compressed':x.compress_size,'flags':x.flag_bits,'method':x.compress_type,'mode':stat.S_IFMT(x.external_attr>>16)} for x in entries],separators=(',',':')))",
].join("\n");
const crcScript = [
  "import json,sys,zipfile",
  "total=0",
  "with zipfile.ZipFile(sys.argv[1]) as archive:",
  " for entry in archive.infolist():",
  "  count=0",
  "  with archive.open(entry) as stream:",
  "   while True:",
  "    chunk=stream.read(1024*1024)",
  "    if not chunk: break",
  "    count+=len(chunk); total+=len(chunk)",
  "    if count>32*1024*1024 or total>1792*1024*1024: raise ValueError('Actual ZIP expansion exceeds bound')",
  "  if count!=entry.file_size: raise ValueError('Actual ZIP member size changed')",
  "print(json.dumps({'crcChecked':True,'expandedBytes':total}))",
].join("\n");

export function admitZipMetadata(value: unknown, prefix: string): readonly Row[] {
  assert.match(prefix, /^ef70-evidence-[1-9][0-9]*-[1-9][0-9]*\/$/u);
  const entries = list(value, "Original ZIP directory").map((entry) => row(entry, "ZIP entry"));
  assert(entries.length > 0 && entries.length <= 40_000);
  let expanded = 0;
  const names = new Set<string>();
  const fileNames = new Set<string>();
  for (const entry of entries) {
    const name = text(entry["name"], "ZIP member");
    assert(/^[A-Za-z0-9._/@+%-]+\/?$/u.test(name), "Unsupported ZIP member name");
    relativePath(name.endsWith("/") ? name.slice(0, -1) : name);
    const canonical = name.replace(/\/$/u, "").toLowerCase();
    assert(!names.has(canonical), "Duplicate or case-colliding ZIP member");
    names.add(canonical);
    if (!name.endsWith("/")) {
      fileNames.add(canonical);
    }
    assert(
      name.startsWith(prefix) || name.startsWith(prefix.replace("ef70-evidence-", "ef70-quality-")),
      "Foreign artifact namespace",
    );
    for (const key of ["bytes", "compressed", "flags", "method", "mode"]) {
      const number = entry[key];
      assert(typeof number === "number" && Number.isSafeInteger(number) && number >= 0);
    }
    assert.equal(Number(entry["flags"]) & 1, 0, "Encrypted artifacts are unsupported");
    assert([0, 8].includes(Number(entry["method"])), "Only stored/deflated official artifacts");
    assert(
      [0, 0o100000, 0o040000].includes(Number(entry["mode"])),
      "Archive aliases/special files refused",
    );
    if (name.endsWith("/")) {
      assert.equal(entry["bytes"], 0);
      assert([0, 0o040000].includes(Number(entry["mode"])));
    } else {
      assert.notEqual(entry["mode"], 0o040000);
    }
    assert(Number(entry["bytes"]) <= 32 * 1024 * 1024, "One member exceeds the owner byte bound");
    expanded += Number(entry["bytes"]);
    assert(expanded <= 1792 * 1024 * 1024, "Original evidence plus quality ZIP exceeds byte bound");
  }
  for (const entry of entries) {
    const parts = String(entry["name"]).replace(/\/$/u, "").split("/");
    for (let index = 1; index < parts.length; index += 1) {
      const parent = parts.slice(0, index).join("/").toLowerCase();
      assert(!fileNames.has(parent), "A ZIP file is also an ancestor directory");
    }
  }
  return entries;
}

export function inspectOfficialZip(
  io: ZipCommands,
  selection: {
    readonly directory: string;
    readonly digest: string;
    readonly prefix: string;
    readonly cwd: string;
  },
) {
  ownedDirectory(selection.directory);
  const names = readdirSync(selection.directory);
  assert.equal(names.length, 1, "One exact official raw artifact ZIP is required");
  const path = join(selection.directory, names[0]!);
  const image = regularImage(path, 512 * 1024 * 1024);
  assert(image.bytes > 0);
  assert.equal("sha256:" + image.sha256, selection.digest);
  const metadata = io.command(
    "zip-directory",
    "/usr/bin/python3",
    ["-I", "-c", metadataScript, path],
    selection.cwd,
  );
  const entries = admitZipMetadata(JSON.parse(metadata.toString("utf8")), selection.prefix);
  const crc = row(
    JSON.parse(
      io
        .command("zip-crc", "/usr/bin/python3", ["-I", "-c", crcScript, path], selection.cwd)
        .toString("utf8"),
    ),
    "Original bounded ZIP CRC census",
  );
  assert.equal(crc["crcChecked"], true);
  assert.equal(
    crc["expandedBytes"],
    entries.reduce((sum, entry) => sum + Number(entry["bytes"]), 0),
  );
  const members = entries.map((entry) => String(entry["name"]));
  const memberSizes = new Map(
    entries.map((entry) => [String(entry["name"]), Number(entry["bytes"])]),
  );
  const cache = new Map<string, Buffer>();
  let selectedBytes = 0;
  const read = (name: string): Buffer => {
    const cached = cache.get(name);
    if (cached !== undefined) {
      return cached;
    }
    assert(memberSizes.has(name) && !name.endsWith("/"), "Missing unique original member");
    selectedBytes += memberSizes.get(name)!;
    assert(selectedBytes <= 128 * 1024 * 1024, "Selected evidence exceeds expanded byte bound");
    const content = io.command("zip-member", "/usr/bin/unzip", ["-p", path, name], selection.cwd);
    assert.equal(content.length, memberSizes.get(name));
    cache.set(name, content);
    return content;
  };
  const assertUnchanged = (): void =>
    assert.deepEqual(regularImage(path, 512 * 1024 * 1024), image);
  assertUnchanged();
  io.record("original-zip-census", {
    image,
    prefix: selection.prefix,
    entries,
    crcChecked: true,
    extracted: false,
  });
  return { digest: selection.digest, bytes: image.bytes, members, read, assertUnchanged };
}
