import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { successorRow, type SuccessorRow as Row } from "./controller-successor-inputs.ts";
import { validateActualH1Evidence } from "./followup-h1-evidence.ts";
import {
  assertSnapshotPreparation,
  requireAcceptedH1Selection,
  type AcceptedH1Selection,
} from "./followup-selection.ts";
import { contracts } from "./refusal-expectations.ts";
import {
  readPreparedSuccessorInputs,
  type QualifiedSuccessorTarget,
} from "./successor-selection.ts";

const inputs = readPreparedSuccessorInputs();
const sha = (byte: string) => byte.repeat(40);
const digest = (byte: string) => "sha256:" + byte.repeat(64);
const hash = (bytes: Uint8Array) => "sha256:" + createHash("sha256").update(bytes).digest("hex");
const parsedArchives: unknown = JSON.parse(
  readFileSync(
    new URL("./successor-controller-0.10.1/controller-archive-integrity.json", import.meta.url),
    "utf8",
  ),
);
assert(Array.isArray(parsedArchives));
const published = parsedArchives.map((entry: unknown) =>
  successorRow(entry, "Published test input"),
);
const selectedBase: AcceptedH1Selection = {
  runId: "991",
  attempt: 1,
  hostRevision: sha("a"),
  harnessRevision: sha("b"),
  harnessTree: sha("c"),
  preflightRunId: "992",
  artifactId: "993",
  artifactDigest: digest("d"),
  completionDigest: digest("e"),
};
const target: QualifiedSuccessorTarget = {
  authorityRevision: sha("d"),
  cohortId: "docs-2026-12-01-stable38",
  candidateDigest: digest("1"),
  recordDigest: digest("2"),
  qualificationEventDigest: digest("3"),
  closureDigest: digest("4"),
  selectedLockDigest: digest("5"),
  installedPackageCount: 400,
};

// Synthetic boundary observations only. No GitHub run, controller, install, campaign or receipt is executed.
function fixtureStore() {
  const prefix = "ef70-evidence-991-1/",
    root = "/synthetic/" + prefix.slice(0, -1);
  const files = new Map<string, Buffer>();
  const put = (name: string, value: unknown) =>
    files.set(prefix + name, Buffer.from(JSON.stringify(value) + "\n"));
  const json = (name: string): Row =>
    successorRow(JSON.parse(files.get(prefix + name)!.toString("utf8")), name);
  const selection = (name: string) => ({
    path: root + "/" + name,
    sha256: hash(files.get(prefix + name)!),
  });
  return { prefix, root, files, put, json, selection };
}

type FixtureStore = ReturnType<typeof fixtureStore>;
type FixtureAdd = (name: string, kind: string, label: string) => void;

function fixtureBootstrap({ root, put }: FixtureStore): Row {
  const bootstrap: Row = {
    schemaVersion: 1,
    evidenceRoot: root,
    sourceRevision: inputs.frame["sourceRevision"],
    sourceTree: inputs.frame["sourceTree"],
    hostRevision: selectedBase.hostRevision,
    harnessRevision: selectedBase.harnessRevision,
    harnessTree: selectedBase.harnessTree,
    authorityRevision: target.authorityRevision,
    hostRepository: "agent-teams-ai/extension-foundation",
    hostRepositoryId: 1333298097,
    candidate: { sha256: target.candidateDigest },
    targetLock: { sha256: target.selectedLockDigest },
    producerPreflight: { runId: "992", attempt: 1, head: selectedBase.harnessRevision },
    controllerArchivesVerification: structuredClone(published),
  };
  put("bootstrap-result.json", bootstrap);
  put("bootstrap/qualified-projection.json", {
    schemaVersion: 3,
    cohortId: target.cohortId,
    recordDigest: target.recordDigest,
    qualificationEventDigest: target.qualificationEventDigest,
    canaryRepositoryIds: ["1333298097"],
    runtime: {
      runtimeClosure: { digest: target.closureDigest },
      policy: inputs.frame["expectedPolicy"],
      qualificationRuntime: { pnpmVersion: "11.24.0" },
    },
  });
  put("orchestration/campaign-start.json", {
    hostRevision: selectedBase.hostRevision,
    harnessRevision: selectedBase.harnessRevision,
    hostRun: "991",
    hostAttempt: "1",
  });
  return bootstrap;
}

