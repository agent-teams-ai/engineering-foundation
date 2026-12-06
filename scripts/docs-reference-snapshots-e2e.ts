import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import {
  runDocumentationReferenceSnapshots,
  type DocumentationReferenceManifest,
  type DocumentationReferenceReport,
} from "./docs-reference-snapshots.ts";
import { withoutGitRepositorySelectors } from "../tools/git-environment.ts";

const execute = promisify(execFile);
const args = process.argv.slice(2);
assert.ok(
  args.length === 0 || (args.length === 2 && args[0] === "--lychee"),
  "Usage: node scripts/docs-reference-snapshots-e2e.ts --lychee <absolute-binary> (or DOCS_REFERENCE_LYCHEE).",
);
const lycheePath = args.at(1) ?? process.env.DOCS_REFERENCE_LYCHEE;
assert.ok(
  lycheePath !== undefined && isAbsolute(lycheePath),
  "Provision pinned Lychee 0.24.2 and pass its absolute path through --lychee or DOCS_REFERENCE_LYCHEE.",
);
const directory = await realpath(await mkdtemp(join(tmpdir(), "docs-reference-snapshots-e2e-")));
const sourceRoot = join(directory, "source");
const targetRoot = join(directory, "target");
const oldRoot = join(directory, "target-old");
const repository = "example/target";
const prefix = `https://github.com/${repository}/blob/`;
const cases: {
  name: string;
  outcome: string;
  checked: number;
  unverified: number;
  violations: number;
}[] = [];

