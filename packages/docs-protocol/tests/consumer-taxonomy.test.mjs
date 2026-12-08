import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";

import { docsCheckV2, docsNewV2 } from "../dist/index.js";
import { portableRepository, snapshot } from "./fixtures/portable-test-repository.mjs";
import { intent, request, runCli, supported } from "./support/portable-walkthrough.ts";

async function configureConsumerTaxonomy(root) {
  const { parse, stringify } = await import("yaml");
  const profilePath = join(root, ".docs-protocol/document-authoring.yaml");
  const authoring = parse(await readFile(profilePath, "utf8"));
  const baseType = authoring.authoring.artifactTypes.find(({ type }) => type === "tutorial");
  assert.ok(baseType);
  const baseTemplate = await readFile(join(root, ".docs-protocol/templates/tutorial.md"), "utf8");

  async function addType({
    type,
    initialStatus,
    directory,
    prefix,
    title,
    sentinel,
  }) {
    const definition = structuredClone(baseType);
    definition.type = type;
    definition.initialStatus = initialStatus;
    definition.placement.directory = directory;
    definition.identity.grammar.prefixSegments = [prefix];
    definition.template.path = ".docs-protocol/templates/" + type + ".md";
    authoring.authoring.artifactTypes.push(definition);
    const template = baseTemplate
      .replace("type: tutorial", "type: " + type)
      .replace("status: proposed", "status: " + initialStatus)
      .replace("# Tutorial title", "# " + title)
      .replace("## Goal\n\nREPLACE_ME", "## Purpose\n\n" + sentinel);
    await writeFile(
      join(root, ".docs-protocol/templates/" + type + ".md"),
      template,
    );
  }

  await addType({
    type: "implementation-plan",
    initialStatus: "active",
    directory: "docs/plans",
    prefix: "plan",
    title: "Implementation plan",
    sentinel: "PLAN-BODY-ONLY-SENTINEL",
  });
  await addType({
    type: "qualification",
    initialStatus: "qualified",
    directory: "docs/qualifications",
    prefix: "qualification",
    title: "Qualification",
    sentinel: "QUALIFICATION-BODY-ONLY-SENTINEL",
  });
  await writeFile(profilePath, stringify(authoring));

  const schemaPath = join(root, ".docs-protocol/metadata.schema.json");
  const schema = JSON.parse(await readFile(schemaPath, "utf8"));
  schema.properties.type.enum.push("implementation-plan", "qualification");
  for (const [type, statuses] of [
    ["implementation-plan", ["draft", "active", "complete", "superseded"]],
    ["qualification", ["active", "qualified", "failed", "superseded"]],
  ]) {
    schema.oneOf.push({
      type: "object",
      required: ["type", "status"],
      properties: { type: { const: type }, status: { enum: statuses } },
    });
  }
  await writeFile(schemaPath, JSON.stringify(schema));
}

async function assertUnknownConsumerTypeRefused(root) {
  const before = await snapshot(root);
  const result = await runCli(
    [
      "new",
      "--type",
      "unregistered-kind",
      "--id",
      "plan.invalid",
      "--title",
      "Invalid type",
      "--owner",
      "documentation/team",
      "--summary",
      "Must be refused.",
      "--dry-run",
      "--json",
    ],
    root,
  );
  assert.notEqual(result.exitCode, 0);
  assert.deepEqual(await snapshot(root), before);
}

async function assertInvalidConsumerStatusRefused(root) {
  const schemaPath = join(root, ".docs-protocol/metadata.schema.json");
  const originalSchema = await readFile(schemaPath, "utf8");
  try {
    const invalidSchema = JSON.parse(originalSchema);
    const planRule = invalidSchema.oneOf.find(
      (candidate) => candidate.properties?.type?.const === "implementation-plan",
    );
    assert.ok(planRule);
    planRule.properties.status.enum = ["draft", "complete", "superseded"];
    await writeFile(schemaPath, JSON.stringify(invalidSchema));

    const before = await snapshot(root);
    const result = await runCli(
      [
        "new",
        "--type",
        "implementation-plan",
        "--id",
        "plan.invalid-status",
        "--title",
        "Invalid status",
        "--owner",
        "documentation/team",
        "--summary",
        "Must be refused by the consumer schema.",
        "--dry-run",
        "--json",
      ],
      root,
    );
    assert.notEqual(result.exitCode, 0);
    assert.deepEqual(await snapshot(root), before);
  } finally {
    await writeFile(schemaPath, originalSchema);
  }
}

