import assert from "node:assert/strict";
import fs, { mkdir, mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test, type TestContext } from "node:test";
import {
  observeComputedPropertyKeys,
  observeSourceGraph,
} from "../packages/engineering-foundation/dist/source-graph.js";
import { checkFeatureModuleOnDisk } from "../packages/feature-module-standard/dist/node.js";
import { CapabilityInputError } from "../packages/engineering-foundation/dist/features/validation-reporting/api.js";
import { FilesystemSourceTreeReader } from "../packages/engineering-foundation/dist/source-inventory/adapters/outbound/filesystem/filesystem-source-tree-reader.js";

async function fixture(t: TestContext, paths: readonly string[]): Promise<string> {
  const root = await realpath(await mkdtemp(join(tmpdir(), "TEST-source-observation-")));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, "src"));
  for (const path of paths) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), "export const value = 1;\n");
  }
  return root;
}

function hasProblem(code: string): (error: unknown) => boolean {
  return (error) => error instanceof CapabilityInputError && error.problem.code === code;
}

void test(
  "public graph and FMS reject a physical source name that would change its repository identity",
  { skip: process.platform === "win32" },
  async (t) => {
    const root = await fixture(t, ["src/a\\b.ts"]);
    await assert.rejects(
      observeSourceGraph({ consumerRoot: root, roots: ["src"] }),
      hasProblem("CONFIG_PATH_INVALID"),
    );
    await assert.rejects(
      checkFeatureModuleOnDisk({
        consumerRoot: root,
        sourceRoots: ["src"],
        structure: {
          featureRoots: ["src"],
          roleRoots: [{ root: "src", role: "application" }],
        },
      }),
      hasProblem("CONFIG_PATH_INVALID"),
    );
  },
);

