import { lstat, readFile, readdir, realpath } from "node:fs/promises";
import { join } from "node:path";
import { STANDARD } from "../../feature-model/domain/model.js";
import type { NodeReport } from "../../node-runner/application/run-feature-module-check.js";
import {
  decodeFeatureProfile,
  type DecodedFeatureProfile,
  type DecodedFeatureProfileModule,
  type FeatureProfile,
  type ProfileRootSelection,
} from "../application/decode-feature-profile.js";

export const PROFILE_PATH = "architecture/feature-module-standard.json";

async function readProfile(root: string): Promise<DecodedFeatureProfile> {
  const profile: unknown = JSON.parse(await readFile(join(root, PROFILE_PATH), "utf8"));
  return decodeFeatureProfile(profile, root, STANDARD);
}

/** Read a profile whose native configurations carry its full legacy check scope. */
export async function readFeatureProfile(root: string): Promise<FeatureProfile> {
  const profile = await readProfile(root);
  if (profile.modules.some(({ coverage }) => coverage !== undefined)) {
    throw new TypeError(
      "FMS profile: selected roots and delegated policies require checkConsumerFeatureProfile.",
    );
  }
  return profile;
}

export interface FeatureProfileCoverageIssue {
  readonly code:
    | "fms.profile-scope-unavailable"
    | "fms.profile-root-unclassified"
    | "fms.profile-root-unavailable"
    | "fms.profile-root-owner-unverified"
    | "fms.profile-use-edges-owner-unverified";
  readonly path: string;
  readonly scope?: "source" | "test";
  readonly owner?: string;
}

export interface FeatureProfileCoverageCheck {
  readonly status: "complete" | "incomplete";
  readonly canCheck: boolean;
  readonly issues: readonly FeatureProfileCoverageIssue[];
}

async function readSelectionEntries(directory: string) {
  try {
    if ((await lstat(directory)).isDirectory() && (await realpath(directory)) === directory) {
      return await readdir(directory, { withFileTypes: true });
    }
    return null;
  } catch {
    return null;
  }
}

async function checkSelection(
  root: string,
  selection: ProfileRootSelection,
  scope: "source" | "test",
): Promise<{ canCheck: boolean; issues: FeatureProfileCoverageIssue[] }> {
  const { anchor, checkedRoots, delegatedRoots } = selection;
  const entries = await readSelectionEntries(join(root, anchor));
  if (entries === null) {
    return {
      canCheck: false,
      issues: [{ code: "fms.profile-scope-unavailable", path: anchor, scope }],
    };
  }

  const checked = new Set(checkedRoots);
  const delegated = new Map(delegatedRoots.map(({ path, owner }) => [path, owner]));
  const observed = new Map(entries.map((entry) => [anchor + "/" + entry.name, entry]));
  const issues: FeatureProfileCoverageIssue[] = [];
  let canCheck = true;
  for (const path of [...observed.keys()].toSorted()) {
    if (!checked.has(path) && !delegated.has(path)) {
      issues.push({ code: "fms.profile-root-unclassified", path, scope });
    }
  }
  for (const path of checked) {
    if (observed.get(path)?.isDirectory() !== true) {
      issues.push({ code: "fms.profile-root-unavailable", path, scope });
      canCheck = false;
    }
  }
  for (const [path, owner] of delegated) {
    if (observed.get(path)?.isDirectory() !== true) {
      issues.push({ code: "fms.profile-root-unavailable", path, scope });
    } else {
      issues.push({ code: "fms.profile-root-owner-unverified", path, scope, owner });
    }
  }
  return { canCheck, issues };
}

/** Confirm declared selection coverage without executing a configuration or a delegated owner. */
async function checkFeatureProfileCoverage(
  module: DecodedFeatureProfileModule,
): Promise<FeatureProfileCoverageCheck> {
  const { coverage, config } = module;
  if (coverage === undefined) {
    return { status: "complete", canCheck: true, issues: [] };
  }

  const checks: { canCheck: boolean; issues: FeatureProfileCoverageIssue[] }[] = [];
  const root = await realpath(config.consumerRoot).catch(() => null);
  for (const [scope, selection] of [
    ["source", coverage.source],
    ["test", coverage.tests],
  ] as const) {
    if (selection === undefined) {
      continue;
    }
    checks.push(
      root === null
        ? {
            canCheck: false,
            issues: [{ code: "fms.profile-scope-unavailable", path: selection.anchor, scope }],
          }
        : await checkSelection(root, selection, scope),
    );
  }
  const issues = checks.flatMap((check) => check.issues);
  if (coverage.delegatedUseEdges !== undefined) {
    const { policyPath, capability } = coverage.delegatedUseEdges;
    issues.push({
      code: "fms.profile-use-edges-owner-unverified",
      path: policyPath,
      owner: capability,
    });
  }
  return {
    status: issues.length === 0 ? "complete" : "incomplete",
    canCheck: checks.every((check) => check.canCheck),
    issues,
  };
}

export interface ConsumerFeatureProfileCheck {
  readonly modules: readonly {
    readonly id: string;
    readonly coverage: FeatureProfileCoverageCheck;
    readonly structuralReport?: NodeReport;
  }[];
}

/** Check a canonical profile and return structural findings together with coverage. */
export async function checkConsumerFeatureProfile(
  root: string,
): Promise<ConsumerFeatureProfileCheck> {
  const { modules } = await readProfile(root);
  const { checkFeatureModuleOnDisk } =
    await import("../../node-runner/composition/check-feature-module-on-disk.js");
  const checked: ConsumerFeatureProfileCheck["modules"][number][] = [];
  for (const module of modules) {
    const { id, config } = module;
    const coverage = await checkFeatureProfileCoverage(module);
    checked.push(
      coverage.canCheck
        ? { id, coverage, structuralReport: await checkFeatureModuleOnDisk(config) }
        : { id, coverage },
    );
  }
  return { modules: checked };
}
