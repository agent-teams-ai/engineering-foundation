import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { posix } from "node:path";
import {
  successorRow,
  successorText,
  type SuccessorRow as Row,
} from "./controller-successor-inputs.ts";
import type { AcceptedH1Selection } from "./followup-selection.ts";
import type { PreparedSuccessorInputs, QualifiedSuccessorTarget } from "./successor-selection.ts";
import { contracts } from "./refusal-expectations.ts";

const caseCalls = { o: 17, f: 5, l: 5, c: 8, cc: 2, m1: 4, m2: 6 };
const refusalNames = [
  "wrong-controller",
  "wrong-target-runtime",
  "wrong-manager",
  "lock-digest",
  "lock-foreign-scope",
  "foreign-image",
  "pin-bytes",
  "pin-mode",
  "wrong-root",
  "build-drift",
  "stale-preparation-digest",
  "stale-current-digest",
  "host-overlap",
  "stale-current-head",
  "completed-republish",
];
const leaseNames = ["foreign-image", "completed-republish", "host-overlap", "stale-current-head"];
const branch = "docs/coordinated-module-foundation-20261126";
const callerWorkflow = ".github/workflows/ef70-published-campaign-qualification.yml";
const reusableWorkflow = ".github/workflows/ef70-managed-campaign.yml";
const hash = (bytes: Uint8Array): string =>
  "sha256:" + createHash("sha256").update(bytes).digest("hex");
const rows = (value: unknown): Row[] => {
  assert(Array.isArray(value));
  return value.map((entry: unknown) => successorRow(entry, "Actual evidence record"));
};

/** The official ZIP intake owns unique names, bounded streaming, CRC and this byte/size observation. */
export interface H1ArtifactObservation {
  readonly digest: string;
  readonly bytes: number;
  readonly members: readonly string[];
  read(relativePath: string): Uint8Array;
}
interface H1Observations {
  readonly run: Row;
  readonly jobs: Row;
  readonly artifact: Row;
  readonly archive: H1ArtifactObservation;
}

function originalRun(selected: AcceptedH1Selection, observed: H1Observations): void {
  const { run, artifact, archive } = observed;
  for (const [key, expected] of Object.entries({
    id: Number(selected.runId),
    run_attempt: 1,
    head_sha: selected.hostRevision,
    status: "completed",
    conclusion: "success",
    event: "push",
    head_branch: branch,
    path: callerWorkflow,
  })) {
    assert.equal(run[key], expected, "Original H1 run: " + key);
  }
  for (const field of ["repository", "head_repository"]) {
    const repo = successorRow(run[field], field);
    assert.equal(repo["id"], 1333298097);
    assert.equal(repo["full_name"], "agent-teams-ai/extension-foundation");
  }
  const reusable = rows(run["referenced_workflows"]).filter((entry) =>
    String(entry["path"]).startsWith(
      "agent-teams-ai/engineering-foundation/" + reusableWorkflow + "@",
    ),
  );
  assert.equal(reusable.length, 1);
  assert.equal(reusable[0]!["sha"], selected.harnessRevision);
  const jobs = rows(observed.jobs["jobs"]);
  assert.equal(observed.jobs["total_count"], jobs.length);
  assert(jobs.length > 0 && jobs.length <= 20);
  const matches = jobs.filter(
    (job) =>
      job["name"] === "ef70-published-controller-campaign" ||
      String(job["name"]).endsWith(" / ef70-published-controller-campaign"),
  );
  assert.equal(matches.length, 1);
  const job = matches[0]!;
  assert.equal(job["status"], "completed");
  assert.equal(job["conclusion"], "success");
  assert.equal(job["head_sha"], selected.hostRevision);
  for (const name of [
    "Install the exact producer harness dependencies",
    "Verify actual preflight and authenticate published prerequisites",
    "Execute seven actual chains and fifteen refusing boundaries",
    "Emit bounded actual evidence for read-only observation",
    "Retain actual diagnostics and campaign evidence",
  ]) {
    const steps = rows(job["steps"]).filter((step) => step["name"] === name);
    assert.equal(steps.length, 1);
    assert.equal(steps[0]!["status"], "completed");
    assert.equal(steps[0]!["conclusion"], "success");
  }
  assert.equal(String(artifact["id"]), selected.artifactId);
  assert.equal(artifact["expired"], false);
  assert.equal(artifact["digest"], selected.artifactDigest);
  assert.equal(artifact["size_in_bytes"], archive.bytes);
  assert.equal(archive.digest, selected.artifactDigest);
  assert(archive.bytes > 0 && Number.isSafeInteger(archive.bytes));
  assert.equal(
    artifact["name"],
    `ef70-managed-campaign-${selected.hostRevision}-${selected.runId}-1`,
  );
  const origin = successorRow(artifact["workflow_run"], "Artifact provenance");
  for (const [key, value] of Object.entries({
    id: Number(selected.runId),
    head_sha: selected.hostRevision,
    head_branch: branch,
    repository_id: 1333298097,
    head_repository_id: 1333298097,
  })) {
    assert.equal(origin[key], value);
  }
}

