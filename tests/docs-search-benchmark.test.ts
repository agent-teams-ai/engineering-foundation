import assert from "node:assert/strict";
import { test } from "node:test";
import { resolve } from "node:path";
import {
  commandFor,
  decodeQuestions,
  evaluate,
  parseResults,
} from "../scripts/docs-search-benchmark.ts";
const corpus = resolve("/tmp/search-benchmark-corpus");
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
    ),
    ["engineering-foundation/docs/architecture/document-authoring-protocol.md"],
  );
  assert.deepEqual(
    parseResults(
      "grepai",
      '[{"file_path":"engineering-foundation/docs/architecture/document-authoring-protocol.md"}]',
      corpus,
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
    ),
    ["engineering-foundation/docs/architecture/document-authoring-protocol.md"],
  );
  assert.deepEqual(
    parseResults(
      "local-rag",
      JSON.stringify([
        { filePath: resolve(corpus, "engineering-foundation/docs/reference/archived-logs.txt") },
        {
          filePath: resolve(
            corpus,
            "engineering-foundation/docs/architecture/document-authoring-protocol.md",
          ),
        },
      ]),
      corpus,
    ),
    ["engineering-foundation/docs/architecture/document-authoring-protocol.md"],
  );
  assert.throws(
    () => parseResults("qmd-hybrid", '[{"file":"../../private.md"}]', corpus),
    /Foreign/u,
  );
  assert.throws(() => parseResults("local-rag", '{"error":"offline"}', corpus), /non-array/u);
});
void test("empty and malformed evidence cannot produce successful benchmark results", () => {
  assert.throws(() => evaluate([], []), /at least one/u);
  const negatives = decodeQuestions(fixture).filter((q) => q.kind === "negative-unverified");
  assert.throws(() => evaluate(negatives, []), /at least one/u);
  const positive = decodeQuestions(fixture)[0]!;
  assert.throws(() => evaluate([positive, positive], []), /unique/u);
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
  const partial = evaluate(questions, [receipt]);
  assert.equal(partial.status, "incomplete");
  assert.equal(partial.recallAt5, null);
  const complete = evaluate(questions, [
    receipt,
    { id: "N01-ru", engine: "qmd-lexical", status: "ok", paths: [], elapsedMs: 7 },
  ]);
  assert.equal(complete.status, "complete");
  assert.equal(complete.recallAt5, 1);
  assert.equal(complete.mrrAt10, 1);
  assert.equal(complete.negativeUnadjudicated, 1);
  const incompleteNegative = evaluate(questions, [
    receipt,
    { id: "N01-ru", engine: "qmd-lexical", status: "error", paths: [], elapsedMs: 7 },
  ]);
  assert.equal(incompleteNegative.status, "incomplete");
  assert.equal(incompleteNegative.recallAt5, null);
  assert.throws(
    () =>
      evaluate(questions, [
        receipt,
        { id: "N01-ru", engine: "local-rag", status: "ok", paths: [], elapsedMs: 7 },
      ]),
    /one engine/u,
  );
  const hybrid = commandFor("qmd-hybrid", "auth recovery");
  assert.equal(hybrid.args.includes("--no-rerank"), true);
  assert.equal(hybrid.args[1], "lex: auth recovery\\nvec: auth recovery");
});
