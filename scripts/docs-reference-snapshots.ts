import assert from "node:assert/strict";
import { mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import {
  anchorsForMarkdownDocument,
  FilesystemMarkdownRepository,
  type MarkdownDocumentObservation,
  type ResolveMarkdownReferenceRequest,
} from "../packages/document-authoring/dist/observation.js";
import {
  execute,
  git,
  observe,
  parseManifest,
  record,
  repositoryPath,
  verifyDocuments,
  verifySnapshot,
  type DocumentationReferenceManifest,
  type ObservedSnapshot,
} from "./docs-reference-snapshots-input.ts";
export type { DocumentationReferenceManifest } from "./docs-reference-snapshots-input.ts";

export interface DocumentationReferenceResult {
  readonly source: string;
  readonly line: number;
  readonly column: number;
  readonly target: string;
  readonly required: boolean;
  status: "checked" | "violation" | "unverified" | "out-of-scope";
  reason: string;
}

export interface DocumentationReferenceReport {
  readonly outcome: "passed" | "violations" | "incomplete";
  readonly scope?: DocumentationReferenceManifest;
  readonly references: readonly DocumentationReferenceResult[];
  readonly problems: readonly string[];
  readonly summary: {
    readonly required: number;
    readonly checked: number;
    readonly violations: number;
    readonly unverified: number;
    readonly outOfScope: number;
    readonly uniqueAdmittedUrls: number;
  };
  readonly scanner?: { readonly version: "0.24.2"; readonly uniqueCheckedUrls: number };
}

interface AdmittedReference {
  readonly url: string;
  readonly document: MarkdownDocumentObservation;
}

function requiredRepositoryUrl(
  rawTarget: string,
  repositories: readonly string[],
): URL | undefined {
  const parsed = URL.parse(rawTarget.startsWith("//") ? `https:${rawTarget}` : rawTarget);
  const identity =
    parsed?.hostname.toLowerCase() === "github.com"
      ? parsed.pathname
          .split("/")
          .slice(1, 3)
          .map((part) => decodeURIComponent(part))
          .join("/")
          .toLowerCase()
      : undefined;
  const required = repositories.some(
    (name) =>
      name.toLowerCase() === identity && parsed?.pathname.split("/")[3]?.toLowerCase() === "blob",
  );
  return required && parsed !== null ? parsed : undefined;
}

async function checkObservedSection(
  repository: FilesystemMarkdownRepository,
  request: ResolveMarkdownReferenceRequest,
  result: DocumentationReferenceResult,
): Promise<boolean> {
  const resolution = await repository.resolveReference(request);
  if (resolution.kind !== "file" || resolution.markdownDocument?.source !== request.source.source) {
    result.reason = "target-observation-changed";
    return false;
  }
  if (
    !anchorsForMarkdownDocument(resolution.markdownDocument, "github").includes(resolution.fragment)
  ) {
    result.status = "violation";
    result.reason = "section-anchor-missing";
    return false;
  }
  return true;
}

async function collect(
  manifest: DocumentationReferenceManifest,
  references: DocumentationReferenceResult[],
  observations: ObservedSnapshot[],
): Promise<AdmittedReference[]> {
  const repository = new FilesystemMarkdownRepository();
  const sourceDocuments = await observe(manifest.source, [
    ...new Set(manifest.source.files.map((path) => dirname(path))),
  ]);
  const sources = manifest.source.files.map((path) => {
    const document = sourceDocuments.find((entry) => entry.repositoryPath === path);
    assert.ok(document !== undefined, `Declared source file was not observed: ${path}.`);
    return document;
  });
  observations.push({ snapshot: manifest.source, documents: sources });
  const targets = await Promise.all(
    manifest.targets.map(async (target) => ({
      target,
      documents: await observe(target, target.roots),
      selected: new Map<string, MarkdownDocumentObservation>(),
      prefix: `https://github.com/${target.repository}/blob/${target.ref}/`,
    })),
  );
  const admitted = new Map<string, AdmittedReference>();
  for (const source of sources) {
    for (const reference of source.references) {
      assert.ok(
        references.length < 10_000,
        "Selected source scope exceeds 10,000 reference occurrences.",
      );
      const result: DocumentationReferenceResult = {
        source: source.repositoryPath,
        line: reference.location.line,
        column: reference.location.column,
        target: reference.rawTarget,
        required: false,
        status: "out-of-scope",
        reason: "external-or-local-reference",
      };
      const url = requiredRepositoryUrl(reference.rawTarget, manifest.requiredRepositories);
      if (url === undefined) {
        references.push(result);
        continue;
      }
      const required: DocumentationReferenceResult = {
        ...result,
        required: true,
        status: "unverified",
        reason: "unmapped-repository-ref",
      };
      references.push(required);
      const fragment = decodeURIComponent(url.hash.slice(1));
      if (url.hash === "" || /^L[1-9][0-9]*(?:-L[1-9][0-9]*)?$/u.test(fragment)) {
        references[references.length - 1] = {
          ...required,
          required: false,
          status: "out-of-scope",
          reason:
            url.hash === ""
              ? "whole-document-link-not-section-validation"
              : "line-evidence-not-section-validation",
        };
        continue;
      }
      if (url.href !== reference.rawTarget || url.search !== "" || url.hash.length <= 1) {
        required.reason = "unsupported-section-url";
        continue;
      }
      const mapped = targets.find((target) => reference.rawTarget.startsWith(target.prefix));
      if (mapped === undefined) {
        continue;
      }
      const path = url.pathname.slice(new URL(mapped.prefix).pathname.length);
      if (!repositoryPath(path) || !path.endsWith(".md")) {
        required.reason = "unsupported-section-path";
        continue;
      }
      if (!mapped.target.roots.some((root) => root === "." || path.startsWith(`${root}/`))) {
        required.reason = "outside-declared-target-roots";
        continue;
      }
      const target = mapped.documents.find((document) => document.repositoryPath === path);
      if (target === undefined) {
        const committed = await git(mapped.target.root, [
          "ls-tree",
          "--name-only",
          mapped.target.commit,
          "--",
          path,
        ]);
        required.status = committed.length === 0 ? "violation" : "unverified";
        required.reason =
          committed.length === 0 ? "target-missing" : "committed-target-not-observed";
        continue;
      }
      mapped.selected.set(path, target);
      if (
        !(await checkObservedSection(
          repository,
          {
            consumerRoot: mapped.target.root,
            source: target,
            rawTarget: url.hash,
          },
          required,
        ))
      ) {
        continue;
      }
      admitted.set(reference.rawTarget, { url: reference.rawTarget, document: target });
      required.reason = "awaiting-scanner";
    }
  }
  for (const mapped of targets) {
    observations.push({ snapshot: mapped.target, documents: [...mapped.selected.values()] });
  }
  return [...admitted.values()];
}

function mapEntries(value: unknown, source: string): Record<string, unknown>[] {
  return Object.entries(record(value)).flatMap(([path, entries]: [string, unknown]) => {
    assert.equal(path, source, "Scanner reported a source outside its selected input.");
    assert.ok(Array.isArray(entries), "Scanner map entries must be arrays.");
    return entries.map((entry: unknown) => record(entry));
  });
}

// Local host boundary, exported only so deterministic negative controls need no native binary.
export function qualifyLycheeReport(
  decoded: unknown,
  mappings: ReadonlyMap<string, string>,
  source: string,
  exitCode: number,
): Map<string, "checked" | "violation"> {
  assert.ok(mappings.size > 0, "No admitted URLs can qualify.");
  const report = record(decoded);
  assert.equal(report.detailed_stats, true, "Scanner must retain per-link evidence.");
  for (const key of ["total", "unique", "remaps"]) {
    assert.equal(report[key], mappings.size, `Scanner ${key} coverage differs from admitted URLs.`);
  }
  for (const key of ["unknown", "unsupported", "timeouts", "redirects", "excludes", "cached"]) {
    assert.equal(report[key], 0, `Scanner ${key} cannot qualify a required link.`);
  }
  for (const key of ["timeout_map", "redirect_map", "excluded_map"]) {
    assert.equal(Object.keys(record(report[key])).length, 0, `Scanner ${key} must be empty.`);
  }
  const statuses = new Map<string, "checked" | "violation">();
  for (const [key, status] of [
    ["success_map", "checked"],
    ["error_map", "violation"],
  ] as const) {
    const entries = mapEntries(report[key], source);
    assert.equal(
      report[status === "checked" ? "successful" : "errors"],
      entries.length,
      "Scanner counters differ from per-link evidence.",
    );
    for (const entry of entries) {
      const remap = record(entry.remap);
      const original = record(remap.original).url;
      assert.ok(
        typeof original === "string" && mappings.has(original) && !statuses.has(original),
        "Scanner returned an unknown or repeated URL.",
      );
      assert.equal(
        record(remap.new).url,
        mappings.get(original),
        "Scanner remap differs from the admitted private file.",
      );
      assert.equal(entry.url, mappings.get(original), "Scanner checked a different target.");
      if (status === "checked") {
        assert.equal(record(entry.status).code, 200, "Scanner success needs a successful status.");
      }
      statuses.set(original, status);
    }
  }
  assert.equal(statuses.size, mappings.size, "Scanner omitted a required URL.");
  assert.equal(
    exitCode,
    [...statuses.values()].includes("violation") ? 2 : 0,
    "Scanner exit and per-link evidence disagree.",
  );
  return statuses;
}

export function assertBoundedTargetCopies(
  documents: readonly Pick<MarkdownDocumentObservation, "source">[],
): void {
  let bytes = 0;
  for (const document of new Set(documents)) {
    bytes += Buffer.byteLength(document.source, "utf8");
    assert.ok(bytes <= 64 * 1024 * 1024, "Selected target documents exceed 64 MiB.");
  }
}

async function scan(
  lycheePath: string,
  admitted: readonly AdmittedReference[],
): Promise<Map<string, "checked" | "violation">> {
  assert.ok(isAbsolute(lycheePath), "Lychee path must be absolute.");
  assertBoundedTargetCopies(admitted.map((entry) => entry.document));
  const directory = await mkdtemp(join(tmpdir(), "docs-reference-snapshots-"));
  const environment: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    SystemRoot: process.env.SystemRoot,
  };
  try {
    const version = await execute(lycheePath, ["--version"], directory, environment);
    assert.ok(
      version.code === 0 && version.stdout.trim() === "lychee 0.24.2",
      "Expected the explicitly provisioned Lychee 0.24.2 binary.",
    );
    const mappings = new Map<string, string>();
    const copies = new Map<MarkdownDocumentObservation, string>();
    for (const [index, entry] of admitted.entries()) {
      let target = copies.get(entry.document);
      if (target === undefined) {
        target = join(directory, `target-${index}.md`);
        await writeFile(target, entry.document.source, { encoding: "utf8", flag: "wx" });
        copies.set(entry.document, target);
      }
      const fileUrl = pathToFileURL(target);
      fileUrl.hash = new URL(entry.url).hash;
      mappings.set(entry.url, fileUrl.href);
    }
    const source = join(directory, "selected.md");
    await writeFile(source, [...mappings.keys()].map((url) => `[Selected](<${url}>)\n`).join(""), {
      encoding: "utf8",
      flag: "wx",
    });
    const remaps = [...mappings].map(
      ([url, fileUrl]) =>
        `^${url.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&")}$ ${fileUrl.replaceAll("$", () => "$$")}`,
    );
    const config = join(directory, "lychee.toml");
    await writeFile(
      config,
      `offline = true\ninclude_fragments = "anchor-only"\nskip_missing = false\ncache = false\nno_progress = true\nformat = "json"\nremap = ${JSON.stringify(remaps)}\n`,
      { encoding: "utf8", flag: "wx" },
    );
    const processResult = await execute(
      lycheePath,
      ["--config", config, "-v", source],
      directory,
      environment,
    );
    assert.ok(
      processResult.code === 0 || processResult.code === 2,
      `Scanner failed with exit ${processResult.code}: ${processResult.stderr.slice(0, 1000)}.`,
    );
    const decoded: unknown = JSON.parse(processResult.stdout);
    return qualifyLycheeReport(decoded, mappings, source, processResult.code);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

export async function runDocumentationReferenceSnapshots(input: {
  readonly manifest: unknown;
  readonly lycheePath: string;
}): Promise<DocumentationReferenceReport> {
  const references: DocumentationReferenceResult[] = [];
  const problems: string[] = [];
  const observations: ObservedSnapshot[] = [];
  let scope: DocumentationReferenceManifest | undefined;
  let scanner: DocumentationReferenceReport["scanner"];
  let admitted: AdmittedReference[] = [];
  try {
    scope = parseManifest(input.manifest);
    for (const target of [scope.source, ...scope.targets]) {
      await verifySnapshot(target);
    }
    admitted = await collect(scope, references, observations);
    await verifyDocuments(observations);
    if (admitted.length > 0) {
      const results = await scan(input.lycheePath, admitted);
      for (const reference of references) {
        if (reference.reason === "awaiting-scanner") {
          const status = results.get(reference.target);
          assert.ok(status !== undefined, "Scanner omitted an admitted reference.");
          reference.status = status;
          reference.reason =
            status === "checked"
              ? "section-checked-at-declared-commit"
              : "scanner-rejected-section";
        }
      }
      scanner = { version: "0.24.2", uniqueCheckedUrls: results.size };
    }
    await verifyDocuments(observations);
  } catch (error) {
    problems.push(error instanceof Error ? error.message : String(error));
    for (const reference of references) {
      if (
        reference.required &&
        (reference.status === "checked" || reference.status === "violation")
      ) {
        reference.status = "unverified";
        reference.reason = `incomplete-run:${reference.reason}`;
      }
    }
  }
  const summary = {
    required: references.filter((reference) => reference.required).length,
    checked: references.filter((reference) => reference.status === "checked").length,
    violations: references.filter((reference) => reference.status === "violation").length,
    unverified: references.filter((reference) => reference.status === "unverified").length,
    outOfScope: references.filter((reference) => reference.status === "out-of-scope").length,
    uniqueAdmittedUrls: admitted.length,
  };
  if (summary.required === 0) {
    problems.push("No required Markdown section references were selected.");
  }
  const outcome =
    problems.length > 0 || summary.unverified > 0
      ? "incomplete"
      : summary.violations > 0
        ? "violations"
        : "passed";
  return {
    outcome,
    ...(scope === undefined ? {} : { scope }),
    references,
    problems,
    summary,
    ...(scanner === undefined ? {} : { scanner }),
  };
}

const entryPath = process.argv.at(1);
if (
  entryPath !== undefined &&
  (await realpath(entryPath).catch(() => null)) === fileURLToPath(import.meta.url)
) {
  try {
    const args = process.argv.slice(2);
    assert.ok(
      args.length === 4 && args[0] === "--manifest" && args[2] === "--lychee",
      "Usage: node scripts/docs-reference-snapshots.ts --manifest <json> --lychee <absolute-binary>",
    );
    const bytes = await readFile(args[1] ?? "");
    assert.ok(bytes.byteLength <= 64 * 1024, "Manifest exceeds 64 KiB.");
    const manifest: unknown = JSON.parse(bytes.toString("utf8"));
    const report = await runDocumentationReferenceSnapshots({
      manifest,
      lycheePath: args[3] ?? "",
    });
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
    process.exitCode = report.outcome === "passed" ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
