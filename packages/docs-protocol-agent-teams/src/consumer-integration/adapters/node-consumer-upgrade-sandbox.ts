import {
  managedUpgradeRuntime,
  verifyManagedRuntimeSelection,
} from "./node-consumer-upgrade-runtime.js";
import {
  assertCapturedConsumerTargetLockfile,
  validateConsumerTargetLockfile,
  verifyConsumerTargetLockfile,
} from "./node-consumer-target-lockfile.js";
import { consumerProcessEnvironment } from "./node-consumer-environment.js";
import { isPreservedManagedNode26Pin } from "./managed-upgrade-runtime-profile.js";
import { prepareManagedSourceInstallation } from "./managed-source-installation.js";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  type ConsumerUpgradeManagedPreimagesV2,
  type ConsumerUpgradeSandboxPort,
  type PreparedConsumerUpgradeV1,
} from "../application/ports/consumer-upgrade.js";
import {
  type ConsumerIntegrationDesiredStateV1,
  type ConsumerIntegrationDesiredStateV3,
  type ConsumerIntegrationSnapshot,
  type ConsumerUpgradeAuthorityV1,
  type ConsumerUpgradeAuthorityV2,
  type ConsumerUpgradeAuthorityV3,
  type ManagedSuccessorProfile,
} from "../domain/model.js";
import { projectConsumerUpgradeFiles } from "./consumer-upgrade-file-projectors.js";
import { extractHead } from "./node-consumer-upgrade-archive.js";
import { ConsumerIntegrationNodeError } from "./consumer-integration-node-error.js";
import type { RetainedGeneration2SourceVerifier } from "./node-retained-source-verifier.js";
import {
  INTEGRATION_PROFILE_PATH,
  MAXIMUM_MANIFEST_BYTES,
  MAXIMUM_PROFILE_BYTES,
  MAXIMUM_WORKSPACE_BYTES,
  readStableConsumerFile,
  sameConsumerFileObservation,
} from "./node-consumer-repository-files.js";
import {
  applyTargetIntegration,
  assertInstalledHistoricalIntegrationCurrent,
  assertInstalledIntegrationCurrent,
} from "./node-consumer-upgrade-target.js";
import {
  allowedUpgradePaths,
  assertManagedAssetsCreatedV2,
  assertProvedSourceSnapshot,
  resetProvedManagedAssetsV2,
} from "./node-consumer-upgrade-source-proof.js";
import {
  type ConsumerUpgradeAuthority,
  type UpgradeDesiredState,
  isAuthorityV1,
  WORKSPACE_PATH,
  execute,
  assertCleanGitRoot,
  contained,
  writeProjectedFile,
  repositoryInventory,
  changedInventoryPaths,
  operationForChangedPath,
  installCohort,
} from "./consumer-upgrade-sandbox-support.js";
async function readUpgradeFiles(stagedRoot: string) {
  const [profile, manifest] = await Promise.all([
    readStableConsumerFile(stagedRoot, INTEGRATION_PROFILE_PATH, MAXIMUM_PROFILE_BYTES, true),
    readStableConsumerFile(stagedRoot, "package.json", MAXIMUM_MANIFEST_BYTES, true),
  ]);
  if (profile.state !== "file" || manifest.state !== "file") {
    throw new Error("unreachable");
  }
  const workspace = await readStableConsumerFile(
    stagedRoot,
    WORKSPACE_PATH,
    MAXIMUM_WORKSPACE_BYTES,
    false,
  );
  const nodeVersion = await readStableConsumerFile(stagedRoot, ".node-version", 128, false);
  const fileInput = {
    profile: profile.bytes,
    manifest: manifest.bytes,
    ...(workspace.state === "file" ? { workspace: workspace.bytes } : {}),
    ...(nodeVersion.state === "file" ? { nodeVersion: nodeVersion.bytes } : {}),
  };
  return fileInput;
}

