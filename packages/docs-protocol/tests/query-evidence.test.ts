import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cp, lstat, mkdtemp, readFile, readdir, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";

import { docsContextV1, docsFindV2, docsFindV3 } from "../dist/index.js";
import { renderDocsHumanV2 } from "../dist/features/docs-command/adapters/inbound/docs-human-renderer.js";
import { assertDocsCommandEnvelopeSchema } from "../dist/features/docs-command/adapters/outbound/docs-command-envelope-schema-validator.js";
import type { DocsCommandEnvelopeV2 } from "../dist/features/docs-command/contracts/command.js";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const validDocument = `---
id: ADR-0001
type: adr
status: proposed
owner: architecture/tooling
summary: Describes the existing decision.
related: [docs.index.decisions]
---

# First decision

## Heliosheading

Only the body mentions quasarneedle.
`;

async function fixture(t: TestContext): Promise<string> {
  const root = await realpath(await mkdtemp(join(tmpdir(), "docs-query-evidence-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  await cp(new URL("./fixtures/portable-qualification", import.meta.url), root, {
    recursive: true,
  });
  await writeFile(join(root, "docs/decisions/first.md"), validDocument);
  return root;
}

async function snapshot(root: string) {
  const paths = (await readdir(root, { recursive: true })).toSorted();
  return Promise.all(
    paths.map(async (path) => [
      path,
      (await lstat(join(root, path))).isDirectory()
        ? "directory"
        : (await readFile(join(root, path))).toString("base64"),
    ]),
  );
}

async function cliFind(root: string, text: string) {
  const result = spawnSync(process.execPath, [cli, "find", text, "--consumer", root, "--json"], {
    encoding: "utf8",
    timeout: 15_000,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.stderr, "");
  const envelope: unknown = JSON.parse(result.stdout);
  await assertDocsCommandEnvelopeSchema(envelope);
  return { envelope, status: result.status };
}

void test("default CLI and public API search body/headings, preserve filters and leave authority unchanged", async (t) => {
  const consumerRoot = await fixture(t);
  const before = await snapshot(consumerRoot);
  for (const text of ["quasarneedle", "Heliosheading"]) {
    const found = await docsFindV2({
      consumerRoot,
      profilePath: "docs.config.yaml",
      query: { text, type: "adr", related: "docs.index.decisions" },
    });
    assert.equal(found.exitCode, 0);
    assert.equal(found.envelope.schemaVersion, 2);
    assert.equal(found.envelope.outcome, "success");
    assert.ok(found.envelope.result.kind === "find");
    assert.deepEqual(
      found.envelope.result.documents.map(({ id }) => id),
      ["ADR-0001"],
    );
    const cliResult = await cliFind(consumerRoot, text);
    assert.equal(cliResult.status, 0);
    assert.deepEqual(cliResult.envelope, found.envelope);
  }
  const empty = await docsFindV2({
    consumerRoot,
    profilePath: "docs.config.yaml",
    query: { text: "missing-query" },
  });
  assert.equal(empty.exitCode, 0);
  assert.deepEqual(empty.envelope.result, { kind: "find", matches: 0, documents: [] });
  const fuzzy = await docsFindV3({
    consumerRoot,
    profilePath: "docs.config.yaml",
    query: { text: "quasarneedle", ranking: "fuzzy-advisory" },
  });
  assert.equal(fuzzy.exitCode, 0);
  assert.equal(fuzzy.envelope.result.matches, 0, "fuzzy ranking does not claim body search");
  assert.deepEqual(await snapshot(consumerRoot), before);
});

for (const invalid of ["missing-frontmatter", "duplicate-id"] as const) {
  void test(`default search refuses ${invalid} even when the selection would be empty, then observes repair`, async (t) => {
    const consumerRoot = await fixture(t);
    const neighbor = "docs/decisions/neighbor.md";
    await writeFile(
      join(consumerRoot, neighbor),
      invalid === "duplicate-id" ? validDocument : "# Incomplete document\n",
    );
    const before = await snapshot(consumerRoot);
    const ruleId =
      invalid === "duplicate-id"
        ? "document.catalog.duplicate-id"
        : "document.catalog.frontmatter-required";
    for (const text of ["quasarneedle", "missing-query"]) {
      const found = await docsFindV2({
        consumerRoot,
        profilePath: "docs.config.yaml",
        query: { text },
      });
      assert.equal(found.exitCode, 3);
      assert.equal(found.envelope.schemaVersion, 2);
      assert.equal(found.envelope.outcome, "execution-failure");
      assert.deepEqual(found.envelope.result, {});
      assert.ok(
        found.envelope.diagnostics.some(
          (diagnostic) =>
            diagnostic.ruleId === ruleId &&
            diagnostic.subject === (invalid === "duplicate-id" ? "ADR-0001" : neighbor),
        ),
      );
      const cliResult = await cliFind(consumerRoot, text);
      assert.equal(cliResult.status, 3);
      assert.deepEqual(cliResult.envelope, found.envelope);
    }
    const human = spawnSync(
      process.execPath,
      [cli, "find", "quasarneedle", "--consumer", consumerRoot],
      {
        encoding: "utf8",
        timeout: 15_000,
      },
    );
    assert.equal(human.status, 3);
    assert.equal(human.stderr, "");
    assert.ok(human.stdout.includes(neighbor));
    assert.equal(
      human.stdout.includes("Matches:"),
      false,
      "failure is not a valid zero-match answer",
    );
    const request = {
      consumerRoot,
      profilePath: "docs.config.yaml",
      query: { text: "first", ranking: "fuzzy-advisory" as const },
    };
    for (const observed of [await docsFindV3(request), await docsContextV1(request)]) {
      assert.equal(observed.exitCode, 1);
      assert.equal(observed.envelope.outcome, "violation");
      assert.ok(observed.envelope.diagnostics.some((diagnostic) => diagnostic.ruleId === ruleId));
    }
    assert.deepEqual(await snapshot(consumerRoot), before);
    await rm(join(consumerRoot, neighbor));
    const repaired = await docsFindV2({ ...request, query: { text: "quasarneedle" } });
    assert.equal(repaired.exitCode, 0);
    assert.ok(repaired.envelope.result.kind === "find");
    assert.deepEqual(
      repaired.envelope.result.documents.map(({ id }) => id),
      ["ADR-0001"],
    );
  });
}

void test("human diagnostic fields are readable bounded single lines without changing JSON data", () => {
  const envelope: DocsCommandEnvelopeV2 = {
    schemaVersion: 2,
    protocol: { id: "agent-teams.docs-protocol", version: 1 },
    command: "docs.find",
    outcome: "execution-failure",
    result: {},
    diagnostics: [
      {
        ruleId: "document.catalog.frontmatter-required",
        severity: "error",
        phase: "authority",
        subject: "docs/decision.md\u001b[2J\r\n\t\u007f\u0085\u2028\u2029",
        message: "Missing frontmatter.\u0000\u001b]0;spoof\u0007\n",
      },
    ],
  };
  const before = JSON.stringify(envelope);
  const output = renderDocsHumanV2(envelope);
  assert.ok(output.includes("docs/decision.md"));
  assert.ok(output.includes("document.catalog.frontmatter-required"));
  assert.ok(output.includes("Missing frontmatter."));
  assert.equal(output.trimEnd().split("\n").length, 2);
  for (const character of output.replaceAll("\n", "")) {
    const code = character.charCodeAt(0);
    assert.ok(code >= 0x20 && (code < 0x7f || code > 0x9f) && code !== 0x2028 && code !== 0x2029);
  }
  assert.ok(output.length < 512);
  assert.equal(JSON.stringify(envelope), before);
  const oversized = renderDocsHumanV2({
    ...envelope,
    diagnostics: [
      {
        ruleId: "diagnostic",
        severity: "error",
        phase: "authority",
        subject: "\u009b".repeat(1024),
        message: "\u001b".repeat(2000),
      },
    ],
  });
  assert.ok(oversized.length < 10_000, "bounded fields cannot expand beyond their rendered budget");
  assert.ok(oversized.includes("…"), "truncation remains visible");
  assert.equal(oversized.trimEnd().split("\n").length, 2);
});