function fixtureAdd(
  { root, prefix, files, put, selection }: FixtureStore,
  calls: Row[],
  refusals: Row[],
): FixtureAdd {
  return (name: string, kind: string, label: string) => {
    const output = `case-${name}/${calls.length + 1}-${label}`;
    const result: Row = {};
    if (kind === "refusal") {
      const contract = contracts[label as keyof typeof contracts];
      const command =
        contract.operation === "prepare"
          ? "upgrade"
          : contract.operation === "restore-committed"
            ? "restore"
            : contract.operation;
      const status = contract.code === "DOCS_CONSUMER_EXECUTION_FAILURE" ? 3 : 1;
      const leased = [
        "foreign-image",
        "completed-republish",
        "host-overlap",
        "stale-current-head",
      ].includes(label);
      const delta: Row = {
        state: leased ? "released-lease-retained" : "unchanged",
        priorEvidenceUnchanged: true,
        addedPaths: [],
      };
      if (leased) {
        const owner = {
          host: "synthetic",
          kind: "active",
          pid: 1234,
          schemaVersion: 1,
          token: "c807324a-347e-48f7-90a9-988cc5e1efbc",
        };
        const raw =
          "local-evidence-after/.agent-teams-local/foundation-operation-lock.completed-evidence/released." +
          owner.token +
          "/evidence";
        put(output + "/" + raw, owner);
        delta["retirement"] = {
          owner,
          rawEvidence: raw,
          sha256: hash(files.get(prefix + output + "/" + raw)!),
          pidIndependentlyObserved: true,
          spawnedChildPid: 1234,
        };
        put(output + "/actual-child.json", { pid: 1234, signal: null, error: null, status });
      }
      Object.assign(result, {
        evidenceClass: "actual-published-controller-admission-refusal",
        refusalCase: label,
        operation: contract.operation,
        status,
        envelope: {
          command: "consumer." + command,
          outcome: "blocked",
          issues: [
            {
              code: contract.code,
              severity: "error",
              subject: command,
              message: contract.messages[0],
            },
          ],
        },
        trackedImagesUnchanged: true,
        priorLocalEvidenceUnchanged: true,
        proofsUnchanged: true,
        publicBarrier: "idle",
        spawnedChildPid: 1234,
        localEvidenceUnchanged: !leased,
        localEvidenceDelta: delta,
      });
      refusals.push({ case: label });
    }
    const path = output + "/result.json";
    put(path, result);
    calls.push({
      case: name,
      kind,
      label,
      output: root + "/" + output,
      status: 0,
      result: selection(path),
    });
    if (["cold", "cold-committed", "activation-failure"].includes(kind)) {
      const stem = `orchestration/${name}-${output.split("/").at(-1)!}-reconcile`;
      put(stem + "-complete.json", {
        [kind === "activation-failure" ? "failureOutput" : "coldOutput"]: root + "/" + output,
      });
      put(stem + "-processes-final.json", {
        livePrior: [],
        ownedCwd: [],
        unresolvedCwd: [],
        observer: {
          violation: null,
          retentionFailure: null,
          unresolvedHelperAttempts: [],
          separateAttemptRecordsConfigured: true,
        },
      });
    }
  };
}

function populateFixtureCalls(add: FixtureAdd): void {
  const refusalIds = Object.keys(contracts);
  for (const name of refusalIds.filter(
    (id) => !["host-overlap", "stale-current-head", "stale-current-digest"].includes(id),
  )) {
    add("o", "refusal", name);
  }
  for (let i = 0; i < 5; i++) {
    add("o", "driver", "operation-" + i);
  }
  for (const name of ["f", "l"]) {
    add(name, "cold", "cold");
    for (let i = 0; i < 4; i++) {
      add(name, "driver", "operation-" + i);
    }
  }
  for (const name of ["host-overlap", "stale-current-head", "stale-current-digest"]) {
    add("c", "refusal", name);
  }
  for (let i = 0; i < 5; i++) {
    add("c", "driver", "operation-" + i);
  }
  add("cc", "cold-committed", "cold-committed-restore");
  add("cc", "driver", "restore");
  for (const [name, count] of [
    ["m1", 2],
    ["m2", 4],
  ] as const) {
    add(name, "cold", "cold");
    add(name, "activation-failure", "activation-failure");
    for (let i = 0; i < count; i++) {
      add(name, "driver", "operation-" + i);
    }
  }
}

