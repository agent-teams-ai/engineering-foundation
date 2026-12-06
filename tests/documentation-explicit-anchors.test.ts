import assert from "node:assert/strict";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";

import {
  anchorsForMarkdownDocument,
  FilesystemMarkdownRepository,
  type MarkdownDocumentObservation,
} from "../packages/document-authoring/dist/observation.js";

async function fixture(t: TestContext): Promise<string> {
  const root = await realpath(await mkdtemp(join(tmpdir(), "documentation-explicit-anchors-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "docs"));
  return root;
}

async function observe(root: string, source: string): Promise<MarkdownDocumentObservation> {
  await writeFile(join(root, "docs", "README.md"), source, "utf8");
  const observation = await new FilesystemMarkdownRepository().observe({
    consumerRoot: root,
    roots: ["docs"],
  });
  assert.deepEqual(observation.issues, []);
  const document = observation.documents.find((entry) => entry.repositoryPath === "docs/README.md");
  assert.ok(document !== undefined);
  return document;
}

void test("observes explicit HTML anchors through the public Markdown repository", async (t) => {
  const root = await fixture(t);
  const document = await observe(
    root,
    [
      "# Guide",
      "",
      '<a name="stable-name"></a>',
      "<a id='stable-id'></a>",
      "<A NAME=CaseSensitive></A>",
      '<a id="both-id" name="both-name"></a>',
      '<a name="a&amp;b"></a>',
      '<a name="раздел"></a>',
      '<a\n  name="multiline"></a>',
      "",
      'Inline <a name="inline"></a> anchor.',
    ].join("\n"),
  );
  assert.deepEqual(anchorsForMarkdownDocument(document, "github"), [
    "guide",
    "stable-name",
    "stable-id",
    "CaseSensitive",
    "both-id",
    "both-name",
    "a&b",
    "раздел",
    "multiline",
    "inline",
  ]);
  assert.deepEqual(anchorsForMarkdownDocument(document, "none"), []);
});

void test("explicit anchors survive heading edits and preserve duplicate-heading slug allocation", async (t) => {
  const root = await fixture(t);
  const before = await observe(root, '<a name="install"></a>\n\n## Install\n\n## Install\n');
  assert.deepEqual(anchorsForMarkdownDocument(before, "github"), ["install", "install-1"]);
  const after = await observe(
    root,
    'Added introduction.\n\nMore context.\n\n<a name="install"></a>\n\n## Installation\n\n## Installation\n',
  );
  assert.deepEqual(anchorsForMarkdownDocument(after, "github"), [
    "installation",
    "installation-1",
    "install",
  ]);
});

void test("resolves same-file and cross-file fragments to the observed explicit anchor identity", async (t) => {
  const root = await fixture(t);
  const source = await observe(root, '# Source\n\n<a name="local"></a>\n');
  await writeFile(join(root, "docs", "target.md"), '<a name="a&amp;b"></a>\n', "utf8");
  const repository = new FilesystemMarkdownRepository();
  for (const [rawTarget, expected] of [
    ["#local", "local"],
    ["target.md#a%26b", "a&b"],
  ] as const) {
    const resolved = await repository.resolveReference({ consumerRoot: root, source, rawTarget });
    assert.equal(resolved.kind, "file");
    assert.ok(resolved.kind === "file" && resolved.markdownDocument !== undefined);
    assert.equal(resolved.fragment, expected);
    assert.ok(anchorsForMarkdownDocument(resolved.markdownDocument, "github").includes(expected));
    assert.equal(
      anchorsForMarkdownDocument(resolved.markdownDocument, "github").includes("missing"),
      false,
    );
  }
});

const excludedSources = [
  ["fenced code", '```html\n<a name="fake"></a>\n```'],
  ["indented code", '    <a name="fake"></a>'],
  ["inline code", '`<a name="fake"></a>`'],
  ["HTML comment", '<!-- <a name="fake"></a> -->'],
  ["escaped HTML", '&lt;a name="fake"&gt;&lt;/a&gt;'],
  ["escaped Markdown", '\\<a name="fake">'],
  ["Markdown blockquote in an incomplete tag", '<a\n  name="fake"\n></a>'],
  ["script raw text", "<script>const sample = '<a name=\"fake\"></a>';</script>"],
  ["inline script raw text", "Text <script>const sample = '<a name=\"fake\"></a>';</script> tail"],
  ["style raw text", '<style>/* <a name="fake"></a> */</style>'],
  ["inline textarea raw text", 'Text <textarea><a name="fake"></a></textarea> tail'],
  ["template content", '<template><a name="fake"></a></template>'],
  ["foreign namespace", '<svg><a id="fake"></a></svg>'],
  ["other elements", '<div id="fake" name="fake"></div>'],
  ["empty names", '<a id="" name=""></a>'],
  ["attribute text", "<div data-example='<a name=\"fake\"></a>'></div>"],
] as const;

for (const [label, source] of excludedSources) {
  void test(`${label} does not create an explicit Markdown anchor`, async (t) => {
    const root = await fixture(t);
    const document = await observe(root, `${source}\n\n<a name="real"></a>\n`);
    assert.deepEqual(anchorsForMarkdownDocument(document, "github"), ["real"]);
  });
}