async function createConsumerTaxonomyDocument(root, { type, id, title, summary }) {
  const args = [
    "new",
    "--type",
    type,
    "--id",
    id,
    "--title",
    title,
    "--owner",
    "documentation/team",
    "--summary",
    summary,
    "--json",
  ];
  const before = await snapshot(root);
  const preview = await runCli([...args, "--dry-run"], root);
  assert.equal(preview.exitCode, 0, JSON.stringify(preview));
  assert.deepEqual(await snapshot(root), before);
  const applied = await runCli(
    [...args, "--apply", "--expect", preview.envelope.result.planDigest],
    root,
  );
  assert.equal(applied.exitCode, 0, JSON.stringify(applied));
  assert.equal(applied.envelope.result.writeState, "applied");
  return applied;
}

async function assertConsumerTaxonomyQueries(root, activePlan) {
  assert.match(
    await readFile(join(root, activePlan.envelope.result.documentPath), "utf8"),
    /PLAN-BODY-ONLY-SENTINEL/u,
    "the body-only sentinel must exist before proving context excludes it",
  );
  await createConsumerTaxonomyDocument(root, {
    type: "implementation-plan",
    id: "plan.module",
    title: "Module plan",
    summary: "Active module implementation plan.",
  });
  const completedPlan = await createConsumerTaxonomyDocument(root, {
    type: "implementation-plan",
    id: "plan.retired",
    title: "Retired plan",
    summary: "Completed implementation plan.",
  });
  await createConsumerTaxonomyDocument(root, {
    type: "qualification",
    id: "qualification.core",
    title: "Core qualification",
    summary: "Qualified evidence record.",
  });
  const completedPath = join(root, completedPlan.envelope.result.documentPath);
  await writeFile(
    completedPath,
    (await readFile(completedPath, "utf8")).replace("status: active", "status: complete"),
  );

  const active = await runCli(
    [
      "find",
      "--type",
      "implementation-plan",
      "--status",
      "active",
      "--json",
    ],
    root,
  );
  assert.deepEqual(
    active.envelope.result.documents.map(({ id }) => id),
    ["plan.core", "plan.module"],
    "exact filters preserve deterministic ID ordering across consumer-defined plans",
  );
  const complete = await runCli(
    [
      "find",
      "--type",
      "implementation-plan",
      "--status",
      "complete",
      "--json",
    ],
    root,
  );
  assert.deepEqual(complete.envelope.result.documents.map(({ id }) => id), ["plan.retired"]);
  const qualified = await runCli(
    [
      "find",
      "--type",
      "qualification",
      "--status",
      "qualified",
      "--json",
    ],
    root,
  );
  assert.deepEqual(
    qualified.envelope.result.documents.map(({ id }) => id),
    ["qualification.core"],
  );

  const context = await runCli(
    [
      "context",
      "--type",
      "implementation-plan",
      "--status",
      "active",
      "--max-documents",
      "1",
      "--max-bytes",
      "4096",
      "--json",
    ],
    root,
  );
  assert.deepEqual(context.envelope.result.selection.query, {
    type: "implementation-plan",
    status: "active",
  });
  assert.equal(context.envelope.result.includedDocuments, 1);
  assert.equal(context.envelope.result.omittedDocuments, 1);
  assert.equal(context.envelope.result.truncated, true);
  assert.doesNotMatch(context.envelope.result.content, /PLAN-BODY-ONLY-SENTINEL/u);
  assert.match(context.envelope.result.content, /Active implementation plan/u);
  assert.equal(
    (await docsCheckV2(request(root))).envelope.outcome,
    "success",
  );
}

