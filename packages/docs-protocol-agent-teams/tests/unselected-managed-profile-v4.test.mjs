import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { Ajv2020 } from "ajv/dist/2020.js";
import { loadUnselectedManagedProfileV4 } from "../dist/consumer-integration/adapters/unselected-managed-profile-v4-loader.js";
import { loadUnselectedCohortV3 } from "../dist/consumer-integration/adapters/unselected-cohort-v3-loader.js";
import { projectManagedSuccessorState } from "../dist/consumer-integration/application-api.js";
import { assertConsumerIntegrationProfileSchema } from "../dist/consumer-integration/adapters/consumer-integration-schema-validator.js";
import { parseJsonRecord } from "../dist/consumer-integration/adapters/strict-json-record.js";
const read = async (path) => JSON.parse(await readFile(new URL(path, import.meta.url), "utf8"));
const digest = (digit) => `sha256:${digit.repeat(64)}`;
const policy = await read("../assets/runtime-policy.v1.json"),
  packageCoordinate = { version: "1.0.0", integrity: `sha512-${"A".repeat(86)}==` };
const cohort = () =>
  JSON.parse(
    JSON.stringify({
      schemaVersion: 3,
      cohortId: "candidate-v3",
      channel: "rc",
      recordDigest: digest("1"),
      qualificationEventDigest: digest("2"),
      eligibleAfter: "2026-09-28T00:00:00Z",
      upgradeFrom: ["prior-v2"],
      rollbackTo: ["prior-v2"],
      candidateDigest: digest("9"),
      packages: Object.fromEntries(
        [
          "repositoryMutation",
          "documentAuthoring",
          "docsProtocol",
          "docsProtocolAgentTeams",
          "engineeringFoundation",
        ].map((key) => [key, packageCoordinate]),
      ),
      workflow: {
        repository: "agent-teams-ai/.github",
        path: ".github/workflows/docs-protocol-check.yml",
        revision: "a".repeat(40),
        blobSha: "b".repeat(40),
      },
      assets: {
        skillDigest: digest("3"),
        callerWorkflowDigest: digest("4"),
        assetCatalogDigest: digest("5"),
        transitionCatalogDigest: digest("6"),
      },
      schemas: {
        consumerIntegration: 4,
        managedState: 3,
        docsProtocol: 1,
        qualificationReceipt: 1,
      },
      runtime: {
        policy: { id: policy.policyId, version: policy.policyVersion, digest: policy.sourceDigest },
        selectedLane: "node-26-managed-qualified",
        node: ">=26.12.1 <27",
        pnpm: policy.managedRuntime.pnpm,
        qualificationRuntime:
          policy.managedRuntime.lanes["node-26-managed-qualified"].qualificationRuntime,
        runtimeClosure: { domain: "agent-teams.docs-runtime-closure/v2", digest: digest("7") },
      },
    }),
  );
