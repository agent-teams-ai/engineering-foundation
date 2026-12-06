import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { realpath } from "node:fs/promises";
import { isAbsolute } from "node:path";

import {
  FilesystemMarkdownRepository,
  type MarkdownDocumentObservation,
} from "../packages/document-authoring/dist/observation.js";
import { withoutGitRepositorySelectors } from "../tools/git-environment.ts";

export interface GitSnapshot {
  readonly repository: string;
  readonly ref: string;
  readonly commit: string;
  readonly root: string;
}

export interface DocumentationReferenceManifest {
  readonly source: GitSnapshot & { readonly files: readonly string[] };
  readonly requiredRepositories: readonly string[];
  readonly targets: readonly (GitSnapshot & { readonly roots: readonly string[] })[];
}

export interface ObservedSnapshot {
  readonly snapshot: GitSnapshot;
  readonly documents: readonly MarkdownDocumentObservation[];
}

const FULL_SHA = /^[0-9a-f]{40}$/u;
const REPOSITORY = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u;
const REPOSITORY_PATH = /^(?:[A-Za-z0-9_-][A-Za-z0-9_.-]*\/)*[A-Za-z0-9_.-]+$/u;

export function record(value: unknown): Record<string, unknown> {
  assert.ok(
    value !== null && typeof value === "object" && !Array.isArray(value),
    "Expected an object.",
  );
  return Object.fromEntries(Object.entries(value));
}

function closedRecord(value: unknown, keys: readonly string[]): Record<string, unknown> {
  const result = record(value);
  assert.deepEqual(
    Object.keys(result).toSorted(),
    keys.toSorted(),
    `Expected only: ${keys.join(", ")}.`,
  );
  return result;
}

function strings(value: unknown, label: string): string[] {
  assert.ok(
    Array.isArray(value) && value.length > 0 && value.length <= 100,
    `${label} requires 1–100 entries.`,
  );
  const result = value.map((entry: unknown) => {
    assert.ok(
      typeof entry === "string" && entry.length > 0 && entry.length <= 4096,
      `Invalid ${label} entry.`,
    );
    return entry;
  });
  assert.equal(new Set(result).size, result.length, `Duplicate ${label} entry.`);
  return result;
}

export function repositoryPath(value: string): boolean {
  return (
    REPOSITORY_PATH.test(value) && value.split("/").every((part) => part !== "." && part !== "..")
  );
}

function snapshot(value: unknown, selection: "files" | "roots") {
  const input = closedRecord(value, ["repository", "ref", "commit", "root", selection]);
  const { repository, ref, commit, root } = input;
  assert.ok(
    typeof repository === "string" && REPOSITORY.test(repository),
    "Expected owner/repository.",
  );
  assert.ok(
    typeof ref === "string" && repositoryPath(ref) && !ref.startsWith("-"),
    "Expected a literal branch, tag or full SHA ref.",
  );
  assert.ok(
    typeof commit === "string" && FULL_SHA.test(commit),
    "Expected a full lowercase commit SHA.",
  );
  assert.ok(typeof root === "string" && isAbsolute(root), "Snapshot root must be absolute.");
  const paths = strings(input[selection], selection);
  assert.ok(
    paths.every((path) => (selection === "roots" && path === ".") || repositoryPath(path)),
    "Snapshot paths must be plain relative paths without traversal or encoding.",
  );
  if (selection === "files") {
    assert.ok(
      paths.every((path) => path.endsWith(".md")),
      "Source files must be Markdown.",
    );
  }
  return { repository, ref, commit, root, paths };
}

export function parseManifest(value: unknown): DocumentationReferenceManifest {
  const input = closedRecord(value, ["source", "requiredRepositories", "targets"]);
  const { paths: files, ...source } = snapshot(input.source, "files");
  const requiredRepositories = strings(input.requiredRepositories, "requiredRepositories");
  assert.ok(
    requiredRepositories.every((name) => REPOSITORY.test(name)),
    "Invalid required repository.",
  );
  assert.equal(
    new Set(requiredRepositories.map((name) => name.toLowerCase())).size,
    requiredRepositories.length,
    "Required repository identities must be distinct.",
  );
  assert.ok(
    Array.isArray(input.targets) && input.targets.length <= 20,
    "Expected at most 20 target snapshots.",
  );
  const targets = input.targets.map((candidate: unknown) => {
    const { paths: roots, ...target } = snapshot(candidate, "roots");
    assert.ok(
      requiredRepositories.includes(target.repository),
      "Every target repository must belong to requiredRepositories.",
    );
    return { ...target, roots };
  });
  const prefixes = targets.map(
    (target) => `https://github.com/${target.repository}/blob/${target.ref}/`,
  );
  assert.ok(
    !prefixes.some((prefix, index) =>
      prefixes.some((other, otherIndex) => index !== otherIndex && prefix.startsWith(other)),
    ),
    "Target repository/ref prefixes overlap.",
  );
  return { source: { ...source, files }, requiredRepositories, targets };
}

