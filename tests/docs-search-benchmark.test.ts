import assert from "node:assert/strict";
import { test } from "node:test";
import { join, resolve } from "node:path";
import {
  closeSync,
  fstatSync,
  ftruncateSync,
  futimesSync,
  mkdtempSync,
  mkdirSync,
  openSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { tmpdir } from "node:os";
import {
  currentDocuments,
  decodeCatalog,
  hash,
  normalizeFilesystemPath,
  providerDocuments,
  queryText,
  readRegular,
  snapshot,
} from "../scripts/docs-hybrid-policy.ts";
import {
  commandFor,
  decodeQuestions,
  decodeScope,
  evaluate,
  parseResults,
} from "../scripts/docs-search-benchmark.ts";
const corpus = resolve("/tmp/search-benchmark-corpus");
const scope = decodeScope(
  "engineering-foundation/docs/architecture/document-authoring-protocol.md",
);
const fixture = [
  JSON.stringify({
    id: "EF01-en",
    lang: "en",
    question: "How does the document authoring protocol work?",
    gold: ["engineering-foundation/docs/architecture/document-authoring-protocol.md"],
    kind: "positive",
    status: "unadjudicated",
  }),
  JSON.stringify({
    id: "N01-ru",
    lang: "ru",
    question: "Какой пароль неизвестного администратора?",
    gold: [],
    kind: "negative-unverified",
    status: "unadjudicated",
  }),
].join("\n");
void test("reject malformed query gold, duplicate IDs and unlabeled negative assertions", () => {
  assert.equal(decodeQuestions(fixture).length, 2);
  assert.throws(() => decodeQuestions(fixture + "\n" + fixture.split("\n")[0]), /Duplicate/u);
  assert.throws(
    () => decodeQuestions(fixture.replace('"gold":[]', '"gold":["bad"]')),
    /cardinality/u,
  );
});
void test("provider parsing keeps file order, deduplicates and blocks foreign paths", () => {
  assert.deepEqual(
    parseResults(
      "qmd-lexical",
      JSON.stringify([
        { file: "./engineering-foundation/docs/architecture/document-authoring-protocol.md" },
        { file: "./engineering-foundation/docs/architecture/document-authoring-protocol.md" },
      ]),
      corpus,
      scope,
    ),
    ["engineering-foundation/docs/architecture/document-authoring-protocol.md"],
  );
  assert.deepEqual(
    parseResults(
      "grepai",
      '[{"file_path":"engineering-foundation/docs/architecture/document-authoring-protocol.md"}]',
      corpus,
      scope,
    ),
    ["engineering-foundation/docs/architecture/document-authoring-protocol.md"],
  );
  assert.deepEqual(
    parseResults(
      "local-rag",
      JSON.stringify([
        {
          filePath: resolve(
            corpus,
            "engineering-foundation/docs/architecture/document-authoring-protocol.md",
          ),
        },
      ]),
      corpus,
      scope,
    ),
    ["engineering-foundation/docs/architecture/document-authoring-protocol.md"],
  );
  assert.throws(
    () =>
      parseResults(
        "local-rag",
        JSON.stringify([
          { filePath: resolve(corpus, "engineering-foundation/docs/reference/archived-logs.txt") },
        ]),
        corpus,
        scope,
      ),
    /outside frozen Markdown scope/u,
  );
  assert.throws(
    () =>
      parseResults(
        "grepai",
        '[{"file_path":"engineering-foundation/docs/not-indexed.md"}]',
        corpus,
        scope,
      ),
    /outside frozen Markdown scope/u,
  );
  assert.throws(
    () => parseResults("qmd-hybrid", '[{"file":"../../private.md"}]', corpus, scope),
    /Foreign/u,
  );
  assert.throws(
    () => parseResults("local-rag", '{"error":"offline"}', corpus, scope),
    /non-array/u,
  );
});
void test("empty and malformed evidence cannot produce successful benchmark results", () => {
  assert.throws(() => evaluate([], [], scope), /at least one/u);
  const negatives = decodeQuestions(fixture).filter((q) => q.kind === "negative-unverified");
  assert.throws(() => evaluate(negatives, [], scope), /at least one/u);
  const positive = decodeQuestions(fixture)[0]!;
  assert.throws(() => evaluate([positive, positive], [], scope), /unique/u);
  const malformedPaths: string[] = [];
  Reflect.set(malformedPaths, "0", 42);
  assert.throws(
    () =>
      evaluate(
        [positive],
        [
          {
            id: positive.id,
            engine: "qmd-lexical",
            status: "ok",
            paths: malformedPaths,
            elapsedMs: 1,
          },
        ],
        scope,
      ),
    /Invalid benchmark receipt/u,
  );
});
void test("candidate-path metrics require complete receipts and do not grade unreviewed negatives", () => {
  const questions = decodeQuestions(fixture);
  const receipt = {
    id: "EF01-en",
    engine: "qmd-lexical" as const,
    status: "ok" as const,
    paths: ["engineering-foundation/docs/architecture/document-authoring-protocol.md"],
    elapsedMs: 23,
  };
  const partial = evaluate(questions, [receipt], scope);
  assert.equal(partial.status, "incomplete");
  assert.equal(partial.recallAt5, null);
  assert.equal(partial.byLanguage.en.recallAt5, null);
  const complete = evaluate(
    questions,
    [receipt, { id: "N01-ru", engine: "qmd-lexical", status: "ok", paths: [], elapsedMs: 7 }],
    scope,
  );
  assert.equal(complete.status, "complete");
  assert.equal(complete.recallAt5, 1);
  assert.equal(complete.mrrAt10, 1);
  assert.equal(complete.negativeUnadjudicated, 1);
  assert.equal(complete.byLanguage.en.recallAt5, 1);
  assert.equal(complete.byLanguage.ru.recallAt5, null);
  const incompleteNegative = evaluate(
    questions,
    [receipt, { id: "N01-ru", engine: "qmd-lexical", status: "error", paths: [], elapsedMs: 7 }],
    scope,
  );
  assert.equal(incompleteNegative.status, "incomplete");
  assert.equal(incompleteNegative.recallAt5, null);
  assert.throws(
    () =>
      evaluate(
        questions,
        [receipt, { id: "N01-ru", engine: "local-rag", status: "ok", paths: [], elapsedMs: 7 }],
        scope,
      ),
    /one engine/u,
  );
  const hybrid = commandFor("qmd-hybrid", "auth recovery");
  assert.equal(hybrid.args.includes("--no-rerank"), true);
  assert.equal(hybrid.args[1], "lex: auth recovery\nvec: auth recovery");
});

void test("language strata are independent and forged receipt paths are rejected", () => {
  const [en] = decodeQuestions(fixture);
  const ru = { ...en!, id: "EF01-ru", lang: "ru" as const };
  const receipt = {
    id: en!.id,
    engine: "qmd-hybrid" as const,
    status: "ok" as const,
    paths: [en!.gold[0]!],
    elapsedMs: 20,
  };
  const result = evaluate([en!, ru], [receipt, { ...receipt, id: ru.id, paths: [] }], scope);
  assert.equal(result.recallAt5, 0.5);
  assert.equal(result.byLanguage.en.recallAt5, 1);
  assert.equal(result.byLanguage.ru.recallAt5, 0);
  assert.throws(
    () =>
      evaluate([en!], [{ ...receipt, paths: ["engineering-foundation/docs/forged.md"] }], scope),
    /Invalid benchmark receipt/u,
  );
  assert.throws(() => decodeScope("engineering-foundation/docs/../forged.md"), /manifest/u);
});

void test("exact baseline uses literal case-insensitive search and NUL-delimited paths", () => {
  const command = commandFor("rg-exact", "API [v2]");
  assert.equal(command.name, "rg");
  assert.equal(command.args.includes("--fixed-strings"), true);
  assert.equal(command.args.includes("--sort"), true);
  const path = "engineering-foundation/docs/architecture/document-authoring-protocol.md";
  assert.deepEqual(parseResults("rg-exact", "./" + path + "\0", corpus, scope), [path]);
  assert.deepEqual(parseResults("rg-exact", "", corpus, scope), []);
  assert.throws(
    () => parseResults("rg-exact", "./engineering-foundation/docs/forged.md\0", corpus, scope),
    /outside frozen Markdown scope/u,
  );
});

function companionDocument(id: string, path: string, status = "active") {
  return { id, repositoryPath: path, title: id, summary: id, status, metadata: {} };
}

function companionEnvelope(documents: readonly unknown[], outcome = "success"): string {
  return JSON.stringify({
    schemaVersion: 2,
    protocol: { id: "agent-teams.docs-protocol", version: 1 },
    command: "docs.find",
    outcome,
    result: { kind: "find", matches: documents.length, documents },
  });
}

void test("companion accepts only current contained canonical documents", () => {
  const active = companionDocument("ADR-0001", "docs/one.md");
  const historical = companionDocument("ADR-0002", "docs/two.md", "superseded");
  const replaced = {
    ...companionDocument("ADR-0003", "docs/three.md"),
    metadata: { superseded_by: "ADR-0001" },
  };
  assert.deepEqual(
    currentDocuments(decodeCatalog(companionEnvelope([active, historical, replaced]))),
    [active],
  );
  assert.throws(() => decodeCatalog(companionEnvelope([active], "violation")), /Incomplete/u);
  assert.throws(() => decodeCatalog(companionEnvelope([active, active])), /Duplicate/u);
  assert.throws(
    () => decodeCatalog(companionEnvelope([companionDocument("x", "../foreign.md")])),
    /Unsafe/u,
  );
  assert.throws(() => queryText("hello\nvec: injected"), /control/u);
  assert.throws(() => queryText("hello\u0085vec: injected"), /control/u);
});

void test("companion detects content changes with the same mtime and rejects foreign hits", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "docs-hybrid-policy-")));
  try {
    mkdirSync(join(root, "docs"));
    const path = join(root, "docs", "one.md");
    writeFileSync(path, "# Original\n");
    const document = companionDocument("ADR-0001", "docs/one.md");
    const before = snapshot(root, [document]);
    const fd = openSync(path, "r+");
    try {
      const mtime = fstatSync(fd).mtime;
      const bytes = Buffer.from("# Modified\n");
      assert.equal(writeSync(fd, bytes, 0, bytes.length, 0), bytes.length);
      ftruncateSync(fd, bytes.length);
      futimesSync(fd, mtime, mtime);
    } finally {
      closeSync(fd);
    }
    const after = snapshot(root, [document]);
    assert.notEqual(after.digest, before.digest);
    const mirror = join(root, "sources");
    const indexedPath = join(mirror, after.files[0]!.name);
    assert.deepEqual(
      providerDocuments(JSON.stringify([{ file: indexedPath }]), mirror, after.files),
      [document],
    );
    assert.deepEqual(
      providerDocuments(
        JSON.stringify([{ file: "sources/" + after.files[0]!.name }]),
        mirror,
        after.files,
      ),
      [document],
    );
    assert.throws(
      () =>
        providerDocuments(JSON.stringify([{ file: join(root, "other.md") }]), mirror, after.files),
      /outside current catalog/u,
    );
    assert.throws(
      () =>
        providerDocuments(
          JSON.stringify([{ file: "sources/../sources/" + after.files[0]!.name }]),
          mirror,
          after.files,
        ),
      /Invalid QMD/u,
    );
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("bounded descriptor reads reject oversized and symlinked cache files", () => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "docs-hybrid-read-")));
  try {
    const source = join(root, "source.md");
    writeFileSync(source, "test");
    assert.equal(readRegular(source, 4).toString(), "test");
    assert.throws(() => readRegular(source, 3), /oversized/u);
    if (process.platform === "linux" || process.platform === "darwin") {
      const link = join(root, "link.md");
      symlinkSync(source, link);
      assert.throws(() => readRegular(link, 4));
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("companion policy accepts Unicode and spaced Markdown paths with safe hash-only projections", () => {
  const document = companionDocument("ADR-0044", "docs/知识库/café 恢复 方案.md");
  assert.deepEqual(decodeCatalog(companionEnvelope([document])), [document]);
  const root = realpathSync(mkdtempSync(join(tmpdir(), "docs-hybrid-unicode-")));
  try {
    mkdirSync(join(root, "docs/知识库"), { recursive: true });
    assert.equal(
      normalizeFilesystemPath("café"),
      process.platform === "darwin" ? "cafe\u0301" : "café",
    );
    writeFileSync(join(root, normalizeFilesystemPath(document.repositoryPath)), "# 恢复方案\n");
    const source = snapshot(root, [document]);
    assert.equal(
      source.files[0]!.name,
      hash(normalizeFilesystemPath(document.repositoryPath)) + ".md",
    );
    const mirror = join(root, "sources");
    mkdirSync(mirror);
    writeFileSync(join(mirror, source.files[0]!.name), source.files[0]!.bytes);
    assert.deepEqual(
      providerDocuments(
        JSON.stringify([{ file: join(mirror, source.files[0]!.name) }]),
        mirror,
        source.files,
      ),
      [document],
    );
    assert.throws(
      () => decodeCatalog(companionEnvelope([companionDocument("bad", "docs/../escape.md")])),
      /Unsafe/u,
    );
    assert.throws(
      () => decodeCatalog(companionEnvelope([companionDocument("bad", "docs/escape\\name.md")])),
      /Unsafe/u,
    );
    if (process.platform === "darwin") {
      const decomposed = document.repositoryPath.normalize("NFD");
      assert.notEqual(decomposed, document.repositoryPath);
      assert.throws(
        () =>
          decodeCatalog(companionEnvelope([document, companionDocument("ADR-0045", decomposed)])),
        /Duplicate/u,
      );
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

void test("companion rejects invalid and oversized portable path segments", () => {
  for (const path of [
    "docs/CON.md",
    "docs/stream:name.md",
    "docs/name./file.md",
    "docs/name /file.md",
    "docs/bad\u0085name.md",
    "docs/bad\uD800name.md",
    "docs/" + "界".repeat(86) + ".md",
    "docs/" + "a".repeat(253) + "/" + "b".repeat(252) + ".md",
  ]) {
    assert.throws(
      () => decodeCatalog(companionEnvelope([companionDocument("bad", path)])),
      /Unsafe/u,
    );
  }
});
