import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";

import {
  assertBoundedTargetCopies,
  qualifyLycheeReport,
  runDocumentationReferenceSnapshots,
  type DocumentationReferenceManifest,
} from "../scripts/docs-reference-snapshots.ts";
import { withoutGitRepositorySelectors } from "../tools/git-environment.ts";

const execute = promisify(execFile);
const repository = "example/target";
const section = `https://github.com/${repository}/blob/main/docs/guide.md#ready`;

async function git(root: string, ...args: string[]): Promise<string> {
  const result = await execute("git", ["-c", "core.autocrlf=false", ...args], {
    cwd: root,
    env: {
      ...withoutGitRepositorySelectors(),
      GIT_AUTHOR_NAME: "Fixture",
      GIT_AUTHOR_EMAIL: "fixture@example.invalid",
      GIT_COMMITTER_NAME: "Fixture",
      GIT_COMMITTER_EMAIL: "fixture@example.invalid",
    },
    timeout: 15_000,
  });
  return result.stdout.trim();
}

async function fixture(
  t: TestContext,
  source: string,
  target = "# Ready\n",
): Promise<DocumentationReferenceManifest> {
  const directory = await realpath(await mkdtemp(join(tmpdir(), "test-docs-reference-snapshots-")));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const sourceRoot = join(directory, "source");
  const targetRoot = join(directory, "target");
  for (const [root, name, file, contents] of [
    [sourceRoot, "example/source", "source.md", source],
    [targetRoot, repository, "guide.md", target],
  ]) {
    await mkdir(join(root, "docs"), { recursive: true });
    await git(root, "init", "--initial-branch=main");
    await git(root, "remote", "add", "origin", `https://github.com/${name}.git`);
    await writeFile(join(root, "docs", file), contents, "utf8");
    await git(root, "add", ".");
    await git(root, "commit", "-m", "Fixture");
  }
  return {
    source: {
      repository: "example/source",
      ref: "main",
      commit: await git(sourceRoot, "rev-parse", "HEAD"),
      root: sourceRoot,
      files: ["docs/source.md"],
    },
    requiredRepositories: [repository],
    targets: [
      {
        repository,
        ref: "main",
        commit: await git(targetRoot, "rev-parse", "HEAD"),
        root: targetRoot,
        roots: ["docs"],
      },
    ],
  };
}

async function inspect(manifest: unknown) {
  return runDocumentationReferenceSnapshots({
    manifest,
    lycheePath: join(tmpdir(), "no-lychee-is-required-for-preflight-refusals"),
  });
}

void test("zero section scope and line evidence remain explicitly incomplete without invoking a scanner", async (t) => {
  const manifest = await fixture(
    t,
    `[External](https://example.com/)\n[Line](${section.replace("#ready", "#L1-L2")})\n[Whole document](${section.replace("#ready", "")})\n`,
  );
  const report = await inspect(manifest);
  assert.equal(report.outcome, "incomplete");
  assert.equal(report.summary.required, 0);
  assert.equal(report.summary.checked, 0);
  assert.equal(report.summary.outOfScope, 3);
  assert.equal(report.scanner, undefined);
  assert.deepEqual(report.problems, ["No required Markdown section references were selected."]);
  assert.equal(report.references[1]?.reason, "line-evidence-not-section-validation");
  assert.equal(report.references[2]?.reason, "whole-document-link-not-section-validation");
});

void test("required repository membership survives missing mappings and missing refs", async (t) => {
  const manifest = await fixture(
    t,
    `[Current](${section})\n[Other ref](${section.replace("/main/", "/missing/")})\n`,
  );
  const report = await inspect({ ...manifest, targets: [] });
  assert.equal(report.outcome, "incomplete");
  assert.equal(report.summary.required, 2);
  assert.equal(report.summary.unverified, 2);
  assert.equal(report.summary.checked, 0);
  assert.deepEqual(
    report.references.map((reference) => reference.reason),
    ["unmapped-repository-ref", "unmapped-repository-ref"],
  );
  assert.equal(report.references[0]?.target, section);
});

void test("input refuses ambiguous mapping scope, unknown configuration and traversal", async (t) => {
  const manifest = await fixture(t, `[Section](${section})\n`);
  const target = manifest.targets.at(0);
  assert.ok(target !== undefined);
  for (const [invalid, pattern] of [
    [{ ...manifest, extra: true }, /Expected only/u],
    [{ ...manifest, targets: [target, target] }, /prefixes overlap/u],
    [{ ...manifest, targets: [target, { ...target, ref: "main/nested" }] }, /prefixes overlap/u],
    [
      { ...manifest, source: { ...manifest.source, files: ["../outside.md"] } },
      /without traversal/u,
    ],
    [{ ...manifest, source: { ...manifest.source, commit: "abc123" } }, /full lowercase commit/u],
  ] as const) {
    const report = await inspect(invalid);
    assert.equal(report.outcome, "incomplete");
    assert.match(report.problems[0] ?? "", pattern);
    assert.equal(report.summary.checked, 0);
  }
});

