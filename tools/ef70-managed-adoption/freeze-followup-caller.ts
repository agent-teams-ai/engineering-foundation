import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { lstatSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  successorContained,
  successorProducerBase,
  successorRow,
} from "../ef70-managed-campaign/controller-successor-inputs.ts";
import {
  readFrozenFollowupInputs,
  type FrozenFollowupInputs,
} from "../ef70-managed-campaign/followup-selection.ts";
import { gitSha } from "./configuration.ts";
import {
  digest,
  positiveId,
  type ArtifactSelection,
} from "../ef70-committed-recovery/configuration.ts";

export function admitRecoveryWitness(value: unknown): ArtifactSelection {
  const witness = successorRow(value, "Separately reviewed actual H2 artifact selection");
  assert.deepEqual(Object.keys(witness).toSorted(), [
    "artifactDigest",
    "artifactId",
    "attempt",
    "harnessRevision",
    "preparationDigest",
    "runId",
  ]);
  assert.equal(witness["attempt"], "1");
  return {
    harnessRevision: gitSha(witness["harnessRevision"], "Actual H2 source"),
    runId: positiveId(witness["runId"], "Actual H2 run"),
    attempt: "1",
    artifactId: positiveId(witness["artifactId"], "Actual H2 artifact"),
    artifactDigest: digest(witness["artifactDigest"], "Actual original ZIP digest"),
    preparationDigest: digest(witness["preparationDigest"], "Actual original P digest"),
  };
}

export function renderFollowupCaller(
  selection: {
    readonly harnessRevision: string;
    readonly preflightRunId: string;
    readonly authorityRevision: string;
    readonly recovery?: ArtifactSelection;
  },
  frozen: FrozenFollowupInputs = readFrozenFollowupInputs(),
): string {
  const harness = gitSha(selection.harnessRevision, "Reviewed followup harness");
  const preflight = positiveId(selection.preflightRunId, "Actual followup preflight");
  const authority = gitSha(selection.authorityRevision, "Explicit current protected authority");
  const recovery =
    selection.recovery === undefined ? undefined : admitRecoveryWitness(selection.recovery);
  const inputs = {
    harness_revision: harness,
    preflight_run_id: preflight,
    authority_revision: authority,
    ...(recovery === undefined
      ? {
          target_cohort: frozen.target.cohortId,
          h1_run_id: frozen.acceptedH1.runId,
          h1_artifact_id: frozen.acceptedH1.artifactId,
          h1_artifact_digest: frozen.acceptedH1.artifactDigest,
        }
      : {
          adoption_harness_revision: recovery.harnessRevision,
          adoption_run_id: recovery.runId,
          adoption_run_attempt: recovery.attempt,
          adoption_artifact_id: recovery.artifactId,
          adoption_artifact_digest: recovery.artifactDigest,
          preparation_digest: recovery.preparationDigest,
        }),
  };
  const phase = recovery === undefined ? "canonical-adoption" : "committed-recovery";
  return (
    `name: EF70 successor ${phase}\non:\n  push:\n    branches: [docs/coordinated-module-foundation-20261126]\n` +
    (recovery === undefined
      ? "    paths: [.github/workflows/ef70-published-campaign-qualification.yml]\n"
      : "") +
    `permissions:\n  contents: read\n  actions: read\njobs:\n  successor:\n    uses: agent-teams-ai/engineering-foundation/.github/workflows/ef70-${phase}.yml@${harness}\n    with:\n` +
    Object.entries(inputs)
      .map(([name, value]) => `      ${name}: ${JSON.stringify(value)}\n`)
      .join("")
  );
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  // Admission is deliberately before argument-selected IO or creation of an output file.
  const frozen = readFrozenFollowupInputs();
  const [
    ,
    ,
    mode,
    harnessRevision,
    preflightRunId,
    authorityRevision,
    witnessOrOutput,
    recoveryOutput,
  ] = process.argv;
  assert(mode === "adoption" || mode === "recovery");
  assert(harnessRevision && preflightRunId && authorityRevision && witnessOrOutput);
  assert.equal(process.argv.length, mode === "adoption" ? 7 : 8);
  let recovery: ArtifactSelection | undefined;
  if (mode === "recovery") {
    const stat = lstatSync(witnessOrOutput);
    assert(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 && stat.size <= 64 * 1024);
    recovery = admitRecoveryWitness(JSON.parse(readFileSync(witnessOrOutput, "utf8")));
  }
  const rendered = renderFollowupCaller(
    {
      harnessRevision,
      preflightRunId,
      authorityRevision,
      ...(recovery === undefined ? {} : { recovery }),
    },
    frozen,
  );
  const producerRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
  const git = (...args: string[]): string =>
    execFileSync("/usr/bin/git", ["--no-replace-objects", "-C", producerRoot, ...args], {
      encoding: "utf8",
    }).trim();
  assert.equal(git("rev-parse", "HEAD"), harnessRevision);
  assert.equal(git("status", "--porcelain=v1"), "", "Freeze a committed clean reviewed harness");
  git("merge-base", "--is-ancestor", successorProducerBase, harnessRevision);
  if (recovery !== undefined) {
    git("merge-base", "--is-ancestor", recovery.harnessRevision, harnessRevision);
  }
  const output = mode === "adoption" ? witnessOrOutput : recoveryOutput;
  assert(
    output &&
      isAbsolute(output) &&
      resolve(output) === output &&
      !successorContained(producerRoot, output),
  );
  const parent = dirname(output),
    stat = lstatSync(parent);
  assert(stat.isDirectory() && !stat.isSymbolicLink() && stat.uid === process.getuid?.());
  assert.equal(realpathSync(parent), parent);
  writeFileSync(output, rendered, { flag: "wx", mode: 0o600 });
  process.stdout.write(
    JSON.stringify({
      output,
      mode,
      harnessRevision,
      preflightRunId,
      authorityRevision,
      consumerWorkflowPath: ".github/workflows/ef70-published-campaign-qualification.yml",
      scope:
        "Candidate caller bytes only. Live original preflight, artifact, enrollment and current PR checks remain mandatory before public operations.",
    }) + "\n",
  );
}
