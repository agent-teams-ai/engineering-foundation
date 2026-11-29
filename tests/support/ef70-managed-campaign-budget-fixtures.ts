import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { linkSync, lstatSync, mkdirSync, truncateSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const campaignTools = new URL("../../tools/ef70-managed-campaign/", import.meta.url);
const mebibyte = 1024 * 1024;

function observationEnvironment(runner: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GITHUB_ACTIONS: "true",
    GITHUB_REPOSITORY: "agent-teams-ai/extension-foundation",
    GITHUB_REPOSITORY_ID: "1333298097",
    GITHUB_EVENT_NAME: "push",
    GITHUB_REF: "refs/heads/docs/coordinated-module-foundation-20261126",
    GITHUB_RUN_ID: "1",
    GITHUB_RUN_ATTEMPT: "1",
    RUNNER_TEMP: runner,
    EF_CAMPAIGN_OUTPUT: join(runner, "ef70-evidence-1-1", "capture"),
  };
}

export function retainedJournalFixture(root: string, count: number): ReadonlyMap<string, string> {
  const expected = new Map<string, string>();
  // The original run captured 112 retired journals (largest: 443,761 bytes)
  // before its local census failed. This independent fixture models both admitted
  // terminal names for each journal at that size, not controller execution.
  for (let index = 0; index < count; index += 1) {
    const token = `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
    const names = [
      `.agent-teams-local/.foundation-retired-evidence-/${token}/owned-temporary`,
      `.agent-teams-local/scaffolding-transaction.json.completed-known-file-evidence/${token}/evidence`,
    ];
    const content = Buffer.from(
      JSON.stringify({
        schemaVersion: 6,
        format: "agent-teams.repository-mutation.transaction-envelope/v1",
        state: "APPLYING",
        payloadKind: "agent-teams.repository-mutation.known-file-journal/v1",
        payload: {
          schemaVersion: 1,
          operations: Array.from({ length: 6 }, (_, i) => ({ index: i })),
        },
        fixtureJournal: index,
      }).padEnd(443_760, " ") + "\n",
    );
    assert.equal(content.length, 443_761);
    const hash = `sha256:${createHash("sha256").update(content).digest("hex")}`;
    for (const name of names) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      expected.set(name, hash);
    }
    writeFileSync(join(root, names[0]!), content, { mode: 0o600 });
    linkSync(join(root, names[0]!), join(root, names[1]!));
  }
  return expected;
}

export function captureLocalEvidence(runner: string, root: string) {
  const initialize = new URL("owned-root.ts", campaignTools).href;
  const observer = new URL("stage-b/refusal-evidence.ts", campaignTools).href;
  // This isolated child invokes only the real read-only snapshot function.
  // No controller, managed operation, provider or qualification is executed.
  const source = [
    `const { initializeCampaignRoots } = await import(${JSON.stringify(initialize)});`,
    "initializeCampaignRoots();",
    `const { localEvidence } = await import(${JSON.stringify(observer)});`,
    `console.log(JSON.stringify(localEvidence(${JSON.stringify(root)}, "local-evidence-before")));`,
  ].join("\n");
  return spawnSync(process.execPath, ["--input-type=module", "--eval", source], {
    env: observationEnvironment(runner),
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
    timeout: 60_000,
  });
}

export function sparseReportFixture(runner: string, count: number): string {
  const root = join(runner, "ef70-evidence-1-1");
  mkdirSync(root);
  for (let index = 0; index < count; index += 1) {
    const path = join(root, `retained-journal-${String(index).padStart(3, "0")}`);
    writeFileSync(path, "");
    truncateSync(path, 16 * mebibyte);
    const stat = lstatSync(path);
    assert(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1);
    assert(stat.blocks * 512 <= 4096, "Raw-budget fixtures must remain sparse");
  }
  writeFileSync(join(root, "observation.json"), '{"fixture":"raw-census-only"}\n');
  return root;
}

export function captureReport(runner: string, root: string) {
  return spawnSync(process.execPath, [fileURLToPath(new URL("report.ts", campaignTools)), root], {
    env: observationEnvironment(runner),
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
    timeout: 60_000,
  });
}
