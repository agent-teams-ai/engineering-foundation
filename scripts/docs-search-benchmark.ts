import { spawn } from "node:child_process";
import { readFile, writeFile } from "node:fs/promises";
import { isAbsolute, relative, resolve as resolvePath, sep } from "node:path";
import { fileURLToPath } from "node:url";

const ENGINES = ["qmd-lexical", "qmd-hybrid", "grepai", "local-rag", "rg-exact"] as const;
export type Engine = (typeof ENGINES)[number];
export type Question = Readonly<{
  id: string;
  lang: "en" | "ru";
  question: string;
  gold: readonly string[];
  kind: "positive" | "negative-unverified";
  status: string;
}>;
export type Receipt = Readonly<{
  id: string;
  engine: Engine;
  status: "ok" | "error";
  paths: readonly string[];
  elapsedMs: number;
  error?: string;
}>;
function record(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}
export function decodeQuestions(source: string): Question[] {
  const seen = new Set<string>();
  return source
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line) => {
      const v: unknown = JSON.parse(line);
      if (
        !record(v) ||
        typeof v.id !== "string" ||
        !/^[A-Za-z0-9-]+$/u.test(v.id) ||
        (v.lang !== "en" && v.lang !== "ru") ||
        typeof v.question !== "string" ||
        v.question.length < 5 ||
        v.question.length > 500 ||
        !Array.isArray(v.gold) ||
        !v.gold.every((x: unknown) => typeof x === "string") ||
        (v.kind !== "positive" && v.kind !== "negative-unverified") ||
        typeof v.status !== "string"
      ) {
        throw new Error("Invalid benchmark question");
      }
      if (seen.has(v.id)) {
        throw new Error("Duplicate benchmark question");
      }
      seen.add(v.id);
      if (
        (v.kind === "positive" && v.gold.length !== 1) ||
        (v.kind === "negative-unverified" && v.gold.length !== 0)
      ) {
        throw new Error("Invalid gold cardinality");
      }
      return {
        id: v.id,
        lang: v.lang,
        question: v.question,
        gold: v.gold as string[],
        kind: v.kind,
        status: v.status,
      };
    });
}
function normalize(candidate: string, root: string): string | undefined {
  const prefix = "qmd://docs-pilot/";
  const p = candidate.startsWith(prefix) ? candidate.slice(prefix.length) : candidate;
  if (p.startsWith("qmd://")) {
    throw new Error("Unknown QMD collection");
  }
  const absolute = isAbsolute(p) ? resolvePath(p) : resolvePath(root, p);
  const r = relative(root, absolute);
  if (!r || r === ".." || r.startsWith(".." + sep) || isAbsolute(r)) {
    throw new Error("Foreign path");
  }
  const file = r.split(sep).join("/");
  if (!/^[a-z0-9-]+\/docs\/.+\.md$/u.test(file)) {
    return undefined;
  }
  return file;
}
export function decodeScope(source: string): ReadonlySet<string> {
  const paths = source.split(/\r?\n/u).filter(Boolean);
  if (
    paths.length === 0 ||
    new Set(paths).size !== paths.length ||
    paths.some(
      (path) =>
        !/^[a-z0-9-]+\/docs\/.+\.md$/u.test(path) ||
        path.split("/").some((part) => part === "" || part === "." || part === ".."),
    )
  ) {
    throw new Error("Invalid frozen path manifest");
  }
  return new Set(paths);
}

