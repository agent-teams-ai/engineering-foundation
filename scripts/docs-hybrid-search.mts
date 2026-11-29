// Consumer-owned companion. No external process is launched by the portable SDK.
import { spawnSync } from "node:child_process";
import {
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  currentDocuments,
  decodeCatalog,
  hash,
  modelReceipt,
  verifyModel,
  type ModelReceipt,
  providerDocuments,
  queryText,
  readRegular,
  record,
  snapshot,
  type Document,
  type Snapshot,
} from "./docs-hybrid-policy.mts";

const QMD_VERSION = "2.9.0";
const INDEX = "docs-search";
type Receipt = ModelReceipt & { digest: string };

function invoke(
  entry: string,
  args: readonly string[],
  cwd: string,
  timeout: number,
  env: NodeJS.ProcessEnv = process.env,
): string {
  const result = spawnSync(process.execPath, [entry, ...args], {
    cwd,
    env,
    encoding: "utf8",
    shell: false,
    timeout,
    killSignal: "SIGKILL",
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error || result.status !== 0) {
    throw new Error(
      "Tool failed: " +
        (result.error?.message ?? String(result.status)) +
        " " +
        (result.stderr ?? "").trim().slice(-400),
    );
  }
  return result.stdout;
}

function packageEntry(root: string, name: string, entry: string, version?: string): string {
  const base = realpathSync(join(root, "node_modules", name));
  const manifest: unknown = JSON.parse(readFileSync(join(base, "package.json"), "utf8"));
  if (
    !record(manifest) ||
    manifest.name !== name ||
    typeof manifest.version !== "string" ||
    (version !== undefined && manifest.version !== version)
  ) {
    throw new Error("Unexpected installed package: " + name);
  }
  return join(base, entry);
}

function catalog(root: string, args: readonly string[] = []): Document[] {
  const entry = packageEntry(root, "@agent-teams/docs-protocol", "dist/cli.js");
  return decodeCatalog(
    invoke(entry, ["find", "--consumer", root, "--json", ...args], root, 20_000),
  );
}

function fast(root: string, query: string): Document[] {
  const literal = currentDocuments(catalog(root, ["--text", query]));
  const exact = literal.filter((doc) => doc.id.toLowerCase() === query.toLowerCase());
  return (
    exact.length > 0
      ? exact
      : literal.length > 0
        ? literal
        : currentDocuments(catalog(root, ["--text", query, "--fuzzy"]))
  ).slice(0, 10);
}

function ownedDirectory(path: string, create: boolean): string {
  if (create) {
    mkdirSync(path, { mode: 0o700, recursive: true });
  }
  const stat = lstatSync(path);
  if (!stat.isDirectory() || realpathSync(path) !== path) {
    throw new Error("Unsafe cache directory");
  }
  return path;
}

function cacheFor(root: string, create: boolean): string {
  let parent = realpathSync(homedir());
  for (const segment of [".cache", "agent-teams-docs-search", hash(root)]) {
    parent = ownedDirectory(join(parent, segment), create);
  }
  const location = relative(root, parent);
  if (!isAbsolute(location) && location !== ".." && !location.startsWith(".." + sep)) {
    throw new Error("Hybrid cache must be outside the consumer worktree");
  }
  return parent;
}

function withLock<T>(cache: string, action: () => T): T {
  const lock = join(cache, "operation.lock");
  mkdirSync(lock, { mode: 0o700 });
  try {
    return action();
  } finally {
    rmdirSync(lock);
  }
}

function readReceipt(cache: string): Receipt {
  const path = join(cache, "receipt.json");
  const value: unknown = JSON.parse(readRegular(path, 8192).toString("utf8"));
  if (
    !record(value) ||
    typeof value.digest !== "string" ||
    !/^[a-f0-9]{64}$/u.test(value.digest) ||
    typeof value.model !== "string" ||
    typeof value.size !== "number" ||
    typeof value.mtime !== "number"
  ) {
    throw new Error("Invalid index receipt");
  }
  return { digest: value.digest, model: value.model, size: value.size, mtime: value.mtime };
}

function configText(mirror: string, model: string): string {
  return JSON.stringify({
    collections: { [INDEX]: { path: mirror, pattern: "*.md" } },
    // Only the embedding role is invoked. Binding the unused roles to a local file
    // also prevents an accidental code path from resolving remote model URLs.
    models: { embed: model, generate: model, rerank: model },
  });
}

function qmd(root: string, cache: string, args: readonly string[], timeout: number): string {
  const entry = packageEntry(root, "@tobilu/qmd", "dist/cli/qmd.js", QMD_VERSION);
  const env: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    HOME: cache,
    XDG_CACHE_HOME: join(cache, "qmd-cache"),
    QMD_CONFIG_DIR: join(cache, "config"),
    INDEX_PATH: join(cache, "index.sqlite"),
    QMD_FORCE_CPU: "1",
    QMD_EMBED_PARALLELISM: "1",
    NO_COLOR: "1",
    DO_NOT_TRACK: "1",
  };
  return invoke(entry, ["--index", INDEX, ...args], cache, timeout, env);
}