async function projectUpgradeGeneration(
  current: UpgradeDesiredState,
  authority: ConsumerUpgradeAuthority,
  fileInput: Awaited<ReturnType<typeof readUpgradeFiles>>,
) {
  if (current.schemaVersion === 1 && isAuthorityV1(authority)) {
    return await projectConsumerUpgradeFiles({
      ...fileInput,
      authority: authority,
      current: current,
    });
  } else if (current.schemaVersion !== 1 && !isAuthorityV1(authority)) {
    return await projectConsumerUpgradeFiles({
      ...fileInput,
      authority: authority,
      current: current,
    });
  } else if (current.schemaVersion === 1 && authority.cohort.schemaVersion === 2) {
    return await projectConsumerUpgradeFiles({
      ...fileInput,
      authority: { ...authority, cohort: authority.cohort },
      current: current,
    });
  } else {
    throw new Error("unreachable");
  }
}

interface ConsumerUpgradePreparation {
  readonly selectedLock?: Uint8Array;
  readonly authority: ConsumerUpgradeAuthority;
  readonly consumerRoot: string;
  readonly current: UpgradeDesiredState;
  readonly expectedSourceRevision: string;
  readonly expectedSourceSnapshot: ConsumerIntegrationSnapshot;
  readonly managedPreimages?: ConsumerUpgradeManagedPreimagesV2;
  readonly runtimeTransition?: true;
}

export class NodeConsumerUpgradeSandbox implements ConsumerUpgradeSandboxPort {
  readonly #environment: () => NodeJS.ProcessEnv;
  readonly #verifyRetainedSource: RetainedGeneration2SourceVerifier | undefined;

  public constructor(
    environment: () => NodeJS.ProcessEnv = consumerProcessEnvironment,
    verifyRetainedSource?: RetainedGeneration2SourceVerifier,
  ) {
    this.#environment = environment;
    this.#verifyRetainedSource = verifyRetainedSource;
  }

