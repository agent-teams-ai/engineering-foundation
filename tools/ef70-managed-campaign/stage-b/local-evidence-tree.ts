import { existsSync, lstatSync, readdirSync, readlinkSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { digest, type Row } from "../campaign-io.ts";
import { readStableLocalEvidenceFile } from "./local-evidence-file.ts";

type RetainEvidence = (name: string, content: Buffer) => void;

// The finite O/C histories retain both raw names for two completed transactions.
// Their observed journal bytes alone exceed 64 MiB; every name still counts.
const maximumRefusalLocalEvidenceBytes = 128 * 1024 * 1024;
const maximumActivationLocalEvidenceBytes = 64 * 1024 * 1024;

function readLocalFile(path: string, name: string, maximumBytes = 64 * 1024 * 1024) {
  const requireCanonical = () => {
    const canonical = realpathSync(path);
    if (canonical !== path) {
      throw new Error(
        `Local owner evidence traverses an alias: ${JSON.stringify({ path, name, canonical })}`,
      );
    }
  };
  requireCanonical();
  const observed = readStableLocalEvidenceFile(path, name, maximumBytes);
  requireCanonical();
  return observed;
}

function capturedTotal(
  total: number,
  content: Buffer,
  path: string,
  name: string,
  maximumBytes: number,
): number {
  const next = total + content.length;
  if (next > maximumBytes) {
    throw new Error(
      `Local owner evidence exceeds byte bound: ${JSON.stringify({ path, name, capturedBytes: total, selectedBytes: content.length, maximumBytes })}`,
    );
  }
  return next;
}

export function captureRefusalLocalEvidence(root: string, retain: RetainEvidence): readonly Row[] {
  const directory = join(root, ".agent-teams-local");
  if (!existsSync(directory)) {
    return [{ path: ".agent-teams-local", state: "absent" }];
  }
  const entries: Row[] = [];
  let total = 0;
  function visit(path: string, name: string, depth: number): void {
    if (depth > 16 || entries.length >= 2048) {
      throw new Error("Local owner evidence exceeds capture bounds.");
    }
    const stat = lstatSync(path);
    if (stat.isSymbolicLink()) {
      throw new Error("Local owner evidence contains a symlink.");
    }
    if (stat.isDirectory()) {
      entries.push({ path: name, state: "directory", mode: stat.mode & 0o777 });
      for (const child of readdirSync(path).toSorted()) {
        visit(join(path, child), `${name}/${child}`, depth + 1);
      }
    } else {
      const observed = readLocalFile(path, name);
      const content = observed.bytes;
      total = capturedTotal(total, content, path, name, maximumRefusalLocalEvidenceBytes);
      retain(name, content);
      entries.push({
        path: name,
        state: "file",
        mode: observed.mode,
        links: observed.links,
        bytes: content.length,
        sha256: digest(content),
      });
    }
  }
  visit(directory, ".agent-teams-local", 0);
  return entries;
}

// Selected only for the owned local tree after the public idle-barrier admission.
// Keep activation's original entry shape, raw root/... paths, 32 MiB file and 64 MiB total caps.
export function captureActivationLocalEvidence(
  consumer: string,
  retain: RetainEvidence,
): readonly Row[] {
  const root = join(consumer, ".agent-teams-local");
  const entries: Row[] = [];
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
    const entry: Row = {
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
      const ownerName = ".agent-teams-local" + name.slice("root".length);
      const observed = readLocalFile(path, ownerName, 32 * 1024 * 1024);
      const content = observed.bytes;
      total = capturedTotal(total, content, path, ownerName, maximumActivationLocalEvidenceBytes);
      Object.assign(entry, {
        mode: observed.mode,
        dev: observed.dev,
        ino: observed.ino,
        bytes: content.length,
        sha256: digest(content),
      });
      retain(name, content);
    } else if (kind === "symlink") {
      entry["target"] = readlinkSync(path);
    }
  }
  try {
    visit(root, "root", 0);
  } catch (error) {
    if (
      entries.length === 0 &&
      error instanceof Error &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return [{ path: "root", kind: "absent" }];
    }
    throw error;
  }
  return entries;
}