async function runConsumerTaxonomyE2E(root) {
  await configureConsumerTaxonomy(root);
  await assertUnknownConsumerTypeRefused(root);
  await assertInvalidConsumerStatusRefused(root);
  const activePlan = await createConsumerTaxonomyDocument(root, {
    type: "implementation-plan",
    id: "plan.core",
    title: "Core plan",
    summary: "Active implementation plan.",
  });
  await assertConsumerTaxonomyQueries(root, activePlan);
}

test(
  "consumer-defined plan and qualification types are authored and selected by exact filters",
  supported,
  async () => portableRepository(runConsumerTaxonomyE2E),
);
test(
  "task/todo/done vocabulary works with the real catalog, planner and writer",
  supported,
  async () =>
    portableRepository(async (root) => {
      const { parse, stringify } = await import("yaml");
      const profilePath = join(root, ".docs-protocol/document-authoring.yaml");
      const authoring = parse(await readFile(profilePath, "utf8"));
      const taskType = authoring.authoring.artifactTypes.find(({ type }) => type === "tutorial");
      taskType.type = "task";
      taskType.initialStatus = "todo";
      taskType.placement.directory = "docs/tasks";
      taskType.identity.grammar.prefixSegments = ["work", "task"];
      await writeFile(profilePath, stringify(authoring));
      const templatePath = join(root, ".docs-protocol/templates/tutorial.md");
      await writeFile(
        templatePath,
        (await readFile(templatePath, "utf8"))
          .replace("type: tutorial", "type: task")
          .replace("status: proposed", "status: todo"),
      );
      const schemaPath = join(root, ".docs-protocol/metadata.schema.json");
      const schema = JSON.parse(await readFile(schemaPath, "utf8"));
      schema.properties.type.enum.push("task");
      schema.oneOf.push({
        type: "object",
        required: ["type", "status"],
        properties: { type: { const: "task" }, status: { enum: ["todo", "done"] } },
      });
      await writeFile(schemaPath, JSON.stringify(schema));
      const portablePath = join(root, "docs.config.yaml");
      const portable = parse(await readFile(portablePath, "utf8"));
      portable.relations.blockers = {
        types: ["task"],
        statuses: ["todo"],
        subjectIncompatibleStatuses: ["done"],
      };
      await writeFile(portablePath, stringify(portable));

      const taskArgs = [
        "new",
        "--type",
        "task",
        "--id",
        "work.task.first",
        "--title",
        "First task",
        "--owner",
        "documentation/team",
        "--summary",
        "First portable task.",
        "--json",
      ];
      const preview = await runCli([...taskArgs, "--dry-run"], root);
      assert.equal(preview.exitCode, 0, JSON.stringify(preview));
      const blocker = await runCli(
        [...taskArgs, "--apply", "--expect", preview.envelope.result.planDigest],
        root,
      );
      assert.equal(blocker.exitCode, 0, JSON.stringify(blocker));
      const second = request(root, {
        apply: false,
        intent: { ...intent, type: "task", id: "work.task.second", title: "Second task" },
        blockedBy: ["work.task.first"],
      });
      const dependent = await docsNewV2(second);
      assert.deepEqual(dependent.envelope.result.compiled.relations, {
        blockedBy: ["work.task.first"],
        related: ["work.task.first"],
      });
      const applied = await docsNewV2({
        ...second,
        apply: true,
        expectedPlanDigest: dependent.envelope.result.planDigest,
      });
      assert.equal(applied.envelope.result.writeState, "applied");
      assert.equal((await docsCheckV2(request(root))).envelope.outcome, "success");
      const subjectPath = join(root, applied.envelope.result.documentPath);
      await writeFile(
        subjectPath,
        (await readFile(subjectPath, "utf8")).replace("status: todo", "status: done"),
      );
      const checked = await docsCheckV2(request(root));
      assert.equal(checked.envelope.outcome, "violation");
      assert.ok(
        checked.envelope.diagnostics.some(({ message }) =>
          /done.*cannot retain blockers/u.test(message),
        ),
      );
    }),
);
