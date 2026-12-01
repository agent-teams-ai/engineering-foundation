import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { row, type Row } from "./campaign-io.ts";
import { inspectOfficialZip } from "../ef70-managed-adoption/artifact-zip.ts";
import { validateFollowupPreflight } from "../ef70-managed-adoption/followup-preflight.ts";
import {
  TargetPreparationIO,
  targetJson,
  targetProducerRoot,
  unchangedCheckout,
} from "./target-installation-io.ts";
import {
  admitTargetInstallationWitness,
  validateTargetInstallationProvider,
  type TargetInstallationWitness,
} from "./target-installation-provider.ts";
import { validateTargetInstallationEvidence } from "./target-installation-evidence.ts";
import {
  renderTargetPreparationCaller,
  targetPreparationCaller,
} from "./target-installation-contract.ts";

/** Re-read official original provider records before preparing a reviewable freeze input. */
export async function authenticateOriginalTargetInstallation(
  witness: TargetInstallationWitness,
  archiveDirectory: string,
  callerRoot: string,
  outputRoot: string,
): Promise<Row> {
  const io = new TargetPreparationIO(outputRoot, "intake", true);
  unchangedCheckout(io, "intake-producer", targetProducerRoot, witness.selection.producerRevision);
  unchangedCheckout(io, "intake-caller", callerRoot, witness.callerRevision);
  io.git("intake-caller-ancestry", callerRoot, [
    "merge-base",
    "--is-ancestor",
    witness.selection.producerRevision,
    witness.callerRevision,
  ]);
  assert.equal(
    readFileSync(join(callerRoot, targetPreparationCaller), "utf8"),
    renderTargetPreparationCaller(witness.selection),
  );
  const authority = await io.github(".github/branches/main", "current-protected-authority");
  assert.equal(authority["name"], "main");
  assert.equal(authority["protected"], true);
  assert.equal(
    row(authority["commit"], "Actual protected Central")["sha"],
    witness.selection.authorityRevision,
  );
  const commit = await io.github(
    ".github/git/commits/" + witness.selection.authorityRevision,
    "exact-authority-tree",
  );
  assert.equal(commit["sha"], witness.selection.authorityRevision);
  assert.equal(
    row(commit["tree"], "Exact current authority tree")["sha"],
    witness.selection.authorityTree,
  );
  const preflightPrefix =
    "engineering-foundation/actions/runs/" + witness.selection.preflightRunId + "/attempts/1";
  const preflight = validateFollowupPreflight(
    await io.github(preflightPrefix, "original-preflight-run"),
    await io.github(preflightPrefix + "/jobs?per_page=100", "original-preflight-jobs"),
    await io.github(
      "engineering-foundation/commits/" +
        witness.selection.producerRevision +
        "/check-runs?filter=all&per_page=100",
      "original-preflight-checks",
    ),
    {
      runId: witness.selection.preflightRunId,
      harnessRevision: witness.selection.producerRevision,
    },
  );
  const prefix = "engineering-foundation/actions/runs/" + witness.runId + "/attempts/1";
  const run = await io.github(prefix, "original-installation-run");
  const jobs = await io.github(prefix + "/jobs?per_page=100", "original-installation-jobs");
  const checks = await io.github(
    "engineering-foundation/commits/" +
      witness.callerRevision +
      "/check-runs?filter=all&per_page=100",
    "original-installation-checks",
  );
  const artifact = await io.github(
    "engineering-foundation/actions/artifacts/" + witness.artifactId,
    "original-artifact",
  );
  const archive = inspectOfficialZip(io, {
    directory: archiveDirectory,
    digest: witness.artifactDigest,
    prefix: "ef70-evidence-" + witness.runId + "-1/",
    cwd: targetProducerRoot,
  });
  const provider = validateTargetInstallationProvider(witness, {
    run,
    jobs,
    checks,
    artifact,
    archive,
  });
  const installation = validateTargetInstallationEvidence(archive, witness);
  archive.assertUnchanged();
  const result = {
    schemaVersion: 1,
    state: "AUTHENTICATED_INSTALLATION_OBSERVATIONS",
    witness,
    provider,
    preflight,
    installation,
    acceptedTarget: null,
    managedCampaignExecuted: false,
    nextRequired:
      "Independent review of actual original evidence, then freeze the qualified target in a new producer commit and require its complete original H1 preflight before a new immutable H1 caller.",
  };
  io.retain("pnpm-lock.yaml", archive.read("ef70-evidence-" + witness.runId + "-1/pnpm-lock.yaml"));
  io.record("authenticated-target-installation", result);
  return result;
}
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [, , witnessPath, zipDirectory, callerRoot, outputRoot] = process.argv;
  assert(
    process.argv.length === 6 && witnessPath && zipDirectory && callerRoot && outputRoot,
    "Usage: node admit-target-installation.ts WITNESS_JSON ORIGINAL_ZIP_DIRECTORY CALLER_CHECKOUT NEW_OUTPUT_ROOT",
  );
  const witness = admitTargetInstallationWitness(targetJson(witnessPath));
  await authenticateOriginalTargetInstallation(
    witness,
    resolve(zipDirectory),
    resolve(callerRoot),
    resolve(outputRoot),
  );
}
