import {
  constants,
  closeSync,
  fstatSync,
  lstatSync,
  openSync,
  readSync,
} from "node:fs";
import { isAbsolute, join, relative, resolve, sep } from "node:path";

const maximumObservedBytes = 32 * 1024 * 1024;

interface FileStat {
  readonly birthtimeNs: bigint;
  readonly ctimeNs: bigint;
  readonly dev: bigint;
  readonly ino: bigint;
  readonly mode: bigint;
  readonly mtimeNs: bigint;
  readonly nlink: bigint;
  readonly size: bigint;
  isFile(): boolean;
  isSymbolicLink(): boolean;
}

export interface CommittedSourceImage {
  readonly path: string;
  readonly bytes: Buffer;
  readonly mode: number;
}

function errorCode(error: unknown): string | undefined {
  return error instanceof Error && "code" in error ? String(error.code) : undefined;
}

function missing(path: string, operation: () => FileStat): FileStat | undefined {
  try {
    return operation();
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

function sameIdentity(left: FileStat, right: FileStat): boolean {
  return (
    left.birthtimeNs === right.birthtimeNs &&
    left.dev === right.dev &&
    left.ino === right.ino
  );
}

function assertBoundedRegularFile(
  stat: FileStat,
  path: string,
): "exclusive" | "transient-two-link" {
  if (stat.isSymbolicLink() || !stat.isFile() || stat.size > BigInt(maximumObservedBytes)) {
    throw new Error(`Committed source image is not a bounded regular file: ${path}`);
  }
  // The published 0.5.2 recovery owner links the verified rollback inode at
  // the destination, then retires the rollback name. Two links are therefore
  // a real but incomplete CAS publication state: wait, never accept it.
  if (stat.nlink === 2n) {
    return "transient-two-link";
  }
  if (stat.nlink !== 1n) {
    throw new Error(`Unexpected hard-link count for committed source image: ${path}`);
  }
  return "exclusive";
}

function observeExclusiveImage(root: string, image: CommittedSourceImage): boolean {
  if (
    image.path.length === 0 ||
    image.path.includes("\\0") ||
    isAbsolute(image.path) ||
    image.path.split("/").some((segment) => segment.length === 0 || segment === "." || segment === "..") ||
    !Number.isSafeInteger(image.mode) ||
    image.mode < 0 ||
    image.mode > 0o777 ||
    image.bytes.length > maximumObservedBytes
  ) {
    throw new Error("Committed source image selection is not bounded and relative.");
  }
  const absolute = resolve(root, image.path);
  const relativePath = relative(root, absolute);
  if (
    relativePath.length === 0 ||
    relativePath === ".." ||
    relativePath.startsWith(`..${sep}`) ||
    isAbsolute(relativePath)
  ) {
    throw new Error("Committed source image escapes its consumer root.");
  }
  const before = missing(absolute, () => lstatSync(absolute, { bigint: true }));
  if (before === undefined) {
    return false;
  }
  if (assertBoundedRegularFile(before, absolute) === "transient-two-link") {
    return false;
  }
  if (before.size !== BigInt(image.bytes.length)) {
    return false;
  }
  let descriptor: number;
  try {
    descriptor = openSync(
      absolute,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return false;
    }
    throw error;
  }
  try {
    const opened = fstatSync(descriptor, { bigint: true });
    if (assertBoundedRegularFile(opened, absolute) === "transient-two-link") {
      return false;
    }
    if (
      !sameIdentity(before, opened) ||
      before.size !== opened.size ||
      before.mode !== opened.mode ||
      opened.size !== BigInt(image.bytes.length) ||
      Number(opened.mode & 0o777n) !== image.mode
    ) {
      return false;
    }
    const content = Buffer.alloc(image.bytes.length + 1);
    let offset = 0;
    while (offset < content.length) {
      const count = readSync(descriptor, content, offset, content.length - offset, null);
      if (count === 0) {
        break;
      }
      offset += count;
    }
    const after = fstatSync(descriptor, { bigint: true });
    if (assertBoundedRegularFile(after, absolute) === "transient-two-link") {
      return false;
    }
    if (
      !sameIdentity(opened, after) ||
      opened.size !== after.size ||
      opened.mode !== after.mode ||
      opened.mtimeNs !== after.mtimeNs ||
      opened.ctimeNs !== after.ctimeNs
    ) {
      return false;
    }
    const current = missing(absolute, () => lstatSync(absolute, { bigint: true }));
    if (current === undefined) {
      return false;
    }
    if (assertBoundedRegularFile(current, absolute) === "transient-two-link") {
      return false;
    }
    if (
      !sameIdentity(after, current) ||
      after.size !== current.size ||
      after.mode !== current.mode ||
      after.mtimeNs !== current.mtimeNs ||
      after.ctimeNs !== current.ctimeNs
    ) {
      return false;
    }
    return offset === image.bytes.length && content.subarray(0, offset).equals(image.bytes);
  } finally {
    closeSync(descriptor);
  }
}

export function committedSourceImagesPresent(
  root: string,
  images: readonly CommittedSourceImage[],
): boolean {
  if (!isAbsolute(root) || resolve(root) !== root || images.length === 0) {
    throw new Error("Committed source image root or selection is invalid.");
  }
  const paths = new Set<string>();
  for (const image of images) {
    if (paths.has(image.path)) {
      throw new Error("Committed source image selection contains duplicate paths.");
    }
    paths.add(image.path);
    if (!observeExclusiveImage(root, image)) {
      return false;
    }
  }
  return true;
}
