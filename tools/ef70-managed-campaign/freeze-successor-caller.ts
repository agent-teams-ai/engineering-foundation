import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstatSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { successorContained, successorProducerBase } from "./controller-successor-inputs.ts";
import {
  readPreparedSuccessorInputs,
  requireQualifiedSuccessorTarget,
  type PreparedSuccessorInputs,
} from "./successor-selection.ts";

export function renderSuccessorCaller(
  harnessRevision: string,
  preflightRunId: string,
  inputs: PreparedSuccessorInputs = readPreparedSuccessorInputs(),
): string {
  const target = requireQualifiedSuccessorTarget(inputs);
  assert.match(harnessRevision, /^[0-9a-f]{40}$/u);
  assert.notEqual(harnessRevision, "0".repeat(40));
  assert.match(preflightRunId, /^[1-9][0-9]*$/u);
  return `name: EF70 published controller H1 E2E
on:
  push:
    branches: [docs/coordinated-module-foundation-20261126]
    paths: [.github/workflows/ef70-published-campaign-qualification.yml]
permissions:
  contents: read
jobs:
  real-managed-campaign:
    uses: agent-teams-ai/engineering-foundation/.github/workflows/ef70-managed-campaign.yml@${harnessRevision}
    with:
      harness_revision: ${harnessRevision}
      preflight_run_id: "${preflightRunId}"
      authority_revision: "${target.authorityRevision}"
`;
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , harnessRevision, preflightRunId, output] = process.argv;
  assert(
    process.argv.length === 5 && harnessRevision && preflightRunId && output,
    "Usage: node freeze-successor-caller.ts IMMUTABLE_HARNESS_SHA ACTUAL_PREFLIGHT_RUN_ID NEW_EXTERNAL_FILE",
  );
  // The qualification guard runs before any output or local Git mutation.
  const source = renderSuccessorCaller(harnessRevision, preflightRunId);
  const producerRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const git = (...args: string[]): string =>
    execFileSync("git", ["-C", producerRoot, ...args], { encoding: "utf8" }).trim();
  assert.equal(git("rev-parse", "HEAD"), harnessRevision);
  assert.equal(git("status", "--porcelain=v1"), "", "Freeze a committed clean harness");
  git("merge-base", "--is-ancestor", successorProducerBase, harnessRevision);
  assert(
    isAbsolute(output) && resolve(output) === output && !successorContained(producerRoot, output),
  );
  const parent = dirname(output),
    stat = lstatSync(parent);
  assert(stat.isDirectory() && !stat.isSymbolicLink() && stat.uid === process.getuid?.());
  assert.equal(realpathSync(parent), parent);
  writeFileSync(output, source, { flag: "wx", mode: 0o600 });
  process.stdout.write(
    JSON.stringify({
      output,
      harnessRevision,
      preflightRunId,
      scope:
        "Frozen candidate caller only; bootstrap independently verifies the actual successful original preflight attempt before any managed campaign.",
    }) + "\n",
  );
}