function fixtureProvider() {
  const repo = { id: 1333298097, full_name: "agent-teams-ai/extension-foundation" };
  const run: Row = {
    id: 991,
    run_attempt: 1,
    head_sha: selectedBase.hostRevision,
    status: "completed",
    conclusion: "success",
    event: "push",
    head_branch: "docs/coordinated-module-foundation-20261126",
    path: ".github/workflows/ef70-published-campaign-qualification.yml",
    repository: repo,
    head_repository: repo,
    referenced_workflows: [
      {
        path:
          "agent-teams-ai/engineering-foundation/.github/workflows/ef70-managed-campaign.yml@" +
          selectedBase.harnessRevision,
        sha: selectedBase.harnessRevision,
      },
    ],
  };
  const steps = [
    "Install the exact producer harness dependencies",
    "Verify actual preflight and authenticate published prerequisites",
    "Execute seven actual chains and fifteen refusing boundaries",
    "Emit bounded actual evidence for read-only observation",
    "Retain actual diagnostics and campaign evidence",
  ].map((name) => ({ name, status: "completed", conclusion: "success" }));
  const jobs: Row = {
    total_count: 1,
    jobs: [
      {
        name: "ef70-published-controller-campaign",
        status: "completed",
        conclusion: "success",
        head_sha: selectedBase.hostRevision,
        steps,
      },
    ],
  };
  const artifact: Row = {
    id: 993,
    expired: false,
    digest: selectedBase.artifactDigest,
    size_in_bytes: 100,
    name: `ef70-managed-campaign-${selectedBase.hostRevision}-991-1`,
    workflow_run: {
      id: 991,
      head_sha: selectedBase.hostRevision,
      head_branch: "docs/coordinated-module-foundation-20261126",
      repository_id: 1333298097,
      head_repository_id: 1333298097,
    },
  };
  return { run, jobs, artifact };
}

function fixture() {
  const store = fixtureStore();
  const { prefix, root, files, put, json, selection } = store;
  const bootstrap = fixtureBootstrap(store);
  const names = ["o", "f", "l", "c", "cc", "m1", "m2"];
  const markers = names.map((name) => {
    const path = `orchestration/case-${name}-complete.json`;
    put(path, { case: name });
    return selection(path);
  });
  const calls: Row[] = [],
    refusals: Row[] = [];
  populateFixtureCalls(fixtureAdd(store, calls, refusals));
  const complete: Row = {
    schemaVersion: 1,
    evidenceClass: "actual-published-controller-disposable-campaign",
    sourceRevision: inputs.frame["sourceRevision"],
    authorityRevision: target.authorityRevision,
    cases: names,
    markers,
    calls,
    refusals,
    qualifiedAdoptionClaim: false,
    enrollmentObservedClaim: false,
    canaryClaim: false,
  };
  const { run, jobs, artifact } = fixtureProvider();
  const validate = () => {
    put("orchestration/campaign-complete.json", complete);
    const selected = {
      ...selectedBase,
      completionDigest: hash(files.get(prefix + "orchestration/campaign-complete.json")!),
    };
    return validateActualH1Evidence(
      selected,
      {
        run,
        jobs,
        artifact,
        archive: {
          digest: selected.artifactDigest,
          bytes: 100,
          members: [...files.keys()],
          read: (path) => files.get(path)!,
        },
      },
      inputs,
      target,
      published,
    );
  };
  const rewriteCall = (call: Row, change: (value: Row) => void) => {
    const path = String(successorRow(call["result"], "Result")["path"]).slice(root.length + 1);
    const value = json(path);
    change(value);
    put(path, value);
    call["result"] = selection(path);
  };
  return {
    validate,
    complete,
    calls,
    files,
    prefix,
    root,
    json,
    put,
    run,
    jobs,
    artifact,
    bootstrap,
    rewriteCall,
  };
}