export function parseResults(
  engine: Engine,
  stdout: string,
  root: string,
  scope: ReadonlySet<string>,
): string[] {
  const values: unknown =
    engine === "rg-exact"
      ? stdout
          .split("\0")
          .filter(Boolean)
          .map((file) => ({ file }))
      : JSON.parse(stdout);
  if (!Array.isArray(values)) {
    throw new Error("Provider returned non-array");
  }
  const seen = new Set<string>();
  for (const result of values) {
    if (!record(result)) {
      throw new Error("Invalid result");
    }
    const p =
      engine.startsWith("qmd") || engine === "rg-exact"
        ? result.file
        : engine === "grepai"
          ? result.file_path
          : result.filePath;
    if (typeof p !== "string") {
      throw new Error("Missing result path");
    }
    const candidatePath = normalize(p, root);
    if (candidatePath === undefined || !scope.has(candidatePath)) {
      throw new Error("Result outside frozen Markdown scope");
    }
    seen.add(candidatePath);
    if (seen.size === 10) {
      break;
    }
  }
  return [...seen];
}
function validateBenchmarkReceipts(
  questions: readonly Question[],
  receipts: readonly Receipt[],
  scope: ReadonlySet<string>,
): ReadonlyMap<string, Receipt> {
  const questionIds = new Set(questions.map((q) => q.id));
  if (questionIds.size !== questions.length) {
    throw new Error("Benchmark question IDs must be unique");
  }
  if (questions.some((question) => question.gold.some((path) => !scope.has(path)))) {
    throw new Error("Gold path outside frozen Markdown scope");
  }
  const seenEngines = new Set(receipts.map((receipt) => receipt.engine));
  if (seenEngines.size > 1) {
    throw new Error("Metrics require receipts from exactly one engine");
  }
  const byId = new Map<string, Receipt>();
  for (const receipt of receipts) {
    if (byId.has(receipt.id) || !questionIds.has(receipt.id)) {
      throw new Error("Duplicate or foreign receipt");
    }
    if (
      !ENGINES.includes(receipt.engine) ||
      (receipt.status !== "ok" && receipt.status !== "error") ||
      !Array.isArray(receipt.paths) ||
      !receipt.paths.every((path) => typeof path === "string" && scope.has(path)) ||
      receipt.paths.length > 10 ||
      new Set(receipt.paths).size !== receipt.paths.length ||
      (receipt.status === "error" && receipt.paths.length !== 0)
    ) {
      throw new Error("Invalid benchmark receipt");
    }
    if (!Number.isFinite(receipt.elapsedMs) || receipt.elapsedMs < 0) {
      throw new Error("Invalid elapsed time");
    }
    byId.set(receipt.id, receipt);
  }
  return byId;
}

