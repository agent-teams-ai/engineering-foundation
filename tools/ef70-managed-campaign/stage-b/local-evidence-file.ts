import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
  type BigIntStats,
} from "node:fs";

export interface StableLocalFile {
  readonly bytes: Buffer;
  readonly mode: number;
  readonly links: string;
  readonly dev: number;
  readonly ino: number;
}

const retainedAtomicTemporaryPath =
  /^\.agent-teams-local\/\.foundation-retired-evidence-\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/owned-temporary$/u;
const completedKnownFileEvidencePath =
  /^\.agent-teams-local\/scaffolding-transaction\.json\.completed-known-file-evidence\/[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/evidence$/u;

function sameLocalFileIdentity(left: BigIntStats, right: BigIntStats): boolean {
  return (
    left.isFile() &&
    right.isFile() &&
    left.dev === right.dev &&
    left.ino === right.ino &&
    left.birthtimeNs === right.birthtimeNs
  );
}

function sameLocalFileSnapshot(left: BigIntStats, right: BigIntStats): boolean {
  return (
    sameLocalFileIdentity(left, right) &&
    left.mode === right.mode &&
    left.uid === right.uid &&
    left.gid === right.gid &&
    left.nlink === right.nlink &&
    left.size === right.size &&
    left.ctimeNs === right.ctimeNs &&
    left.mtimeNs === right.mtimeNs
  );
}

function localEvidenceByteLimit(maximumBytes: number): bigint {
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes < 0 || maximumBytes > 64 * 1024 * 1024) {
    throw new RangeError("Local evidence byte limit must stay within the existing 64 MiB cap.");
  }
  return BigInt(maximumBytes);
}

function numericalLocalIdentity(
  stat: BigIntStats,
  path: string,
): Pick<StableLocalFile, "dev" | "ino"> {
  if (
    stat.dev < 0n ||
    stat.dev > BigInt(Number.MAX_SAFE_INTEGER) ||
    stat.ino < 0n ||
    stat.ino > BigInt(Number.MAX_SAFE_INTEGER)
  ) {
    throw new Error(
      `Local owner evidence identity exceeds safe numerical range: ${JSON.stringify({ path, dev: stat.dev.toString(), ino: stat.ino.toString() })}`,
    );
  }
  return { dev: Number(stat.dev), ino: Number(stat.ino) };
}

// Atomic publication retains the owned temporary as one of two hard links. Retiring
// a completed known-file journal preserves the other link under its exact terminal
// evidence name. Both retained names may have exactly two links; ordinary evidence remains
// single-link only. This observer never follows symlinks or accepts a changing inode.
export function readStableLocalEvidenceFile(
  path: string,
  name: string,
  maximumBytes = 64 * 1024 * 1024,
): StableLocalFile {
  const maximum = localEvidenceByteLimit(maximumBytes);
  const beforePath = lstatSync(path, { bigint: true });
  const retainedOwnerEvidence =
    retainedAtomicTemporaryPath.test(name) || completedKnownFileEvidencePath.test(name);
  if (
    !beforePath.isFile() ||
    beforePath.isSymbolicLink() ||
    beforePath.size > maximum ||
    (beforePath.nlink !== 1n && !(retainedOwnerEvidence && beforePath.nlink === 2n))
  ) {
    const kind = beforePath.isSymbolicLink()
      ? "symlink"
      : beforePath.isFile()
        ? "file"
        : beforePath.isDirectory()
          ? "directory"
          : "other";
    throw new Error(
      `Local owner evidence is not one bounded regular file with an admitted link count: ${JSON.stringify({ path, name, kind, nlink: beforePath.nlink.toString(), size: beforePath.size.toString() })}`,
    );
  }
  const noFollow = process.platform === "win32" ? 0 : constants.O_NOFOLLOW;
  const descriptor = openSync(path, constants.O_RDONLY | noFollow | constants.O_NONBLOCK);
  try {
    const beforeRead = fstatSync(descriptor, { bigint: true });
    if (
      !sameLocalFileIdentity(beforePath, beforeRead) ||
      !sameLocalFileSnapshot(beforePath, beforeRead)
    ) {
      throw new Error("Local owner evidence changed before its read.");
    }
    const content = Buffer.alloc(Number(beforeRead.size));
    let offset = 0;
    while (offset < content.length) {
      const count = readSync(descriptor, content, offset, content.length - offset, offset);
      if (count === 0) {
        throw new Error("Local owner evidence was truncated during its read.");
      }
      offset += count;
    }
    const afterRead = fstatSync(descriptor, { bigint: true });
    const afterPath = lstatSync(path, { bigint: true });
    if (
      !sameLocalFileSnapshot(beforeRead, afterRead) ||
      !sameLocalFileSnapshot(afterRead, afterPath)
    ) {
      throw new Error("Local owner evidence changed during its read.");
    }
    return {
      bytes: content,
      mode: Number(afterRead.mode & 0o777n),
      links: afterRead.nlink.toString(),
      ...numericalLocalIdentity(afterRead, path),
    };
  } finally {
    closeSync(descriptor);
  }
}
