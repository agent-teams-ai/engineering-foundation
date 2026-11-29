import { constants, closeSync, fstatSync, lstatSync, openSync, readSync } from "node:fs";
import { isAbsolute, relative, resolve, sep } from "node:path";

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

function missing(operation: () => FileStat): FileStat | undefined {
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
  return left.birthtimeNs === right.birthtimeNs && left.dev === right.dev && left.ino === right.ino;
}

function sameSnapshot(left: FileStat, right: FileStat): boolean {
  return (
    sameIdentity(left, right) &&
    left.ctimeNs === right.ctimeNs &&
    left.mode === right.mode &&
    left.mtimeNs === right.mtimeNs &&
    left.nlink === right.nlink &&
    left.size === right.size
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
  // the destination, then retires the rollback name. Two links are a real
  // but incomplete CAS publication state: wait, never accept it.
  if (stat.nlink === 2n) {
    return "transient-two-link";
  }
  if (stat.nlink !== 1n) {
    throw new Error(`Unexpected hard-link count for committed source image: ${path}`);
  }
  return "exclusive";
}

export function assertCommittedSourceImageMode(value: unknown): asserts value is number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < 0 ||
    value > 0o777
  ) {
    throw new Error("Committed source image selection is not bounded.");
  }
}

function validateImageSelection(image: CommittedSourceImage): void {
  if (!image.path || image.path.includes("\0") || isAbsolute(image.path)) {
    throw new Error("Committed source image path must be relative and nonempty.");
  }
  for (const segment of image.path.split("/")) {
    if (!segment || segment === "." || segment === "..") {
      throw new Error("Committed source image path is not canonical.");
    }
  }
  assertCommittedSourceImageMode(image.mode);
  if (image.bytes.length > maximumObservedBytes) {
    throw new Error("Committed source image selection is not bounded.");
  }
}

function selectedPath(root: string, image: CommittedSourceImage): string {
  validateImageSelection(image);
  const absolute = resolve(root, image.path);
  const relativePath = relative(root, absolute);
  if (
    !relativePath ||
    relativePath === ".." ||
    relativePath.startsWith(`..${sep}`) ||
    isAbsolute(relativePath)
  ) {
    throw new Error("Committed source image escapes its consumer root.");
  }
  return absolute;
}

function readBoundedDescriptor(descriptor: number, expectedBytes: number): Buffer | undefined {
  const content = Buffer.alloc(expectedBytes + 1);
  let offset = 0;
  while (offset < content.length) {
    const count = readSync(descriptor, content, offset, content.length - offset, null);
    if (count === 0) {
      break;
    }
    offset += count;
  }
  return offset === expectedBytes ? content.subarray(0, offset) : undefined;
}

function readStableImage(path: string, image: CommittedSourceImage, before: FileStat): boolean {
  let descriptor: number;
  try {
    descriptor = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return false;
    }
    throw error;
  }
  try {
    const opened = fstatSync(descriptor, { bigint: true });
    if (assertBoundedRegularFile(opened, path) === "transient-two-link") {
      return false;
    }
    if (
      !sameSnapshot(before, opened) ||
      opened.size !== BigInt(image.bytes.length) ||
      Number(opened.mode & 0o777n) !== image.mode
    ) {
      return false;
    }
    const content = readBoundedDescriptor(descriptor, image.bytes.length);
    if (content === undefined) {
      return false;
    }
    const after = fstatSync(descriptor, { bigint: true });
    if (
      assertBoundedRegularFile(after, path) === "transient-two-link" ||
      !sameSnapshot(opened, after)
    ) {
      return false;
    }
    const current = missing(() => lstatSync(path, { bigint: true }));
    if (current === undefined) {
      return false;
    }
    if (
      assertBoundedRegularFile(current, path) === "transient-two-link" ||
      !sameSnapshot(after, current)
    ) {
      return false;
    }
    return content.equals(image.bytes);
  } finally {
    closeSync(descriptor);
  }
}

function observeExclusiveImage(root: string, image: CommittedSourceImage): boolean {
  const path = selectedPath(root, image);
  const before = missing(() => lstatSync(path, { bigint: true }));
  if (before === undefined) {
    return false;
  }
  if (assertBoundedRegularFile(before, path) === "transient-two-link") {
    return false;
  }
  if (before.size !== BigInt(image.bytes.length)) {
    return false;
  }
  return readStableImage(path, image, before);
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
