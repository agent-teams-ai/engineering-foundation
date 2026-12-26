import { tmpdir } from "node:os";
import { lstat, realpath, mkdtemp, writeFile, rm } from "node:fs/promises";
import { dirname, isAbsolute, delimiter, join } from "node:path";
import { admitsManagedNode, admitsManagedPnpm, pinnedPnpmVersion } from "../application-api.js";
import type {
  ConsumerIntegrationDesiredStateV3,
  ManagedSuccessorProfile,
} from "../domain/model.js";
import { ConsumerIntegrationNodeError } from "./consumer-integration-node-error.js";
import { parseJsonRecord } from "./strict-json-record.js";
import {
  readStableConsumerFile,
  MAXIMUM_MANIFEST_BYTES,
} from "./node-consumer-repository-files.js";
import { execute } from "./consumer-upgrade-sandbox-support.js";
import {
  MANAGED_CONTROLLER_NODE_VERSION,
  MANAGED_TARGET_NODE_VERSION,
} from "./managed-upgrade-runtime-profile.js";

type ManagedCohort =
  | ConsumerIntegrationDesiredStateV3["cohort"]
  | ManagedSuccessorProfile["cohort"];

async function canonicalRuntimeFile(value: string | undefined, subject: string): Promise<string> {
  if (value === undefined || !isAbsolute(value) || value.includes("\0")) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_UPGRADE_RUNTIME_REQUIRED",
      `${subject} requires one explicit absolute runtime file.`,
    );
  }
  const path = await realpath(value);
  const metadata = await lstat(path);
  if (!metadata.isFile() || metadata.isSymbolicLink()) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_UPGRADE_RUNTIME_INVALID",
      `${subject} is not one canonical regular file.`,
    );
  }
  return path;
}

function assertRuntimeObservation(observation: unknown, major: number): void {
  if (
    typeof observation !== "object" ||
    observation === null ||
    !("node" in observation) ||
    !("platform" in observation) ||
    observation.platform !== "linux" ||
    !("architecture" in observation) ||
    observation.architecture !== "x64" ||
    typeof observation.node !== "string" ||
    !admitsManagedNode(
      observation.node,
      major === 26 ? MANAGED_TARGET_NODE_VERSION : MANAGED_CONTROLLER_NODE_VERSION,
    )
  ) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_UPGRADE_RUNTIME_INVALID",
      `Managed migration requires physical Node${MANAGED_CONTROLLER_NODE_VERSION} or Node${MANAGED_TARGET_NODE_VERSION}, or a newer release of the same major, on Linux/x64.`,
    );
  }
}

/** Existing process ownership with explicit physical source/target runtimes, never an engine fallback. */
export async function managedUpgradeRuntime(
  cohort: ManagedCohort,
  root: string,
  environment: () => NodeJS.ProcessEnv,
  offline = false,
): Promise<typeof execute> {
  const major = cohort.schemaVersion === 3 ? 26 : 24;
  const env = environment();
  const node = await canonicalRuntimeFile(
    env[`AGENT_TEAMS_DOCS_UPGRADE_NODE${major}_EXECUTABLE`],
    `Node ${major}`,
  );
  const corepack = await canonicalRuntimeFile(
    env["AGENT_TEAMS_DOCS_UPGRADE_COREPACK_ENTRYPOINT"],
    "Corepack entrypoint",
  );
  const result = await execute(
    node,
    [
      "--input-type=module",
      "--eval",
      "console.log(JSON.stringify({node:process.versions.node,platform:process.platform,architecture:process.arch}))",
    ],
    root,
  );
  assertRuntimeObservation(JSON.parse(result.stdout), major);
  const childEnvironment: NodeJS.ProcessEnv = {
    ...env,
    PATH: `${dirname(node)}${delimiter}${env["PATH"] ?? ""}`,
  };
  const run: typeof execute = (executable, args, cwd, codes, childEnv) =>
    execute(
      executable === "corepack" || executable === process.execPath ? node : executable,
      executable === "corepack" ? [corepack, ...args] : args,
      cwd,
      codes,
      {
        ...childEnvironment,
        ...childEnv,
        PATH: `${dirname(node)}${delimiter}${(childEnv ?? env)["PATH"] ?? ""}`,
      },
    );
  const observedManifest = await readStableConsumerFile(
    root,
    "package.json",
    MAXIMUM_MANIFEST_BYTES,
    true,
  );
  if (observedManifest.state !== "file") {
    throw new Error("unreachable");
  }
  const manager = parseJsonRecord(Buffer.from(observedManifest.bytes).toString("utf8"))[
    "packageManager"
  ];
  const pin = pinnedPnpmVersion(manager);
  if (
    pin === undefined ||
    !(major === 26
      ? admitsManagedPnpm(pin)
      : /^11\.(?:1[7-9]|[2-9][0-9]|[1-9][0-9]{2,})\./u.test(pin))
  ) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_UPGRADE_RUNTIME_INVALID",
      "Managed migration packageManager is not an exact pnpm pin admitted by its runtime policy.",
    );
  }
  // With project selection disabled, pnpm must not inspect the consumer's
  // packageManager before the adapter can classify a wrong Corepack default.
  const probeUsesDefault = childEnvironment["COREPACK_ENABLE_PROJECT_SPEC"] === "0";
  const probeRoot = probeUsesDefault
    ? await mkdtemp(join(tmpdir(), "docs-managed-pnpm-version-probe-"))
    : root;
  try {
    const managerProbe = await run("corepack", ["pnpm", "--version"], probeRoot, [0], {
      ...childEnvironment,
      // pnpm's version fast path drops CLI ignore flags. Both supported env
      // spellings must forbid local/global hooks despite ambient false values.
      pnpm_config_ignore_pnpmfile: "true",
      PNPM_CONFIG_IGNORE_PNPMFILE: "true",
      ...(offline ? { COREPACK_ENABLE_NETWORK: "0" } : {}),
    });
    if (managerProbe.stdout.trim() !== pin) {
      throw new ConsumerIntegrationNodeError(
        "DOCS_CONSUMER_UPGRADE_RUNTIME_INVALID",
        "Observed pnpm differs from the exact consumer packageManager pin.",
      );
    }
  } finally {
    if (probeUsesDefault) {
      await rm(probeRoot, { recursive: true, force: true });
    }
  }
  return run;
}

/** Re-observe the selected physical runtime before CAS, without downloading or touching the consumer. */
export async function verifyManagedRuntimeSelection(
  cohort: ManagedCohort,
  packageManager: string,
  environment: () => NodeJS.ProcessEnv,
): Promise<void> {
  const root = await mkdtemp(join(tmpdir(), "docs-managed-runtime-preflight-"));
  try {
    await writeFile(join(root, "package.json"), JSON.stringify({ private: true, packageManager }), {
      flag: "wx",
      mode: 0o600,
    });
    await managedUpgradeRuntime(cohort, root, environment, true);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
