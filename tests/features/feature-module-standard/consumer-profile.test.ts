import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test, { type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { STANDARD } from "../../../packages/feature-module-standard/dist/index.js";
import {
  checkFeatureModuleOnDisk,
  checkConsumerFeatureProfile,
  readFeatureProfile,
} from "../../../packages/feature-module-standard/dist/node.js";
import { projectQualitySourceTopology } from "../../../packages/feature-module-standard/dist/quality-topology.js";

const cli = fileURLToPath(
  new URL("../../../packages/feature-module-standard/dist/cli.js", import.meta.url),
);
const orders = "src/features/orders";
const billing = "src/features/billing";
const orderApi = `${orders}/application/read.ts`;
const billingApi = `${billing}/application/api.ts`;
const orderTest = "tests/features/orders/read.test.ts";

function feature(root: string, roles = ["application"]) {
  return {
    id: root === orders ? "orders" : "billing",
    root,
    layers: roles.map((role) => ({ role, root: `${root}/${role}` })),
  };
}

async function fixture(t: TestContext) {
  const root = await mkdtemp(join(tmpdir(), "TEST-fms-profile-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const surfaces: Record<string, unknown> = {
    public: [orderApi, billingApi],
    compositionSurface: [],
  };
  const module: Record<string, unknown> = {
    id: "example",
    role: "portable-feature",
    root: ".",
    sourceRoot: "src",
    featuresRoots: ["src/features"],
    features: [feature(orders), feature(billing, ["application", "domain", "testing"])],
    surfaces,
    moduleComposition: [],
    useEdges: [{ from: "orders", to: "billing" }],
    testRoots: ["tests/features"],
    testFeaturesRoot: "tests/features",
  };
  const profile: Record<string, unknown> = {
    schemaVersion: 1,
    standard: STANDARD,
    topology: { sourcePolicy: "architecture/source.yaml" },
    productionRoots: ["src"],
    applicationRoots: [],
    excludedRoots: [],
    modules: [module],
  };
  const write = async (path: string, source: string) => {
    const target = join(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, source);
  };
  const save = () => write("architecture/feature-module-standard.json", JSON.stringify(profile));
  const read = async () => {
    await save();
    const [selected] = (await readFeatureProfile(root)).modules;
    assert.ok(selected);
    return selected;
  };
  const consumerCheck = async () => {
    await save();
    const [selected] = (await checkConsumerFeatureProfile(root)).modules;
    assert.ok(selected);
    return selected;
  };
  await write(
    orderApi,
    'import { amount } from "../../billing/application/api.ts";\nexport const read = () => amount;\n',
  );
  await write(billingApi, "export const amount = 42;\n");
  await write(`${billing}/domain/private.ts`, "export const privateAmount = 43;\n");
  await write(`${billing}/testing/fixture.ts`, "export const exampleAmount = 44;\n");
  await write(
    orderTest,
    'import { amount } from "../../../src/features/billing/application/api.ts";\nexport const expected = amount;\n',
  );
  return {
    root,
    profile,
    module,
    surfaces,
    write,
    save,
    read,
    consumerCheck,
    check: async () => checkFeatureModuleOnDisk((await read()).config),
  };
}

await test("the profile rejects a missing graph, unknown fields and another standard", async (t) => {
  const f = await fixture(t);
  delete f.module.useEdges;
  await assert.rejects(f.read(), /must declare useEdges/u);
  f.module.useEdges = [];
  f.module.featureTests = { testRoots: [] };
  await assert.rejects(f.read(), /unsupported fields: featureTests/u);
  delete f.module.featureTests;
  f.surfaces.publicApi = [];
  await assert.rejects(f.read(), /unsupported fields: publicApi/u);
  delete f.surfaces.publicApi;
  f.module.testFeaturesRoot = "foreign-tests";
  await assert.rejects(f.read(), /must belong to the module testRoots/u);
  f.module.testFeaturesRoot = "tests/features";
  f.profile.standard = { ...STANDARD, digest: "sha256:0" };
  await assert.rejects(f.read(), /differs from the installed standard/u);
});

await test("declared use, curated surfaces and test ownership reach the native check", async (t) => {
  const f = await fixture(t);
  f.module.useEdges = [];
  const codes = async () => (await f.check()).diagnostics.map(({ code }) => code);
  assert.ok((await codes()).includes("use-undeclared"));
  f.module.useEdges = [{ from: "orders", to: "billing" }];
  const allowed = await f.check();
  assert.equal(allowed.ok, true);
  assert.equal(allowed.metrics.find(({ id }) => id === "orders")?.testFiles, 1);
  f.surfaces.public = [orderApi];
  assert.ok((await codes()).includes("deep-import"));
  f.surfaces.internalApi = [billingApi];
  assert.equal((await f.check()).ok, true);
  await f.write(
    orderTest,
    'import { exampleAmount } from "../../../src/features/billing/testing/fixture.ts";\nexport const expected = exampleAmount;\n',
  );
  assert.ok((await codes()).includes("deep-import"));
  f.surfaces.testing = [`${billing}/testing/fixture.ts`];
  assert.equal((await f.check()).ok, true);
  // Without a feature mapping the test roots stay outside the native check.
  delete f.module.testFeaturesRoot;
  assert.equal((await f.check()).metrics.find(({ id }) => id === "orders")?.testFiles, 0);
});

await test("republication and composition contracts survive the profile reader", async (t) => {
  const f = await fixture(t);
  const discounts = `${orders}/features/discounts`;
  const discountApi = `${discounts}/application/api.ts`;
  const descriptor = `${billing}/composition/descriptor.ts`;
  f.module.features = [
    feature(orders),
    feature(billing, ["application", "domain", "testing", "composition"]),
    { ...feature(discounts), id: "orders/discounts" },
  ];
  f.surfaces.public = [orderApi, billingApi, discountApi];
  f.module.useEdges = [{ from: "orders", to: "orders/discounts" }];
  await f.write(discountApi, "export const discount = 2;\n");
  await f.write(orderApi, 'export { discount } from "../features/discounts/application/api.ts";\n');
  const codes = async () => (await f.check()).diagnostics.map(({ code }) => code);
  assert.ok((await codes()).includes("republication-undeclared"));
  f.module.republications = [{ from: "orders", to: "orders/discounts", surface: "public" }];
  assert.equal((await f.check()).ok, true);
  await f.write(descriptor, "export const dependency = 1;\n");
  await f.write(
    billingApi,
    'import { dependency } from "../composition/descriptor.ts";\nexport const amount = dependency;\n',
  );
  f.surfaces.compositionContract = [descriptor];
  assert.ok((await codes()).includes("composition-contract-layer"));
});

await test("the command checks the fixed profile and keeps its topology current", async (t) => {
  const f = await fixture(t);
  await f.save();
  await f.write("architecture/foundation/quality-source-coverage.yaml", "schemaVersion: 5\n");
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd: f.root,
      encoding: "utf8",
      timeout: 60_000,
    });
  const topology = join(f.root, "architecture/foundation/quality-source-topology.json");
  const passed = run("check");
  assert.equal(passed.status, 0, passed.stdout + passed.stderr);
  assert.match(passed.stdout, /^example: /u);
  assert.equal(run("topology", "--write").status, 0);
  assert.equal(run("topology", "--check").status, 0);
  const written = await readFile(topology, "utf8");
  f.profile.applicationRoots = ["apps/web"];
  await f.save();
  assert.equal(run("topology", "--check").status, 1);
  assert.equal(await readFile(topology, "utf8"), written);
  assert.equal(run("topology", "--write").status, 0);
  const projected = JSON.parse(await readFile(topology, "utf8")) as { packageRoots: string[] };
  assert.deepEqual(projected.packageRoots, [".", "apps/web"]);
  f.module.useEdges = [];
  await f.save();
  assert.equal(run("check").status, 1);
  assert.equal(run("topology").status, 2);
});

