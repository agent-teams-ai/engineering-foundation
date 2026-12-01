import { createHash } from "node:crypto";
import {
  closeSync,
  constants,
  fstatSync,
  lstatSync,
  mkdtempSync,
  openSync,
  readSync,
  realpathSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";

export interface Document {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly repositoryPath: string;
  readonly status: string;
  readonly metadata: Readonly<Record<string, unknown>>;
}
export interface SourceFile {
  readonly document: Document;
  readonly name: string;
  readonly bytes: Buffer;
  readonly digest: string;
}
export interface Snapshot {
  readonly files: readonly SourceFile[];
  readonly digest: string;
}
const WINDOWS_RESERVED_NAMES = /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu;
const RETIRED = new Set([
  "superseded",
  "obsolete",
  "deprecated",
  "archived",
  "withdrawn",
  "rejected",
  "retired",
  "historical",
]);
export const hash = (bytes: string | Buffer): string =>
  createHash("sha256").update(bytes).digest("hex");

export function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeFilesystemPath(path: string): string {
  return process.platform === "darwin" ? path.normalize("NFD") : path;
}

function parseDocument(value: unknown): Document {
  if (
    !record(value) ||
    typeof value.id !== "string" ||
    typeof value.title !== "string" ||
    typeof value.summary !== "string" ||
    typeof value.status !== "string" ||
    typeof value.repositoryPath !== "string" ||
    !record(value.metadata)
  ) {
    throw new Error("Invalid canonical document");
  }
  const p = value.repositoryPath;
  const hasControl = [...p].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    const control = code < 32 || (code >= 127 && code <= 159);
    const surrogate = code >= 0xd800 && code <= 0xdfff;
    return control || surrogate;
  });
  const segments = p.split("/");
  const validSegments = segments.every(
    (part) =>
      part.length > 0 &&
      part !== "." &&
      part !== ".." &&
      Buffer.byteLength(part, "utf8") <= 255 &&
      !part.endsWith(".") &&
      !part.endsWith(" ") &&
      !WINDOWS_RESERVED_NAMES.test(part) &&
      !/[<>:"|?*]/u.test(part),
  );
  if (
    !p.endsWith(".md") ||
    Buffer.byteLength(p, "utf8") > 512 ||
    p.startsWith("/") ||
    /^[A-Za-z]:/u.test(p) ||
    p.includes("\\") ||
    hasControl ||
    !validSegments
  ) {
    throw new Error("Unsafe canonical Markdown path");
  }
  return {
    id: value.id,
    title: value.title,
    summary: value.summary,
    status: value.status,
    repositoryPath: p,
    metadata: value.metadata,
  };
}

export function decodeCatalog(stdout: string): Document[] {
  const envelope: unknown = JSON.parse(stdout);
  if (
    !record(envelope) ||
    (envelope.schemaVersion !== 2 && envelope.schemaVersion !== 3) ||
    !record(envelope.protocol) ||
    envelope.protocol.id !== "agent-teams.docs-protocol" ||
    envelope.protocol.version !== 1 ||
    envelope.command !== "docs.find" ||
    envelope.outcome !== "success" ||
    !record(envelope.result) ||
    envelope.result.kind !== "find" ||
    !Array.isArray(envelope.result.documents) ||
    envelope.result.matches !== envelope.result.documents.length ||
    envelope.result.documents.length > 10000
  ) {
    throw new Error("Incomplete or unsupported Docs Protocol catalog");
  }
  const documents = envelope.result.documents.map(parseDocument);
  const ids = new Set(documents.map((d) => d.id));
  const paths = new Set(documents.map((d) => normalizeFilesystemPath(d.repositoryPath)));
  if (ids.size !== documents.length || paths.size !== documents.length) {
    throw new Error("Duplicate canonical document");
  }
  return documents;
}

function nonemptyRelation(value: unknown): boolean {
  return (
    (typeof value === "string" && value.trim() !== "") ||
    (Array.isArray(value) &&
      value.some((entry) => typeof entry === "string" && entry.trim() !== ""))
  );
}

export function currentDocuments(documents: readonly Document[]): Document[] {
  // Only this companion's discovery policy; the catalog owns actual status semantics.
  return documents.filter(
    (d) => !RETIRED.has(d.status.toLowerCase()) && !nonemptyRelation(d.metadata.superseded_by),
  );
}

/** Read only a bounded regular file, without following its final symlink. */
export function readRegular(path: string, limit: number): Buffer {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size > limit) {
      throw new Error("Nonregular or oversized file");
    }
    const bytes = Buffer.alloc(stat.size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const count = readSync(fd, bytes, offset, bytes.length - offset, null);
      if (count === 0) {
        break;
      }
      offset += count;
    }
    const after = fstatSync(fd);
    if (
      offset !== stat.size ||
      after.size !== stat.size ||
      after.mtimeMs !== stat.mtimeMs ||
      after.ctimeMs !== stat.ctimeMs
    ) {
      throw new Error("File changed during read");
    }
    const current = lstatSync(path);
    if (current.ino !== stat.ino || current.dev !== stat.dev || !current.isFile()) {
      throw new Error("File replaced during read");
    }
    return bytes.subarray(0, offset);
  } finally {
    closeSync(fd);
  }
}

