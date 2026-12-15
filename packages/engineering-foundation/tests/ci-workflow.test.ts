import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Document, isMap, isScalar, parseDocument } from "yaml";
import {
  deriveCiWorkflowFields,
  parseCiWorkflowPolicy,
  renderCiWorkflow,
  validateCiWorkflow,
  validateCiWorkflowYaml,
  type CiWorkflowDeclaration,
} from "../dist/ci-workflow.js";
import { createManagedProcessExecutor } from "../dist/process-execution/module.js";

const yamlValue = (source: string): unknown => parseDocument(source).toJS() as unknown;
const policyWorkflow = (source: string): CiWorkflowDeclaration =>
  parseCiWorkflowPolicy(yamlValue(source)).workflows[0]!;
const deferredPolicy = `{schemaVersion: 1, workflows: [{id: ci, path: .github/workflows/ci.yml, mode: deferred, runName: CI, request: {job: impact}, feedbackJobs: [cadence-tests], releaseBranches: [{head: changeset-release/main}], jobs: [   {id: docs, role: selective, needs: [impact, cadence-tests], selection: {job: impact, output: tier, values: [docs], includeNonPullRequest: true}}, {id: client, role: native, name: {matrixKey: profile, prefix: client-}, deferredPrefix: deferred-, needs: [impact, cadence-tests], guard: {results: [cadence-tests]}},   {id: required, role: aggregate, name: Required native, needs: [impact, cadence-tests, client], guard: {results: [cadence-tests, client]}} ]}]}`;
const declaration = (): CiWorkflowDeclaration => policyWorkflow(deferredPolicy);
const nativePolicy = `{schemaVersion: 1, workflows: [{id: native, path: .github/workflows/ci.yml, mode: unconditional, jobs: [{id: selection, role: native, name: selection, needs: []}, {id: check, role: native, name: {matrixKey: name, prefix: ''}, needs: [selection]}, {id: qualification, role: aggregate, name: native-qualification, needs: [selection, check]}]}]}`;
const nativeDeclaration = (): CiWorkflowDeclaration => policyWorkflow(nativePolicy);

const source = `name: CI
on:
  pull_request:
  push:
    branches: [main]
  workflow_dispatch:
permissions: {contents: read}
jobs:
  impact:
    runs-on: ubuntu-24.04
    outputs: {tier: "\${{ steps.select.outputs.tier }}"}
    steps: [{id: select, run: echo local-selector}]
  cadence-tests: {runs-on: ubuntu-24.04, steps: [{run: echo local-tests}]}
  docs: {runs-on: ubuntu-24.04, steps: [{run: echo local-docs}]}
  client:
    runs-on: "\${{ matrix.runner }}"
    strategy: {matrix: {include: [{profile: webkit, runner: macos-15}, {profile: firefox, runner: ubuntu-24.04}]}}
    env: &shared {LOCAL: local-value}
    steps:
      - {name: Validate CI qualification request, run: echo guard-slot}
      - {run: echo native-payload, env: *shared}
      - uses: actions/upload-artifact@1111111111111111111111111111111111111111
        with: {name: native-output, path: native/evidence}
  required:
    runs-on: ubuntu-24.04
    steps: [{name: Validate CI qualification request, run: echo guard-slot}, {run: echo consumer-union-proof}]
`;

function field(workflow: CiWorkflowDeclaration, ...path: readonly (string | number)[]): unknown {
  const found = deriveCiWorkflowFields(workflow).find(
    (entry) => JSON.stringify(entry.path) === JSON.stringify(path),
  );
  assert.ok(found, `Missing managed path ${path.join(".")}`);
  return found.value;
}
test("deferred cadence serializes the closed request protocol and excludes Ready events", () => {
  const workflow = declaration();
  assert.deepEqual(field(workflow, "on", "pull_request", "types"), [
    "opened",
    "synchronize",
    "reopened",
    "labeled",
    "edited",
  ]);
  assert.equal(
    field(workflow, "jobs", "impact", "if"),
    "${{ !(github.event_name == 'pull_request' && ((github.event.action == 'labeled' && !(github.event.label.name == 'ci:full' || startsWith(github.event.label.name, 'ci:full:'))) || (github.event.action == 'edited' && (github.event.changes.base == null && (github.event.changes.title != null || github.event.changes.body != null))))) }}",
  );
  assert.equal(
    field(workflow, "jobs", "impact", "outputs", "requested"),
    "${{ github.event_name != 'pull_request' || (github.event.action == 'labeled' && (github.event.label.name == 'ci:full' || startsWith(github.event.label.name, 'ci:full:'))) || (github.event.action == 'edited' && !(github.event.changes.base == null && (github.event.changes.title != null || github.event.changes.body != null))) || github.event.pull_request.draft == false || (github.head_ref == 'changeset-release/main') }}",
  );
  const scoped = {
    ...workflow,
    releaseBranches: [{ head: "changeset-release/main", base: "main" }],
  };
  assert.equal(
    field(scoped, "jobs", "impact", "outputs", "requested"),
    "${{ github.event_name != 'pull_request' || (github.event.action == 'labeled' && (github.event.label.name == 'ci:full' || startsWith(github.event.label.name, 'ci:full:'))) || (github.event.action == 'edited' && !(github.event.changes.base == null && (github.event.changes.title != null || github.event.changes.body != null))) || github.event.pull_request.draft == false || (github.head_ref == 'changeset-release/main' && github.base_ref == 'main') }}",
  );
});

