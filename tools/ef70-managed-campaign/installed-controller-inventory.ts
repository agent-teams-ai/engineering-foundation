import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { ownedDirectory } from "./owned-root.ts";

export interface InstalledControllerFile {
  readonly path: string;
  readonly mode: number;
  readonly sha256: string;
  readonly bytes: number;
}

/** Complete ordinary-file inventory; importing this observer creates no campaign roots. */
export function installedFiles(packageRoot: string): InstalledControllerFile[] {
  ownedDirectory(packageRoot);
  const files: InstalledControllerFile[] = [];
  function visit(directory: string): void {
    for (const name of readdirSync(directory).toSorted()) {
      const path = join(directory, name),
        stat = lstatSync(path);
      assert(!stat.isSymbolicLink(), "Unexpected installed package link");
      if (stat.isDirectory()) {
        visit(path);
      } else {
        assert(stat.isFile() && stat.nlink === 1 && stat.size <= 32 * 1024 * 1024);
        assert(files.length < 4096);
        files.push({
          path: relative(packageRoot, path),
          mode: stat.mode & 0o777,
          sha256: createHash("sha256").update(readFileSync(path)).digest("hex"),
          bytes: stat.size,
        });
      }
    }
  }
  visit(packageRoot);
  return files.toSorted((a, b) => (a.path < b.path ? -1 : 1));
}
