import {
  admitsManagedNode,
  admitsManagedPnpm,
  CURRENT_MANAGED_RUNTIME,
  pinnedPnpmVersion,
  type ConsumerIntegrationDesiredState,
  type ConsumerIntegrationFileObservation,
  type ManagedSuccessorProfile,
} from "../application-api.js";
import { ConsumerIntegrationNodeError } from "./consumer-integration-node-error.js";
import { parseJsonRecord } from "./strict-json-record.js";
import {
  isPreservedManagedNode26Pin,
  MANAGED_CONTROLLER_NODE_VERSION,
} from "./managed-upgrade-runtime-profile.js";
import {
  MAXIMUM_LOCKFILE_BYTES,
  MAXIMUM_MANIFEST_BYTES,
  readStableConsumerFile,
} from "./node-consumer-repository-files.js";

function assertLegacyNodeRuntime(): void {
  const [major, minor] = process.versions.node.split(".").map(Number);
  if (major !== 24 || (minor ?? 0) < 18) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_UNSUPPORTED_NODE",
      "Managed consumer check and plan require Node >=24.18.0 <25.",
    );
  }
}

function assertManagedProfileRuntime(desired: ManagedSuccessorProfile): void {
  const qualified = desired.cohort.runtime.qualificationRuntime.nodeVersion;
  if (!admitsManagedNode(process.versions.node, qualified)) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_UNSUPPORTED_NODE",
      `Managed profile4 requires Node ${qualified} or a newer stable release of the same major.`,
    );
  }
}

function assertConsumerRuntime(
  desired: ConsumerIntegrationDesiredState,
  admission: "consumer" | "generation2-source",
): void {
  if (admission === "generation2-source") {
    if (desired.schemaVersion !== 3) {
      throw new ConsumerIntegrationNodeError(
        "DOCS_CONSUMER_PROFILE_INVALID",
        "Retained generation2 source observation requires an explicit profile3/Cohort2 source.",
      );
    }
    if (!admitsManagedNode(process.versions.node, MANAGED_CONTROLLER_NODE_VERSION)) {
      throw new ConsumerIntegrationNodeError(
        "DOCS_CONSUMER_UNSUPPORTED_NODE",
        `Retained generation2 source observation requires actual Node ${MANAGED_CONTROLLER_NODE_VERSION} or a newer Node 24 release.`,
      );
    }
  } else if (desired.schemaVersion === 4) {
    assertManagedProfileRuntime(desired);
  } else {
    assertLegacyNodeRuntime();
  }
}

function assertPnpmPackageManager(
  packageManager: unknown,
  desired: ConsumerIntegrationDesiredState,
): void {
  const version = pinnedPnpmVersion(packageManager);
  const match =
    version !== undefined &&
    (desired.schemaVersion === 4
      ? admitsManagedPnpm(version)
      : /^11\.(?:1[7-9]|[2-9][0-9]|[1-9][0-9]{2,})\./u.test(version));
  if (!match) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_UNSUPPORTED_PACKAGE_MANAGER",
      desired.schemaVersion === 4
        ? `Managed profile4 requires an exact root packageManager within ${CURRENT_MANAGED_RUNTIME.consumerPnpm}.`
        : "Managed consumer integration requires an exact root packageManager within >=11.17.0 <12.",
    );
  }
}

export async function assertQualifiedPnpmRoot(
  root: string,
  desired: ConsumerIntegrationDesiredState,
  admission: "consumer" | "generation2-source",
): Promise<ConsumerIntegrationFileObservation> {
  assertConsumerRuntime(desired, admission);
  const manifestObservation = await readStableConsumerFile(
    root,
    "package.json",
    MAXIMUM_MANIFEST_BYTES,
    true,
  );
  if (manifestObservation.state !== "file") {
    throw new Error("unreachable");
  }
  let manifest: Record<string, unknown>;
  try {
    manifest = parseJsonRecord(Buffer.from(manifestObservation.bytes).toString("utf8"));
  } catch (error) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_MANIFEST_INVALID",
      error instanceof Error ? error.message : "package.json is invalid.",
      { cause: error },
    );
  }
  assertPnpmPackageManager(manifest["packageManager"], desired);
  const nodeVersion = await readStableConsumerFile(root, ".node-version", 128, true);
  const nodePin =
    nodeVersion.state === "file" ? Buffer.from(nodeVersion.bytes).toString("utf8") : undefined;
  const validNodePin =
    desired.schemaVersion === 4
      ? nodePin?.endsWith("\n") === true &&
        admitsManagedNode(
          nodePin.slice(0, -1),
          desired.cohort.runtime.qualificationRuntime.nodeVersion,
        )
      : nodePin !== undefined &&
        (/^24\.(?:1[89]|[2-9][0-9])\.[0-9]+\n?$/u.test(nodePin) ||
          (admission === "generation2-source" && isPreservedManagedNode26Pin(nodePin)));
  if (!validNodePin) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_NODE_VERSION_GATE_INVALID",
      desired.schemaVersion === 4
        ? `.node-version must pin Node ${desired.cohort.runtime.qualificationRuntime.nodeVersion} or a newer stable release of the same major.`
        : admission === "generation2-source"
          ? "Retained generation2 source requires its historical Node 24 pin or a preserved exact Node 26 pin."
          : ".node-version must pin one exact Node version within >=24.18.0 <25.",
    );
  }
  await readStableConsumerFile(root, "pnpm-lock.yaml", MAXIMUM_LOCKFILE_BYTES, true);
  for (const path of ["package-lock.json", "yarn.lock", "bun.lock", "bun.lockb"]) {
    if ((await readStableConsumerFile(root, path, 1024, false)).state !== "absent") {
      throw new ConsumerIntegrationNodeError(
        "DOCS_CONSUMER_UNSUPPORTED_PACKAGE_MANAGER",
        `Multiple or unsupported package-manager evidence is present: ${path}.`,
      );
    }
  }
  return nodeVersion;
}