  private async prepareGeneration(
    options: ConsumerUpgradePreparation,
  ): Promise<PreparedConsumerUpgradeV1> {
    const { selectedLock } = options;
    const head = await assertCleanGitRoot(options.consumerRoot);
    if (head !== options.expectedSourceRevision) {
      throw new ConsumerIntegrationNodeError(
        "DOCS_CONSUMER_UPGRADE_SOURCE_CHANGED",
        "Consumer Git HEAD changed after the source Cohort was proved current.",
      );
    }
    const temporary = await realpath(await mkdtemp(join(tmpdir(), "docs-consumer-upgrade-")));
    const beforeRoot = join(temporary, "before");
    const stagedRoot = join(temporary, "staged");
    try {
      await Promise.all([
        extractHead({ root: options.consumerRoot, head, target: beforeRoot }, execute),
        extractHead({ root: options.consumerRoot, head, target: stagedRoot }, execute),
      ]);
      await assertProvedSourceSnapshot({
        current: options.current,
        expected: options.expectedSourceSnapshot,
        sourceRoot: beforeRoot,
      });
      await execute("git", ["init", "-q"], stagedRoot);
      const fileInput = await readUpgradeFiles(stagedRoot);
      const projected = await projectUpgradeGeneration(
        options.current,
        options.authority,
        fileInput,
      );
      const validatedLock = await validateConsumerTargetLockfile(
        selectedLock,
        projected.profile,
        options.current,
        beforeRoot,
      );
      if (options.runtimeTransition === true) {
        if (options.current.schemaVersion === 1) {
          throw new Error("unreachable");
        }
        await prepareManagedSourceInstallation({
          root: beforeRoot,
          current: options.current,
          expected: options.expectedSourceSnapshot,
          environment: this.#environment,
        });
      }
      await Promise.all([
        writeProjectedFile(stagedRoot, INTEGRATION_PROFILE_PATH, projected.profile),
        writeProjectedFile(stagedRoot, "package.json", projected.manifest),
        ...(projected.migrationWorkspace === undefined
          ? []
          : [writeProjectedFile(stagedRoot, WORKSPACE_PATH, projected.migrationWorkspace)]),
      ]);
      if (selectedLock !== undefined) {
        await writeProjectedFile(stagedRoot, "pnpm-lock.yaml", selectedLock);
      }
      if (projected.nodeVersion !== undefined) {
        await writeProjectedFile(stagedRoot, ".node-version", projected.nodeVersion);
      }
      let run = execute;
      if (options.runtimeTransition === true) {
        if (options.current.schemaVersion === 1 || options.authority.cohort.schemaVersion === 1) {
          throw new Error("unreachable");
        }
        run = await managedUpgradeRuntime(options.authority.cohort, stagedRoot, this.#environment);
      }
      await installCohort(stagedRoot, false, this.#environment, selectedLock !== undefined, {
        run,
        strictEngines: options.runtimeTransition === true,
      });
      await verifyConsumerTargetLockfile(validatedLock, stagedRoot);
      if (projected.targetWorkspace !== undefined) {
        await writeProjectedFile(stagedRoot, WORKSPACE_PATH, projected.targetWorkspace);
      }
      if (options.current.schemaVersion === 3 || options.current.schemaVersion === 4) {
        if (options.managedPreimages === undefined) {
          throw new Error("unreachable");
        }
        await resetProvedManagedAssetsV2({
          current: options.current,
          managedPreimages: options.managedPreimages,
          stagedRoot,
        });
      } else if (!isAuthorityV1(options.authority)) {
        await Promise.all(
          [
            options.current.callerWorkflowPath,
            options.current.managedStatePath,
            options.current.skillPath,
          ].map((path) => rm(contained(stagedRoot, path))),
        );
      }
      await applyTargetIntegration(stagedRoot, options.authority.cohort.cohortId, run);
      if (!isAuthorityV1(options.authority)) {
        await assertManagedAssetsCreatedV2(stagedRoot, options.current);
      }
      await verifyConsumerTargetLockfile(validatedLock, stagedRoot);
      const changed = changedInventoryPaths(
        await repositoryInventory(beforeRoot),
        await repositoryInventory(stagedRoot),
      );
      const allowed = allowedUpgradePaths(options.current, options.runtimeTransition === true);
      const unexpected = changed.filter((path) => !allowed.has(path));
      if (unexpected.length > 0) {
        throw new ConsumerIntegrationNodeError(
          "DOCS_CONSUMER_UPGRADE_SCOPE_VIOLATION",
          `Disposable upgrade changed paths outside its closed inventory: ${unexpected.slice(0, 8).join(", ")}.`,
        );
      }
      if (
        changed.includes(WORKSPACE_PATH) &&
        (
          await readStableConsumerFile(
            options.consumerRoot,
            WORKSPACE_PATH,
            MAXIMUM_WORKSPACE_BYTES,
            false,
          )
        ).state === "absent"
      ) {
        throw new ConsumerIntegrationNodeError(
          "DOCS_CONSUMER_UPGRADE_SCOPE_VIOLATION",
          "Cohort upgrade cannot introduce a previously absent pnpm workspace authority.",
        );
      }
      if ((await assertCleanGitRoot(options.consumerRoot)) !== head) {
        throw new ConsumerIntegrationNodeError(
          "DOCS_CONSUMER_UPGRADE_SOURCE_CHANGED",
          "Consumer Git HEAD changed while the successor was staged.",
        );
      }
      const operations = await Promise.all(
        changed.map((path) =>
          operationForChangedPath({
            path,
            sourceRoot: beforeRoot,
            stagedRoot,
          }),
        ),
      );
      assertCapturedConsumerTargetLockfile(validatedLock, operations);
      return Object.freeze({ operations: Object.freeze(operations) });
    } finally {
      await rm(temporary, { force: true, recursive: true });
    }
  }

