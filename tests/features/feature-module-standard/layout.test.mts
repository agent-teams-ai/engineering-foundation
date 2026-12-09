import assert from "node:assert/strict";
import { test } from "node:test";
import {
  analyzeFeatureTree,
  checkFeatureModule,
} from "../../../packages/feature-module-standard/dist/index.js";
import type { FeatureModuleInput } from "../../../packages/feature-module-standard/dist/index.js";
import { exampleModule } from "../../../packages/feature-module-standard/dist/fixtures.js";

const codesOf = (input: FeatureModuleInput): string[] =>
  checkFeatureModule(input).diagnostics.map(({ code }) => code);

void test("paths that escape the repository are reported and never trusted", () => {
  const input = exampleModule();
  const report = codesOf({
    ...input,
    files: [...input.files, "../outside.ts", "/abs.ts", "a\\b.ts"],
    imports: [
      ...input.imports,
      { from: "../x.ts", to: input.files[0] ?? "", mode: "runtime", line: 1 },
    ],
  });
  assert.deepEqual(report.toSorted(), [
    "invalid-path",
    "invalid-path",
    "invalid-path",
    "invalid-path",
  ]);
});

void test("a directory named like an Object prototype key is no role directory", () => {
  const input = exampleModule();
  assert.deepEqual(
    codesOf({
      ...input,
      files: [
        ...input.files,
        "src/features/orders/constructor/x.ts",
        "src/features/orders/__proto__/x.ts",
      ],
    }),
    ["entry-unmapped", "entry-unmapped"],
  );
});

void test("empty nested directories remain visible to container and role checks", () => {
  const input = exampleModule();
  assert.deepEqual(codesOf(input), []);
  const report = checkFeatureModule({
    ...input,
    emptyDirectories: [
      "src/features/orders/features/unknown-child",
      "src/features/orders/features/pricing/unknown-role",
      "src/features/orders/features/pricing/contracts/empty-nested-dir",
    ],
  });
  assert.deepEqual(
    report.diagnostics.map(({ code, path }) => ({ code, path })),
    [
      { code: "entry-unmapped", path: "src/features/orders/features/pricing/unknown-role" },
      { code: "feature-undeclared", path: "src/features/orders/features/unknown-child" },
    ],
  );
});

void test("feature ownership uses exact raw segments and preserves node identity", () => {
  const { tree } = analyzeFeatureTree(exampleModule());
  const orders = "src/features/orders";
  const pricing = `${orders}/features/pricing`;
  const owner = tree.node("orders/pricing");
  assert.notEqual(owner, undefined);
  assert.equal(tree.ownerOf(pricing), owner);
  assert.equal(tree.ownerOf(`${pricing}/contracts/price.ts`), owner);
  assert.equal(tree.ownerOf(`${pricing}-extra/contracts/price.ts`), tree.node("orders"));
  assert.equal(tree.ownerOf(`${orders}/../billing/file.ts`), tree.node("orders"));
  assert.equal(tree.ownerOf(`${orders}-extra/file.ts`), undefined);
  assert.equal(tree.ownerOf("src/unknown.ts"), undefined);
  assert.equal(tree.ownerOf(""), undefined);
});

void test("role lookup keeps duplicate precedence and does not inherit a parent feature role", () => {
  const input = exampleModule();
  const orders = "src/features/orders";
  const pricing = `${orders}/features/pricing`;
  const detail = `${orders}/contracts/detail.ts`;
  const { tree } = analyzeFeatureTree({
    ...input,
    roleRoots: [
      { root: orders, role: "domain" },
      { root: `${orders}/contracts`, role: "contracts" },
      { root: detail, role: "application" },
      { root: detail, role: "adapters" },
      { root: `${pricing}/contracts`, role: "composition" },
      { root: "src/unknown", role: "testing" },
    ],
  });
  assert.equal(tree.roleOf(detail), "application");
  assert.equal(tree.roleOf(`${orders}/contracts/other.ts`), "contracts");
  assert.equal(tree.roleOf(`${orders}/contracts-extra/file.ts`), "domain");
  assert.equal(tree.roleOf(`${pricing}/domain/file.ts`), undefined);
  assert.equal(tree.roleOf(`${pricing}/contracts/type.ts`), "composition");
  assert.equal(tree.roleOf("src/unknown/file.ts"), undefined);
});