test("concurrency serialization separates deferred open/reopen from heavy requests and retains head/base cancellation", () => {
  const workflow = declaration();
  assert.equal(
    field(workflow, "concurrency", "group"),
    "${{ ((github.event_name == 'pull_request' && ((github.event.action == 'labeled' && !(github.event.label.name == 'ci:full' || startsWith(github.event.label.name, 'ci:full:'))) || (github.event.action == 'edited' && (github.event.changes.base == null && (github.event.changes.title != null || github.event.changes.body != null))))) || (github.event_name == 'pull_request' && (github.event.action == 'opened' || github.event.action == 'reopened') && !(github.event_name != 'pull_request' || (github.event.action == 'labeled' && (github.event.label.name == 'ci:full' || startsWith(github.event.label.name, 'ci:full:'))) || (github.event.action == 'edited' && !(github.event.changes.base == null && (github.event.changes.title != null || github.event.changes.body != null))) || github.event.pull_request.draft == false || (github.head_ref == 'changeset-release/main')))) && format('ci-unrequested-{0}-{1}', github.workflow, github.event.pull_request.number) || format('ci-{0}-{1}-{2}', github.workflow, github.event_name, github.event_name == 'pull_request' && github.event.pull_request.number || github.run_id) }}",
  );
  assert.equal(
    field(workflow, "concurrency", "cancel-in-progress"),
    "${{ github.event_name == 'pull_request' && (github.event.action == 'synchronize' || (github.event.action == 'edited' && !(github.event.changes.base == null && (github.event.changes.title != null || github.event.changes.body != null)))) }}",
  );
});

test("canonical and deferred name serialization binds classifier failure and request state", () => {
  const workflow = declaration();
  assert.equal(
    field(workflow, "jobs", "required", "name"),
    "${{ (needs.impact.result != 'skipped' && (needs.impact.result != 'success' || needs.impact.outputs.requested != 'false')) && 'Required native' || 'deferred Required native' }}",
  );
  assert.equal(
    field(workflow, "jobs", "required", "if"),
    "${{ always() && (needs.impact.result != 'skipped' && (needs.impact.result != 'success' || needs.impact.outputs.requested != 'false')) }}",
  );
  assert.equal(
    field(workflow, "jobs", "client", "name"),
    "${{ (needs.impact.result != 'skipped' && (needs.impact.result != 'success' || needs.impact.outputs.requested != 'false')) && format('client-{0}', matrix.profile) || format('deferred-client-{0}', matrix.profile) }}",
  );
  assert.equal(
    field(workflow, "jobs", "docs", "if"),
    "${{ needs.impact.outputs.requested == 'true' && (needs.impact.outputs.tier == 'docs' || github.event_name != 'pull_request') }}",
  );
});