export function evaluate(
  questions: readonly Question[],
  receipts: readonly Receipt[],
  scope: ReadonlySet<string>,
) {
  const positive = questions.filter((q) => q.kind === "positive");
  if (positive.length === 0) {
    throw new Error(
      "Benchmark requires at least one independently inspectable source-backed question",
    );
  }
  const byId = validateBenchmarkReceipts(questions, receipts, scope);
  let complete = 0,
    hits = 0,
    reciprocal = 0;
  const latency: number[] = [];
  for (const q of positive) {
    const r = byId.get(q.id);
    if (!r || r.status !== "ok") {
      continue;
    }
    complete++;
    latency.push(r.elapsedMs);
    const rank = r.paths.indexOf(q.gold[0]!);
    if (rank >= 0 && rank < 5) {
      hits++;
    }
    if (rank >= 0 && rank < 10) {
      reciprocal += 1 / (rank + 1);
    }
  }
  const percentile = (p: number) =>
    latency.length
      ? ([...latency].toSorted((a, b) => a - b)[Math.ceil(p * latency.length) - 1] ?? null)
      : null;
  const full =
    complete === positive.length &&
    receipts.length === questions.length &&
    receipts.every((receipt) => receipt.status === "ok");
  const languageMetrics = (lang: Question["lang"]) => {
    const group = positive.filter((q) => q.lang === lang);
    const ranks = group.map((q) => byId.get(q.id)?.paths.indexOf(q.gold[0]!) ?? -1);
    return {
      positiveTotal: group.length,
      positiveComplete: group.filter((q) => byId.get(q.id)?.status === "ok").length,
      recallAt5:
        full && group.length
          ? ranks.filter((rank) => rank >= 0 && rank < 5).length / group.length
          : null,
      mrrAt10:
        full && group.length
          ? ranks.reduce((sum, rank) => sum + (rank >= 0 && rank < 10 ? 1 / (rank + 1) : 0), 0) /
            group.length
          : null,
    };
  };
  return {
    status: full ? "complete" : "incomplete",
    byLanguage: { en: languageMetrics("en"), ru: languageMetrics("ru") },
    positiveTotal: positive.length,
    positiveComplete: complete,
    negativeUnadjudicated: questions.length - positive.length,
    recallAt5: full ? hits / positive.length : null,
    mrrAt10: full ? reciprocal / positive.length : null,
    p50QueryMs: percentile(0.5),
    p95QueryMs: percentile(0.95),
    caveat:
      "Exact candidate path retrieval, not human-adjudicated relevance or factual correctness.",
  };
}
export function commandFor(engine: Engine, query: string): { name: string; args: string[] } {
  if (engine === "rg-exact") {
    return {
      name: "rg",
      args: [
        "--files-with-matches",
        "--null",
        "--fixed-strings",
        "--ignore-case",
        "--no-ignore",
        "--hidden",
        "--glob",
        "*.md",
        "--sort",
        "path",
        "--",
        query,
        ".",
      ],
    };
  }
  if (engine === "qmd-lexical") {
    return { name: "qmd", args: ["search", query, "--format", "json", "--full-path", "-n", "10"] };
  }
  if (engine === "qmd-hybrid") {
    return {
      name: "qmd",
      // Explicit typed lex/vec subqueries bypass query expansion and reranking models.
      // This tests a CPU-bounded BM25+vector hybrid, not QMD's full LLM pipeline.
      args: [
        "query",
        "lex: " + query + "\nvec: " + query,
        "--format",
        "json",
        "--full-path",
        "-n",
        "10",
        "--no-rerank",
      ],
    };
  }
  if (engine === "grepai") {
    return { name: "grepai", args: ["search", query, "--json", "--compact", "--limit", "10"] };
  }
  return { name: "mcp-local-rag", args: ["query", query] };
}
async function execute(
  name: string,
  args: readonly string[],
  cwd: string,
  engine: Engine,
): Promise<{ out: string; err: string; code: number; ms: number }> {
  const env: NodeJS.ProcessEnv = { ...process.env, NO_COLOR: "1" };
  if (engine.startsWith("qmd")) {
    // Match the successful CPU-only diagnostic; do not change the parent environment.
    delete env.CI;
    env.QMD_FORCE_CPU = "1";
  }
  const t = performance.now(),
    child = spawn(name, args, {
      cwd,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      env,
    });
  let out = "",
    err = "";
  const timeout = setTimeout(() => child.kill("SIGKILL"), 90_000);
  child.stdout.on("data", (part: Buffer) => {
    out += part.toString("utf8");
    if (out.length > 2_000_000) {
      child.kill("SIGKILL");
    }
  });
  child.stderr.on("data", (part: Buffer) => {
    err += part.toString("utf8");
    if (err.length > 2_000_000) {
      child.kill("SIGKILL");
    }
  });
  const code = await new Promise<number>((resolve) => {
    child.once("error", () => resolve(127));
    child.once("close", (c) => resolve(c ?? 1));
  });
  clearTimeout(timeout);
  return { out, err, code, ms: Math.round(performance.now() - t) };
}
function successfulExit(engine: Engine, code: number, out: string): boolean {
  return code === 0 || (engine === "rg-exact" && code === 1 && out === "");
}
async function main() {
  const [mode, arg1, arg2, arg3, arg4, arg5] = process.argv.slice(2);
  if (mode === "run") {
    const engines: readonly string[] = ENGINES;
    if (!arg1 || !engines.includes(arg1) || !arg2 || !arg3 || !arg4 || !arg5) {
      throw new Error("Usage: run ENGINE CORPUS_ROOT QUESTIONS OUTPUT SCOPE");
    }
    const engine = arg1 as Engine,
      root = resolvePath(arg2);
    const questions = decodeQuestions(await readFile(arg3, "utf8"));
    const scope = decodeScope(await readFile(arg5, "utf8"));
    const receipts: Receipt[] = [];
    for (const q of questions) {
      const { name, args } = commandFor(engine, q.question);
      const result = await execute(name, args, root, engine);
      try {
        if (!successfulExit(engine, result.code, result.out)) {
          throw new Error("Exit " + result.code);
        }
        receipts.push({
          id: q.id,
          engine,
          status: "ok",
          paths: parseResults(engine, result.out, root, scope),
          elapsedMs: result.ms,
        });
      } catch (e) {
        receipts.push({
          id: q.id,
          engine,
          status: "error",
          paths: [],
          elapsedMs: result.ms,
          error: String(e).slice(0, 180) + " " + result.err.slice(-140),
        });
      }
      if (receipts.length % 10 === 0) {
        console.error(engine, receipts.length, "/", questions.length);
      }
    }
    await writeFile(arg4, receipts.map((r) => JSON.stringify(r)).join("\n") + "\n");
    const result = evaluate(questions, receipts, scope);
    console.log(JSON.stringify({ engine, ...result }, null, 2));
    process.exitCode = result.status === "complete" ? 0 : 2;
  } else if (mode === "evaluate") {
    if (!arg1 || !arg2 || !arg3) {
      throw new Error("Usage: evaluate QUESTIONS RECEIPTS SCOPE");
    }
    const scope = decodeScope(await readFile(arg3, "utf8"));
    const questions = decodeQuestions(await readFile(arg1, "utf8"));
    const receipts = (await readFile(arg2, "utf8"))
      .split(/\r?\n/u)
      .filter(Boolean)
      .map((line) => JSON.parse(line) as Receipt);
    const result = evaluate(questions, receipts, scope);
    console.log(JSON.stringify(result, null, 2));
    process.exitCode = result.status === "complete" ? 0 : 2;
  } else {
    throw new Error("Expected run or evaluate");
  }
}
if (process.argv[1] && resolvePath(process.argv[1]) === fileURLToPath(import.meta.url)) {
  void main().catch((e) => {
    console.error(String(e));
    process.exitCode = 2;
  });
}
