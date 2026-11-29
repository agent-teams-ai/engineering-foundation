import assert from "node:assert/strict";
import { realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { runCommand } from "./pack-test-support.mjs";
import { docsFixtureRecord, docsFixtureText } from "./packed-docs-fixture-support.ts";

const DOCUMENT_PATH = "docs/tutorials/query-evidence.md";
const NEIGHBOR_PATH = "docs/tutorials/query-neighbor.md";
const DOCUMENT_ID = "docs.tutorial.query-evidence";
const BODY_QUERY = "observatory-body-qualification";
const HEADING_QUERY = "meridian-heading-qualification";
const ABSENT_QUERY = "absent-query-qualification";
const DOCUMENT = `---
id: ${DOCUMENT_ID}
type: tutorial
status: proposed
owner: docs/platform
summary: Installed query qualification document.
---

# Query evidence

## ${HEADING_QUERY}

The body contains ${BODY_QUERY}.
`;
const REPAIRED_NEIGHBOR = `---
id: docs.tutorial.query-neighbor
type: tutorial
status: proposed
owner: docs/platform
summary: Repaired qualification neighbor.
---

# Repaired neighbor
`;

interface QueryObservation {
  readonly diagnostics: readonly unknown[];
  readonly documents: readonly unknown[];
  readonly matches: number;
}

type ReadQuery = (text: string, failed: boolean) => Promise<QueryObservation>;
type Snapshot = (root: string) => Promise<unknown>;

export type DocsQueryQualification = "current-candidate" | "published-baseline";

/** The owner selects the evidence target; package versions never select assertions. */
export function requireDocsQueryQualification(value: unknown): DocsQueryQualification {
  assert.ok(
    value === "current-candidate" || value === "published-baseline",
    "Docs query qualification must explicitly select current-candidate or published-baseline.",
  );
  return value;
}

function array(value: unknown): readonly unknown[] {
  assert.ok(Array.isArray(value));
  return value;
}

function observation(
  result: Record<string, unknown>,
  diagnostics: readonly unknown[],
  countField: "matches" | "originalCount",
): QueryObservation {
  const matches = result[countField];
  assert.ok(typeof matches === "number" && Number.isSafeInteger(matches) && matches >= 0);
  return { diagnostics, documents: array(result["documents"]), matches };
}

function assertMatches(result: QueryObservation, expected: readonly string[]): void {
  assert.equal(result.matches, expected.length);
  assert.deepEqual(
    result.documents.map((document) => docsFixtureRecord(document)["id"]),
    expected,
  );
}

function assertDiagnostic(result: QueryObservation, ruleId: string, subject: string): void {
  assertMatches(result, []);
  assert.ok(
    result.diagnostics.some((diagnostic) => {
      const record = docsFixtureRecord(diagnostic);
      return record["ruleId"] === ruleId && record["subject"] === subject;
    }),
    `Installed query must retain ${ruleId} for ${subject}.`,
  );
}

/** Exercise the same source changes through the installed CLI and the live MCP process. */
async function qualifyQueries(root: string, snapshot: Snapshot, read: ReadQuery): Promise<void> {
  const initial = await snapshot(root);
  let documentCreated = false;
  let neighborCreated = false;
  try {
    await writeFile(join(root, DOCUMENT_PATH), DOCUMENT, { flag: "wx" });
    documentCreated = true;
    let before = await snapshot(root);
    assertMatches(await read(BODY_QUERY, false), [DOCUMENT_ID]);
    assertMatches(await read(HEADING_QUERY, false), [DOCUMENT_ID]);
    assertMatches(await read(ABSENT_QUERY, false), []);
    assert.deepEqual(await snapshot(root), before, "Healthy installed queries must not write.");

    await writeFile(join(root, NEIGHBOR_PATH), "# Missing required metadata\n", { flag: "wx" });
    neighborCreated = true;
    before = await snapshot(root);
    for (const query of [BODY_QUERY, ABSENT_QUERY]) {
      assertDiagnostic(
        await read(query, true),
        "document.catalog.frontmatter-required",
        NEIGHBOR_PATH,
      );
    }
    assert.deepEqual(await snapshot(root), before, "Failed installed queries must not write.");

    await writeFile(join(root, NEIGHBOR_PATH), DOCUMENT);
    before = await snapshot(root);
    assertDiagnostic(await read(BODY_QUERY, true), "document.catalog.duplicate-id", DOCUMENT_ID);
    assert.deepEqual(await snapshot(root), before, "Duplicate-ID refusal must not write.");

    await writeFile(join(root, NEIGHBOR_PATH), REPAIRED_NEIGHBOR);
    before = await snapshot(root);
    assertMatches(await read(BODY_QUERY, false), [DOCUMENT_ID]);
    assert.deepEqual(await snapshot(root), before, "Queries after source repair must not write.");
  } finally {
    if (neighborCreated) {
      await rm(join(root, NEIGHBOR_PATH));
    }
    if (documentCreated) {
      await rm(join(root, DOCUMENT_PATH));
    }
  }
  assert.deepEqual(await snapshot(root), initial, "Query qualification must restore its fixture.");
}

/** Keep subprocess deadlines, output bounds and cleanup with the existing command runner. */
async function cliQuery(
  cliPath: string,
  root: string,
  text: string,
  failed: boolean,
): Promise<QueryObservation> {
  let output: unknown;
  let exitCode = 0;
  try {
    output = await runCommand(
      process.execPath,
      [cliPath, "find", text, "--consumer", root, "--json"],
      root,
      { timeoutMs: 120_000 },
    );
  } catch (error) {
    assert.ok(error instanceof Error);
    const failure = docsFixtureRecord(error);
    assert.equal(failure["code"], 3);
    assert.equal(failure["timedOut"], false);
    assert.equal(failure["killed"], false);
    assert.equal(failure["signal"], null);
    assert.equal(failure["terminationConfirmed"], true);
    output = failure;
    exitCode = 3;
  }
  assert.equal(exitCode, failed ? 3 : 0);
  const streams = docsFixtureRecord(output);
  assert.equal(streams["stderr"], "");
  const value: unknown = JSON.parse(docsFixtureText(streams["stdout"]));
  const envelope = docsFixtureRecord(value);
  assert.equal(envelope["schemaVersion"], 2);
  assert.equal(envelope["command"], "docs.find");
  assert.equal(envelope["outcome"], failed ? "execution-failure" : "success");
  const result = docsFixtureRecord(envelope["result"]);
  const diagnostics = array(envelope["diagnostics"]);
  if (failed) {
    assert.deepEqual(result, {}, "Frozen V2 find failures must use the empty-result contract.");
    return { diagnostics, documents: [], matches: 0 };
  }
  return observation(result, diagnostics, "matches");
}

export async function qualifyInstalledDocsCliQueries(
  cliPath: string,
  root: string,
  snapshot: Snapshot,
): Promise<void> {
  await qualifyQueries(root, snapshot, (text, failed) => cliQuery(cliPath, root, text, failed));
}

/** Exercise the installed public SDK without adding nonportable paths to the CLI catalog. */
export async function qualifyInstalledDocsSdkProjection(
  installedDocsRoot: string,
  root: string,
): Promise<void> {
  // This ordinary-Node consumer fixture deliberately tests the package's public import condition.
  const probe = [
    'import assert from "node:assert/strict";',
    'import { projectCommunityLlmsText } from "@agent-teams/docs-protocol";',
    "const projection = projectCommunityLlmsText({",
    '  catalog: { projectId: "installed-context", title: "Installed context" },',
    "  documents: [{",
    '    id: "docs.tutorial.context-link", title: "Context link", owner: "docs/platform",',
    '    repositoryPath: "docs/a).md", source: "markdown-tree", type: "tutorial",',
    '    status: "proposed", summary: "Installed context link qualification.",',
    "    metadata: {}, related: [], blockedBy: [],",
    "  }],",
    "});",
    "assert.equal(projection.includedDocuments, 1);",
    "assert.equal(projection.omittedDocuments, 0);",
    "assert.equal(projection.truncated, false);",
    'assert.deepEqual(projection.content.split("\\n").filter((line) => line.startsWith("- [")),',
    '  ["- [docs.tutorial.context-link: Context link](./docs/a%29.md)"]);',
    'process.stdout.write(import.meta.resolve("@agent-teams/docs-protocol"));',
  ].join("\n");
  const output: unknown = await runCommand(
    process.execPath,
    ["--input-type=module", "--eval", probe],
    root,
    { timeoutMs: 120_000 },
  );
  const streams = docsFixtureRecord(output);
  assert.equal(streams["stderr"], "");
  assert.equal(
    await realpath(fileURLToPath(docsFixtureText(streams["stdout"]))),
    await realpath(join(installedDocsRoot, "dist", "index.js")),
    "Installed SDK projection must resolve the selected package's public root export.",
  );
}

export async function qualifyInstalledDocsMcpQueries(
  root: string,
  snapshot: Snapshot,
  callFind: (arguments_: Readonly<{ text: string }>) => Promise<unknown>,
): Promise<void> {
  await qualifyQueries(root, snapshot, async (text, failed) => {
    // The existing transport owner validates text/structuredContent parity and no isError.
    const projection = docsFixtureRecord(await callFind({ text }));
    assert.equal(projection["schemaVersion"], 1);
    const source = docsFixtureRecord(projection["source"]);
    assert.equal(source["command"], "docs.find");
    assert.equal(source["outcome"], failed ? "violation" : "success");
    assert.equal(source["exitCode"], failed ? 1 : 0);
    const diagnostics = docsFixtureRecord(projection["diagnostics"]);
    assert.equal(diagnostics["truncated"], false);
    const result = docsFixtureRecord(projection["result"]);
    assert.equal(result["truncated"], false);
    return observation(result, array(diagnostics["items"]), "originalCount");
  });
}
