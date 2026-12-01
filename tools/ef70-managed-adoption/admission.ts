import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { row, type Row } from "../ef70-managed-campaign/campaign-io.ts";
import { parentHarness, sourceCohort, type AdoptionConfig } from "./configuration.ts";
import { AdoptionEvidence } from "./evidence.ts";
import {
  followupPreflightSteps,
  validateFollowupPreflight,
  observeFollowupPreflight,
  assertCurrentProducerSource,
} from "./followup-preflight.ts";
import { inventory, json, regularImage, rootIdentity, text, type FileImage } from "./files.ts";

export const preflightSteps = followupPreflightSteps;
export function validatePreflight(
  run: Row,
  response: Row,
  selection: { readonly runId: string; readonly harnessRevision: string },
  checks: Row,
): Row {
  return validateFollowupPreflight(run, response, checks, selection);
}
export async function verifyPreflight(evidence: AdoptionEvidence): Promise<Row> {
  const { preflightRunId: runId, harnessRevision } = evidence.config;
  const result = await observeFollowupPreflight(
    evidence,
    { runId, harnessRevision },
    "shared-producer-preflight",
  );
  await assertCurrentProducerSource(evidence);
  return result;
}
function validateOrigin(
  evidence: AdoptionEvidence,
  root: string,
  name: string,
  label: string,
): void {
  const actual = evidence.git(root, label + "-origin", ["remote", "get-url", "origin"]);
  assert(
    [
      "https://github.com/agent-teams-ai/" + name,
      "https://github.com/agent-teams-ai/" + name + ".git",
    ].includes(actual),
  );
}
function sourceTrackedImages(evidence: AdoptionEvidence): FileImage[] {
  const { consumer } = evidence.config;
  const images = inventory(consumer);
  const entries = evidence
    .command(
      "source-index",
      "/usr/bin/git",
      ["--no-replace-objects", "ls-files", "--stage", "-z"],
      consumer,
    )
    .toString("utf8")
    .split("\0")
    .filter(Boolean);
  const index = entries
    .map((entry) => {
      const match = /^(100644|100755|120000) ([0-9a-f]{40}) 0\t(.+)$/u.exec(entry);
      assert(match, "Only ordinary stage0 file/symlink images are supported");
      return { mode: match[1]!, blob: match[2]!, path: match[3]! };
    })
    .toSorted((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  assert.deepEqual(
    images.map((image) => image.path),
    index.map((entry) => entry.path),
    "Source contains an ignored/untracked nondependency image",
  );
  for (let position = 0; position < images.length; position += 1) {
    const image = images[position]!,
      entry = index[position]!;
    assert.equal(image.kind, "file", "Published restoration requires regular source images");
    assert.notEqual(entry.mode, "120000");
    assert.equal(
      image.mode,
      entry.mode === "100755" ? 0o755 : entry.mode === "100644" ? 0o644 : 0o777,
    );
  }
  evidence.record("source-index", index);
  evidence.record("source-full-inventory", images);
  return images;
}
export interface SourceAdmission {
  readonly tree: string;
  readonly identity: ReturnType<typeof rootIdentity>;
  readonly images: readonly FileImage[];
  readonly profile: Row;
  readonly pin: FileImage;
}
export function admitCheckouts(evidence: AdoptionEvidence): SourceAdmission {
  const c = evidence.config;
  for (const [root, revision, name, label] of [
    [c.consumer, c.sourceRevision, "extension-foundation", "consumer"],
    [c.host, c.hostRevision, "extension-foundation", "host"],
    [c.central, c.authorityRevision, ".github", "central"],
    [c.harness, c.harnessRevision, "engineering-foundation", "harness"],
  ] as const) {
    assert.equal(evidence.git(root, label + "-head", ["rev-parse", "HEAD"]), revision);
    assert.equal(
      evidence.git(root, label + "-clean", ["status", "--porcelain=v1", "--untracked-files=all"]),
      "",
    );
    validateOrigin(evidence, root, name, label);
    assert.equal(
      evidence.git(root, label + "-shallow", ["rev-parse", "--is-shallow-repository"]),
      "false",
    );
  }
  assert.notEqual(
    c.hostRevision,
    c.sourceRevision,
    "Snapshot and current caller must stay distinct",
  );
  assert.equal(c.sourceRevision, c.followup.inputs.frame["sourceRevision"]);
  for (const [label, revision] of [
    ["source", c.sourceRevision],
    ["host-checkpoint", text(c.followup.inputs.frame["hostCheckpointRevision"], "Host checkpoint")],
  ]) {
    evidence.git(c.host, label + "-ancestor-current-host", [
      "merge-base",
      "--is-ancestor",
      revision!,
      c.hostRevision,
    ]);
  }
  assert.equal(
    evidence.git(c.host, "host-checkpoint-tree", [
      "rev-parse",
      String(c.followup.inputs.frame["hostCheckpointRevision"]) + "^{tree}",
    ]),
    c.followup.inputs.frame["hostCheckpointTree"],
  );
  evidence.git(c.harness, "harness-source-ancestry", [
    "merge-base",
    "--is-ancestor",
    parentHarness,
    c.harnessRevision,
  ]);
  assert(
    !existsSync(join(c.consumer, "node_modules")),
    "Fresh canonical source installation required",
  );
  assert(
    !existsSync(join(c.consumer, ".agent-teams-local")),
    "Fresh consumer has no preexisting mutation state",
  );
  const profile = json(join(c.consumer, "architecture/foundation/docs-consumer-integration.json"));
  assert.equal(profile["schemaVersion"], 3);
  const repository = row(profile["repository"], "Source repository");
  assert.equal(repository["id"], "1333298097");
  assert.equal(repository["provider"], "github");
  assert.equal(repository["nameWithOwner"], "agent-teams-ai/extension-foundation");
  const cohort = row(profile["cohort"], "Original source cohort");
  assert.equal(cohort["schemaVersion"], 2);
  assert.equal(cohort["cohortId"], sourceCohort);
  assert.equal(json(join(c.consumer, "package.json"))["packageManager"], "pnpm@11.18.0");
  const pin = regularImage(join(c.consumer, ".node-version"));
  assert.equal(readFileSync(join(c.consumer, ".node-version"), "utf8"), "26.12.1\n");
  assert.equal(pin.mode, 0o644, "Canonical source's same-pin read guard");
  const source = {
    profile,
    pin,
    images: sourceTrackedImages(evidence),
    identity: rootIdentity(c.consumer),
    tree: evidence.git(c.consumer, "source-tree", ["rev-parse", "HEAD^{tree}"]),
  };
  assert.equal(source.tree, c.followup.inputs.frame["sourceTree"]);
  assert.equal(source.images.length, c.followup.inputs.frame["sourceTrackedFileCount"]);
  evidence.record("source-admission", { ...source, sourceRevision: c.sourceRevision });
  return source;
}
export function assertSourceIdentity(
  evidence: AdoptionEvidence,
  source: SourceAdmission,
  label: string,
): void {
  assert.deepEqual(rootIdentity(evidence.config.consumer), source.identity);
  assert.equal(
    evidence.git(evidence.config.consumer, label + "-head", ["rev-parse", "HEAD"]),
    evidence.config.sourceRevision,
  );
  assert.equal(
    evidence.git(evidence.config.consumer, label + "-tree", ["rev-parse", "HEAD^{tree}"]),
    source.tree,
  );
  assert.deepEqual(regularImage(join(evidence.config.consumer, ".node-version")), source.pin);
}
export function observeRuntimes(evidence: AdoptionEvidence): void {
  const c: AdoptionConfig = evidence.config,
    runtime: Row[] = [];
  for (const [label, executable, expected] of [
    ["node24", c.node24, "24.22.3"],
    ["node26", c.node26, "26.12.1"],
  ] as const) {
    const observed = row(
      JSON.parse(
        evidence
          .command(
            label + "-physical",
            executable,
            [
              "--input-type=module",
              "--eval",
              "console.log(JSON.stringify({node:process.versions.node,platform:process.platform,architecture:process.arch}))",
            ],
            c.roots.root,
          )
          .toString("utf8"),
      ),
      "Physical runtime",
    );
    assert.deepEqual(observed, { node: expected, platform: "linux", architecture: "x64" });
    runtime.push({
      label,
      executable,
      observed,
      image: regularImage(executable, 256 * 1024 * 1024),
    });
  }
  const affinity = text(
    readFileSync("/proc/self/status", "utf8")
      .split("\n")
      .find((line) => line.startsWith("Cpus_allowed_list:")),
    "Actual own CPU affinity",
  );
  evidence.record("physical-runtime-observations", { runtime, affinity });
}
