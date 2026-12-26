import assert from "node:assert/strict";
import { test } from "node:test";

import {
  admitsManagedNode,
  admitsManagedPnpm,
  pinnedPnpmVersion,
  selectManagedPnpm,
} from "../dist/consumer-integration/application-api.js";
import {
  assertLockfileManager,
  readPnpmLockfile,
} from "../dist/consumer-integration/adapters/pnpm-lockfile-document.js";

const project = "lockfileVersion: '9.0'\nimporters:\n  .: {}\n";

const INTEGRITY = `sha512-${"A".repeat(86)}==`;

/** The document pnpm 12 writes for itself, with one executable; text edits produce refusals. */
function leadingDocument(from = "", to = ""): string {
  const source = `---
lockfileVersion: '9.0'
importers:
  .:
    configDependencies: {}
    packageManagerDependencies:
      pnpm:
        specifier: 12.31.0
        version: 12.31.0
packages:
  '@pnpm/exe.linux-x64@12.31.0':
    resolution: {integrity: ${INTEGRITY}}
    cpu: [x64]
    os: [linux]
    libc: [glibc]
  pnpm@12.31.0:
    resolution: {integrity: ${INTEGRITY}}
    engines: {node: '>=18'}
    hasBin: true
snapshots:
  '@pnpm/exe.linux-x64@12.31.0':
    optional: true
  pnpm@12.31.0:
    optionalDependencies:
      '@pnpm/exe.linux-x64': 12.31.0
---
`;
  assert.ok(source.includes(from));
  return source.replace(from, to);
}

const REFUSED_LEADING_DOCUMENTS = [
  ["configDependencies: {}", "configDependencies: { policy: 1.0.0 }"],
  [`{integrity: ${INTEGRITY}}`, `{integrity: ${INTEGRITY}, tarball: https://example.test/p.tgz}`],
  [`{integrity: ${INTEGRITY}}`, "{directory: ../pnpm, type: directory}"],
  [`{integrity: ${INTEGRITY}}`, "{type: git, repo: https://example.test/p.git, commit: abc}"],
  [`{integrity: ${INTEGRITY}}`, "{integrity: sha1-AAAA}"],
  [`{integrity: ${INTEGRITY}}`, "{}"],
  ["    hasBin: true", "    hasBin: true\n    dependencies: { left-pad: 1.3.0 }"],
  ["snapshots:", "  left-pad@1.3.0:\n    resolution: {integrity: sha512-x}\nsnapshots:"],
  ["snapshots:", "snapshots:\n  left-pad@1.3.0: {}"],
  ["    optional: true", "    dependencies: { left-pad: 1.3.0 }"],
  ["'@pnpm/exe.linux-x64': 12.31.0", "left-pad: 1.3.0"],
  ["'@pnpm/exe.linux-x64': 12.31.0", "'@pnpm/exe.linux-x64': npm:left-pad@1.3.0"],
  ["specifier: 12.31.0", "specifier: ^12.31.0"],
  ["        version: 12.31.0", "        version: 12.30.0"],
  ["lockfileVersion: '9.0'", "lockfileVersion: '9.0'\noverrides: {}"],
] as const;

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
  assert.deepEqual(readPnpmLockfile(project)?.project.toJS(), selected);
  assert.equal(readPnpmLockfile(project)?.managerVersion, undefined);
  const current = readPnpmLockfile(leadingDocument() + project);
  assert.deepEqual(current?.project.toJS(), selected);
  assert.equal(current?.managerVersion, "12.31.0");
  for (const [from, to] of REFUSED_LEADING_DOCUMENTS) {
    assert.equal(readPnpmLockfile(leadingDocument(from, to) + project), undefined, to);
  }
  for (const refused of [
    leadingDocument().replaceAll("12.31.0", "11.29.1") + project,
    leadingDocument() + project + "---\n" + project,
    project + "---\n" + project,
    "a: 1\na: 2\n",
  ]) {
    assert.equal(readPnpmLockfile(refused), undefined);
  }
});

function file(source: string) {
  return { state: "file" as const, bytes: Buffer.from(source), mode: 0o644 };
}

void test("pnpm lock document must record the pnpm selected by the root manifest", () => {
  const check = (lock: string, packageManager: string) => () => {
    assertLockfileManager(file(lock), file(JSON.stringify({ packageManager })));
  };
  assert.doesNotThrow(check(project, "pnpm@12.32.0"));
  assert.doesNotThrow(check(leadingDocument() + project, "pnpm@12.31.0"));
  for (const other of ["pnpm@12.32.0", "pnpm@11.29.1"]) {
    assert.throws(check(leadingDocument() + project, other), /different pnpm release/u);
  }
});