test("render is idempotent, detects drift and retains selectors, aliases, native matrices, payloads and artifacts", () => {
  const workflow = declaration();
  const rendered = renderCiWorkflow(workflow, source);
  assert.equal(renderCiWorkflow(workflow, rendered), rendered);
  assert.deepEqual(validateCiWorkflowYaml(workflow, rendered), []);
  const parsed = parseDocument(rendered, { merge: true }).toJS() as {
    jobs: Record<string, Record<string, unknown>>;
    on: Record<string, unknown>;
    permissions: unknown;
  };
  const original = parseDocument(source, { merge: true }).toJS() as typeof parsed;
  assert.deepEqual(parsed.jobs["client"]!["strategy"], original.jobs["client"]!["strategy"]);
  assert.deepEqual(
    (parsed.jobs["client"]!["steps"] as unknown[]).slice(1),
    (original.jobs["client"]!["steps"] as unknown[]).slice(1),
  );
  assert.deepEqual(parsed.jobs["impact"]!["steps"], original.jobs["impact"]!["steps"]);
  assert.deepEqual(parsed.on["push"], original.on["push"]);
  assert.deepEqual(parsed.on["workflow_dispatch"], original.on["workflow_dispatch"]);
  for (const filter of ["paths", "paths-ignore", "branches", "branches-ignore"]) {
    const filtered = structuredClone(parsed);
    (filtered.on["pull_request"] as Record<string, unknown>)[filter] = ["unrelated/**"];
    assert.ok(
      validateCiWorkflow(workflow, filtered).some(
        ({ path }) => path.join(".") === "on.pull_request",
      ),
    );
    assert.throws(
      () =>
        renderCiWorkflow(
          workflow,
          rendered.replace("  pull_request:", `  pull_request:\n    ${filter}: ['unrelated/**']`),
        ),
      /filter/u,
    );
  }
  assert.deepEqual(parsed.permissions, { contents: "read" });
  assert.match(rendered, /&shared/u);
  assert.match(rendered, /\*shared/u);
  for (const tolerance of [true, "${{ always() }}"]) {
    const permissive = structuredClone(parsed);
    permissive.jobs["client"]!["continue-on-error"] = tolerance;
    assert.ok(
      validateCiWorkflow(workflow, permissive).some(
        ({ path }) => path.join(".") === "jobs.client.continue-on-error",
      ),
    );
  }
  for (const key of ["name", "if", "needs"]) {
    const drift = structuredClone(parsed);
    drift.jobs["required"]![key] = key === "needs" ? ["impact"] : "unreviewed";
    assert.ok(
      validateCiWorkflow(workflow, drift).some(
        ({ path }) => path.join(".") === `jobs.required.${key}`,
      ),
    );
  }
});

test("render preserves shared aggregate step aliases and refuses conflicting guard declarations", () => {
  const workflow = declaration();
  const common = {
    id: "second",
    role: "aggregate" as const,
    name: "Second required",
    needs: ["impact", "cadence-tests", "client"],
    guard: { results: ["cadence-tests", "client"] },
  };
  const shared = { ...workflow, jobs: [...workflow.jobs, common] };
  const yaml = source.replace(
    "steps: [{name: Validate CI qualification request, run: echo guard-slot}, {run: echo consumer-union-proof}]",
    "steps: &aggregate [{name: Validate CI qualification request, run: echo guard-slot}, {run: echo consumer-union-proof}]\n  second:\n    runs-on: ubuntu-24.04\n    steps: *aggregate",
  );
  assert.throws(
    () =>
      renderCiWorkflow(shared, yaml.replaceAll("name: Validate CI qualification request, ", "")),
    /explicit.*marker/u,
  );
  const leaked = source
    .replace("outputs: {tier:", "outputs: &request-outputs {requested: stale, tier:")
    .replace("  cadence-tests: {", "  cadence-tests: {outputs: *request-outputs, ");
  assert.throws(() => renderCiWorkflow(workflow, leaked), /unmanaged workflow data/u);
  for (const ordered of [shared, { ...shared, jobs: shared.jobs.toReversed() }]) {
    assert.deepEqual(validateCiWorkflowYaml(ordered, renderCiWorkflow(ordered, yaml)), []);
    const correct = renderCiWorkflow(shared, yaml);
    const changedAnchor = {
      ...ordered,
      jobs: ordered.jobs.map((job) =>
        job.id === "required" ? { ...job, guard: { results: ["client"] } } : job,
      ),
    };
    assert.throws(() => renderCiWorkflow(changedAnchor, correct), /shared alias/u);
  }
  const rendered = renderCiWorkflow(shared, yaml);
  assert.deepEqual(validateCiWorkflowYaml(shared, rendered), []);
  assert.match(rendered, /&aggregate/u);
  assert.match(rendered, /\*aggregate/u);
  assert.equal(renderCiWorkflow(shared, rendered), rendered);
  const conflicting = {
    ...workflow,
    jobs: [...workflow.jobs, { ...common, guard: { results: ["client"] } }],
  };
  assert.throws(() => renderCiWorkflow(conflicting, yaml), /shared alias/u);
});