void test("source cancellation during the final file read cannot return a successful snapshot", async (t) => {
  const root = await fixture(t, ["src/value.ts"]);
  const controller = new AbortController();
  const originalOpen = fs.open;
  t.mock.method(fs, "open", async (...args: Parameters<typeof fs.open>) => {
    const handle = await originalOpen(...args);
    if (args[0] === join(root, "src/value.ts")) {
      controller.abort();
    }
    return handle;
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(
      new FilesystemSourceTreeReader().read(root, ["src"], controller.signal),
      hasProblem("EXECUTION_CANCELLED"),
    );
    assert.equal(controller.signal.aborted, true);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

void test("source cancellation while opening the last empty directory cannot become success", async (t) => {
  const root = await fixture(t, []);
  const controller = new AbortController();
  const originalOpenDirectory = fs.opendir;
  t.mock.method(fs, "opendir", async (...args: Parameters<typeof fs.opendir>) => {
    const directory = await originalOpenDirectory(...args);
    controller.abort();
    return directory;
  });
  syncBuiltinESMExports();
  try {
    await assert.rejects(
      new FilesystemSourceTreeReader().read(root, ["src"], controller.signal),
      hasProblem("EXECUTION_CANCELLED"),
    );
    assert.equal(controller.signal.aborted, true);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

void test("overlapping governed roots observe each physical directory once", async (t) => {
  const root = await fixture(t, ["src/value.ts", "src/nested/value.ts"]);
  const visits = new Map<string, number>();
  const originalOpenDirectory = fs.opendir;
  t.mock.method(fs, "opendir", async (...args: Parameters<typeof fs.opendir>) => {
    const path = String(args[0]);
    visits.set(path, (visits.get(path) ?? 0) + 1);
    return originalOpenDirectory(...args);
  });
  syncBuiltinESMExports();
  try {
    const files = await new FilesystemSourceTreeReader().read(root, ["src/nested", "src", "src"]);
    assert.deepEqual(
      files.map((file) => file.path),
      ["src/nested/value.ts", "src/value.ts"],
    );
    assert.deepEqual([...visits.values()], [1, 1]);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

void test("generic source selection retains nested output names, Unicode and directory-root semantics", async (t) => {
  const selected = ["src/coverage/value.ts", "src/dist/value.ts", "src/Ω.ts"];
  const root = await fixture(t, [
    ...selected,
    "src/node_modules/dependency.ts",
    "src/.git/metadata.ts",
    "src/ignored.txt",
  ]);
  const graph = await observeSourceGraph({ consumerRoot: root, roots: ["src"] });
  assert.deepEqual(graph.files, selected);
  await assert.rejects(
    new FilesystemSourceTreeReader().read(root, ["."]),
    hasProblem("CONFIG_PATH_INVALID"),
  );
  await assert.rejects(
    new FilesystemSourceTreeReader().read(root, ["src/Ω.ts"]),
    hasProblem("SOURCE_DIRECTORY_INVALID"),
  );
});

void test("computed data keys report imported factory input provenance without executing source", async (t) => {
  const root = await fixture(t, ["src/producer.ts", "src/consumer.ts"]);
  const marker = join(root, "module-executed");
  const factory = join(root, "node_modules/@example/contracts");
  await mkdir(factory, { recursive: true });
  await writeFile(join(factory, "package.json"), '{"type":"module","exports":"./index.js"}');
  await writeFile(
    join(factory, "index.js"),
    [
      'import { writeFileSync } from "node:fs";',
      `writeFileSync(${JSON.stringify(marker)}, "executed");`,
      "export function define() { return Object.freeze; }",
    ].join("\n"),
  );
  await writeFile(
    join(root, "src/producer.ts"),
    [
      'import { define as declare } from "@example/contracts";',
      'export const Inventory = declare()({ id: "example/inventory", revision: 1 });',
    ].join("\n"),
  );
  const source = [
    'import { Inventory as Active } from "./producer.ts";',
    'export const label = "проверка";',
    'export const map = { [Active.id]: "ready" };',
  ].join("\n");
  await writeFile(join(root, "src/consumer.ts"), source);

  const observed = await observeComputedPropertyKeys({ consumerRoot: root, roots: ["src"] });
  const start = source.indexOf("Active.id");
  assert.deepEqual(observed, {
    keys: [
      {
        path: "src/consumer.ts",
        start,
        end: start + "Active.id".length,
        kind: "factory-argument",
        declaration: { path: "src/producer.ts", name: "Inventory" },
        factory: { specifier: "@example/contracts", name: "define" },
        field: "id",
        argument: "example/inventory",
      },
    ],
    parseFailures: [],
  });
  await assert.rejects(fs.stat(marker), { code: "ENOENT" });
  const graph = await observeSourceGraph({ consumerRoot: root, roots: ["src"] });
  assert.deepEqual(Object.keys(graph).toSorted(), [
    "edges",
    "external",
    "files",
    "parseFailures",
    "runtimeExports",
    "unresolved",
    "unresolvedRuntimeReferences",
  ]);
});

void test("computed key facts preserve uncertainty for unsupported bindings and producer syntax", async (t) => {
  const root = await fixture(t, [
    "src/producer.ts",
    "src/shadow.ts",
    "src/mutable-import.ts",
    "src/reexport.ts",
    "src/opaque-import.ts",
    "src/dynamic-import.ts",
    "src/unresolved-property.ts",
    "src/getter.ts",
    "src/reassigned-producer.ts",
    "src/reassigned-consumer.ts",
    "src/read.ts",
    "src/getter-consumer.ts",
    "src/producer-alias.ts",
    "src/alias-consumer.ts",
    "src/reexport-consumer.ts",
  ]);
  const sources: Readonly<Record<string, string>> = {
    "producer.ts":
      'import { define } from "@example/contracts";\n' +
      'export const Inventory = define()({ id: "example/inventory" });',
    "shadow.ts":
      'import { Inventory } from "./producer.ts";\n' +
      "export function build(Inventory: {id: string}) { return { [Inventory.id]: true }; }",
    "mutable-import.ts":
      'import { Inventory } from "./producer.ts";\n' +
      'const local = Inventory; local.id = "other"; export const map = { [Inventory.id]: true };',
    "reexport.ts": 'export { Inventory } from "./producer.ts";',
    "reexport-consumer.ts":
      'import { Inventory } from "./reexport.ts";\n' +
      "export const map = { [Inventory.id]: true };",
    "opaque-import.ts":
      'import { Inventory } from "@example/opaque";\n' +
      "export const map = { [Inventory.id]: true };",
    "dynamic-import.ts":
      'const { Inventory } = await import("./producer.ts");\n' +
      "export const map = { [Inventory.id]: true };",
    "unresolved-property.ts":
      'import { Inventory } from "./producer.ts";\n' +
      "export const map = { [Inventory.title]: true };",
    "getter.ts":
      'import { define } from "@example/contracts";\n' +
      'export const Inventory = define()({ get id() { return "example/inventory"; } });',
    "getter-consumer.ts":
      'import { Inventory } from "./getter.ts";\nexport const map = { [Inventory.id]: true };',
    "reassigned-producer.ts":
      'import { define } from "@example/contracts";\n' +
      'export let Inventory = define()({ id: "initial" }); Inventory = define()({ id: "latest" });',
    "reassigned-consumer.ts":
      'import { Inventory } from "./reassigned-producer.ts";\n' +
      "export const map = { [Inventory.id]: true };",
    "producer-alias.ts":
      'import { define } from "@example/contracts";\n' +
      'const opaque = define; export const Inventory = opaque()({ id: "example/inventory" });',
    "alias-consumer.ts":
      'import { Inventory } from "./producer-alias.ts";\n' +
      "export const map = { [Inventory.id]: true };",
    "read.ts":
      'import { Inventory } from "./producer.ts";\n' +
      "export function read(input: Record<string, string>) { return input[Inventory.id]; }",
  };
  for (const [name, source] of Object.entries(sources)) {
    await writeFile(join(root, "src", name), source);
  }
  const observed = await observeComputedPropertyKeys({ consumerRoot: root, roots: ["src"] });
  assert.deepEqual(observed.parseFailures, []);
  assert.deepEqual(
    observed.keys.map(({ path, kind }) => [path, kind]),
    [
      ["src/alias-consumer.ts", "unresolved"],
      ["src/dynamic-import.ts", "unresolved"],
      ["src/getter-consumer.ts", "unresolved"],
      ["src/mutable-import.ts", "unresolved"],
      ["src/opaque-import.ts", "unresolved"],
      ["src/reassigned-consumer.ts", "unresolved"],
      ["src/reexport-consumer.ts", "unresolved"],
      ["src/shadow.ts", "unresolved"],
      ["src/unresolved-property.ts", "unresolved"],
    ],
  );
});

void test("computed key provenance respects enum-member and namespace bindings without hiding other imports", async (t) => {
  const root = await fixture(t, ["src/producer.ts", "src/consumer.ts"]);
  await writeFile(
    join(root, "src/producer.ts"),
    'import { define } from "@example/contracts"; export const Inventory = define()({ length: "factory-input" });',
  );
  await writeFile(
    join(root, "src/consumer.ts"),
    [
      'import { Inventory } from "./producer.ts";',
      'export enum Shadow { Inventory = "abc", X = Object.keys({ [Inventory.length]: true }).length }',
      'export enum Visible { Other = "abc", X = Object.keys({ [Inventory.length]: true }).length }',
      'export enum Merged { Inventory = "abc" }',
      "export enum Merged { X = Object.keys({ [Inventory.length]: true }).length }",
      'export enum MergedVisible { Other = "abc" }',
      "export enum MergedVisible { X = Object.keys({ [Inventory.length]: true }).length }",
      'export namespace Scope { export const Inventory = "abc"; }',
      "export namespace Scope { export const val = { [Inventory.length]: true }; }",
      'export namespace Combined { export enum E { Inventory = "abc" } }',
      "export namespace Combined { export enum E { X = Object.keys({ [Inventory.length]: true }).length } }",
      "export const external = { [Inventory.length]: true };",
    ].join("\n"),
  );
  const result = await observeComputedPropertyKeys({ consumerRoot: root, roots: ["src"] });
  assert.deepEqual(result.parseFailures, []);
  assert.deepEqual(
    result.keys.map((key) => key.kind),
    [
      "unresolved",
      "factory-argument",
      "unresolved",
      "factory-argument",
      "unresolved",
      "unresolved",
      "factory-argument",
    ],
  );
});
