import assert from "node:assert/strict";
import { test } from "node:test";

import {
  admitsManagedNode,
  admitsManagedPnpm,
  pinnedPnpmVersion,
  selectManagedPnpm,
} from "../dist/consumer-integration/application-api.js";
import { pnpmLockfileDocument } from "../dist/consumer-integration/adapters/pnpm-lockfile-document.js";

const project = "lockfileVersion: '9.0'\nimporters:\n  .: {}\n";

function managerDocument({
  configured = "{}",
  locator = "'@pnpm/exe.linux-x64@12.31.0'",
  extra = "",
} = {}): string {
  return `---
lockfileVersion: '9.0'
importers:
  .:
    configDependencies: ${configured}
    packageManagerDependencies:
      pnpm:
        specifier: 12.31.0
        version: 12.31.0
packages:
  pnpm@12.31.0: {}
  ${locator}: {}
${extra}snapshots:
  pnpm@12.31.0: {}
---
`;
}

void test("managed runtime admits newer stable releases and refuses older, foreign and inexact ones", () => {
  for (const [observed, admitted] of [
    ["26.15.1", true],
    ["26.15.2", true],
    ["26.16.0", true],
    ["26.15.0", false],
    ["26.9.9", false],
    ["27.0.0", false],
    ["24.24.0", false],
    ["26.16.0-rc.1", false],
    ["v26.15.1", false],
    ["26.15", false],
  ] as const) {
    assert.equal(admitsManagedNode(observed, "26.15.1"), admitted, observed);
  }
  for (const [observed, admitted] of [
    ["11.28.10", true],
    ["11.29.1", true],
    ["12.31.0", true],
    ["12.99.0", true],
    ["11.28.9", false],
    ["11.20.0", false],
    ["13.0.0", false],
    ["12.31.0-rc.0", false],
    ["^12.31.0", false],
  ] as const) {
    assert.equal(admitsManagedPnpm(observed), admitted, observed);
  }
  assert.equal(pinnedPnpmVersion("pnpm@12.31.0"), "12.31.0");
  assert.equal(pinnedPnpmVersion("pnpm@12.31.0+sha512.abc"), "12.31.0");
  for (const inexact of ["pnpm@^12.31.0", "pnpm@latest", "npm@12.31.0", "pnpm@12.31.0\n", 12]) {
    assert.equal(pinnedPnpmVersion(inexact), undefined);
  }
});

void test("managed upgrade never lowers a newer admitted pnpm pin", () => {
  assert.equal(selectManagedPnpm("12.32.0", "12.31.0"), "12.32.0");
  assert.equal(selectManagedPnpm("11.29.1", "12.31.0"), "12.31.0");
  assert.equal(selectManagedPnpm("13.0.0", "12.31.0"), "12.31.0");
  assert.equal(selectManagedPnpm(undefined, "12.31.0"), "12.31.0");
});

void test("pnpm lock reader accepts only a leading document that describes pnpm itself", () => {
  const selected = { lockfileVersion: "9.0", importers: { ".": {} } };
  assert.deepEqual(pnpmLockfileDocument(project)?.toJS(), selected);
  assert.deepEqual(pnpmLockfileDocument(managerDocument() + project)?.toJS(), selected);
  for (const refused of [
    managerDocument({ configured: "{ policy: 1.0.0 }" }) + project,
    managerDocument({ locator: "left-pad@1.3.0" }) + project,
    managerDocument({ locator: "pnpm-helper@1.0.0" }) + project,
    managerDocument({ extra: "overrides: {}\n" }) + project,
    managerDocument() + project + "---\n" + project,
    project + "---\n" + project,
    "a: 1\na: 2\n",
  ]) {
    assert.equal(pnpmLockfileDocument(refused), undefined);
  }
});