export function execute(
  command: string,
  args: readonly string[],
  cwd: string,
  env: NodeJS.ProcessEnv,
) {
  return new Promise<{ code: number; stdout: string; stderr: string }>((resolve, reject) => {
    execFile(
      command,
      [...args],
      {
        cwd,
        env,
        encoding: "utf8",
        timeout: 30_000,
        maxBuffer: 8 * 1024 * 1024,
        windowsHide: true,
      },
      (error, stdout, stderr) => {
        const code = error?.code;
        if (
          error !== null &&
          (typeof code !== "number" || error.killed === true || typeof error.signal === "string")
        ) {
          reject(error);
        } else {
          resolve({ code: typeof code === "number" ? code : 0, stdout, stderr });
        }
      },
    );
  });
}

export async function git(root: string, args: readonly string[]): Promise<string> {
  const result = await execute(
    "git",
    [
      "--no-pager",
      "--no-replace-objects",
      "-c",
      "core.fsmonitor=false",
      "-c",
      "core.untrackedCache=false",
      ...args,
    ],
    root,
    {
      ...withoutGitRepositorySelectors(),
      GIT_OPTIONAL_LOCKS: "0",
      GIT_TERMINAL_PROMPT: "0",
    },
  );
  assert.equal(
    result.code,
    0,
    `Git snapshot inspection failed: ${args[0]}. ${result.stderr.trim()}`,
  );
  assert.equal(result.stderr, "", `Ambiguous Git snapshot inspection: ${result.stderr.trim()}`);
  return result.stdout;
}

export async function verifySnapshot(input: GitSnapshot): Promise<void> {
  assert.equal(await realpath(input.root), input.root, "Snapshot root must be its canonical path.");
  assert.equal(
    await realpath((await git(input.root, ["rev-parse", "--show-toplevel"])).trim()),
    input.root,
    "Snapshot root must be the Git repository root.",
  );
  const origin = (await git(input.root, ["config", "--get", "remote.origin.url"])).trim();
  const expectedOrigins = [
    `https://github.com/${input.repository}`,
    `git@github.com:${input.repository}`,
    `ssh://git@github.com/${input.repository}`,
  ];
  assert.ok(
    expectedOrigins.some((expected) => origin === expected || origin === `${expected}.git`),
    `Snapshot origin does not identify ${input.repository}.`,
  );
  assert.equal(
    (await git(input.root, ["rev-parse", "--verify", "HEAD"])).trim(),
    input.commit,
    "Snapshot HEAD differs from the declared commit.",
  );
  if (!FULL_SHA.test(input.ref)) {
    const symbolic = (
      await git(input.root, [
        "rev-parse",
        "--symbolic-full-name",
        "--verify",
        "--end-of-options",
        input.ref,
      ])
    ).trim();
    assert.ok(
      symbolic === `refs/heads/${input.ref}` || symbolic === `refs/tags/${input.ref}`,
      "Snapshot ref must be a literal local branch, tag or full SHA.",
    );
  }
  assert.equal(
    (
      await git(input.root, ["rev-parse", "--verify", "--end-of-options", `${input.ref}^{commit}`])
    ).trim(),
    input.commit,
    "Snapshot ref differs from the declared commit.",
  );
  assert.equal(
    await git(input.root, ["status", "--porcelain=v1", "--untracked-files=all"]),
    "",
    "Snapshot must be clean, including untracked files.",
  );
}

export async function verifyDocuments(observations: readonly ObservedSnapshot[]): Promise<void> {
  const repository = new FilesystemMarkdownRepository();
  for (const { snapshot: input, documents } of observations) {
    await verifySnapshot(input);
    for (const document of documents) {
      assert.equal(
        await git(input.root, ["show", `${input.commit}:${document.repositoryPath}`]),
        document.source,
        `Observed bytes differ from the Git blob: ${document.repositoryPath}.`,
      );
      const current = await repository.resolveReference({
        consumerRoot: input.root,
        source: document,
        rawTarget: "",
      });
      assert.ok(
        current.kind === "file" && current.markdownDocument?.source === document.source,
        `Snapshot document changed: ${document.repositoryPath}.`,
      );
    }
  }
}

export async function observe(
  input: GitSnapshot,
  roots: readonly string[],
): Promise<MarkdownDocumentObservation[]> {
  const result = await new FilesystemMarkdownRepository().observe({
    consumerRoot: input.root,
    roots,
  });
  assert.equal(
    result.issues.length,
    0,
    `Snapshot Markdown observation failed: ${JSON.stringify(result.issues)}.`,
  );
  return [...result.documents];
}