void test("snapshot identity, exact selected source files and declared target roots are required", async (t) => {
  const manifest = await fixture(t, `[Section](${section})\n`);
  const target = manifest.targets.at(0);
  assert.ok(target !== undefined);
  for (const [invalid, pattern] of [
    [
      { ...manifest, source: { ...manifest.source, repository: "example/wrong" } },
      /origin does not identify/u,
    ],
    [{ ...manifest, source: { ...manifest.source, commit: "0".repeat(40) } }, /HEAD differs/u],
    [
      { ...manifest, source: { ...manifest.source, ref: "missing" } },
      /Git snapshot inspection failed/u,
    ],
    [{ ...manifest, source: { ...manifest.source, ref: "HEAD" } }, /literal local branch/u],
    [
      { ...manifest, source: { ...manifest.source, ref: manifest.source.commit.slice(0, 12) } },
      /literal local branch/u,
    ],
    [
      { ...manifest, source: { ...manifest.source, files: ["docs/missing.md"] } },
      /source file was not observed/u,
    ],
    [{ ...manifest, targets: [{ ...target, roots: ["docs/guide.md"] }] }, /root-not-directory/u],
    [{ ...manifest, targets: [{ ...target, root: join(target.root, "missing") }] }, /ENOENT/u],
  ] as const) {
    const report = await inspect(invalid);
    assert.equal(report.outcome, "incomplete");
    assert.match(report.problems[0] ?? "", pattern);
  }
});

void test("dirty snapshots and clean-looking index-hidden byte drift cannot qualify", async (t) => {
  const manifest = await fixture(t, `[Section](${section})\n`);
  const target = manifest.targets.at(0);
  assert.ok(target !== undefined);
  await writeFile(join(manifest.source.root, "untracked.txt"), "Untracked\n");
  const dirty = await inspect(manifest);
  assert.equal(dirty.outcome, "incomplete");
  assert.match(dirty.problems[0] ?? "", /must be clean/u);
  await rm(join(manifest.source.root, "untracked.txt"));
  await git(target.root, "update-index", "--assume-unchanged", "docs/guide.md");
  await writeFile(join(target.root, "docs/guide.md"), "# Ready\n\nDifferent committed meaning.\n");
  assert.equal(await git(target.root, "status", "--porcelain"), "");
  const hidden = await inspect(manifest);
  assert.equal(hidden.outcome, "incomplete");
  assert.match(hidden.problems[0] ?? "", /Observed bytes differ from the Git blob/u);
  assert.equal(hidden.summary.checked, 0);
  await writeFile(join(target.root, "docs/guide.md"), "# Section removed\n");
  const removedAnchor = await inspect(manifest);
  assert.equal(removedAnchor.outcome, "incomplete");
  assert.match(removedAnchor.problems[0] ?? "", /Observed bytes differ from the Git blob/u);
  assert.equal(removedAnchor.summary.violations, 0);
  assert.equal(removedAnchor.references[0]?.status, "unverified");
  await git(target.root, "update-index", "--no-assume-unchanged", "docs/guide.md");
  await git(target.root, "restore", "docs/guide.md");
  await git(target.root, "update-index", "--skip-worktree", "docs/guide.md");
  await rm(join(target.root, "docs/guide.md"));
  assert.equal(await git(target.root, "status", "--porcelain"), "");
  const missingCheckout = await inspect(manifest);
  assert.equal(missingCheckout.outcome, "incomplete");
  assert.equal(missingCheckout.references[0]?.reason, "committed-target-not-observed");
});