function evidenceReader(observed: H1Observations, selected: AcceptedH1Selection) {
  const prefix = `ef70-evidence-${selected.runId}-1/`;
  const members = new Set(observed.archive.members);
  assert.equal(
    members.size,
    observed.archive.members.length,
    "Unique original ZIP members required",
  );
  assert(members.size > 0 && members.size <= 40_000);
  const read = (path: string): Buffer => {
    assert(!posix.isAbsolute(path) && posix.normalize(path) === path && !path.startsWith("../"));
    assert(members.has(prefix + path), "Missing original H1 member: " + path);
    const content = Buffer.from(observed.archive.read(prefix + path));
    assert(content.length > 0 && content.length <= 32 * 1024 * 1024);
    return content;
  };
  const json = (path: string): Row => successorRow(JSON.parse(read(path).toString("utf8")), path);
  const bootstrap = json("bootstrap-result.json");
  const root = successorText(bootstrap["evidenceRoot"], "Original evidence root");
  assert(
    posix.isAbsolute(root) && posix.normalize(root) === root && root.endsWith(prefix.slice(0, -1)),
  );
  const relative = (path: unknown): string => {
    const value = successorText(path, "Original evidence selection");
    assert(posix.normalize(value) === value && value.startsWith(root + "/"));
    return value.slice(root.length + 1);
  };
  const retained = (value: unknown): Row => {
    const selection = successorRow(value, "Selected original proof");
    const path = relative(selection["path"]);
    assert.equal(hash(read(path)), selection["sha256"], "Original selected proof bytes changed");
    return json(path);
  };
  return { read, json, relative, retained, bootstrap, members, prefix };
}
type Reader = ReturnType<typeof evidenceReader>;

function settled(call: Row, reader: Reader): void {
  const output = successorText(call["output"], "Actual call output");
  const stem = `orchestration/${String(call["case"])}-${posix.basename(output)}-reconcile`;
  const completion = reader.json(stem + "-complete.json");
  assert.equal(
    completion[call["kind"] === "activation-failure" ? "failureOutput" : "coldOutput"],
    output,
  );
  const final = reader.json(stem + "-processes-final.json");
  for (const field of ["livePrior", "ownedCwd", "unresolvedCwd"]) {
    assert.deepEqual(final[field], []);
  }
  const observer = successorRow(final["observer"], "Original settlement observer");
  assert.equal(observer["violation"], null);
  assert.equal(observer["retentionFailure"], null);
  assert.deepEqual(observer["unresolvedHelperAttempts"], []);
  assert.equal(observer["separateAttemptRecordsConfigured"], true);
  assert(!reader.members.has(reader.prefix + stem + "-observer-failed.json"));
}