void test("render accepts identical direct guard aliases and rejects conflicting direct guards", () => {
  const workflow = declaration();
  const rendered = renderCiWorkflow(workflow, source);
  const original = parseDocument(rendered);
  const guard: unknown = original.getIn(["jobs", "client", "steps", 0]);
  const serialized = new Document(guard)
    .toString()
    .trimEnd()
    .split("\n")
    .map((line) => `        ${line}`)
    .join("\n");
  const audit = `  audit:\n    runs-on: ubuntu-24.04\n    needs: [impact, cadence-tests]\n    steps:\n      - &guard\n${serialized}\n`;
  const document = parseDocument(rendered.replace("  client:\n", `${audit}  client:\n`));
  const template = document.getIn(["jobs", "audit", "steps", 0], true);
  assert.ok(isMap(template));
  document.setIn(["jobs", "client", "steps", 0], document.createAlias(template));
  const aliased = document.toString({ lineWidth: 0 });
  const result = renderCiWorkflow(workflow, aliased);
  assert.match(result, /\*guard/u);
  const auditJob = {
    ...workflow.jobs[1]!,
    id: "audit",
    role: "aggregate" as const,
    name: "Audit",
    guard: { results: [] },
  };
  const conflicting = { ...workflow, jobs: [...workflow.jobs, auditJob] };
  for (const ordered of [conflicting, { ...conflicting, jobs: conflicting.jobs.toReversed() }]) {
    assert.throws(() => renderCiWorkflow(ordered, aliased), /shared alias/u);
  }
});

void test("render preserves an identical guard anchor used outside managed paths and rejects alias side effects", () => {
  const workflow = declaration();
  const document = parseDocument(renderCiWorkflow(workflow, source));
  const guard = document.getIn(["jobs", "client", "steps", 0], true);
  assert.ok(isMap(guard));
  document.setIn(["jobs", "client", "steps", 1], document.createAlias(guard, "guard"));
  const anchored = document.toString({ lineWidth: 0 });
  const result = renderCiWorkflow(workflow, anchored);
  assert.deepEqual(yamlValue(result), yamlValue(anchored));
  assert.match(result, /\*guard/u);
  const environment = document.getIn(["jobs", "client", "steps", 0, "env"], true);
  assert.ok(isMap(environment));
  document.setIn(
    ["jobs", "client", "steps", 1],
    document.createNode({
      run: "echo native-payload",
      env: document.createAlias(environment, "guard-env"),
    }),
  );
  const nested = document.toString({ lineWidth: 0 });
  assert.deepEqual(yamlValue(renderCiWorkflow(workflow, nested)), document.toJS() as unknown);
  const event = document.getIn(["on", "pull_request", "types", 0], true);
  assert.ok(isScalar(event));
  document.setIn(["env", "SHARED_EVENT"], document.createAlias(event, "event"));
  assert.deepEqual(
    yamlValue(renderCiWorkflow(workflow, document.toString())),
    document.toJS() as unknown,
  );
  const changed = {
    ...workflow,
    jobs: workflow.jobs.with(1, { ...workflow.jobs[1]!, guard: { results: [] } }),
  };
  assert.throws(() => renderCiWorkflow(changed, anchored), /unmanaged workflow data/u);
});

