import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { formatNodeReport } from "../../node-runner/application/run-feature-module-check.js";
import { projectQualitySourceTopology } from "../../quality-topology/application/project-quality-source-topology.js";
import {
  checkConsumerFeatureProfile,
  PROFILE_PATH,
  readFeatureProfile,
} from "./read-feature-profile.js";

const COVERAGE_PATH = "architecture/foundation/quality-source-coverage.yaml";
const TOPOLOGY_PATH = "architecture/foundation/quality-source-topology.json";
const USAGE = "Usage: agent-teams-feature-modules check | topology --check | topology --write\n";

async function check(root: string): Promise<number> {
  const { modules } = await checkConsumerFeatureProfile(root);
  let exitCode = 0;
  for (const { id, coverage, structuralReport } of modules) {
    for (const issue of coverage.issues) {
      process.stderr.write(`${id}: incomplete ${issue.code} ${issue.path}\n`);
    }
    if (coverage.status === "incomplete") {
      exitCode = 2;
    }
    if (structuralReport === undefined) {
      continue;
    }
    process.stdout.write(`${id}: ${formatNodeReport(structuralReport)}\n`);
    if (!structuralReport.ok && exitCode === 0) {
      exitCode = 1;
    }
  }
  return exitCode;
}

function sourcePolicy(profile: unknown): string {
  const declared =
    typeof profile === "object" && profile !== null && "topology" in profile
      ? profile.topology
      : undefined;
  if (
    typeof declared !== "object" ||
    declared === null ||
    !("sourcePolicy" in declared) ||
    typeof declared.sourcePolicy !== "string"
  ) {
    throw new TypeError("FMS profile: topology.sourcePolicy is required.");
  }
  return declared.sourcePolicy;
}

async function topology(root: string, mode: "--check" | "--write"): Promise<number> {
  // Never project facts from a profile that the check itself would refuse.
  await readFeatureProfile(root);
  const bytes = await Promise.all(
    [PROFILE_PATH, COVERAGE_PATH].map(async (path) => ({
      path,
      content: await readFile(join(root, path)),
    })),
  );
  const profile: unknown = JSON.parse(bytes[0]?.content.toString("utf8") ?? "");
  const derivedFrom = bytes.map(({ path, content }) => ({
    path,
    sha256: createHash("sha256").update(content).digest("hex"),
  }));
  const projected = projectQualitySourceTopology(profile, sourcePolicy(profile));
  const expected = `${JSON.stringify({ ...projected, derivedFrom }, null, 2)}\n`;
  const target = join(root, TOPOLOGY_PATH);
  if (mode === "--write") {
    await writeFile(target, expected);
    return 0;
  }
  if ((await readFile(target, "utf8")) === expected) {
    return 0;
  }
  process.stderr.write(
    "Quality topology is stale. Run agent-teams-feature-modules topology --write and review the diff.\n",
  );
  return 1;
}

async function dispatch(args: readonly string[], root: string): Promise<number> {
  const [command, mode, ...rest] = args;
  if (command === "check" && mode === undefined) {
    return check(root);
  }
  if (command === "topology" && (mode === "--check" || mode === "--write") && rest.length === 0) {
    return topology(root, mode);
  }
  process.stderr.write(USAGE);
  return 2;
}

/** Exit 1 reports findings; exit 2 reports incomplete coverage, invalid input or tooling failure. */
export async function runCli(args: readonly string[]): Promise<number> {
  try {
    return await dispatch(args, process.cwd());
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 2;
  }
}