function refusal(call: Row, result: Row, reader: Reader): string {
  assert.equal(result["evidenceClass"], "actual-published-controller-admission-refusal");
  assert.equal(result["refusalCase"], call["label"]);
  const name = successorText(result["refusalCase"], "Actual refusal identity");
  assert(Object.hasOwn(contracts, name));
  const contract = contracts[name as keyof typeof contracts];
  const envelope = successorRow(result["envelope"], "Actual owner refusal");
  assert.equal(envelope["outcome"], "blocked");
  const issues = rows(envelope["issues"]);
  assert.equal(issues.length, 1);
  assert.equal(issues[0]!["severity"], "error");
  assert.equal(issues[0]!["code"], contract.code);
  assert.equal(result["operation"], contract.operation);
  const command =
    contract.operation === "prepare"
      ? "upgrade"
      : contract.operation === "restore-committed"
        ? "restore"
        : contract.operation;
  assert.equal(envelope["command"], "consumer." + command);
  assert.equal(issues[0]!["subject"], command);
  assert(
    contract.messages.some((part) =>
      successorText(issues[0]!["message"], "Actual owner diagnostic").includes(part),
    ),
  );
  const status = issues[0]!["code"] === "DOCS_CONSUMER_EXECUTION_FAILURE" ? 3 : 1;
  assert.equal(result["status"], status);
  for (const key of ["trackedImagesUnchanged", "priorLocalEvidenceUnchanged", "proofsUnchanged"]) {
    assert.equal(result[key], true);
  }
  assert.equal(result["publicBarrier"], "idle");
  const delta = successorRow(result["localEvidenceDelta"], "Actual local evidence delta");
  assert.equal(delta["priorEvidenceUnchanged"], true);
  if (!leaseNames.includes(name)) {
    assert.equal(result["localEvidenceUnchanged"], true);
    assert.equal(delta["state"], "unchanged");
    assert.deepEqual(delta["addedPaths"], []);
    assert.equal(delta["retirement"], undefined);
    return name;
  }
  assert.equal(result["localEvidenceUnchanged"], false);
  assert.equal(delta["state"], "released-lease-retained");
  const retirement = successorRow(delta["retirement"], "Genuine released lease");
  assert.equal(retirement["pidIndependentlyObserved"], true);
  const owner = successorRow(retirement["owner"], "Actual released owner");
  const child = reader.json(reader.relative(call["output"]) + "/actual-child.json");
  assert(
    typeof child["pid"] === "number" && Number.isSafeInteger(child["pid"]) && child["pid"] > 0,
  );
  for (const field of ["signal", "error"]) {
    assert.equal(child[field], null);
  }
  assert.equal(child["status"], status);
  assert.equal(retirement["spawnedChildPid"], child["pid"]);
  assert.equal(owner["pid"], child["pid"]);
  assert.equal(result["spawnedChildPid"], child["pid"]);
  assert.equal(owner["kind"], "active");
  assert.equal(owner["schemaVersion"], 1);
  const raw = successorText(retirement["rawEvidence"], "Released owner byte witness");
  assert.match(
    raw,
    /^local-evidence-after\/\.agent-teams-local\/foundation-operation-lock\.completed-evidence\/released\.[0-9a-f-]+\/evidence$/u,
  );
  const content = reader.read(reader.relative(call["output"]) + "/" + raw);
  assert.equal(hash(content), retirement["sha256"]);
  assert.deepEqual(successorRow(JSON.parse(content.toString("utf8")), "Raw retired owner"), owner);
  return name;
}

function assertPublishedControllerArchives(
  bootstrap: Row,
  publishedArchives: readonly Row[],
): void {
  const archives = rows(bootstrap["controllerArchivesVerification"]);
  assert.equal(archives.length, 4);
  assert.equal(publishedArchives.length, 4);
  for (const expected of publishedArchives) {
    const found = archives.filter((entry) => entry["name"] === expected["name"]);
    assert.equal(found.length, 1);
    for (const field of ["name", "version", "sha256", "integrity", "bytes", "url"]) {
      assert.equal(found[0]![field], expected[field]);
    }
  }
  const controller = archives.find(
    (entry) => entry["name"] === "@agent-teams/docs-protocol-agent-teams",
  );
  assert.equal(controller?.["version"], "0.10.1");
}