void test("render applies managed alias deletions and replacements atomically", () => {
  const workflow = nativeDeclaration();
  for (const [condition, needs] of [
    ["", "    needs: &deps []\n"],
    ['    if: &condition "${{ always() }}"\n', ""],
  ]) {
    const selected = needs ? "    needs: *deps\n" : "    if: *condition\n";
    const aggregate = condition ? "    if: *condition\n" : "";
    const yaml = `on: {pull_request: null}\njobs:\n  selection:\n${condition}${needs}    steps: [{run: select}]\n  check:\n${selected}    steps: [{run: check}]\n  qualification:\n${aggregate}    steps: [{run: aggregate}]\n`;
    const rendered = renderCiWorkflow(workflow, yaml);
    assert.deepEqual(validateCiWorkflowYaml(workflow, rendered), []);
    const alias = condition ? "condition" : "deps";
    assert.throws(
      () => renderCiWorkflow(workflow, `${yaml}env: {DANGLING: *${alias}}\n`),
      /alias/u,
    );
  }
  const deferred = source
    .replace("    outputs:", "    needs: &deps []\n    outputs:")
    .replace("  cadence-tests: {", "  cadence-tests: {needs: *deps, ")
    .replace("  client:\n", "  client:\n    needs: *deps\n");
  assert.deepEqual(
    validateCiWorkflowYaml(declaration(), renderCiWorkflow(declaration(), deferred)),
    [],
  );
  const requested = parseDocument(
    renderCiWorkflow(
      declaration(),
      source.replace("jobs:\n", "concurrency: {group: placeholder}\njobs:\n"),
    ),
  );
  requested.setIn(["concurrency", "group"], field(declaration(), "jobs", "impact", "if"));
  const condition = requested.getIn(["concurrency", "group"], true);
  assert.ok(isScalar(condition));
  requested.setIn(["jobs", "impact", "if"], requested.createAlias(condition, "condition"));
  assert.deepEqual(
    validateCiWorkflowYaml(declaration(), renderCiWorkflow(declaration(), requested.toString())),
    [],
  );
  const guarded = {
    ...workflow,
    jobs: workflow.jobs.map((job) =>
      job.id === "qualification" ? { ...job, guard: { results: ["check"] } } : job,
    ),
  };
  const input =
    "on: {pull_request: null}\njobs:\n  selection: {steps: [{run: select}]}\n  check: {steps: [{run: check}]}\n  qualification: {steps: [{name: Validate CI qualification request, run: placeholder}]}\n";
  const nested = parseDocument(renderCiWorkflow(guarded, input));
  const result = nested.createNode("${{ needs.check.result }}");
  nested.setIn(["jobs", "selection", "if"], result);
  nested.setIn(
    ["jobs", "qualification", "steps", 0, "env", "FOUNDATION_RESULT_0"],
    nested.createAlias(result, "result"),
  );
  assert.deepEqual(
    validateCiWorkflowYaml(guarded, renderCiWorkflow(guarded, nested.toString())),
    [],
  );
});

test("unconditional mode retains native names and requires the complete dependency closure", () => {
  const workflow = nativeDeclaration();
  const rendered = renderCiWorkflow(
    workflow,
    "on: {pull_request: null}\njobs:\n  selection: {steps: [{run: select}]}\n  check: {steps: [{run: native}]}\n  qualification: {steps: [{run: aggregate}]}\n",
  );
  assert.deepEqual(validateCiWorkflowYaml(workflow, rendered), []);
  assert.equal(field(workflow, "jobs", "qualification", "if"), "${{ always() }}");
  assert.equal(field(workflow, "jobs", "check", "if"), undefined);
  const parsed = parseDocument(rendered).toJS() as {
    jobs: Record<string, Record<string, unknown>>;
  };
  parsed.jobs["hidden"] = { needs: ["selection"], if: "false" };
  parsed.jobs["check"]!["needs"] = ["hidden"];
  assert.ok(
    validateCiWorkflow(workflow, parsed).some(({ message }) =>
      message.includes("outside the declared closure"),
    ),
  );
  for (const on of [
    { push: {} },
    { pull_request: { paths: ["src/**"] } },
    { pull_request: { types: ["opened"] } },
  ]) {
    assert.ok(
      validateCiWorkflow(workflow, { ...parsed, on }).some(
        ({ path }) => path.join(".") === "on.pull_request",
      ),
    );
  }
});

test(
  "generated first-step Bash rejects missing, failed and deferred classifiers and incomplete native results",
  { skip: process.platform === "win32" },
  async () => {
    const guard = field(declaration(), "jobs", "required", "steps", 0) as {
      shell: string;
      run: string;
    };
    assert.equal(guard.shell, "bash");
    const executor = createManagedProcessExecutor();
    for (const [result, requested, client, success] of [
      ["success", "true", "success", true],
      ["", "true", "success", false],
      ["failure", "true", "success", false],
      ["success", "false", "success", false],
      ["success", "true", "failure", false],
    ] as const) {
      const actual = await executor.run({
        command: "bash",
        args: ["-c", guard.run],
        cwd: process.cwd(),
        timeoutMs: 5000,
        environment: {
          ...process.env,
          FOUNDATION_REQUEST_RESULT: result,
          FOUNDATION_REQUESTED: requested,
          FOUNDATION_RESULT_0: "success",
          FOUNDATION_RESULT_1: client,
        },
      });
      assert.equal(actual.exitCode === 0, success, `${result}/${requested}/${client}`);
    }
  },
);