async function git(root: string, ...command: string[]): Promise<string> {
  const result = await execute("git", ["-c", "core.autocrlf=false", ...command], {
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

async function commit(root: string, message: string): Promise<string> {
  await git(root, "add", ".");
  await git(root, "commit", "--allow-empty", "-m", message);
  return git(root, "rev-parse", "HEAD");
}

function shellQuote(value: string): string {
  return "'" + value.replaceAll("'", "'\"'\"'") + "'";
}

async function check(
  name: string,
  source: string,
  expected: DocumentationReferenceReport["outcome"],
  change?: (manifest: DocumentationReferenceManifest) => DocumentationReferenceManifest,
  scannerPath = lycheePath,
): Promise<DocumentationReferenceReport> {
  await writeFile(join(sourceRoot, "docs/source.md"), source, "utf8");
  const sourceCommit = await commit(sourceRoot, name);
  const oldCommit = await git(oldRoot, "rev-parse", "HEAD");
  const manifest: DocumentationReferenceManifest = {
    source: {
      repository: "example/source",
      ref: "main",
      commit: sourceCommit,
      root: sourceRoot,
      files: ["docs/source.md"],
    },
    requiredRepositories: [repository, "example/unmapped"],
    targets: [
      {
        repository,
        ref: "main",
        commit: await git(targetRoot, "rev-parse", "HEAD"),
        root: targetRoot,
        roots: ["docs"],
      },
      { repository, ref: oldCommit, commit: oldCommit, root: oldRoot, roots: ["docs"] },
    ],
  };
  const input = change === undefined ? manifest : change(manifest);
  assert.ok(scannerPath !== undefined);
  const report = await runDocumentationReferenceSnapshots({
    manifest: input,
    lycheePath: scannerPath,
  });
  assert.equal(report.outcome, expected, `${name}: ${JSON.stringify(report, null, 2)}`);
  cases.push({
    name,
    outcome: report.outcome,
    checked: report.summary.checked,
    unverified: report.summary.unverified,
    violations: report.summary.violations,
  });
  return report;
}

try {
  for (const [root, name] of [
    [sourceRoot, "example/source"],
    [targetRoot, repository],
  ] as const) {
    await mkdir(join(root, "docs"), { recursive: true });
    await git(root, "init", "--initial-branch=main");
    await git(root, "remote", "add", "origin", `https://github.com/${name}.git`);
  }
  await writeFile(
    join(targetRoot, "docs/contract.md"),
    '<a name="stable-contract"></a>\n\n## Original title\n\n<a id="stable-id"></a>\n\n<a name="old-only"></a>\n',
  );
  await writeFile(
    join(targetRoot, "docs/hidden.md"),
    '```html\n<a name="fenced"></a>\n```\n\n`<a name="inline"></a>`\n\n<!-- <a name="comment"></a> -->\n\n<script>const example = \'<a name="script"></a>\';</script>\n',
  );
  await writeFile(join(targetRoot, "docs/code.ts"), "export const oneLine = true;\n");
  await writeFile(join(targetRoot, "README.md"), "# Root section\n");
  const oldCommit = await commit(targetRoot, "Original contract");
  await git(targetRoot, "worktree", "add", "--detach", oldRoot, oldCommit);
  const original = await check(
    "stable name and id with duplicate source occurrences",
    `[Name](${prefix}main/docs/contract.md#stable-contract)\n[Id](${prefix}main/docs/contract.md#stable-id)\n[Again](${prefix}main/docs/contract.md#stable-contract)\n`,
    "passed",
  );
  assert.equal(original.summary.checked, 3);
  assert.equal(original.summary.uniqueAdmittedUrls, 2);
  assert.equal(original.scanner?.uniqueCheckedUrls, 2);
  await check(
    "root directory scope qualifies root README sections",
    `[Root](${prefix}main/README.md#root-section)\n`,
    "passed",
    (manifest) => ({
      ...manifest,
      targets: manifest.targets.map((target) => ({ ...target, roots: ["."] })),
    }),
  );

  await git(targetRoot, "mv", "docs/contract.md", "docs/guide.md");
  await writeFile(
    join(targetRoot, "docs/guide.md"),
    'Added lines.\n\nMore context.\n\n<a name="stable-contract"></a>\n\n## Renamed title\n\n<a id="stable-id"></a>\n',
  );
  await commit(targetRoot, "Move and rename while retaining stable anchors");
  const stable = `[Stable](${prefix}main/docs/guide.md#stable-contract)\n`;
  await check("heading rename and inserted lines retain stable identity", stable, "passed");
  await check(
    "old path without a forwarding document fails",
    `[Old path](${prefix}main/docs/contract.md#stable-contract)\n`,
    "violations",
  );
  await check(
    "old generated heading is not an alias",
    `[Old heading](${prefix}main/docs/guide.md#original-title)\n`,
    "violations",
  );
  await check(
    "missing section fails",
    `[Missing](${prefix}main/docs/guide.md#missing)\n`,
    "violations",
  );
  await check(
    "exact old SHA and current ref select different snapshots",
    `[Old](${prefix}${oldCommit}/docs/contract.md#old-only)\n${stable}`,
    "passed",
  );
  await check(
    "current ref never falls back to an old section",
    `[Removed](${prefix}main/docs/guide.md#old-only)\n`,
    "violations",
  );
  await writeFile(
    join(targetRoot, "docs/contract.md"),
    '<a name="stable-contract"></a>\n\nMoved to [Guide](guide.md#stable-contract).\n',
  );
  await commit(targetRoot, "Retain forwarding document");
  await check(
    "forwarding path and stable anchor retain old navigation",
    `[Forwarder](${prefix}main/docs/contract.md#stable-contract)\n`,
    "passed",
  );
  for (const fragment of ["fenced", "inline", "comment", "script"]) {
    await check(
      `${fragment} text cannot manufacture an anchor`,
      `[False anchor](${prefix}main/docs/hidden.md#${fragment})\n`,
      "violations",
    );
  }
  const external = await check(
    "external links and line evidence are explicitly outside section coverage",
    `${stable}[External](https://not-contacted.invalid/)\n[Markdown lines](${prefix}${oldCommit}/docs/contract.md#L1-L2)\n[Code lines](${prefix}main/docs/code.ts#L999999)\n`,
    "passed",
  );
  assert.equal(external.summary.checked, 1);
  assert.equal(external.summary.outOfScope, 3);
  const partial = await check(
    "unmapped required repository cannot disappear through offline exclusions",
    `${stable}[Unmapped](https://github.com/example/unmapped/blob/main/docs/guide.md#ready)\n`,
    "incomplete",
  );
  assert.equal(partial.summary.checked, 1);
  assert.equal(partial.summary.unverified, 1);
  await check(
    "unmapped ref cannot use another checkout",
    `${stable}[Wrong ref](${prefix}missing/docs/guide.md#stable-contract)\n`,
    "incomplete",
  );
  await check(
    "case variants cannot disappear from required scope",
    `${stable}[Variant](https://GITHUB.COM/EXAMPLE/target/blob/main/docs/guide.md#stable-contract)\n`,
    "incomplete",
  );
  const localOnly = await check(
    "local-only input cannot qualify section coverage",
    "[Audit](/mnt/audit.txt)\n[Escape](../../outside.md#ready)\n",
    "incomplete",
  );
  assert.equal(localOnly.summary.required, 0);
  assert.equal(localOnly.summary.checked, 0);
  assert.equal(localOnly.summary.outOfScope, 2);
  await check("wrong supplied SHA cannot qualify", stable, "incomplete", (manifest) => ({
    ...manifest,
    targets: manifest.targets.map((target, index) =>
      index === 0 ? { ...target, commit: oldCommit } : target,
    ),
  }));
  await writeFile(join(targetRoot, "untracked.txt"), "Dirty\n");
  await check("dirty supplied snapshot cannot qualify", stable, "incomplete");
  await rm(join(targetRoot, "untracked.txt"));
  await check(
    "overlapping repository/ref mappings cannot qualify",
    stable,
    "incomplete",
    (manifest) => {
      const target = manifest.targets.at(0);
      assert.ok(target !== undefined);
      return { ...manifest, targets: [...manifest.targets, target] };
    },
  );
  for (const path of [
    "docs/../outside.md",
    "docs/%2e%2e/outside.md",
    "docs/%252e%252e/outside.md",
    "docs/%2foutside.md",
  ]) {
    await check(
      `unsupported path ${path} is never mapped`,
      `[Path](${prefix}main/${path}#ready)\n`,
      "incomplete",
    );
  }
  await writeFile(join(directory, "outside.md"), '# Outside\n\n<a name="stable-contract"></a>\n');
  await symlink(join(directory, "outside.md"), join(targetRoot, "docs/escape.md"));
  await commit(targetRoot, "Symlink fixture");
  await check(
    "symlink target is refused before scanning",
    `[Escape](${prefix}main/docs/escape.md#stable-contract)\n`,
    "incomplete",
  );
  await rm(join(targetRoot, "docs/escape.md"));
  await commit(targetRoot, "Remove symlink fixture");
  const mixed = await check(
    "local audit and escape references stay outside required section coverage",
    `${stable}[Audit](/mnt/audit.txt)\n[Escape](../../outside.md#stable-contract)\n`,
    "passed",
  );
  assert.equal(mixed.summary.required, 1);
  assert.equal(mixed.summary.checked, 1);
  assert.equal(mixed.summary.outOfScope, 2);
  assert.ok(
    mixed.references
      .filter((reference) => !reference.required)
      .every((reference) => reference.status === "out-of-scope"),
  );
  await check(
    "missing scanner produces incomplete evidence",
    stable,
    "incomplete",
    undefined,
    join(directory, "missing-lychee"),
  );

  const lateDriftScanner = join(directory, "late-drift-lychee");
  const nativeReport = join(directory, "late-drift-native.json");
  const nativeMarker = join(directory, "late-drift-scanned.txt");
  await writeFile(
    lateDriftScanner,
    [
      "#!/bin/sh",
      "set -eu",
      `if [ "$1" = "--version" ]; then exec ${shellQuote(lycheePath)} "$@"; fi`,
      `${shellQuote(lycheePath)} "$@" > ${shellQuote(nativeReport)}`,
      `printf 'scanned\\n' > ${shellQuote(nativeMarker)}`,
      `printf '\\nChanged after native scan.\\n' >> ${shellQuote(join(targetRoot, "docs/guide.md"))}`,
      `cat ${shellQuote(nativeReport)}`,
      "",
    ].join("\n"),
    { encoding: "utf8", mode: 0o755, flag: "wx" },
  );
  const lateDrift = await check(
    "snapshot drift after successful native scan cannot qualify",
    stable,
    "incomplete",
    undefined,
    lateDriftScanner,
  );
  assert.equal(await readFile(nativeMarker, "utf8"), "scanned\n");
  assert.equal(lateDrift.scanner?.uniqueCheckedUrls, 1);
  assert.equal(lateDrift.summary.required, 1);
  assert.equal(lateDrift.summary.checked, 0);
  assert.equal(lateDrift.summary.unverified, 1);
  assert.ok(
    lateDrift.references
      .filter((reference) => reference.required)
      .every((reference) => reference.status === "unverified"),
  );
  assert.ok(lateDrift.problems.some((problem) => problem.includes("must be clean")));
  await git(targetRoot, "restore", "docs/guide.md");

  const qualified = await check(
    "documented CLI accepts exact manifest and provisioned binary",
    stable,
    "passed",
  );
  const manifestPath = join(directory, "manifest.json");
  await writeFile(manifestPath, JSON.stringify(qualified.scope), "utf8");
  const cli = await execute(
    process.execPath,
    [
      fileURLToPath(new URL("./docs-reference-snapshots.ts", import.meta.url)),
      "--manifest",
      manifestPath,
      "--lychee",
      lycheePath,
    ],
    { timeout: 30_000 },
  );
  const decoded: unknown = JSON.parse(cli.stdout);
  assert.ok(
    decoded !== null &&
      typeof decoded === "object" &&
      "outcome" in decoded &&
      decoded.outcome === "passed",
  );
  const linkedCli = join(directory, "operator.ts");
  await symlink(
    fileURLToPath(new URL("./docs-reference-snapshots.ts", import.meta.url)),
    linkedCli,
  );
  const linked = await execute(
    process.execPath,
    [linkedCli, "--manifest", manifestPath, "--lychee", lycheePath],
    { timeout: 30_000 },
  );
  const linkedReport: unknown = JSON.parse(linked.stdout);
  assert.ok(
    linkedReport !== null &&
      typeof linkedReport === "object" &&
      "outcome" in linkedReport &&
      linkedReport.outcome === "passed",
  );
  process.stdout.write(
    `${JSON.stringify({ outcome: "passed", lycheeVersion: "0.24.2", cases }, null, 2)}\n`,
  );
} finally {
  await rm(directory, { recursive: true, force: true });
}