const profile = () => ({
  schemaVersion: 4,
  repository: { provider: "github", id: "123", nameWithOwner: "example/docs" },
  integrationRoot: ".",
  packageManager: "pnpm",
  profilePath: "architecture/foundation/docs-protocol.yaml",
  skillPath: ".agents/skills/docs-authoring/SKILL.md",
  callerWorkflowPath: ".github/workflows/docs-protocol.yml",
  managedStatePath: "architecture/foundation/docs-protocol-managed-state.json",
  governedDocsRoots: ["docs"],
  cohort: cohort(),
  qualification: {
    contractPath: "architecture/foundation/docs-protocol-qualification.json",
    gateCommand: "pnpm docs:protocol:check",
  },
});
const fullCohort = (binding) => ({
  ...binding,
  lifecycleState: "QUALIFIED",
  canaryRepositoryIds: ["1"],
});
const route = [
  "<!-- agent-teams-docs:route/v1 begin -->",
  "Use [.agents/skills/docs-authoring/SKILL.md](.agents/skills/docs-authoring/SKILL.md) for documentation.",
  "<!-- agent-teams-docs:route/v1 end -->",
].join("\n");
const scripts = Object.fromEntries(
  ["check", "doctor", "find", "info", "new", "recover"].map((command) => [
    `docs:${command}`,
    `agent-teams-docs ${command} --consumer . --profile architecture/foundation/docs-protocol.yaml`,
  ]),
);
const assets = () => ({
  ...cohort().assets,
  agentsRouteDigest: sha(route),
  docsScriptsDigest: sha(canonical(scripts)),
});
const canonical = (value) =>
  value === null || typeof value !== "object"
    ? JSON.stringify(value)
    : Array.isArray(value)
      ? `[${value.map(canonical).join(",")}]`
      : `{${Object.keys(value)
          .toSorted()
          .map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`)
          .join(",")}}`;
const sha = (value) => `sha256:${createHash("sha256").update(value).digest("hex")}`;
test("packed successor refs compile and profile4 remains unselected", async () => {
  const manifest = await read("../package.json");
  assert.equal(manifest.exports["./schemas/*"], "./schemas/*");
  assert.ok(manifest.files.includes("schemas"));
  assert.equal(policy.policyVersion, "3.2.0");
  assert.equal(policy.managedCandidate.status, "candidate-unqualified");
  assert.notEqual(policy.productionDefault.status, "QUALIFIED");
  assert.notEqual(policy.productionDefault.status, "CANARY");
  const ajv = new Ajv2020({ strict: true });
  ajv.addSchema(await read("../schemas/qualified-docs-cohort/v3.schema.json"));
  const validateState = ajv.compile(
    await read("../schemas/docs-consumer-managed-state/v3.schema.json"),
  );
  const selected = await loadUnselectedManagedProfileV4(JSON.stringify(profile()));
  assert.deepEqual(Object.keys(selected.cohort).toSorted(), Object.keys(cohort()).toSorted());
  await assert.doesNotReject(assertConsumerIntegrationProfileSchema(selected));
  await assert.rejects(
    assertConsumerIntegrationProfileSchema({ ...selected, schemaVersion: 5 }),
    /schemaVersion must be exactly 1, 2, 3, or 4/u,
  );
  const state = JSON.parse(projectManagedSuccessorState(selected, assets()));
  assert.equal(validateState(state), true, JSON.stringify(validateState.errors));
  assert.equal(state.assets.agentsRouteDigest, sha(route));
  assert.equal(state.assets.docsScriptsDigest, sha(canonical(scripts)));
  const { stateDigest, ...body } = state;
  assert.equal(
    stateDigest,
    "sha256:3cc39b565046f3358a020440ad198c8356ee86b730a6cdf0799eb08c296fd9f2",
  );
  assert.equal(
    stateDigest,
    sha(canonical({ domain: "agent-teams.docs-protocol.managed-state/v3", body })),
  );
  assert.equal(state.cohortAuthority.candidateDigest, selected.cohort.candidateDigest);
  assert.deepEqual(state.workflow, selected.cohort.workflow);
  for (const change of [
    (s) => {
      s.schemas.managedState = 2;
    },
    (s) => {
      s.cohortAuthority.candidateDigest = digest("0");
    },
    (s) => {
      s.extra = true;
    },
  ]) {
    const invalid = structuredClone(state);
    change(invalid);
    assert.equal(validateState(invalid), false);
  }
  const old = new Ajv2020({ strict: true });
  old.addSchema(await read("../schemas/qualified-docs-cohort/v2.schema.json"));
  assert.equal(
    old.compile(await read("../schemas/docs-consumer-managed-state/v2.schema.json"))(state),
    false,
  );
});
test("generic profile4 dispatch binds the actual packed policy digest and runtime tuple", async () => {
  const valid = profile();
  assert.notEqual(
    valid.cohort.packages.repositoryMutation,
    valid.cohort.packages.documentAuthoring,
  );
  await assert.doesNotReject(assertConsumerIntegrationProfileSchema(valid));
  for (const [name, mutate] of [
    [
      "forged nonzero policy digest",
      (p) => {
        p.cohort.runtime.policy.digest = digest("f");
      },
    ],
    [
      "wrong exact qualification runtime",
      (p) => {
        p.cohort.runtime.qualificationRuntime.pnpmVersion = "11.19.0";
      },
    ],
    [
      "previous exact qualification runtime",
      (p) => {
        p.cohort.runtime.qualificationRuntime.pnpmVersion = "11.20.0";
      },
    ],
  ]) {
    const invalid = profile();
    mutate(invalid);
    const expected = /runtime differs from the packed managed policy lane/u;
    await assert.rejects(assertConsumerIntegrationProfileSchema(invalid), expected, name);
    await assert.rejects(loadUnselectedManagedProfileV4(JSON.stringify(invalid)), expected, name);
  }
  const previous = profile();
  previous.cohort.runtime.policy.version = "3.1.0";
  await assert.rejects(assertConsumerIntegrationProfileSchema(previous), {
    name: "TypeError",
    message:
      "docs-consumer-integration-profile-v4 validation failed: /cohort/runtime/policy/version must be equal to constant",
  });
  await assert.rejects(loadUnselectedManagedProfileV4(JSON.stringify(previous)), {
    name: "TypeError",
    message:
      /^Invalid managed profile v4: \[\{"instancePath":"\/cohort\/runtime\/policy\/version","schemaPath":"[^"]+","keyword":"const","params":\{"allowedValue":"3\.2\.0"\},"message":"must be equal to constant"\}\]$/u,
  });
});
test("profile refuses mixed generations and policy swaps", async () => {
  for (const mutate of [
    (p) => {
      p.schemaVersion = 3;
    },
    (p) => {
      p.schemaVersion = 5;
    },
    (p) => {
      p.cohort.schemaVersion = 2;
    },
    (p) => {
      p.cohort.schemas.managedState = 2;
    },
    (p) => {
      p.cohort.schemas.qualificationReceipt = 2;
    },
    (p) => {
      delete p.cohort.recordDigest;
    },
    (p) => {
      p.cohort.recordDigest = `sha512:${"1".repeat(64)}`;
    },
    (p) => {
      delete p.cohort.qualificationEventDigest;
    },
    (p) => {
      p.cohort.qualificationEventDigest = digest("2").slice(1);
    },
    (p) => {
      p.cohort.runtime.selectedLane = "node-24-production-default";
    },
    (p) => {
      p.cohort.runtime.policy.digest = digest("f");
    },
    (p) => {
      p.cohort.packages.docsProtocolMcp = packageCoordinate;
    },
    (p) => {
      p.cohort.candidateDigest = digest("0");
    },
    (p) => {
      p.cohort.rollbackTo = ["unrelated"];
    },
    (p) => {
      p.cohort.lifecycleState = "QUALIFIED";
    },
    (p) => {
      p.cohort.canaryRepositoryIds = ["1"];
    },
  ]) {
    const invalid = profile();
    mutate(invalid);
    await assert.rejects(assertConsumerIntegrationProfileSchema(invalid));
    await assert.rejects(loadUnselectedManagedProfileV4(JSON.stringify(invalid)));
  }
  await assert.rejects(
    loadUnselectedManagedProfileV4(
      JSON.stringify(profile()).replace(
        '"selectedLane":"node-26-managed-qualified"',
        '"selectedLane":"node-26-managed-qualified","selected\\u004cane":"node-24-production-default"',
      ),
    ),
  );
  await assert.rejects(
    loadUnselectedManagedProfileV4("x".repeat(1024 * 1024 + 1)),
    /bounded input size/,
  );
});
test("successor state rejects asset digests unrelated to the cohort or paths", async () => {
  const selected = await loadUnselectedManagedProfileV4(JSON.stringify(profile()));
  for (const [key, wrongDigest] of [
    ["skillDigest", digest("f")],
    ["agentsRouteDigest", digest("8")],
    ["docsScriptsDigest", digest("a")],
  ]) {
    assert.throws(
      () => projectManagedSuccessorState(selected, { ...assets(), [key]: wrongDigest }),
      /Successor state assets do not bind the cohort/,
      key,
    );
  }
});
test("managed profile v4 strict JSON diagnostics identify invalid input", async () => {
  for (const [source, message] of [
    [
      '{"schemaVersion":4,"schemaVersion":4}',
      "Managed profile v4 must not contain duplicate keys.",
    ],
    ["[]", "Managed profile v4 must be one JSON object."],
  ]) {
    await assert.rejects(loadUnselectedManagedProfileV4(source), {
      name: "ConsumerJsonInputError",
      message,
    });
  }
});
test("JSON record subjects identify schemas and retain manifest defaults", () => {
  for (const [source, subject, message] of [
    ['{"name":"a","name":"b"}', undefined, "Package manifest must not contain duplicate keys."],
    ["[]", undefined, "Package manifest must be one JSON object."],
    [
      '{"name":"a","name":"b"}',
      "Qualified cohort v3 schema",
      "Qualified cohort v3 schema must not contain duplicate keys.",
    ],
    ["[]", "Managed profile v4 schema", "Managed profile v4 schema must be one JSON object."],
  ]) {
    assert.throws(() => parseJsonRecord(source, subject), {
      name: "ConsumerJsonInputError",
      message,
    });
  }
});
test("all successor package coordinates require exact semantic versions through loaders and state refs", async () => {
  const ajv = new Ajv2020({ strict: true });
  ajv.addSchema(await read("../schemas/qualified-docs-cohort/v3.schema.json"));
  const validateCohort = ajv.getSchema("https://agent-teams.ai/schemas/qualified-docs-cohort/v3");
  const validateProfile = ajv.compile(
    await read("../schemas/docs-consumer-integration-profile/v4.schema.json"),
  );
  const validateState = ajv.compile(
    await read("../schemas/docs-consumer-managed-state/v3.schema.json"),
  );
  const accepted = ["1.0.0", "1.0.0-rc.1", "1.0.0-rc.1+build.01", "0.0.0+001"];
  const rejected = [
    "1.0.0-..",
    "01.0.0",
    "1.0.0-01",
    "1.0.0-",
    "1.0.0+",
    "1.0.0+bad..id",
    "1.0.0-rc.01",
  ];
  for (const version of accepted) {
    const candidate = profile();
    candidate.cohort.packages.docsProtocol = { ...packageCoordinate, version };
    assert.equal(validateCohort(fullCohort(candidate.cohort)), true, version);
    assert.equal(validateProfile(candidate), true, version);
    assert.equal(
      (await loadUnselectedCohortV3(JSON.stringify(fullCohort(candidate.cohort)))).packages
        .docsProtocol.version,
      version,
    );
    const loaded = await loadUnselectedManagedProfileV4(JSON.stringify(candidate));
    assert.equal(
      validateState(JSON.parse(projectManagedSuccessorState(loaded, assets()))),
      true,
      version,
    );
  }
  const base = JSON.parse(
    projectManagedSuccessorState(
      await loadUnselectedManagedProfileV4(JSON.stringify(profile())),
      assets(),
    ),
  );
  for (const key of Object.keys(cohort().packages)) {
    for (const version of rejected) {
      const candidate = profile();
      candidate.cohort.packages[key] = { ...packageCoordinate, version };
      assert.equal(validateCohort(fullCohort(candidate.cohort)), false, `${key}: ${version}`);
      assert.equal(validateProfile(candidate), false, `${key}: ${version}`);
      await assert.rejects(
        loadUnselectedCohortV3(JSON.stringify(fullCohort(candidate.cohort))),
        undefined,
        `${key}: ${version}`,
      );
      await assert.rejects(
        loadUnselectedManagedProfileV4(JSON.stringify(candidate)),
        undefined,
        `${key}: ${version}`,
      );
      const state = structuredClone(base);
      state.packages[key] = { ...packageCoordinate, version };
      assert.equal(validateState(state), false, `${key}: ${version}`);
    }
  }
});