test("strict policy and workflow admission rejects unknown versions, duplicates, cycles, arbitrary expressions and ambiguous YAML", () => {
  const workflow = declaration();
  for (const policy of [
    { schemaVersion: 2, workflows: [workflow] },
    { schemaVersion: 1, workflows: [workflow, workflow] },
    { schemaVersion: 1, workflows: [{ ...workflow, command: "echo arbitrary" }] },
  ]) {
    assert.throws(() => parseCiWorkflowPolicy(policy));
  }
  for (const jobs of [
    [{ id: "x", role: "selective", needs: ["impact"], name: "${{ arbitrary }}" }],
    [{ id: "x", role: "selective", needs: ["impact", "x"] }],
  ]) {
    assert.throws(() =>
      parseCiWorkflowPolicy({ schemaVersion: 1, workflows: [{ ...workflow, jobs }] }),
    );
  }
  let getterCalls = 0;
  const accessorPolicy = {
    workflows: [workflow],
    get schemaVersion() {
      getterCalls++;
      return 1;
    },
  };
  assert.throws(() => parseCiWorkflowPolicy(accessorPolicy));
  assert.equal(getterCalls, 0);
  const inheritedPolicy: unknown = Object.create({ schemaVersion: 1, workflows: [workflow] });
  assert.throws(() => parseCiWorkflowPolicy(inheritedPolicy));
  const accessorWorkflows = [workflow];
  Object.defineProperty(accessorWorkflows, 0, {
    get() {
      getterCalls++;
      return workflow;
    },
  });
  assert.throws(() => parseCiWorkflowPolicy({ schemaVersion: 1, workflows: accessorWorkflows }));
  assert.equal(getterCalls, 0);
  const missingPrototypeJob: CiWorkflowDeclaration = {
    ...nativeDeclaration(),
    jobs: [{ id: "__proto__", role: "native", needs: [] }],
  };
  assert.ok(
    validateCiWorkflow(missingPrototypeJob, { on: { pull_request: null }, jobs: {} }).length > 0,
  );
  assert.ok(
    validateCiWorkflowYaml(missingPrototypeJob, "on: {pull_request: null}\njobs: {}\n").length > 0,
  );
  assert.throws(() => validateCiWorkflowYaml(workflow, "jobs: {}\njobs: {}\n"));
  assert.throws(() => validateCiWorkflowYaml(workflow, "jobs: !custom {}\n"));
  assert.throws(() => validateCiWorkflowYaml(workflow, "jobs: [\n"));
});

test("built command composition renders a disposable consumer and its mandatory capability rejects workflow drift", async () => {
  const root = await mkdtemp(join(tmpdir(), "foundation-ci-workflow-"));
  const executor = createManagedProcessExecutor();
  const cli = resolve("packages/engineering-foundation/dist/cli.js");
  const invoke = (args: readonly string[]) =>
    executor.run({
      command: process.execPath,
      args: [cli, ...args, "--consumer", root],
      cwd: root,
      timeoutMs: 10000,
      environment: process.env,
    });
  try {
    await mkdir(join(root, ".github/workflows"), { recursive: true });
    await mkdir(join(root, "architecture"));
    await writeFile(
      join(root, "foundation.config.yaml"),
      "schemaVersion: 4\nproject: {id: ci-fixture}\ncapabilities:\n  repository.ci-workflow: {configPath: architecture/ci.yaml}\n",
    );
    await writeFile(
      join(root, "architecture/ci.yaml"),
      JSON.stringify({ schemaVersion: 1, workflows: [declaration()] }),
    );
    const workflowPath = join(root, ".github/workflows/ci.yml");
    await writeFile(workflowPath, source);
    const rendered = await invoke(["ci", "render", "ci"]);
    assert.equal(rendered.exitCode, 0, rendered.stderr);
    assert.match(rendered.stdout, /^name: CI/u);
    assert.deepEqual(validateCiWorkflowYaml(declaration(), rendered.stdout), []);
    await writeFile(workflowPath, rendered.stdout);
    const good = await invoke(["check", "repository.ci-workflow", "--format", "json"]);
    assert.equal(good.exitCode, 0, good.stdout + good.stderr);
    await writeFile(workflowPath, rendered.stdout.replaceAll("Required native", "Mutated native"));
    const drift = await invoke(["check", "repository.ci-workflow", "--format", "json"]);
    assert.equal(drift.exitCode, 1, drift.stdout + drift.stderr);
    assert.match(drift.stdout, /repository\.ci-workflow\.managed-field-drift/u);
    const unknown = await invoke(["ci", "render", "unknown"]);
    assert.notEqual(unknown.exitCode, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