await test("selection checks exact roots, catches new entries and keeps delegated coverage incomplete", async (t) => {
  const f = await fixture(t);
  f.module.sourceRoot = "src/features";
  f.module.sourceSelection = { checkedRoots: [orders, billing], delegatedRoots: [] };
  f.module.testRoots = ["tests/features/orders"];
  f.module.testSelection = { delegatedRoots: [] };
  await assert.rejects(f.check(), /require checkConsumerFeatureProfile/u);
  const selected = await f.consumerCheck();
  assert.deepEqual(selected.coverage, {
    status: "complete",
    canCheck: true,
    issues: [],
  });
  assert.equal(selected.structuralReport?.ok, true);
  assert.equal(selected.structuralReport.metrics.find(({ id }) => id === "orders")?.testFiles, 1);

  await f.write("src/features/other.ts", "export const unexpected = 1;\n");
  await mkdir(join(f.root, "src/features/payout"));
  await mkdir(join(f.root, "tests/features/payout"));
  const { coverage } = await f.consumerCheck();
  assert.equal(coverage.status, "incomplete");
  assert.equal(coverage.canCheck, true);
  assert.deepEqual(coverage.issues, [
    { path: "src/features/other.ts", scope: "source", code: "fms.profile-root-unclassified" },
    { path: "src/features/payout", scope: "source", code: "fms.profile-root-unclassified" },
    { path: "tests/features/payout", scope: "test", code: "fms.profile-root-unclassified" },
  ]);

  f.module.sourceSelection = {
    checkedRoots: [orders, billing],
    delegatedRoots: [{ path: "src/features/payout", owner: "repository.policy" }],
  };
  f.module.testSelection = {
    delegatedRoots: [{ path: "tests/features/payout", owner: "repository.policy" }],
  };
  f.module.useEdges = {
    delegated: {
      policyPath: "architecture/source.yaml",
      capability: "architecture.source-dependencies",
    },
  };
  await mkdir(join(f.root, "src/features/missing-source-owner"));
  await assert.rejects(f.check(), /require checkConsumerFeatureProfile/u);
  const sourcePartial = await f.consumerCheck();
  assert.ok(
    sourcePartial.coverage.issues.some(({ path }) => path === "src/features/missing-source-owner"),
  );
  await mkdir(join(f.root, "tests/features/missing-test-owner"));
  await assert.rejects(f.check(), /require checkConsumerFeatureProfile/u);
  const { coverage: partial } = await f.consumerCheck();
  assert.equal(partial.status, "incomplete");
  assert.equal(partial.canCheck, true);
  assert.deepEqual(
    partial.issues.map(({ code }) => code),
    [
      "fms.profile-root-unclassified",
      "fms.profile-root-unclassified",
      "fms.profile-root-owner-unverified",
      "fms.profile-root-unclassified",
      "fms.profile-root-owner-unverified",
      "fms.profile-use-edges-owner-unverified",
    ],
  );

  await f.write(
    orderApi,
    'import { privateAmount } from "../../billing/domain/private.ts";\nexport const read = () => privateAmount;\n',
  );
  const run = (...args: string[]) =>
    spawnSync(process.execPath, [cli, ...args], {
      cwd: f.root,
      encoding: "utf8",
      timeout: 60_000,
    });
  const result = run("check");
  assert.equal(result.status, 2, result.stdout + result.stderr);
  assert.match(result.stdout, /deep-import/u);
  assert.match(result.stderr, /fms\.profile-use-edges-owner-unverified/u);
  await f.write("architecture/foundation/quality-source-coverage.yaml", "schemaVersion: 5\n");
  assert.equal(run("topology", "--write").status, 2);
  assert.throws(
    () => projectQualitySourceTopology(f.profile, "architecture/source.yaml"),
    /unavailable in quality topology v1/u,
  );
});

await test("selection rejects conflicting and unsafe paths without scanning selected symlinks", async (t) => {
  const f = await fixture(t);
  f.module.sourceRoot = "src/features";
  f.module.sourceSelection = {
    checkedRoots: [orders, "src/features/../outside"],
    delegatedRoots: [],
  };
  await assert.rejects(f.read(), /normalized relative path/u);
  f.module.sourceSelection = { checkedRoots: [orders, orders], delegatedRoots: [] };
  await assert.rejects(f.read(), /distinct direct children/u);
  f.module.sourceSelection = { checkedRoots: [orders, billing], delegatedRoots: [] };
  await rm(join(f.root, billing), { recursive: true });
  await symlink(join(f.root, orders), join(f.root, billing), "dir");
  const { coverage, structuralReport } = await f.consumerCheck();
  assert.equal(coverage.status, "incomplete");
  assert.equal(coverage.canCheck, false);
  assert.equal(structuralReport, undefined);
  assert.deepEqual(coverage.issues, [
    { path: billing, scope: "source", code: "fms.profile-root-unavailable" },
  ]);
});