void test("public observation rejects missing sections and code, comment and script lookalikes", async (t) => {
  const fragments = ["missing", "fenced", "inline", "comment", "script"];
  const manifest = await fixture(
    t,
    fragments
      .map((fragment) => `[${fragment}](${section.replace("#ready", `#${fragment}`)})\n`)
      .join(""),
    '# Ready\n\n```html\n<a name="fenced"></a>\n```\n\n`<a name="inline"></a>`\n\n<!-- <a name="comment"></a> -->\n\n<script>const text = \'<a name="script"></a>\';</script>\n',
  );
  const report = await inspect(manifest);
  assert.equal(report.outcome, "violations");
  assert.equal(report.summary.violations, fragments.length);
  assert.equal(report.summary.uniqueAdmittedUrls, 0);
  assert.ok(report.references.every((reference) => reference.reason === "section-anchor-missing"));
  assert.equal(report.scanner, undefined);
});

void test("local references stay outside cross-repository scope and cannot qualify by themselves", async (t) => {
  const manifest = await fixture(t, "[Audit](/mnt/audit.txt)\n[Escape](../../outside.md#ready)\n");
  const report = await inspect(manifest);
  assert.equal(report.outcome, "incomplete");
  assert.equal(report.summary.required, 0);
  assert.equal(report.summary.checked, 0);
  assert.equal(report.summary.violations, 0);
  assert.equal(report.summary.outOfScope, 2);
  assert.ok(
    report.references.every(
      (reference) => !reference.required && reference.status === "out-of-scope",
    ),
  );
  assert.deepEqual(report.problems, ["No required Markdown section references were selected."]);
  assert.equal(report.scanner, undefined);
});

void test("correct observed sections still require the explicitly pinned native scanner", async (t) => {
  const manifest = await fixture(t, `[First](${section})\n[Second](${section})\n`);
  const report = await runDocumentationReferenceSnapshots({
    manifest,
    lycheePath: process.execPath,
  });
  assert.equal(report.outcome, "incomplete");
  assert.equal(report.summary.required, 2);
  assert.equal(report.summary.uniqueAdmittedUrls, 1);
  assert.equal(report.summary.checked, 0);
  assert.match(report.problems[0] ?? "", /Lychee 0\.24\.2/u);
  assert.equal(report.scanner, undefined);
});

void test("root README source and dot directory scope use the same public observation boundary", async (t) => {
  const manifest = await fixture(t, `[Section](${section})\n`);
  await git(manifest.source.root, "mv", "docs/source.md", "README.md");
  await git(manifest.source.root, "commit", "-m", "Root source");
  const rootScope = {
    ...manifest,
    source: {
      ...manifest.source,
      files: ["README.md"],
      commit: await git(manifest.source.root, "rev-parse", "HEAD"),
    },
    targets: manifest.targets.map((target) => ({ ...target, roots: ["."] })),
  };
  const report = await runDocumentationReferenceSnapshots({
    manifest: rootScope,
    lycheePath: process.execPath,
  });
  assert.equal(report.outcome, "incomplete");
  assert.equal(report.summary.uniqueAdmittedUrls, 1);
  assert.match(report.problems[0] ?? "", /Lychee 0\.24\.2/u);
});

void test("unsupported spellings of required GitHub identities stay inside incomplete coverage", async (t) => {
  const variants = [
    section.replace("github.com", "GITHUB.COM"),
    section.replace("example/target", "EXAMPLE/TARGET"),
    section.replace("example/target", "%65xample/target"),
    section.replace("https:", ""),
  ];
  const manifest = await fixture(t, variants.map((url) => `[Variant](${url})\n`).join(""));
  const report = await inspect(manifest);
  assert.equal(report.outcome, "incomplete");
  assert.equal(report.summary.required, variants.length);
  assert.equal(report.summary.unverified, variants.length);
  assert.equal(report.summary.outOfScope, 0);
});

void test("missing, excluded, mismatched and incomplete scanner evidence never qualifies", () => {
  const source = join(tmpdir(), "selected.md");
  const target = pathToFileURL(join(tmpdir(), "private-target.md")).href + "#ready";
  const mappings = new Map([[section, target]]);
  const entry = {
    url: target,
    status: { code: 200 },
    remap: { original: { url: section }, new: { url: target } },
  };
  const shape = {
    detailed_stats: true,
    total: 1,
    unique: 1,
    remaps: 1,
    successful: 1,
    errors: 0,
    unknown: 0,
    unsupported: 0,
    timeouts: 0,
    redirects: 0,
    excludes: 0,
    cached: 0,
    timeout_map: {},
    redirect_map: {},
    excluded_map: {},
    error_map: {},
    success_map: { [source]: [entry] },
  };
  const invalidReports: readonly unknown[] = [
    undefined,
    "malformed report",
    {},
    { ...shape, detailed_stats: false },
    { ...shape, total: 0, unique: 0, successful: 0, success_map: {} },
    { ...shape, remaps: 0, excludes: 1, successful: 0, success_map: {} },
    { ...shape, success_map: {} },
    { ...shape, successful: 0, success_map: {} },
    { ...shape, excluded_map: { [source]: [entry] } },
    { ...shape, success_map: { [source + ".other"]: [entry] } },
    { ...shape, success_map: { [source]: [{ ...entry, url: target + "-other" }] } },
    {
      ...shape,
      success_map: {
        [source]: [
          {
            ...entry,
            remap: { ...entry.remap, original: { url: section.replace("/main/", "/other/") } },
          },
        ],
      },
    },
    { ...shape, success_map: { [source]: [{ ...entry, status: { code: 404 } }] } },
    { ...shape, successful: 2, success_map: { [source]: [entry, entry] } },
  ];
  for (const invalid of invalidReports) {
    assert.throws(() => qualifyLycheeReport(invalid, mappings, source, 0));
  }
  assert.throws(
    () => qualifyLycheeReport(shape, mappings, source, 2),
    /exit and per-link evidence disagree/u,
  );
  assert.throws(() => qualifyLycheeReport(shape, new Map(), source, 0), /No admitted URLs/u);
});

void test("private copy budgets deduplicate document identity and count UTF8 bytes", () => {
  const source = "é".repeat(2 * 1024 * 1024);
  const document = { source };
  assert.doesNotThrow(() => {
    assertBoundedTargetCopies(Array.from({ length: 10_000 }, () => document));
  });
  assert.throws(() => {
    assertBoundedTargetCopies(Array.from({ length: 17 }, () => ({ source })));
  }, /64 MiB/u);
});
