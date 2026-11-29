import { lstatSync, readdirSync, readlinkSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { digest, evidence, type JsonRecord } from "../stage-a/io.ts";
import { bytes } from "./context.ts";
import { captureActivationLocalEvidence } from "./local-evidence-tree.ts";

import type { ProcessIdentity } from "./activation-proc-io.ts";

export { identity, processTable, type ProcessIdentity } from "./activation-proc-io.ts";
export { sample, type ProcessSample } from "./activation-process-sample.ts";

export function absent(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}
export function external(path: string, roots: readonly string[]): void {
  for (const root of roots) {
    const relation = relative(root, path);
    if (
      relation === "" ||
      (!isAbsolute(relation) && relation !== ".." && !relation.startsWith(`..${sep}`))
    ) {
      throw new Error("Selected external path overlaps a protected root.");
    }
  }
}
export function fileState(path: string, label: string): JsonRecord {
  try {
    const stat = lstatSync(path);
    const kind = stat.isSymbolicLink()
      ? "symlink"
      : stat.isFile()
        ? "file"
        : stat.isDirectory()
          ? "directory"
          : "other";
    if (kind !== "file") {
      return {
        path,
        kind,
        mode: stat.mode & 0o777,
        dev: stat.dev,
        ino: stat.ino,
        ...(kind === "symlink" ? { target: readlinkSync(path) } : {}),
      };
    }
    const content = bytes(path);
    evidence(label, content);
    return {
      path,
      kind,
      mode: stat.mode & 0o777,
      dev: stat.dev,
      ino: stat.ino,
      bytes: content.length,
      sha256: digest(content),
    };
  } catch (error) {
    if (absent(error)) {
      return { path, kind: "absent" };
    }
    throw error;
  }
}
export function localTreeState(consumer: string, label: string): readonly JsonRecord[] {
  return captureActivationLocalEvidence(consumer, (name, content) =>
    evidence(`${label}/${name}`, content),
  );
}

export function treeState(
  root: string,
  label: string,
  retainBytes: boolean,
): readonly JsonRecord[] {
  const entries: JsonRecord[] = [];
  let total = 0;
  function visit(path: string, name: string, depth: number): void {
    if (depth > 16 || entries.length >= 2048) {
      throw new Error("Local evidence exceeds capture bounds.");
    }
    const stat = lstatSync(path);
    const kind = stat.isSymbolicLink()
      ? "symlink"
      : stat.isDirectory()
        ? "directory"
        : stat.isFile()
          ? "file"
          : "other";
    const entry: JsonRecord = {
      path: name,
      kind,
      mode: stat.mode & 0o777,
      dev: stat.dev,
      ino: stat.ino,
    };
    entries.push(entry);
    if (kind === "directory") {
      for (const child of readdirSync(path).toSorted()) {
        visit(join(path, child), `${name}/${child}`, depth + 1);
      }
    } else if (kind === "file") {
      const content = bytes(path);
      total += content.length;
      if (total > 64 * 1024 * 1024) {
        throw new Error("Local evidence exceeds byte bound.");
      }
      Object.assign(entry, { bytes: content.length, sha256: digest(content) });
      if (retainBytes) {
        evidence(`${label}/${name}`, content);
      }
    } else if (kind === "symlink") {
      entry["target"] = readlinkSync(path);
    }
  }
  try {
    visit(root, "root", 0);
  } catch (error) {
    if (entries.length === 0 && absent(error)) {
      return [{ path: "root", kind: "absent" }];
    }
    throw error;
  }
  return entries;
}

export function backupNames(consumer: string): readonly string[] {
  return readdirSync(consumer)
    .filter((name) => name.startsWith(".docs-consumer-upgrade-modules-"))
    .toSorted();
}
export function installedState(consumer: string, phase: string): JsonRecord {
  const manifests = [
    "@agent-teams/repository-mutation",
    "@agent-teams/document-authoring",
    "@agent-teams/docs-protocol",
    "@agent-teams/docs-protocol-agent-teams",
    "@agent-teams/engineering-foundation",
  ].map((name) =>
    fileState(
      join(consumer, "node_modules", name, "package.json"),
      `installation/${phase}/${name}/package.json`,
    ),
  );
  const modules = fileState(
    join(consumer, "node_modules"),
    `installation/${phase}/unexpected-node-modules.bin`,
  );
  const backups = backupNames(consumer).map((name) => ({
    name,
    metadata: fileState(join(consumer, name), `installation/${phase}/${name}.bin`),
    entries: readdirSync(join(consumer, name)).toSorted(),
  }));
  return {
    modules,
    manifests,
    backups,
    rootEntries: readdirSync(consumer).toSorted(),
    scope:
      "Root identity and selected package manifests only; not a full installed-file digest inventory.",
  };
}

export function descendantProcesses(
  table: readonly ProcessIdentity[],
  root: number,
): readonly ProcessIdentity[] {
  const selected = new Set([root]);
  let changed = true;
  while (changed) {
    changed = false;
    for (const entry of table) {
      if (selected.has(entry.ppid) && !selected.has(entry.pid)) {
        selected.add(entry.pid);
        changed = true;
      }
    }
  }
  return table.filter((value) => selected.has(value.pid));
}