function checkedSource(root: string, path: string): Buffer {
  const expected = join(root, path);
  const actual = realpathSync(expected);
  const normalizedRoot = normalizeFilesystemPath(root);
  const normalizedExpected = normalizeFilesystemPath(expected);
  const normalizedActual = normalizeFilesystemPath(actual);
  const location = relative(normalizedRoot, normalizedActual);
  if (
    normalizedActual !== normalizedExpected ||
    isAbsolute(location) ||
    location.startsWith(".." + sep)
  ) {
    throw new Error("Uncontained Markdown source");
  }
  const bytes = readRegular(expected, 4 * 1024 * 1024);
  if (normalizeFilesystemPath(realpathSync(expected)) !== normalizedExpected) {
    throw new Error("Markdown source moved during read");
  }
  return bytes;
}

export function snapshot(root: string, documents: readonly Document[]): Snapshot {
  let size = 0;
  const eligible = currentDocuments(documents);
  if (eligible.length > 2000) {
    throw new Error("Hybrid source exceeds 2,000 documents; use fast mode");
  }
  const files = eligible
    .toSorted((a, b) =>
      a.repositoryPath < b.repositoryPath ? -1 : a.repositoryPath > b.repositoryPath ? 1 : 0,
    )
    .map((document) => {
      const bytes = checkedSource(root, document.repositoryPath);
      size += bytes.length;
      if (size > 64 * 1024 * 1024) {
        throw new Error("Hybrid source exceeds 64 MiB; use fast mode");
      }
      return {
        document,
        name: hash(normalizeFilesystemPath(document.repositoryPath)) + ".md",
        bytes,
        digest: hash(bytes),
      };
    });
  const digest = hash(
    JSON.stringify(files.map(({ document, digest: content }) => [document, content])),
  );
  return { files, digest };
}

export function providerDocuments(
  stdout: string,
  mirror: string,
  files: readonly SourceFile[],
): Document[] {
  const rows: unknown = JSON.parse(stdout);
  if (!Array.isArray(rows) || rows.length > 20) {
    throw new Error("Invalid QMD response");
  }
  const byPath = new Map(
    files.map((f) => [normalizeFilesystemPath(join(mirror, f.name)), f.document]),
  );
  const found = new Map<string, Document>();
  for (const row of rows) {
    if (
      !record(row) ||
      typeof row.file !== "string" ||
      row.file.startsWith("qmd://") ||
      row.file.split(/[\\/]/u).includes("..")
    ) {
      throw new Error("Invalid QMD result path");
    }
    // With --full-path, QMD renders paths inside its cwd relative to that cwd.
    // The process runs in the owned parent of the source projection.
    const doc = byPath.get(normalizeFilesystemPath(resolve(dirname(mirror), row.file)));
    if (doc === undefined) {
      throw new Error("QMD result outside current catalog");
    }
    found.set(doc.id, doc);
  }
  return [...found.values()].slice(0, 10);
}

export function queryText(value: string | undefined): string {
  const text = value?.trim().normalize("NFC");
  const hasControl = [...(text ?? "")].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code < 32 || (code >= 127 && code <= 159);
  });
  if (!text || text.length > 500 || text.startsWith("--") || hasControl) {
    throw new Error("Supply one nonempty query (maximum 500 characters; no control characters)");
  }
  return text;
}

const MODEL_BYTES = 333_590_944;
const MODEL_SHA = "b5ce9d77a3fc4b3b39ccb5643c36777911cc4eb46a66962eadfa3f5f60490d63";
export interface ModelReceipt {
  readonly model: string;
  readonly size: number;
  readonly mtime: number;
}

export function modelReceipt(path: string): ModelReceipt {
  const model = realpathSync(path);
  const stat = lstatSync(model);
  if (!stat.isFile() || !model.endsWith(".gguf") || stat.size !== MODEL_BYTES) {
    throw new Error("An installed local GGUF embedding model is required");
  }
  return { model, size: stat.size, mtime: stat.mtimeMs };
}

export function verifyModel(model: ModelReceipt): void {
  const digest = createHash("sha256");
  const fd = openSync(
    model.model,
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const stat = fstatSync(fd);
    if (!stat.isFile() || stat.size !== MODEL_BYTES || stat.mtimeMs !== model.mtime) {
      throw new Error("Local embedding model changed");
    }
    const block = Buffer.allocUnsafe(1024 * 1024);
    let total = 0;
    let read: number;
    while ((read = readSync(fd, block)) > 0) {
      total += read;
      if (total > MODEL_BYTES) {
        throw new Error("Local embedding model grew during verification");
      }
      digest.update(block.subarray(0, read));
    }
    const after = fstatSync(fd);
    if (total !== MODEL_BYTES || after.ctimeMs !== stat.ctimeMs) {
      throw new Error("Local embedding model changed during verification");
    }
  } finally {
    closeSync(fd);
  }
  if (digest.digest("hex") !== MODEL_SHA) {
    throw new Error("Model SHA-256 mismatch; use the documented EmbeddingGemma artifact");
  }
}

export function publishFile(path: string, bytes: Buffer | string): void {
  const temporary = mkdtempSync(join(dirname(path), ".publish-"));
  try {
    const staged = join(temporary, "file");
    writeFileSync(staged, bytes, { flag: "wx", mode: 0o600 });
    renameSync(staged, path);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

export function existingProjection(path: string): Buffer | undefined {
  try {
    return readRegular(path, 4 * 1024 * 1024);
  } catch (error) {
    if (record(error) && error.code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}
