import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { row, digest, type Row } from "./campaign-io.ts";
import { list, inventory } from "../ef70-managed-adoption/files.ts";
import { validateFollowupPreflight } from "../ef70-managed-adoption/followup-preflight.ts";
import { invokeSuccessorOwner, successorRow } from "./controller-successor-inputs.ts";
import { readPreparedSuccessorInputs } from "./successor-selection.ts";
import {
  assertPreparationRun,
  preparationIdentity,
  renderTargetPreparationCaller,
  targetPreparationCaller,
  validateTargetProjection,
} from "./target-installation-contract.ts";
import {
  hostedPreparation,
  targetJson,
  targetProducerRoot,
  unchangedCheckout,
} from "./target-installation-io.ts";

export type HostedTargetPreparation = ReturnType<typeof hostedPreparation>;
export async function authenticateTargetPreparation(
  context: HostedTargetPreparation,
  label: string,
): Promise<Row> {
  const { io, selection, callerRevision, runId, source, central, caller } = context;
  const { frame } = readPreparedSuccessorInputs();
  unchangedCheckout(io, label + "-producer", targetProducerRoot, selection.producerRevision);
  unchangedCheckout(io, label + "-caller", caller, callerRevision);
  unchangedCheckout(
    io,
    label + "-source",
    source,
    String(frame["sourceRevision"]),
    String(frame["sourceTree"]),
  );
  unchangedCheckout(
    io,
    label + "-central",
    central,
    selection.authorityRevision,
    selection.authorityTree,
  );
  assert.equal(
    readFileSync(join(caller, targetPreparationCaller), "utf8"),
    renderTargetPreparationCaller(selection),
    "Original caller bytes are not the reviewed immutable selection",
  );
  io.git(label + "-caller-ancestry", caller, [
    "merge-base",
    "--is-ancestor",
    selection.producerRevision,
    callerRevision,
  ]);
  const main = await io.github("engineering-foundation/branches/main", label + "-producer-main");
  assert.equal(main["name"], "main");
  assert.equal(main["protected"], true);
  const mainRevision = String(row(main["commit"], "Current producer main")["sha"]);
  assert.match(mainRevision, /^[0-9a-f]{40}$/u);
  io.git(label + "-producer-main-ancestry", targetProducerRoot, [
    "merge-base",
    "--is-ancestor",
    mainRevision,
    selection.producerRevision,
  ]);
  const centralMain = await io.github(".github/branches/main", label + "-central-main");
  assert.equal(centralMain["name"], "main");
  assert.equal(centralMain["protected"], true);
  assert.equal(
    row(centralMain["commit"], "Current protected authority")["sha"],
    selection.authorityRevision,
  );
  const run = await io.github(
    "engineering-foundation/actions/runs/" + runId + "/attempts/1",
    label + "-current-run",
  );
  assertPreparationRun(run, callerRevision, runId, selection, false);
  const prefix = "engineering-foundation/actions/runs/" + selection.preflightRunId + "/attempts/1";
  const preflightRun = await io.github(prefix, label + "-preflight-run");
  const preflightJobs = await io.github(prefix + "/jobs?per_page=100", label + "-preflight-jobs");
  const preflightChecks = await io.github(
    "engineering-foundation/commits/" +
      selection.producerRevision +
      "/check-runs?filter=all&per_page=100",
    label + "-preflight-checks",
  );
  const preflight = validateFollowupPreflight(preflightRun, preflightJobs, preflightChecks, {
    runId: selection.preflightRunId,
    harnessRevision: selection.producerRevision,
  });
  const images = inventory(source);
  assert.equal(images.length, frame["sourceTrackedFileCount"]);
  assert.equal(
    digest(readFileSync(join(source, "package.json"))),
    "sha256:" + String(frame["sourceManifestSha256"]),
  );
  assert.equal(
    digest(readFileSync(join(source, "pnpm-lock.yaml"))),
    "sha256:" + String(frame["sourceLockSha256"]),
  );
  io.record(label + "-source-inventory", images);
  const result = {
    ...preparationIdentity(selection),
    callerRevision,
    runId,
    attempt: 1,
    producerMain: mainRevision,
    producerTree: io.git(label + "-producer-tree", targetProducerRoot, [
      "rev-parse",
      "HEAD^{tree}",
    ]),
    source,
    central,
    caller,
    preflight,
  };
  io.record(label + "-authenticated", result);
  return result;
}
export async function observeQualifiedTarget(
  context: HostedTargetPreparation,
): Promise<{ record: Row; projection: Row }> {
  const { central, selection, io } = context;
  const owner = successorRow(
    await import(pathToFileURL(join(central, "scripts/docs-cohort-policy.mjs")).href),
    "Accepted Central owner",
  );
  const registry = targetJson(join(central, "governance/docs-qualified-cohorts.json"));
  const schema = targetJson(join(central, "governance/docs-qualified-cohorts.schema.json"));
  invokeSuccessorOwner(owner, "validateDocsQualifiedCohorts", [registry, schema]);
  const matches = list(registry["cohorts"], "Actual records")
    .map((item) => row(item, "Record"))
    .filter((item) => item["cohort_id"] === selection.cohortId);
  assert.equal(matches.length, 1);
  const record = matches[0]!;
  const projection = row(
    invokeSuccessorOwner(owner, "qualifiedCohortProjection", [registry, selection.cohortId]),
    "Actual qualified projection",
  );
  validateTargetProjection(projection, selection);
  assert.equal(
    invokeSuccessorOwner(owner, "isDocsCohortSelectableForRepository", [
      record,
      projection["lifecycleState"],
      1333298097,
    ]),
    true,
  );
  const packages = list(record["packages"], "Actual five-package record").map((item) =>
    row(item, "Qualified package"),
  );
  assert.equal(packages.length, 5);
  assert.deepEqual(
    Object.fromEntries(packages.map((item) => [item["name"], item["version"]])),
    readPreparedSuccessorInputs().frame["expectedPackages"],
  );
  io.record("qualified-projection", projection);
  io.record("qualified-record", record);
  return { record, projection };
}