  public prepareV1(options: {
    readonly authority: ConsumerUpgradeAuthorityV1;
    readonly consumerRoot: string;
    readonly current: ConsumerIntegrationDesiredStateV1;
    readonly expectedSourceRevision: string;
    readonly expectedSourceSnapshot: ConsumerIntegrationSnapshot;
  }): Promise<PreparedConsumerUpgradeV1> {
    return this.prepareGeneration(options);
  }

  public prepareV2(options: {
    readonly authority: ConsumerUpgradeAuthorityV2;
    readonly consumerRoot: string;
    readonly current: ConsumerIntegrationDesiredStateV3;
    readonly expectedSourceRevision: string;
    readonly expectedSourceSnapshot: ConsumerIntegrationSnapshot;
    readonly managedPreimages: ConsumerUpgradeManagedPreimagesV2;
  }): Promise<PreparedConsumerUpgradeV1> {
    return this.prepareGeneration(options);
  }

  public prepareV1ToV2(options: {
    readonly targetLockfile?: Uint8Array;
    readonly authority: ConsumerUpgradeAuthorityV2;
    readonly consumerRoot: string;
    readonly current: ConsumerIntegrationDesiredStateV1;
    readonly expectedSourceRevision: string;
    readonly expectedSourceSnapshot: ConsumerIntegrationSnapshot;
  }): Promise<PreparedConsumerUpgradeV1> {
    const selectedLock =
      options.targetLockfile === undefined ? undefined : Uint8Array.from(options.targetLockfile);
    return this.prepareGeneration({
      ...options,
      ...(selectedLock === undefined ? {} : { selectedLock }),
    });
  }

  public prepareManaged(options: {
    readonly targetLockfile?: Uint8Array;
    readonly authority: ConsumerUpgradeAuthorityV2 | ConsumerUpgradeAuthorityV3;
    readonly consumerRoot: string;
    readonly current: ConsumerIntegrationDesiredStateV3 | ManagedSuccessorProfile;
    readonly expectedSourceRevision: string;
    readonly expectedSourceSnapshot: ConsumerIntegrationSnapshot;
    readonly managedPreimages: ConsumerUpgradeManagedPreimagesV2;
  }): Promise<PreparedConsumerUpgradeV1> {
    const selectedLock =
      options.targetLockfile === undefined ? undefined : Uint8Array.from(options.targetLockfile);
    return this.prepareGeneration({
      ...options,
      runtimeTransition: true,
      ...(selectedLock === undefined ? {} : { selectedLock }),
    });
  }

  public verifyManagedRuntime(
    options: Parameters<ConsumerUpgradeSandboxPort["verifyManagedRuntime"]>[0],
  ): Promise<void> {
    return verifyManagedRuntimeSelection(options.cohort, options.packageManager, this.#environment);
  }

  public async activateAndVerifyManaged(options: {
    readonly authority: ConsumerUpgradeAuthorityV2 | ConsumerUpgradeAuthorityV3;
    readonly consumerRoot: string;
  }): Promise<void> {
    const run = await managedUpgradeRuntime(
      options.authority.cohort,
      options.consumerRoot,
      this.#environment,
      true,
    );
    await installCohort(options.consumerRoot, true, this.#environment, true, {
      run,
      strictEngines: true,
    });
    await assertInstalledIntegrationCurrent(options.consumerRoot, run);
  }

