import {
  checkAuthorityChanges,
  execute,
  newCliArguments,
  supported,
  intent,
  request,
  runCli,
  literalRootOnboarding,
  literalReadmeWalkthrough,
} from "./support/portable-walkthrough.ts";
import { createNodeDocsApi } from "../dist/features/docs-command/adapters/inbound/node-docs-api.js";
import { DocsProtocol } from "../dist/features/portable-documentation/application/docs-protocol.js";
import { YamlCompiledOutputReader } from "../dist/features/portable-documentation/adapters/outbound/yaml-compiled-output-reader.js";
import { createCommunityMiniSearchIndex } from "../dist/features/portable-documentation/adapters/outbound/minisearch-adapter.js";
import { createDocsProtocolApi } from "../dist/features/docs-command/adapters/inbound/protocol-api.js";
import { NodeDocumentAuthoringPort } from "../dist/features/portable-documentation/adapters/outbound/document-authoring-port.js";
import { NodeDocsProfileReader } from "../dist/features/portable-documentation/adapters/outbound/node-profile-reader.js";
import { NodeDocsAdoptionInspector } from "../dist/features/portable-documentation/adapters/outbound/node-adoption-inspector.js";
import { NodeCodeAnchorMatcher } from "../dist/features/portable-documentation/adapters/outbound/node-code-anchor-matcher.js";
import assert from "node:assert/strict";
import { cp, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { docsInitApply, docsInitPlan, docsNewV2, docsCheckV2 } from "../dist/index.js";
import { assertDocsCommandEnvelopeSchema } from "../dist/features/docs-command/adapters/outbound/docs-command-envelope-schema-validator.js";
import { portableRepository, snapshot } from "./fixtures/portable-test-repository.mjs";

test(
  "literal root onboarding completes human previews, reviewed applies and reachability",
  supported,
  async () =>
    portableRepository((root) => literalRootOnboarding(root, snapshot), { bootstrap: false }),
);

test(
  "literal README walkthrough uses its generated owner and reviewed new digest",
  supported,
  async () =>
    portableRepository((root) => literalReadmeWalkthrough(root, snapshot), { bootstrap: false }),
);

test("API and CLI refuse unreviewed bytes without any persisted effects", supported, async () =>
  portableRepository(async (root) => {
    const preview = await docsNewV2(request(root, { apply: false }));
    const digest = preview.envelope.result.planDigest;
    const before = await snapshot(root);
    const args = newCliArguments();
    for (const [expectedPlanDigest, outcome, exitCode] of [
      ["bad", "invalid-input", 2],
      [`sha256:${"0".repeat(64)}`, "authority-stale", 1],
      [`${digest}\n`, "invalid-input", 2],
    ]) {
      for (const response of [
        await docsNewV2(request(root, { apply: true, expectedPlanDigest })),
        await runCli([...args, "--apply", "--expect", expectedPlanDigest], root),
      ]) {
        assert.equal(response.exitCode, exitCode);
        assert.equal(response.envelope.outcome, outcome);
        await assertDocsCommandEnvelopeSchema(response.envelope);
        assert.deepEqual(await snapshot(root), before);
      }
    }
    for (const suffix of [
      ["--dry-run", "--expect", digest],
      ["--apply", "--expect"],
      ["--apply", "--expect", digest, "--expect", digest],
    ]) {
      assert.equal((await runCli([...args, ...suffix], root)).exitCode, 2);
      assert.deepEqual(await snapshot(root), before);
    }
    const applied = await docsNewV2(request(root, { apply: true, expectedPlanDigest: digest }));
    assert.equal(applied.envelope.result.writeState, "applied");
    assert.equal(
      applied.envelope.result.compiled.document.content,
      preview.envelope.result.compiled.document.content,
    );
    assert.equal(
      await readFile(join(root, applied.envelope.result.documentPath), "utf8"),
      preview.envelope.result.compiled.document.content,
    );
  }),
);

test(
  "template, catalog and authoring authority changes invalidate the reviewed Plan",
  supported,
  async () =>
    portableRepository(async (root) => {
      await checkAuthorityChanges(root, snapshot);
    }),
);

test(
  "outer profile is distinct from Plan identity and current blocker policy still applies",
  supported,
  async () =>
    portableRepository(async (root) => {
      const blocker = await docsNewV2(request(root, { apply: true }));
      assert.equal(blocker.envelope.result.writeState, "applied", "direct Apply remains supported");
      const subject = request(root, {
        apply: false,
        intent: { ...intent, id: "ADR-0002", title: "Dependent decision" },
        blockedBy: ["ADR-0001"],
      });
      const preview = await docsNewV2(subject);
      const profilePath = join(root, "docs.config.yaml");
      const original = await readFile(profilePath, "utf8");
      await writeFile(
        profilePath,
        original.replace(
          "subjectIncompatibleStatuses: [accepted, active, deprecated, superseded]",
          "subjectIncompatibleStatuses: [done]",
        ),
      );
      const changedOuter = await docsNewV2(subject);
      assert.equal(changedOuter.envelope.result.planDigest, preview.envelope.result.planDigest);
      await writeFile(profilePath, original.replace("statuses: [proposed]", "statuses: [todo]"));
      const before = await snapshot(root);
      await assert.rejects(
        docsNewV2({
          ...subject,
          apply: true,
          expectedPlanDigest: preview.envelope.result.planDigest,
        }),
        /configured blocker/u,
      );
      assert.deepEqual(await snapshot(root), before);
    }),
);

test(
  "metadata format remains annotation while explicit schema constraints enforce values",
  supported,
  async () =>
    portableRepository(async (root) => {
      const path = join(root, ".docs-protocol/metadata.schema.json");
      const schema = JSON.parse(await readFile(path, "utf8"));
      schema.properties.evidence_url = { type: "string", format: "uri" };
      await writeFile(path, JSON.stringify(schema));
      const input = request(root, {
        apply: false,
        additionalMetadata: { evidence_url: "not a URI" },
      });
      assert.equal((await docsNewV2(input)).envelope.outcome, "success");
      schema.properties.evidence_url.pattern = "^https://";
      await writeFile(path, JSON.stringify(schema));
      await assert.rejects(docsNewV2(input));
      assert.equal((await docsCheckV2(request(root))).envelope.outcome, "success");
    }),
);

test(
  "Windows bootstrap mutation explicitly refuses before effects",
  { skip: process.platform !== "win32" && "Windows refusal requires Windows" },
  async () =>
    portableRepository(
      async (root, init) => {
        const preview = await docsInitPlan(init);
        const before = await snapshot(root);
        await assert.rejects(
          docsInitApply({ ...init, expectedPlanDigest: preview.planDigest }),
          (error) => error.code === "KNOWN_FILE_APPLY_UNSUPPORTED",
        );
        assert.deepEqual(await snapshot(root), before);
      },
      { bootstrap: false },
    ),
);

test("consumer feature example enforces declared layer edges and curated entrypoints", async () =>
  portableRepository(
    async (root) => {
      await cp(new URL("./fixtures/feature-module-example", import.meta.url), root, {
        recursive: true,
      });
      const foundation = fileURLToPath(
        new URL("../../engineering-foundation/dist/cli.js", import.meta.url),
      );
      const check = async () => {
        try {
          return {
            ...(await execute(process.execPath, [foundation, "check", "--consumer", root])),
            code: 0,
          };
        } catch (error) {
          return error;
        }
      };
      const valid = await check();
      assert.equal(valid.code, 0, valid.stdout);
      const negativeImports = [
        [
          "features/availability/application/availability.ts",
          'import { MemoryStock } from "../adapters/memory.js";\nvoid MemoryStock;\n',
        ],
        [
          "index.ts",
          'import { createAvailability as hidden } from "./features/availability/application/availability.js";\nvoid hidden;\n',
        ],
      ];
      for (const [relative, source] of negativeImports) {
        const path = join(root, "packages/stock/src", relative);
        const original = await readFile(path, "utf8");
        await writeFile(path, source + original);
        const invalid = await check();
        assert.equal(invalid.code, 1, invalid.stdout);
        assert.match(invalid.stdout, /architecture.source-dependencies/u);
        assert.match(invalid.stdout, /boundary|entrypoint/u);
        await writeFile(path, original);
      }
    },
    { bootstrap: false },
  ));

test("matching digest retains lower-layer destination preimage checks", supported, async () =>
  portableRepository(async (root) => {
    const preview = await docsNewV2(request(root, { apply: false }));
    let enteredApply = false;
    class ConcurrentWriter extends NodeDocumentAuthoringPort {
      async apply(input) {
        enteredApply = true;
        await writeFile(
          join(root, input.plan.destination),
          "Concurrent writer owns these bytes.\n",
        );
        return super.apply(input);
      }
    }
    const protocol = createDocsProtocolApi(
      new DocsProtocol({
        compiledOutput: new YamlCompiledOutputReader(),
        searchIndex: createCommunityMiniSearchIndex(),
        foundation: new ConcurrentWriter(),
        profiles: new NodeDocsProfileReader(),
        adoption: new NodeDocsAdoptionInspector(),
        anchors: new NodeCodeAnchorMatcher(),
      }),
    );
    const result = await protocol.newDocumentV2(
      request(root, { apply: true, expectedPlanDigest: preview.envelope.result.planDigest }),
    );
    assert.equal(enteredApply, true, "the matching approval reached the real writer");
    assert.notEqual(result.envelope.outcome, "success");
    assert.equal(
      await readFile(join(root, preview.envelope.result.documentPath), "utf8"),
      "Concurrent writer owns these bytes.\n",
    );
  }),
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


test(
  "consumer-defined implementation-plan and qualification types are created and queried by exact type/status",
  supported,
  async () =>
    portableRepository(async (root) => {
      const { parse, stringify } = await import("yaml");
      const profilePath = join(root, ".docs-protocol/document-authoring.yaml");
      const authoring = parse(await readFile(profilePath, "utf8"));
      const tutorialType = authoring.authoring.artifactTypes.find(({ type }) => type === "tutorial");
      assert.ok(tutorialType, "bootstrap supplies one reusable consumer artifact type");

      const tutorialTemplatePath = join(root, ".docs-protocol/templates/tutorial.md");
      const tutorialTemplate = await readFile(tutorialTemplatePath, "utf8");
      const planType = structuredClone(tutorialType);
      planType.type = "implementation-plan";
      planType.initialStatus = "active";
      planType.placement.directory = "docs/plans";
      planType.identity.grammar.prefixSegments = ["plan"];
      planType.template.path = ".docs-protocol/templates/implementation-plan.md";
      authoring.authoring.artifactTypes.push(planType);

      const qualificationType = structuredClone(tutorialType);
      qualificationType.type = "qualification";
      qualificationType.initialStatus = "qualified";
      qualificationType.placement.directory = "docs/qualifications";
      qualificationType.identity.grammar.prefixSegments = ["qualification"];
      qualificationType.template.path = ".docs-protocol/templates/qualification.md";
      authoring.authoring.artifactTypes.push(qualificationType);
      await writeFile(profilePath, stringify(authoring));

      const planTemplate = tutorialTemplate
        .replace("type: tutorial", "type: implementation-plan")
        .replace("status: proposed", "status: active")
        .replace("# Tutorial title", "# Implementation plan title")
        .replace("## Goal\n\nREPLACE_ME", "## Outcome\n\nPLAN-BODY-ONLY-SENTINEL");
      const qualificationTemplate = tutorialTemplate
        .replace("type: tutorial", "type: qualification")
        .replace("status: proposed", "status: qualified")
        .replace("# Tutorial title", "# Qualification title")
        .replace("## Goal\n\nREPLACE_ME", "## Evidence\n\nQUALIFICATION-BODY-ONLY-SENTINEL");
      await writeFile(join(root, ".docs-protocol/templates/implementation-plan.md"), planTemplate);
      await writeFile(join(root, ".docs-protocol/templates/qualification.md"), qualificationTemplate);

      const schemaPath = join(root, ".docs-protocol/metadata.schema.json");
      const schema = JSON.parse(await readFile(schemaPath, "utf8"));
      schema.properties.type.enum.push("implementation-plan", "qualification");
      schema.oneOf.push(
        {
          type: "object",
          required: ["type", "status"],
          properties: {
            type: { const: "implementation-plan" },
            status: { enum: ["draft", "active", "complete", "superseded"] },
          },
        },
        {
          type: "object",
          required: ["type", "status"],
          properties: {
            type: { const: "qualification" },
            status: { enum: ["active", "qualified", "failed", "superseded"] },
          },
        },
      );
      await writeFile(schemaPath, JSON.stringify(schema));

      const invalidTypeBefore = await snapshot(root);
      const invalidType = await runCli(
        [
          "new", "--type", "unregistered-kind", "--id", "plan.invalid", "--title", "Invalid type",
          "--owner", "documentation/team", "--summary", "Must be refused.", "--dry-run", "--json",
        ],
        root,
      );
      assert.notEqual(invalidType.exitCode, 0);
      assert.deepEqual(await snapshot(root), invalidTypeBefore, "unknown type must not publish");

      const originalSchema = await readFile(schemaPath, "utf8");
      const invalidSchema = JSON.parse(originalSchema);
      const planRule = invalidSchema.oneOf.find(
        ({ properties }) => properties?.type?.const === "implementation-plan",
      );
      assert.ok(planRule, "the consumer schema declares the implementation-plan status vocabulary");
      planRule.properties.status.enum = ["draft", "complete", "superseded"];
      await writeFile(schemaPath, JSON.stringify(invalidSchema));
      const invalidStatusBefore = await snapshot(root);
      const invalidStatus = await runCli(
        [
          "new", "--type", "implementation-plan", "--id", "plan.invalid-status",
          "--title", "Invalid status", "--owner", "documentation/team",
          "--summary", "Must be refused by the consumer schema.", "--dry-run", "--json",
        ],
        root,
      );
      assert.notEqual(invalidStatus.exitCode, 0);
      assert.deepEqual(
        await snapshot(root),
        invalidStatusBefore,
        "a generated status outside the consumer vocabulary must not publish",
      );
      await writeFile(schemaPath, originalSchema);

      async function create(type, id, title, summary) {
        const args = [
          "new", "--type", type, "--id", id, "--title", title,
          "--owner", "documentation/team", "--summary", summary, "--json",
        ];
        const beforePreview = await snapshot(root);
        const preview = await runCli([...args, "--dry-run"], root);
        assert.equal(preview.exitCode, 0, JSON.stringify(preview));
        assert.deepEqual(await snapshot(root), beforePreview, "dry-run must not write");
        const applied = await runCli(
          [...args, "--apply", "--expect", preview.envelope.result.planDigest],
          root,
        );
        assert.equal(applied.exitCode, 0, JSON.stringify(applied));
        assert.equal(applied.envelope.result.writeState, "applied");
        return applied;
      }

      await create(
        "implementation-plan",
        "plan.core-foundation",
        "Core foundation plan",
        "Active implementation plan for the core foundation.",
      );
      await create(
        "implementation-plan",
        "plan.module-composition",
        "Module composition plan",
        "Active implementation plan for module composition.",
      );
      const completed = await create(
        "implementation-plan",
        "plan.retired-foundation",
        "Retired foundation plan",
        "A completed plan retained as history.",
      );
      const completedPath = join(root, completed.envelope.result.documentPath);
      const completedBytes = await readFile(completedPath, "utf8");
      await writeFile(completedPath, completedBytes.replace("status: active", "status: complete"));
      await create(
        "qualification",
        "qualification.core-foundation",
        "Core foundation qualification",
        "Qualified evidence for the core foundation artifact.",
      );

      const activePlans = await runCli(
        ["find", "--type", "implementation-plan", "--status", "active", "--json"],
        root,
      );
      assert.equal(activePlans.exitCode, 0, JSON.stringify(activePlans));
      assert.deepEqual(
        activePlans.envelope.result.documents.map(({ id }) => id),
        ["plan.core-foundation", "plan.module-composition"],
        "exact type/status filters return only active plans in deterministic ID order",
      );

      const completedPlans = await runCli(
        ["find", "--type", "implementation-plan", "--status", "complete", "--json"],
        root,
      );
      assert.deepEqual(
        completedPlans.envelope.result.documents.map(({ id }) => id),
        ["plan.retired-foundation"],
      );

      const qualifications = await runCli(
        ["find", "--type", "qualification", "--status", "qualified", "--json"],
        root,
      );
      assert.deepEqual(
        qualifications.envelope.result.documents.map(({ id }) => id),
        ["qualification.core-foundation"],
      );

      const context = await runCli(
        [
          "context", "--type", "implementation-plan", "--status", "active",
          "--max-documents", "1", "--max-bytes", "4096", "--json",
        ],
        root,
      );
      assert.equal(context.exitCode, 0, JSON.stringify(context));
      assert.deepEqual(context.envelope.result.selection.query, {
        type: "implementation-plan",
        status: "active",
      });
      assert.equal(context.envelope.result.includedDocuments, 1);
      assert.equal(context.envelope.result.omittedDocuments, 1);
      assert.equal(context.envelope.result.truncated, true);
      assert.doesNotMatch(context.envelope.result.content, /PLAN-BODY-ONLY-SENTINEL/u);
      assert.match(context.envelope.result.content, /Active implementation plan/u);

      assert.equal((await docsCheckV2(request(root))).envelope.outcome, "success");
    }),
);

test("init preserves an existing v3 tree and requires explicit migration", supported, async () =>
  portableRepository(async (root, init) => {
    const { parse, stringify } = await import("yaml");
    const path = join(root, "docs.config.yaml");
    const profile = parse(await readFile(path, "utf8"));
    profile.schemaVersion = 3;
    delete profile.relations;
    await writeFile(path, stringify(profile));
    assert.equal((await docsCheckV2(request(root))).envelope.outcome, "success");
    const before = await snapshot(root);
    const plan = await docsInitPlan(init);
    assert.equal(plan.writeState, "blocked");
    assert.ok(plan.issues.some(({ path: issuePath }) => issuePath === "docs.config.yaml"));
    assert.deepEqual(await snapshot(root), before);
  }),
);

test(
  "matching approval preserves foreign transaction evidence encountered by Apply",
  supported,
  async () =>
    portableRepository(async (root) => {
      const preview = await docsNewV2(request(root, { apply: false }));
      const evidencePath = join(root, ".agent-teams-local/scaffolding-transaction.json");
      const evidence = Buffer.from('{"foreign":"preserve exact bytes"}\n');
      let applied = false;
      class ForeignEvidence extends NodeDocumentAuthoringPort {
        async apply(input) {
          applied = true;
          await writeFile(evidencePath, evidence);
          return super.apply(input);
        }
      }
      const protocol = createDocsProtocolApi(
        new DocsProtocol({
          compiledOutput: new YamlCompiledOutputReader(),
          searchIndex: createCommunityMiniSearchIndex(),
          foundation: new ForeignEvidence(),
          profiles: new NodeDocsProfileReader(),
          adoption: new NodeDocsAdoptionInspector(),
          anchors: new NodeCodeAnchorMatcher(),
        }),
      );
      const result = await protocol.newDocumentV2(
        request(root, { apply: true, expectedPlanDigest: preview.envelope.result.planDigest }),
      );
      assert.equal(applied, true);
      assert.equal(result.envelope.outcome, "recovery-required");
      assert.deepEqual(await readFile(evidencePath), evidence);
      await assert.rejects(readFile(join(root, preview.envelope.result.documentPath)), {
        code: "ENOENT",
      });
    }),
);

for (const pauseAt of ["profile", "plan"]) {
  for (const mutation of ["clear", "replace", "preview", "disable", "matching", "direct"]) {
    test(`invocation approval capture at ${pauseAt}: ${mutation}`, supported, async () =>
      portableRepository(async (root) => {
        const preview = await docsNewV2(request(root, { apply: false }));
        const matchingDigest = preview.envelope.result.planDigest;
        assert.equal(preview.envelope.result.writeState, "preview");
        const entered = Promise.withResolvers();
        const released = Promise.withResolvers();
        let paused = false;
        let applies = 0;
        async function pause(stage) {
          if (stage !== pauseAt || paused) {
            return;
          }
          paused = true;
          entered.resolve();
          await released.promise;
        }
        class PausedProfiles extends NodeDocsProfileReader {
          async read(input) {
            await pause("profile");
            return super.read(input);
          }
        }
        class PausedAuthoring extends NodeDocumentAuthoringPort {
          async plan(input) {
            const compiled = await super.plan(input);
            await pause("plan");
            return compiled;
          }
          async apply(input) {
            applies++;
            return super.apply(input);
          }
        }
        const api = createNodeDocsApi(() =>
          createDocsProtocolApi(
            new DocsProtocol({
              compiledOutput: new YamlCompiledOutputReader(),
              searchIndex: createCommunityMiniSearchIndex(),
              foundation: new PausedAuthoring(),
              profiles: new PausedProfiles(),
              adoption: new NodeDocsAdoptionInspector(),
              anchors: new NodeCodeAnchorMatcher(),
            }),
          ),
        );
        const input = request(root, {
          apply: mutation !== "preview",
          ...(mutation === "preview" || mutation === "direct"
            ? {}
            : {
                expectedPlanDigest:
                  mutation === "matching" ? matchingDigest : `sha256:${"f".repeat(64)}`,
              }),
        });
        const before = await snapshot(root);
        const pending = api.docsNewV2(input);
        await entered.promise;
        try {
          if (mutation === "clear") {
            input.expectedPlanDigest = undefined;
          }
          if (mutation === "replace") {
            input.expectedPlanDigest = matchingDigest;
          }
          if (mutation === "preview") {
            input.apply = true;
          }
          if (mutation === "disable") {
            input.apply = false;
            input.expectedPlanDigest = undefined;
          }
          if (mutation === "matching") {
            input.expectedPlanDigest = `sha256:${"e".repeat(64)}`;
            input.apply = false;
          }
        } finally {
          released.resolve();
        }
        const result = await pending;
        const positive = mutation === "matching" || mutation === "direct";
        assert.equal(applies, positive ? 1 : 0);
        if (positive) {
          assert.equal(result.exitCode, 0);
          assert.equal(result.envelope.result.writeState, "applied");
          assert.equal(
            await readFile(join(root, result.envelope.result.documentPath), "utf8"),
            preview.envelope.result.compiled.document.content,
          );
        } else {
          assert.deepEqual(await snapshot(root), before);
          assert.equal(result.exitCode, mutation === "preview" ? 0 : 1);
          assert.equal(
            result.envelope.outcome,
            mutation === "preview" ? "success" : "authority-stale",
          );
          assert.equal(
            result.envelope.result.writeState,
            mutation === "preview" ? "preview" : "blocked",
          );
        }
      }),
    );
  }
}
