import { spawnSync } from "node:child_process";

import type {
  DocsProtocolQualificationRuntimeObservation,
  DocsProtocolQualificationRuntimeObserver,
} from "../../application-api.js";

const SEMVER =
  /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/u;

/** Only this lane needs a pnpm observation; the use case compares the exact release. */
function isNode26QualificationHost(): boolean {
  return (
    process.versions.node.startsWith("26.") &&
    process.platform === "linux" &&
    process.arch === "x64"
  );
}

function observeResolvedPnpmVersion(): string | undefined {
  if (!isNode26QualificationHost()) {
    return undefined;
  }
  // Observe the executable without claiming package-manager authority over cwd.
  const result = spawnSync("pnpm", ["--pm-on-fail=ignore", "--version"], {
    encoding: "utf8",
    timeout: 10_000,
    windowsHide: true,
  });
  if (result.error !== undefined || result.status !== 0 || result.signal !== null) {
    throw new Error("Qualification runtime could not observe the resolved pnpm executable.");
  }
  const version = result.stdout.trim();
  if (!SEMVER.test(version)) {
    throw new Error("Qualification runtime observed an invalid pnpm version.");
  }
  return version;
}

/**
 * Feature-local physical Node and resolved pnpm observation. Registry/canary
 * install, temporary-root, and cleanup orchestration remains with the Host.
 */
export function createNodeDocsProtocolQualificationRuntimeObserver(): DocsProtocolQualificationRuntimeObserver {
  return function observeNodeDocsProtocolQualificationRuntime(): DocsProtocolQualificationRuntimeObservation {
    const pnpmVersion = observeResolvedPnpmVersion();
    return Object.freeze({
      nodeVersion: process.versions.node,
      ...(pnpmVersion === undefined ? {} : { pnpmVersion }),
      platform: process.platform,
      architecture: process.arch,
    });
  };
}