  private async restoreManagedInstallation(options: {
    readonly current: ConsumerIntegrationDesiredStateV3 | ManagedSuccessorProfile;
    readonly consumerRoot: string;
    readonly sourceRevision?: string;
  }): Promise<void> {
    const sourcePin = await readStableConsumerFile(
      options.consumerRoot,
      ".node-version",
      128,
      true,
    );
    const current = options.current;
    const sourceRevision = options.sourceRevision;
    let verifyRetained: (() => Promise<void>) | undefined;
    if (
      current.schemaVersion === 3 &&
      sourcePin.state === "file" &&
      isPreservedManagedNode26Pin(Buffer.from(sourcePin.bytes).toString("utf8"))
    ) {
      const verifier = this.#verifyRetainedSource;
      if (verifier === undefined) {
        throw new ConsumerIntegrationNodeError(
          "DOCS_CONSUMER_UPGRADE_SOURCE_VERIFIER_REQUIRED",
          "Preserved Node 26 source restoration requires its retained-controller verifier.",
        );
      }
      verifyRetained = () =>
        verifier({
          consumerRoot: options.consumerRoot,
          current,
          ...(sourceRevision === undefined ? {} : { sourceRevision }),
        });
      await verifyRetained();
    }
    const run = await managedUpgradeRuntime(
      options.current.cohort,
      options.consumerRoot,
      this.#environment,
      true,
    );
    await installCohort(options.consumerRoot, true, this.#environment, true, {
      run,
      strictEngines: true,
    });
    if (
      !sameConsumerFileObservation(
        sourcePin,
        await readStableConsumerFile(options.consumerRoot, ".node-version", 128, true),
      )
    ) {
      throw new ConsumerIntegrationNodeError(
        "DOCS_CONSUMER_UPGRADE_SOURCE_CHANGED",
        "Source Node pin changed during frozen restoration installation.",
      );
    }
    if (verifyRetained !== undefined) {
      await verifyRetained();
    } else {
      await assertInstalledIntegrationCurrent(options.consumerRoot, run);
    }
  }

  public async restoreAndVerifyManaged(options: {
    readonly current: ConsumerIntegrationDesiredStateV3 | ManagedSuccessorProfile;
    readonly consumerRoot: string;
  }): Promise<void> {
    await this.restoreManagedInstallation(options);
    await assertCleanGitRoot(options.consumerRoot);
  }

  public restoreCommittedAndVerifyManaged(options: {
    readonly current: ConsumerIntegrationDesiredStateV3;
    readonly consumerRoot: string;
    readonly sourceRevision: string;
  }): Promise<void> {
    // The current-target owner separately proves its selected HEAD and exact inverse images.
    return this.restoreManagedInstallation(options);
  }

  private async activateAndVerifyGeneration(options: {
    readonly authority: ConsumerUpgradeAuthority;
    readonly consumerRoot: string;
  }): Promise<void> {
    await installCohort(options.consumerRoot, true, this.#environment);
    await assertInstalledIntegrationCurrent(options.consumerRoot, execute);
  }

  public activateAndVerifyV1(options: {
    readonly authority: ConsumerUpgradeAuthorityV1;
    readonly consumerRoot: string;
  }): Promise<void> {
    return this.activateAndVerifyGeneration(options);
  }

  public activateAndVerifyV2(options: {
    readonly authority: ConsumerUpgradeAuthorityV2;
    readonly consumerRoot: string;
  }): Promise<void> {
    return this.activateAndVerifyGeneration(options);
  }

  private async restoreAndVerifyGeneration(options: {
    readonly consumerRoot: string;
    readonly current: UpgradeDesiredState;
  }): Promise<void> {
    await installCohort(options.consumerRoot, true, this.#environment);
    if (options.current.schemaVersion === 1) {
      await assertInstalledHistoricalIntegrationCurrent(options.consumerRoot, execute);
    } else {
      await assertInstalledIntegrationCurrent(options.consumerRoot, execute);
    }
  }

  public restoreAndVerifyV1(options: {
    readonly consumerRoot: string;
    readonly current: ConsumerIntegrationDesiredStateV1;
  }): Promise<void> {
    return this.restoreAndVerifyGeneration(options);
  }

  public async restoreAndVerifyV2(options: {
    readonly consumerRoot: string;
    readonly current: ConsumerIntegrationDesiredStateV3;
  }): Promise<void> {
    await assertCleanGitRoot(options.consumerRoot);
    await this.restoreAndVerifyGeneration(options);
    await assertCleanGitRoot(options.consumerRoot);
  }
}

export { nodeConsumerTargetLockfileReader } from "./node-consumer-target-lockfile.js";