test("followup rejects the committed null H1 before any campaign intake", () => {
  const value: unknown = JSON.parse(
    readFileSync(new URL("./followup-selection.json", import.meta.url), "utf8"),
  );
  assert.throws(() => requireAcceptedH1Selection(value, inputs), /EF70_FOLLOWUP_H1_PENDING/u);
});
test("synthetic complete census admits 47 calls, seven chains, fifteen exact refusals, four leases and seven settlements", () => {
  assert.deepEqual(Object.values(fixture().validate()).slice(0, 5), [47, 7, 15, 4, 7]);
});
test("nineteen completed calls cannot qualify the historical partial attempt", () => {
  const f = fixture();
  f.complete["calls"] = f.calls.slice(0, 19);
  assert.throws(f.validate, /Partial H1/u);
});
test("a duplicate operation cannot fill a missing call", () => {
  const f = fixture();
  f.calls[3] = f.calls[2]!;
  assert.throws(f.validate);
});
test("missing retained case marker rejects despite overall successful run", () => {
  const f = fixture();
  f.files.delete(f.prefix + "orchestration/case-cc-complete.json");
  assert.throws(f.validate, /Missing original H1/u);
});
test("an HTTP transport failure is not a selected owner refusal", () => {
  const f = fixture();
  f.rewriteCall(f.calls[0]!, (value) => {
    const issue = successorRow(
      (successorRow(value["envelope"], "Envelope")["issues"] as unknown[])[0],
      "Issue",
    );
    issue["message"] = "HTTP 403 Forbidden";
  });
  assert.throws(f.validate);
});
test("lease retirement needs the actual spawned child, not an unrelated owner", () => {
  const f = fixture();
  f.rewriteCall(
    f.calls.find((call) => call["label"] === "foreign-image")!,
    (value) => {
      const retirement = successorRow(
        successorRow(value["localEvidenceDelta"], "Delta")["retirement"],
        "Retirement",
      );
      successorRow(retirement["owner"], "Owner")["pid"] = 999;
    },
  );
  assert.throws(f.validate);
});
test("unresolved helper custody cannot be counted as settlement", () => {
  const f = fixture();
  const name = [...f.files.keys()]
    .find((key) => key.endsWith("-processes-final.json"))!
    .slice(f.prefix.length);
  const observed = f.json(name);
  successorRow(observed["observer"], "Observer")["unresolvedHelperAttempts"] = [1];
  f.put(name, observed);
  assert.throws(f.validate);
});
test("official skipped campaign step and a later attempt both reject", () => {
  const f = fixture();
  const job = successorRow((f.jobs["jobs"] as unknown[])[0], "Job");
  successorRow((job["steps"] as unknown[])[2], "Step")["conclusion"] = "skipped";
  assert.throws(f.validate);
  const other = fixture();
  other.run["run_attempt"] = 2;
  assert.throws(other.validate);
});
test("original EF caller path and Engineering reusable path are distinct authenticated bindings", () => {
  const wrongCaller = fixture();
  wrongCaller.run["path"] = ".github/workflows/ef70-managed-campaign.yml";
  assert.throws(wrongCaller.validate);
  const wrongReusable = fixture();
  successorRow((wrongReusable.run["referenced_workflows"] as unknown[])[0], "Reusable")["path"] =
    "agent-teams-ai/engineering-foundation/.github/workflows/ef70-published-campaign-qualification.yml@" +
    "b".repeat(40);
  assert.throws(wrongReusable.validate);
});
test("wrong published controller or archive identity rejects", () => {
  const f = fixture();
  const archives = f.bootstrap["controllerArchivesVerification"] as Row[];
  archives.find((entry) => entry["name"] === "@agent-teams/docs-protocol-agent-teams")!["version"] =
    "0.8.0";
  f.put("bootstrap-result.json", f.bootstrap);
  assert.throws(f.validate);
});
test("source snapshot identity cannot be replaced with a current caller or another physical root", () => {
  const source = {
    revision: String(inputs.frame["sourceRevision"]),
    tree: String(inputs.frame["sourceTree"]),
    identity: { root: "/actual/source", device: "1", inode: "2", birthtimeNs: "3" },
  };
  const preparation = {
    protocol: "agent-teams.managed-generation3-preparation/v1",
    sourceGeneration: 2,
    targetGeneration: 3,
    sourceRevision: source.revision,
    sourceTree: source.tree,
    consumer: source.identity,
  };
  assertSnapshotPreparation(preparation, source, sha("a"), inputs);
  assert.throws(() =>
    assertSnapshotPreparation(
      { ...preparation, sourceRevision: sha("a") },
      source,
      sha("a"),
      inputs,
    ),
  );
  assert.throws(() =>
    assertSnapshotPreparation(
      { ...preparation, consumer: { ...source.identity, root: "/another/root" } },
      source,
      sha("a"),
      inputs,
    ),
  );
  assert.throws(() =>
    assertSnapshotPreparation({ ...preparation, sourceGeneration: 3 }, source, sha("a"), inputs),
  );
});
