import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseDocument } from "yaml";
import { row } from "./campaign-io.ts";
import { list } from "../ef70-managed-adoption/files.ts";
import { followupPreflightSteps } from "../ef70-managed-adoption/followup-preflight.ts";
import {
  admitTargetPreparation,
  assertPreparationRun,
  renderTargetPreparationCaller,
  targetPreparationWorkflow,
  validateTargetProjection,
} from "./target-installation-contract.ts";
import {
  admitTargetInstallationWitness,
  validateTargetInstallationProvider,
} from "./target-installation-provider.ts";
import { validateTargetInstallationEvidence } from "./target-installation-evidence.ts";
import {
  targetEvidenceFixture,
  targetProjectionFixture,
  targetProviderFixture,
  targetSelectionFixture,
} from "./target-installation-fixtures.ts";

function yaml(source: string) {
  const document = parseDocument(source, { uniqueKeys: true });
  assert.equal(document.errors.length, 0);
  return row(document.toJS({ maxAliasCount: 0 }), "Workflow document");
}
void test("target preparation admits exact non-null inputs without creating accepted authority", () => {
  const selection = targetSelectionFixture();
  assert.deepEqual(admitTargetPreparation(selection), selection);
  for (const mutation of [
    null,
    { ...selection, acceptedTarget: {} },
    { ...selection, authorityRevision: "0".repeat(40) },
    { ...selection, preflightRunId: "0" },
    { ...selection, selectedLockDigest: null },
  ]) {
    assert.throws(() => admitTargetPreparation(mutation));
  }
  const fixture = targetProviderFixture();
  assert.deepEqual(admitTargetInstallationWitness(fixture.witness), fixture.witness);
  assert.throws(() => admitTargetInstallationWitness({ ...fixture.witness, attempt: "2" }));
});
void test("immutable installer caller and reusable workflow grant the same minimal read permissions", () => {
  const selection = targetSelectionFixture();
  const caller = yaml(renderTargetPreparationCaller(selection));
  const reusable = yaml(
    readFileSync(new URL("../../" + targetPreparationWorkflow, import.meta.url), "utf8"),
  );
  assert.deepEqual(caller["permissions"], { contents: "read", actions: "read", checks: "read" });
  assert.deepEqual(reusable["permissions"], caller["permissions"]);
  assert.deepEqual(Object.keys(row(reusable["on"], "Reusable triggers")), ["workflow_call"]);
  const callerJob = row(row(caller["jobs"], "Caller jobs")["prepare-target"], "Caller job");
  assert.equal(
    callerJob["uses"],
    "agent-teams-ai/engineering-foundation/" +
      targetPreparationWorkflow +
      "@" +
      selection.producerRevision,
  );
  assert.equal(
    row(callerJob["with"], "Exact caller inputs")["selection_json"],
    JSON.stringify(selection),
  );
  const steps = list(
    row(row(reusable["jobs"], "Jobs")["target-installation"], "Job")["steps"],
    "Steps",
  ).map((value) => row(value, "Step"));
  const before = steps.findIndex(
    (step) => step["name"] === "Authenticate immutable preparation inputs before installation",
  );
  const install = steps.findIndex(
    (step) => step["name"] === "Install the exact qualified producer profile",
  );
  const provision = steps.findIndex(
    (step) => step["name"] === "Provision the published current managed pnpm",
  );
  const execute = steps.findIndex(
    (step) => step["name"] === "Observe online and fresh offline target installations",
  );
  const central = steps.findIndex(
    (step) => step["name"] === "Install the exact accepted Central policy dependencies",
  );
  assert(
    before >= 0 &&
      before < install &&
      install < central &&
      central < provision &&
      provision < execute,
  );
  const centralManager = steps.find((step) => step["id"] === "central-pnpm");
  assert(centralManager !== undefined);
  assert.equal(row(centralManager["with"], "Central manager inputs")["version"], "11.18.0");
  assert.equal(row(centralManager["with"], "Central manager inputs")["install"], false);
  assert.match(String(steps[central]!["run"]), /prepare-target-installation\.ts authority/u);
  assert.match(String(steps[central]!["run"]), /^env -u NODE_PATH /u);
  assert.match(String(steps[execute]!["run"]), /^env -u NODE_PATH /u);
  assert.match(String(steps[provision]!["run"]), /scripts\/provision-current-managed-pnpm\.ts/u);
});
void test("target preparation is part of the preserved shared nine-gate and H1 regression routes", () => {
  for (const path of ["ef70-committed-recovery.yml", "ef70-managed-campaign.yml"]) {
    const source = readFileSync(
      new URL("../../.github/workflows/" + path, import.meta.url),
      "utf8",
    );
    assert.match(source, /target-installation\.test\.ts/u);
    assert.match(source, /Check the complete actual committed delta/u);
    assert.match(source, /Run the unchanged required fast route/u);
    if (path === "ef70-committed-recovery.yml") {
      const workflow = yaml(source);
      const steps = list(
        row(row(workflow["jobs"], "Jobs")["producer-preflight"], "Producer job")["steps"],
        "Steps",
      ).map((value) => row(value, "Step"));
      for (const name of followupPreflightSteps) {
        assert.equal(steps.filter((step) => step["name"] === name).length, 1);
      }
    }
  }
});
void test("pre-installation graph imports with all external package resolutions refused", () => {
  const code =
    "import {registerHooks} from 'node:module';registerHooks({resolve(s,c,n){if(!s.startsWith('node:')&&!s.startsWith('.')&&!s.startsWith('file:')&&!s.startsWith('/'))throw Error('External preinstall import: '+s);return n(s,c);}});await import(" +
    JSON.stringify(new URL("./prepare-target-installation.ts", import.meta.url).href) +
    ");";
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", code], {
    encoding: "utf8",
    timeout: 30_000,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  assert.equal(result.status, 0, result.stderr);
});
void test("qualified target projection refuses policy, runtime, cohort and original digest drift", () => {
  const selection = targetSelectionFixture();
  assert.doesNotThrow(() => validateTargetProjection(targetProjectionFixture(), selection));
  for (const [key, value] of [
    ["lifecycleState", "PUBLISHED_UNQUALIFIED"],
    ["recordDigest", "sha256:" + "0".repeat(64)],
    ["canaryRepositoryIds", []],
    ["cohortId", "docs-2026-10-03-stable31"],
  ] as const) {
    assert.throws(() =>
      validateTargetProjection({ ...targetProjectionFixture(), [key]: value }, selection),
    );
  }
});
void test("original provider intake requires distinct actual caller, producer, original run and App", () => {
  const f = targetProviderFixture();
  assert.doesNotThrow(() => validateTargetInstallationProvider(f.witness, f.observed));
  for (const [key, value] of [
    ["run_attempt", 2],
    ["head_sha", f.witness.selection.producerRevision],
    ["path", targetPreparationWorkflow],
    ["event", "workflow_dispatch"],
    ["conclusion", "failure"],
  ] as const) {
    const changed = targetProviderFixture();
    changed.observed.run[key] = value;
    assert.throws(() => validateTargetInstallationProvider(changed.witness, changed.observed));
  }
  const wrongApp = targetProviderFixture();
  row(wrongApp.check["app"], "App")["id"] = 1;
  assert.throws(() => validateTargetInstallationProvider(wrongApp.witness, wrongApp.observed));
  const wrongProducer = targetProviderFixture();
  row(list(wrongProducer.observed.run["referenced_workflows"], "Refs")[0], "Ref")["sha"] =
    "e".repeat(40);
  assert.throws(() =>
    validateTargetInstallationProvider(wrongProducer.witness, wrongProducer.observed),
  );
});
void test("provider intake refuses every missing or skipped installer gate", () => {
  for (const mode of ["missing", "skipped"]) {
    const baseline = targetProviderFixture();
    for (const step of list(baseline.job["steps"], "Steps")) {
      const changed = targetProviderFixture(),
        name = row(step, "Step")["name"];
      const steps = list(changed.job["steps"], "Steps").map((value) => row(value, "Step"));
      if (mode === "missing") {
        changed.job["steps"] = steps.filter((value) => value["name"] !== name);
      } else {
        steps.find((value) => value["name"] === name)!["conclusion"] = "skipped";
      }
      assert.throws(() => validateTargetInstallationProvider(changed.witness, changed.observed));
    }
  }
});
void test("provider intake refuses substituted artifact provenance, digest and size", () => {
  for (const [key, value] of [
    ["id", 99],
    ["expired", true],
    ["digest", "sha256:" + "9".repeat(64)],
    ["size_in_bytes", 101],
    ["name", "historical-artifact"],
  ] as const) {
    const changed = targetProviderFixture();
    changed.observed.artifact[key] = value;
    assert.throws(() => validateTargetInstallationProvider(changed.witness, changed.observed));
  }
});
void test("actual preparation run is required in progress before effects", () => {
  const fixture = targetProviderFixture();
  assert.throws(() =>
    assertPreparationRun(
      fixture.observed.run,
      fixture.witness.callerRevision,
      fixture.witness.runId,
      fixture.witness.selection,
      false,
    ),
  );
  Object.assign(fixture.observed.run, { status: "in_progress", conclusion: null });
  assert.doesNotThrow(() =>
    assertPreparationRun(
      fixture.observed.run,
      fixture.witness.callerRevision,
      fixture.witness.runId,
      fixture.witness.selection,
      false,
    ),
  );
});
void test("complete synthetic installation evidence validates without asserting authority", () => {
  const f = targetEvidenceFixture();
  const result = validateTargetInstallationEvidence(f.archive, f.witness);
  assert.equal(result["acceptedTarget"], null);
  assert.equal(result["managedCampaignExecuted"], false);
});
void test("partial online-only, killed offline, or changed original identities never qualify", () => {
  for (const [key, value] of [
    ["offlineExitCode", -9],
    ["onlineExitCode", 1],
    ["acceptedTarget", {}],
    ["sourceRevision", "f".repeat(40)],
    ["callerRevision", "a".repeat(40)],
    ["installedPackageCount", 334],
  ] as const) {
    const f = targetEvidenceFixture();
    f.complete[key] = value;
    f.seal();
    assert.throws(() => validateTargetInstallationEvidence(f.archive, f.witness));
  }
});
void test("retained file bytes, full census and raw command streams are independently checked", () => {
  const changed = targetEvidenceFixture();
  changed.files.set("raw/installation-online-install.stdout", Buffer.from("substituted stdout"));
  changed.seal();
  assert.throws(
    () => validateTargetInstallationEvidence(changed.archive, changed.witness),
    /stream digest|strictly equal/u,
  );
  const missing = targetEvidenceFixture();
  missing.files.delete("online-installation.json");
  assert.throws(() => validateTargetInstallationEvidence(missing.archive, missing.witness));
  const foreign = targetEvidenceFixture();
  foreign.files.set("unaccounted.json", Buffer.from("{}"));
  assert.throws(
    () => validateTargetInstallationEvidence(foreign.archive, foreign.witness),
    /census/u,
  );
});
void test("fresh offline argv, signals, installed census and archive bytes reject substitutions", () => {
  const cases: readonly [string, (value: Record<string, unknown>) => void][] = [
    [
      "raw/installation-offline-install.json",
      (value) => {
        value["signal"] = "SIGKILL";
      },
    ],
    [
      "raw/installation-offline-install.json",
      (value) => {
        value["args"] = list(value["args"], "Args").filter((arg) => arg !== "--offline");
      },
    ],
    [
      "raw/installation-online-install.json",
      (value) => {
        value["args"] = list(value["args"], "Args").filter(
          (arg) => arg !== "--strict-peer-dependencies",
        );
      },
    ],
    [
      "offline-installation.json",
      (value) => {
        value["packages"] = [];
      },
    ],
    [
      "retirement-complete.json",
      (value) => {
        value["freshOffline"] = false;
      },
    ],
    [
      "archive-4-inventory.json",
      (value) => {
        value["digest"] = "sha256:" + "9".repeat(64);
      },
    ],
  ];
  for (const [path, mutate] of cases) {
    const f = targetEvidenceFixture();
    f.mutateJson(path, mutate);
    f.seal();
    assert.throws(() => validateTargetInstallationEvidence(f.archive, f.witness));
  }
});
void test("Central policy requires its own real frozen dependency phase and manager identity", () => {
  const missing = targetEvidenceFixture();
  missing.files.delete("central-installation.json");
  missing.seal();
  assert.throws(() => validateTargetInstallationEvidence(missing.archive, missing.witness));
  const cases: readonly [string, (value: Record<string, unknown>) => void][] = [
    [
      "central-manager.json",
      (value) => {
        value["packageManager"] = "pnpm@11.24.0";
      },
    ],
    [
      "raw/authority-central-metadata-install.json",
      (value) => {
        value["status"] = 1;
      },
    ],
    [
      "central-installation.json",
      (value) => {
        value["authorityRevision"] = "e".repeat(40);
      },
    ],
    [
      "central-owner-runtime.json",
      (value) => {
        value["actualOwnerImportAndSchemaValidation"] = false;
      },
    ],
    [
      "central-owner-runtime.json",
      (value) => {
        value["ajvEntry"] = "/foreign/producer/node_modules/ajv/dist/2020.js";
      },
    ],
  ];
  for (const [path, mutate] of cases) {
    const f = targetEvidenceFixture();
    f.mutateJson(path, mutate);
    f.seal();
    assert.throws(() => validateTargetInstallationEvidence(f.archive, f.witness));
  }
});