/** Count admission over the separately verified original artifact; never a receipt generator. */
export function validateActualH1Evidence(
  selected: AcceptedH1Selection,
  observed: H1Observations,
  inputs: PreparedSuccessorInputs,
  target: QualifiedSuccessorTarget,
  publishedArchives: readonly Row[],
) {
  originalRun(selected, observed);
  const reader = evidenceReader(observed, selected),
    { bootstrap } = reader;
  for (const [key, value] of Object.entries({
    schemaVersion: 1,
    sourceRevision: inputs.frame["sourceRevision"],
    sourceTree: inputs.frame["sourceTree"],
    hostRevision: selected.hostRevision,
    harnessRevision: selected.harnessRevision,
    harnessTree: selected.harnessTree,
    authorityRevision: target.authorityRevision,
    hostRepository: "agent-teams-ai/extension-foundation",
    hostRepositoryId: 1333298097,
  })) {
    assert.equal(bootstrap[key], value);
  }
  assert.equal(
    successorRow(bootstrap["candidate"], "Actual candidate")["sha256"],
    target.candidateDigest,
  );
  assert.equal(
    successorRow(bootstrap["targetLock"], "Actual target lock")["sha256"],
    target.selectedLockDigest,
  );
  const projection = reader.json("bootstrap/qualified-projection.json");
  for (const [key, value] of Object.entries({
    schemaVersion: 3,
    cohortId: target.cohortId,
    recordDigest: target.recordDigest,
    qualificationEventDigest: target.qualificationEventDigest,
  })) {
    assert.equal(projection[key], value);
  }
  assert.deepEqual(projection["canaryRepositoryIds"], ["1333298097"]);
  const runtime = successorRow(projection["runtime"], "Actual qualified runtime");
  assert.equal(
    successorRow(runtime["runtimeClosure"], "Runtime closure")["digest"],
    target.closureDigest,
  );
  assert.deepEqual(runtime["policy"], inputs.frame["expectedPolicy"]);
  assert.equal(
    successorRow(runtime["qualificationRuntime"], "Target manager")["pnpmVersion"],
    "11.24.0",
  );
  const preflight = successorRow(bootstrap["producerPreflight"], "Actual producer preflight");
  assert.equal(String(preflight["runId"]), selected.preflightRunId);
  assert.equal(preflight["attempt"], 1);
  assert.equal(preflight["head"], selected.harnessRevision);
  assertPublishedControllerArchives(bootstrap, publishedArchives);
  const start = reader.json("orchestration/campaign-start.json");
  assert.equal(start["hostRevision"], selected.hostRevision);
  assert.equal(start["harnessRevision"], selected.harnessRevision);
  assert.equal(String(start["hostRun"]), selected.runId);
  assert.equal(String(start["hostAttempt"]), "1");
  const path = "orchestration/campaign-complete.json";
  assert.equal(hash(reader.read(path)), selected.completionDigest);
  assert(!reader.members.has(reader.prefix + "orchestration/campaign-failed.json"));
  const complete = reader.json(path);
  assert.equal(complete["schemaVersion"], 1);
  assert.equal(complete["evidenceClass"], "actual-published-controller-disposable-campaign");
  assert.equal(complete["sourceRevision"], inputs.frame["sourceRevision"]);
  assert.equal(complete["authorityRevision"], target.authorityRevision);
  for (const field of ["qualifiedAdoptionClaim", "enrollmentObservedClaim", "canaryClaim"]) {
    assert.equal(complete[field], false);
  }
  assert.deepEqual(complete["cases"], Object.keys(caseCalls));
  const markers = rows(complete["markers"]);
  assert.equal(markers.length, 7);
  for (const [index, name] of Object.keys(caseCalls).entries()) {
    const marker = markers[index]!;
    assert.equal(reader.relative(marker["path"]), `orchestration/case-${name}-complete.json`);
    assert.equal(String(reader.retained(marker)["case"]).toLowerCase(), name);
  }
  const calls = rows(complete["calls"]);
  assert.equal(calls.length, 47, "Partial H1 is not accepted");
  const outputs = new Set<string>(),
    refusals: string[] = [],
    settlements: string[] = [];
  for (const [index, call] of calls.entries()) {
    const name = successorText(call["case"], "Actual chain");
    assert(Object.hasOwn(caseCalls, name));
    const output = reader.relative(call["output"]);
    assert.equal(output, `case-${name}/${index + 1}-${String(call["label"])}`);
    assert(!outputs.has(output));
    outputs.add(output);
    assert.equal(call["status"], 0, "Owner harness invocation must have completed");
    const result = reader.retained(call["result"]);
    const kind = successorText(call["kind"], "Actual operation kind");
    assert(["driver", "refusal", "cold", "cold-committed", "activation-failure"].includes(kind));
    assert(
      reader
        .relative(successorRow(call["result"], "Selected result")["path"])
        .startsWith(output + "/"),
    );
    if (kind === "refusal") {
      refusals.push(refusal(call, result, reader));
    }
    if (["cold", "cold-committed", "activation-failure"].includes(kind)) {
      settled(call, reader);
      settlements.push(`${name}:${kind}`);
    }
  }
  for (const [name, count] of Object.entries(caseCalls)) {
    assert.equal(calls.filter((call) => call["case"] === name).length, count);
  }
  assert.deepEqual(refusals.toSorted(), refusalNames.toSorted());
  assert.deepEqual(
    rows(complete["refusals"])
      .map((entry) => entry["case"])
      .toSorted(),
    refusalNames.toSorted(),
  );
  assert.deepEqual(
    settlements.toSorted(),
    [
      "f:cold",
      "l:cold",
      "m1:cold",
      "m2:cold",
      "cc:cold-committed",
      "m1:activation-failure",
      "m2:activation-failure",
    ].toSorted(),
  );
  return {
    calls: 47,
    chains: 7,
    refusals: 15,
    releasedLeases: 4,
    settlements: 7,
    sourceRevision: bootstrap["sourceRevision"],
    hostRevision: selected.hostRevision,
    scope:
      "Original H1 evidence census only; H2, H3, enrollment, trusted CI and merge remain separate.",
  };
}