function assertOwnedFile(path: string): void {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat !== undefined && !stat.isFile()) {
    throw new Error("Unsafe cache file");
  }
}

function publishFile(path: string, bytes: Buffer | string): void {
  const temporary = mkdtempSync(join(dirname(path), ".publish-"));
  try {
    const staged = join(temporary, "file");
    writeFileSync(staged, bytes, { flag: "wx", mode: 0o600 });
    renameSync(staged, path);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
}

function existingProjection(path: string): Buffer | undefined {
  try {
    return readRegular(path, 4 * 1024 * 1024);
  } catch (error) {
    if (record(error) && error.code === "ENOENT") return undefined;
    throw error;
  }
}

function synchronize(mirror: string, source: Snapshot): void {
  const wanted = new Set(source.files.map((f) => f.name));
  for (const entry of readdirSync(mirror, { withFileTypes: true })) {
    if (!entry.isFile() || !/^[a-f0-9]{64}-[A-Za-z0-9._@-]+\.md$/u.test(entry.name)) {
      throw new Error("Unexpected entry in owned projection");
    }
    if (!wanted.has(entry.name)) {
      rmSync(join(mirror, entry.name));
    }
  }
  for (const file of source.files) {
    const path = join(mirror, file.name);
    if (!existingProjection(path)?.equals(file.bytes)) {
      publishFile(path, file.bytes);
    }
  }
}

function assertIndex(root: string, cache: string, source: Snapshot): void {
  const status = qmd(root, cache, ["status"], 20_000);
  if (
    !new RegExp("Total:\\s+" + source.files.length + " files indexed", "u").test(status) ||
    /Pending:\s+\d+ need embedding/u.test(status) ||
    !/Vectors:\s+[1-9]\d* embedded/u.test(status)
  ) {
    throw new Error("QMD did not prove complete embeddings for the catalog");
  }
}

function refresh(root: string, modelPath: string | undefined): unknown {
  if (process.platform !== "linux") {
    throw new Error("Hybrid refresh currently qualified for Linux only");
  }
  const cache = cacheFor(root, true);
  return withLock(cache, () => {
    const previous = modelPath === undefined ? readReceipt(cache) : undefined;
    const model = modelReceipt(modelPath ?? previous!.model);
    if (previous === undefined) {
      verifyModel(model);
    } else if (
      model.model !== previous.model ||
      model.size !== previous.size ||
      model.mtime !== previous.mtime
    ) {
      throw new Error("Local model changed; repeat refresh with --model to verify it");
    }
    const source = snapshot(root, catalog(root));
    if (source.files.length === 0) {
      throw new Error("No current Markdown to index");
    }
    const mirror = ownedDirectory(join(cache, "sources"), true);
    const config = ownedDirectory(join(cache, "config"), true);
    const receipt = join(cache, "receipt.json");
    rmSync(receipt, { force: true });
    synchronize(mirror, source);
    const configPath = join(config, INDEX + ".yml");
    assertOwnedFile(configPath);
    for (const file of ["index.sqlite", "index.sqlite-wal", "index.sqlite-shm"]) {
      assertOwnedFile(join(cache, file));
    }
    publishFile(configPath, configText(mirror, model.model));
    qmd(root, cache, ["update"], 120_000);
    qmd(root, cache, ["embed", "--max-docs-per-batch", "25", "--max-batch-mb", "32"], 1_800_000);
    assertIndex(root, cache, source);
    // QMD can serialize its configuration; keep only the reviewed inert fields.
    publishFile(configPath, configText(mirror, model.model));
    if (snapshot(root, catalog(root)).digest !== source.digest) {
      throw new Error("Catalog changed during refresh; retry explicitly");
    }
    publishFile(receipt, JSON.stringify({ digest: source.digest, ...model }));
    return { status: "ready", indexed: source.files.length, digest: source.digest };
  });
}

function hybrid(root: string, query: string, documents: readonly Document[]): Document[] {
  if (process.platform !== "linux") {
    throw new Error("Hybrid currently qualified for Linux only");
  }
  const cache = cacheFor(root, false);
  return withLock(cache, () => {
    const receipt = readReceipt(cache);
    const model = modelReceipt(receipt.model);
    if (
      model.model !== receipt.model ||
      model.size !== receipt.size ||
      model.mtime !== receipt.mtime
    ) {
      throw new Error("Local model changed; refresh required");
    }
    const source = snapshot(root, documents);
    if (source.digest !== receipt.digest) {
      throw new Error("Index stale; explicit refresh required");
    }
    const mirror = ownedDirectory(join(cache, "sources"), false);
    const config = ownedDirectory(join(cache, "config"), false);
    const configPath = join(config, INDEX + ".yml");
    if (
      readRegular(configPath, 8192).toString("utf8") !== configText(mirror, receipt.model)
    ) {
      throw new Error("QMD configuration changed; refresh required");
    }
    for (const file of ["index.sqlite-wal", "index.sqlite-shm"]) {
      assertOwnedFile(join(cache, file));
    }
    if (!lstatSync(join(cache, "index.sqlite")).isFile()) {
      throw new Error("No complete local index; refresh required");
    }
    for (const file of source.files) {
      if (!existingProjection(join(mirror, file.name))?.equals(file.bytes)) {
        throw new Error("Index projection changed; refresh required");
      }
    }
    assertIndex(root, cache, source);
    const result = qmd(
      root,
      cache,
      [
        "query",
        "lex: " + query + "\nvec: " + query,
        "--no-rerank",
        "--format",
        "json",
        "--full-path",
        "-n",
        "20",
      ],
      30_000,
    );
    const matches = providerDocuments(result, mirror, source.files);
    if (snapshot(root, catalog(root)).digest !== source.digest) {
      throw new Error("Catalog changed during query");
    }
    return matches;
  });
}

function resultFor(mode: string, documents: readonly Document[], fallback?: string): unknown {
  return {
    mode,
    ...(fallback === undefined ? {} : { fallback }),
    advisory: true,
    documents: documents.map(({ id, title, summary, repositoryPath, status }) => ({
      id,
      title,
      summary,
      repositoryPath,
      status,
    })),
  };
}

function find(root: string, query: string, useFast: boolean): unknown {
  if (useFast) {
    return resultFor("fast", fast(root, query));
  }
  const documents = catalog(root);
  const exact = currentDocuments(documents).filter(
    (doc) => doc.id.toLowerCase() === query.toLowerCase() || doc.repositoryPath === query,
  );
  if (exact.length > 0) {
    return resultFor("exact", exact);
  }
  try {
    return resultFor("hybrid", hybrid(root, query, documents));
  } catch (error) {
    // Catalog failures are not swallowed: fast() revalidates the live authority.
    return resultFor(
      "fast",
      fast(root, query),
      error instanceof Error ? error.message : "Hybrid unavailable",
    );
  }
}

function fastMode(explicit: boolean): boolean {
  const mode = process.env.DOCS_SEARCH_MODE ?? "hybrid";
  if (mode !== "hybrid" && mode !== "fast") {
    throw new Error("DOCS_SEARCH_MODE must be hybrid or fast");
  }
  return explicit || mode === "fast";
}

function main(): void {
  if (process.argv.slice(2).join(" ") === "--help") {
    console.log("Usage: find [--fast] QUERY [--root PATH] | refresh --model PATH [--root PATH]");
    return;
  }
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { fast: { type: "boolean" }, root: { type: "string" }, model: { type: "string" } },
  });
  const [command, query] = positionals;
  const root = realpathSync(resolve(values.root ?? "."));
  let result: unknown;
  if (command === "find" && positionals.length === 2 && values.model === undefined) {
    result = find(root, queryText(query), fastMode(values.fast === true));
  } else if (command === "refresh" && positionals.length === 1 && values.fast === undefined) {
    result = refresh(root, values.model);
  } else {
    throw new Error(
      "Usage: find [--fast] QUERY [--root PATH] | refresh --model PATH [--root PATH]",
    );
  }
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 2;
  }
}
