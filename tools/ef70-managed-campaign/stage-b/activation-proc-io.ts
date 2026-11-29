import { closeSync, constants, openSync, readSync, readdirSync, readlinkSync } from "node:fs";

export interface ProcessIdentity {
  readonly pid: number;
  readonly ppid: number;
  readonly pgid: number;
  readonly session: number;
  readonly state: string;
  readonly start: string;
}
export type ProcField = "stat" | "status" | "cmdline" | "environ" | "exe" | "cwd";
export const procLimits: Readonly<Record<ProcField, number>> = {
  stat: 16 * 1024,
  status: 128 * 1024,
  cmdline: 128 * 1024,
  environ: 1024 * 1024,
  exe: 16 * 1024,
  cwd: 16 * 1024,
};
export interface ProcReader {
  read(pid: number, field: ProcField): Buffer;
}
export interface ProcFileIO {
  open(path: string, flags: number): number;
  read(fd: number, buffer: Buffer, offset: number, length: number): number;
  close(fd: number): void;
  link(path: string): Buffer;
}
const nativeFiles: ProcFileIO = {
  open: openSync,
  read: (fd, buffer, offset, length) => readSync(fd, buffer, offset, length, null),
  close: closeSync,
  link: (path) => readlinkSync(path, { encoding: "buffer" }),
};

/** Only failures of a direct, fixed numeric /proc lookup carry this classification. */
export class ProcLookupError extends Error {
  readonly pid: number;
  readonly field: ProcField;
  readonly code: string | null;

  constructor(pid: number, field: ProcField, cause: unknown) {
    const code =
      cause instanceof Error && "code" in cause && typeof cause.code === "string"
        ? cause.code
        : null;
    super("Process " + pid + " " + field + " lookup failed (" + (code ?? "unknown") + ").", {
      cause,
    });
    this.name = "ProcLookupError";
    this.pid = pid;
    this.field = field;
    this.code = code;
  }
}
function processPath(pid: number, field: ProcField): string {
  if (!Number.isSafeInteger(pid) || pid <= 0) {
    throw new Error("Process PID must be an exact positive safe integer.");
  }
  return "/proc/" + pid + "/" + field;
}
export function readProcField(pid: number, field: ProcField, io: ProcFileIO = nativeFiles): Buffer {
  const path = processPath(pid, field);
  const limit = procLimits[field];
  if (field === "exe" || field === "cwd") {
    let value: Buffer;
    try {
      value = io.link(path);
    } catch (error) {
      throw new ProcLookupError(pid, field, error);
    }
    if (!Buffer.isBuffer(value) || value.length > limit) {
      throw new Error("Process link observation exceeds its byte bound.");
    }
    return value;
  }
  let fd: number;
  try {
    fd = io.open(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  } catch (error) {
    throw new ProcLookupError(pid, field, error);
  }
  const chunks: Buffer[] = [];
  const buffer = Buffer.alloc(Math.min(16 * 1024, limit + 1));
  let size = 0;
  let failed = false;
  let primary: unknown;
  try {
    while (size <= limit) {
      const length = Math.min(buffer.length, limit + 1 - size);
      let count: number;
      try {
        count = io.read(fd, buffer, 0, length);
      } catch (error) {
        throw new ProcLookupError(pid, field, error);
      }
      if (!Number.isSafeInteger(count) || count < 0 || count > length) {
        throw new Error("Process descriptor returned an invalid byte count.");
      }
      if (count === 0) {
        break;
      }
      chunks.push(Buffer.from(buffer.subarray(0, count)));
      size += count;
    }
  } catch (error) {
    failed = true;
    primary = error;
  }
  // Descriptor cleanup failures must never become a terminal-process exception.
  try {
    io.close(fd);
  } catch (error) {
    throw new AggregateError(
      failed ? [primary, error] : [error],
      "Process descriptor cleanup failed; the observation cannot qualify.",
      { cause: error },
    );
  }
  if (failed) {
    throw primary;
  }
  if (size > limit) {
    throw new Error("Process " + field + " observation exceeds its byte bound.");
  }
  return Buffer.concat(chunks, size);
}
export const nativeProcReader: ProcReader = { read: readProcField };

export function procText(value: Buffer, field: ProcField): string {
  if (!Buffer.isBuffer(value) || value.length > procLimits[field]) {
    throw new Error("Process " + field + " observation exceeds its byte bound.");
  }
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(value);
}
function nonnegative(value: string | undefined, label: string): number {
  if (value === undefined || !/^[0-9]+$/u.test(value)) {
    throw new Error("Malformed process " + label + ".");
  }
  const result = Number(value);
  if (!Number.isSafeInteger(result) || result < 0) {
    throw new Error("Malformed process " + label + ".");
  }
  return result;
}
export function identity(
  pid: number,
  reader: ProcReader = nativeProcReader,
): ProcessIdentity | undefined {
  processPath(pid, "stat");
  let bytes: Buffer;
  try {
    bytes = reader.read(pid, "stat");
  } catch (error) {
    if (
      error instanceof ProcLookupError &&
      error.pid === pid &&
      error.field === "stat" &&
      (error.code === "ENOENT" || error.code === "ESRCH")
    ) {
      return undefined;
    }
    throw error;
  }
  const raw = procText(bytes, "stat");
  const end = raw.lastIndexOf(") ");
  if (!raw.startsWith(String(pid) + " (") || end < String(pid).length + 2) {
    throw new Error("Malformed process stat identity.");
  }
  const fields = raw
    .slice(end + 2)
    .trimEnd()
    .split(" ");
  const state = fields[0];
  const start = fields[19];
  if (
    fields.length < 20 ||
    state === undefined ||
    !/^[RSDZTtXPI]$/u.test(state) ||
    start === undefined ||
    !/^[0-9]{1,20}$/u.test(start) ||
    BigInt(start) > 18_446_744_073_709_551_615n
  ) {
    throw new Error("Malformed process stat state or start identity.");
  }
  return {
    pid,
    ppid: nonnegative(fields[1], "parent"),
    pgid: nonnegative(fields[2], "process group"),
    session: nonnegative(fields[3], "session"),
    state,
    start,
  };
}
export function effectiveUID(bytes: Buffer): number {
  const rows = procText(bytes, "status")
    .split("\n")
    .filter((line) => line.startsWith("Uid:"));
  const match =
    rows.length === 1
      ? /^Uid:[ \t]+([0-9]+)[ \t]+([0-9]+)[ \t]+([0-9]+)[ \t]+([0-9]+)[ \t]*$/u.exec(rows[0]!)
      : null;
  if (!match) {
    throw new Error("Malformed process status UID record.");
  }
  const values = match.slice(1).map((value) => nonnegative(value, "UID"));
  if (values.some((value) => value > 4_294_967_295)) {
    throw new Error("Malformed process status UID range.");
  }
  return values[1]!;
}
export function processTable(): readonly ProcessIdentity[] {
  const names = readdirSync("/proc").filter((name) => /^[1-9][0-9]*$/u.test(name));
  if (names.length > 8192) {
    throw new Error("Process observation exceeds its explicit bound.");
  }
  return names.map((name) => identity(Number(name))).filter((value) => value !== undefined);
}
