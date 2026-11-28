import type {
  ConsumerIntegrationDesiredStateV3,
  ConsumerIntegrationSnapshot,
  ManagedSuccessorProfile,
} from "../domain/model.js";
import { ConsumerIntegrationNodeError } from "./consumer-integration-node-error.js";
import {
  changedInventoryPaths,
  installCohort,
  repositoryInventory,
} from "./consumer-upgrade-sandbox-support.js";
import { assertProvedSourceSnapshot } from "./node-consumer-upgrade-source-proof.js";
import { managedUpgradeRuntime } from "./node-consumer-upgrade-runtime.js";

/** Prove strict original installation before publication without executing the old consumer CLI. */
export async function prepareManagedSourceInstallation(input: {
  readonly root: string;
  readonly current: ConsumerIntegrationDesiredStateV3 | ManagedSuccessorProfile;
  readonly expected: ConsumerIntegrationSnapshot;
  readonly environment: () => NodeJS.ProcessEnv;
}): Promise<void> {
  const before = await repositoryInventory(input.root);
  const run = await managedUpgradeRuntime(input.current.cohort, input.root, input.environment);
  await installCohort(input.root, false, input.environment, true, { run, strictEngines: true });
  const changed = changedInventoryPaths(before, await repositoryInventory(input.root));
  if (changed.length !== 0) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_UPGRADE_SOURCE_CHANGED",
      `Strict frozen source installation changed source files: ${changed.slice(0, 8).join(", ")}.`,
    );
  }
  await assertProvedSourceSnapshot({
    current: input.current,
    expected: input.expected,
    sourceRoot: input.root,
  });
}
