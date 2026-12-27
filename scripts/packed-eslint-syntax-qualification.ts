import assert from "node:assert/strict";
import { lstat, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { runCommand } from "./pack-test-support.mjs";

const legacyTripwire = `
import { registerHooks } from "node:module";
const blocked = ["typescript", "typescript-eslint", "@typescript-eslint/parser", "@typescript-eslint/typescript-estree", "@typescript-eslint/eslint-plugin", "@typescript-eslint/utils"];
const forbidden = (specifier) => blocked.some((name) => specifier === name || specifier.startsWith(name + "/") || specifier.includes("/node_modules/" + name + "/"));
registerHooks({ resolve(specifier, context, next) {
  if (forbidden(specifier)) throw new Error("PACKED_LEGACY_INITIALIZER_BLOCKED:" + specifier);
  const result = next(specifier, context);
  if (forbidden(result.url)) throw new Error("PACKED_LEGACY_INITIALIZER_BLOCKED:" + result.url);
  return result;
} });
`;

const lazyRootTripwire = `
import { registerHooks } from "node:module";
const blocked = ["eslint", "eslint-parser-oxc", "oxc-parser", "typescript", "@typescript-eslint/scope-manager"];
const forbidden = (specifier) => specifier.includes("/features/eslint-syntax/") || blocked.some((name) => specifier === name || specifier.startsWith(name + "/") || specifier.includes("/node_modules/" + name + "/"));
registerHooks({ resolve(specifier, context, next) {
  if (forbidden(specifier)) throw new Error("PACKED_UNEXPECTED_SYNTAX_LOAD:" + specifier);
  const result = next(specifier, context);
  if (forbidden(result.url)) throw new Error("PACKED_UNEXPECTED_SYNTAX_LOAD:" + result.url);
  return result;
} });
`;

// These literal consumer programs exercise the packed public JavaScript and declarations.
const runtimeConsumer = `
import assert from "node:assert/strict";
import { Linter } from "eslint";
import { configs, parser, plugin } from "stack-toolchain/eslint-syntax";
assert.equal(configs.recommended[0].languageOptions.parser, parser);
assert.equal(plugin.meta.name, "stack-toolchain/eslint-syntax");
assert.deepEqual(Object.keys(plugin.rules).sort(), [
  "ban-ts-comment", "no-array-constructor", "no-duplicate-enum-values",
  "no-empty-object-type", "no-explicit-any", "no-extra-non-null-assertion",
  "no-misused-new", "no-namespace", "no-non-null-asserted-optional-chain",
  "no-require-imports", "no-this-alias", "no-unnecessary-type-constraint",
  "no-unsafe-declaration-merging", "no-unsafe-function-type", "no-unused-expressions",
  "no-unused-vars", "no-wrapper-object-types", "prefer-as-const",
  "prefer-namespace-keyword", "triple-slash-reference",
].sort());
assert.equal(configs.recommended.length, 3);
const linter = new Linter();
const config = [...configs.recommended, { files: ["**/*.ts"] }];
assert.deepEqual(linter.verify("export const ready: number = 1;", config, { filename: "accepted.ts" }), []);
const diagnostics = linter.verify("const unused: any = 1;", config, { filename: "rejected.ts" });
assert.deepEqual(diagnostics.map(({ ruleId, messageId, line, column, endLine, endColumn }) => ({ ruleId, messageId, line, column, endLine, endColumn })).sort((a, b) => a.ruleId.localeCompare(b.ruleId)), [
  { ruleId: "@typescript-eslint/no-explicit-any", messageId: "unexpectedAny", line: 1, column: 15, endLine: 1, endColumn: 18 },
  { ruleId: "@typescript-eslint/no-unused-vars", messageId: "unusedVar", line: 1, column: 7, endLine: 1, endColumn: 13 },
]);
const fixed = linter.verifyAndFix('export const token = "ok" as "ok";', config, { filename: "fixed.ts" });
assert.equal(fixed.fixed, true);
assert.equal(fixed.output, 'export const token = "ok" as const;');
assert.deepEqual(fixed.messages, []);
console.log("packed-eslint-syntax-runtime: PASS");
`;

const publicTypeConsumer = `
import { configs, parser, plugin } from "stack-toolchain/eslint-syntax";
import type { Linter } from "eslint";
export const syntaxParser: Linter.Parser = parser;
export const configuration: Linter.Config[] = [
  ...configs.recommended,
  { languageOptions: { parser }, plugins: { retained: plugin } },
];
`;

function record(value: unknown): Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Expected an installed package metadata record");
  }
  return Object.fromEntries(Object.entries(value));
}

async function installedVersion(manifest: string, name: string): Promise<string> {
  const metadata = record(JSON.parse(await readFile(manifest, "utf8")));
  assert.equal(metadata["name"], name);
  const version = metadata["version"];
  assert.ok(typeof version === "string");
  return version;
}

async function installedFile(modules: string, candidate: string): Promise<string> {
  // Preserve installed file identity for a hardlinked package leaf.
  const filename = join(await realpath(dirname(candidate)), basename(candidate));
  assert.ok(filename.startsWith(modules + sep), "Candidate must resolve from this installation");
  const metadata = await lstat(filename);
  assert.ok(metadata.isFile(), "Installed metadata and entries must be regular files");
  return filename;
}

async function verifyInstalledSyntaxGraph(stackManifest: string, modules: string): Promise<void> {
  const stack = createRequire(stackManifest);
  const eslintManifest = await installedFile(modules, stack.resolve("eslint/package.json"));
  assert.equal(await installedVersion(eslintManifest, "eslint"), "10.16.0");
  const eslint = createRequire(eslintManifest);
  const configArrayPath = eslint.resolve("@eslint/config-array");
  const configArray = createRequire(await installedFile(modules, configArrayPath));
  for (const issuer of [eslint, configArray]) {
    const version = await installedVersion(
      await installedFile(modules, issuer.resolve("minimatch/package.json")),
      "minimatch",
    );
    // Admit only reviewed patch releases, never an unbounded fresh semver selection.
    // 11.0.12 is the signed upstream release containing the
    // GHSA-49wm-jrhm-7jr8 cache-key fix. 11.0.13 retains the same
    // dependency/engine contract and fixes literal brackets across brace
    // alternatives (upstream signed tag 7bfca998227b6ccbc696d89b551777978741b72b).
    // 11.0.27 (upstream signed tag f2234c0b8d4c50b9226a3487950e655701e79c98,
    // published with provenance) keeps the Node API and fixes matching edge
    // cases. Its default entry is now a single bundle that also embeds its
    // dependencies. 11.0.23 to 11.0.26 are admitted because a package manager
    // with a release age still selects them. 11.0.23 and 11.0.24 have known
    // CPU denial of service advisories (GHSA-p9q2-3w37-w9wr, and for 11.0.23
    // GHSA-5prq-qm3m-j776) that need a hostile glob; these patterns come from
    // the repository's own ESLint configuration.
    // 11.0.28 (signed npm gitHead e41000ee9d87bbf03de746bb895e977ad4ca1376)
    // preserves the dependency, engine and export contracts of 11.0.27 and
    // fixes dot portions, empty-path/root confusion and Windows UNC matching.
    assert.ok(
      [
        "11.0.10",
        "11.0.11",
        "11.0.12",
        "11.0.13",
        "11.0.23",
        "11.0.24",
        "11.0.25",
        "11.0.26",
        "11.0.27",
        "11.0.28",
      ].includes(version),
      "Unadmitted minimatch: " + version,
    );
  }
  const crossSpawnPath = eslint.resolve("cross-spawn/package.json");
  const crossSpawnManifest = await installedFile(modules, crossSpawnPath);
  assert.equal(await installedVersion(crossSpawnManifest, "cross-spawn"), "7.1.2");
  const parserPath = stack.resolve("eslint-parser-oxc/package.json");
  const parserManifest = await installedFile(modules, parserPath);
  assert.equal(await installedVersion(parserManifest, "eslint-parser-oxc"), "0.1.1");
  const parser = createRequire(parserManifest);
  const scopeManifest = await installedFile(
    modules,
    stack.resolve("@typescript-eslint/scope-manager/package.json"),
  );
  assert.equal(
    scopeManifest,
    await installedFile(modules, parser.resolve("@typescript-eslint/scope-manager/package.json")),
    "Parser and retained rules must resolve the same installed scope package",
  );
  assert.equal(
    await installedFile(modules, stack.resolve("@typescript-eslint/scope-manager")),
    await installedFile(modules, parser.resolve("@typescript-eslint/scope-manager")),
    "Parser and retained rules must resolve the same installed scope entry",
  );
  assert.equal(await installedVersion(scopeManifest, "@typescript-eslint/scope-manager"), "8.73.0");
  const scope = createRequire(scopeManifest);
  for (const [issuer, name] of [
    [parser, "@typescript-eslint/visitor-keys"],
    [scope, "@typescript-eslint/types"],
    [scope, "@typescript-eslint/visitor-keys"],
  ] as const) {
    const manifest = await installedFile(modules, issuer.resolve(`${name}/package.json`));
    assert.equal(await installedVersion(manifest, name), "8.73.0");
  }
}

function diagnosticOutput(error: unknown): string {
  assert.ok(error instanceof Error && "stdout" in error && "stderr" in error);
  assert.ok("signal" in error && error.signal === null, "Signal termination is not a diagnostic");
  assert.ok("code" in error && typeof error.code === "number" && error.code !== 0);
  assert.ok(typeof error.stdout === "string");
  assert.ok(typeof error.stderr === "string");
  return error.stdout + error.stderr;
}

async function qualifyRuntime(root: string): Promise<void> {
  await writeFile(join(root, "deny-legacy.ts"), legacyTripwire);
  await writeFile(join(root, "runtime.mjs"), runtimeConsumer);
  const guarded = ["--import", pathToFileURL(join(root, "deny-legacy.ts")).href];
  const runtime: unknown = await runCommand(process.execPath, [...guarded, "runtime.mjs"], root);
  assert.ok(
    runtime !== null &&
      typeof runtime === "object" &&
      "stdout" in runtime &&
      typeof runtime.stdout === "string",
  );
  assert.match(runtime.stdout, /packed-eslint-syntax-runtime: PASS/u);
  for (const expression of [
    'await import("typescript");',
    'import { createRequire } from "node:module"; createRequire(import.meta.url)("@typescript-eslint/eslint-plugin");',
  ]) {
    await assert.rejects(
      runCommand(process.execPath, [...guarded, "--input-type=module", "-e", expression], root),
      (error: unknown) => /PACKED_LEGACY_INITIALIZER_BLOCKED:/u.test(diagnosticOutput(error)),
    );
  }
}

async function qualifyLazyRoot(root: string): Promise<void> {
  await writeFile(join(root, "deny-syntax.ts"), lazyRootTripwire);
  const program = `
    import assert from "node:assert/strict";
    import * as api from "stack-toolchain";
    assert.equal(typeof api.runCommand, "function");
  `;
  await runCommand(
    process.execPath,
    [
      "--import",
      pathToFileURL(join(root, "deny-syntax.ts")).href,
      "--input-type=module",
      "-e",
      program,
    ],
    root,
  );
}

async function qualifyPublicTypes(root: string, compiler: string): Promise<void> {
  await writeFile(join(root, "positive.ts"), publicTypeConsumer);
  const config = {
    files: ["positive.ts"],
    compilerOptions: {
      module: "NodeNext",
      target: "ES2024",
      strict: true,
      noEmit: true,
      skipLibCheck: false,
      exactOptionalPropertyTypes: true,
      noUncheckedIndexedAccess: true,
      noImplicitReturns: true,
      noImplicitOverride: true,
      noPropertyAccessFromIndexSignature: true,
    },
  };
  await writeFile(join(root, "tsconfig.json"), JSON.stringify(config));
  const args = [compiler, "-p", "tsconfig.json", "--pretty", "false"];
  await runCommand(process.execPath, args, root);
  await writeFile(
    join(root, "negative.ts"),
    'import { parser } from "stack-toolchain/eslint-syntax";\nconst invalid: typeof parser = 42;\nvoid invalid;\n',
  );
  await writeFile(
    join(root, "tsconfig.json"),
    JSON.stringify({ ...config, files: ["negative.ts"] }),
  );
  await assert.rejects(runCommand(process.execPath, args, root), (error: unknown) =>
    /negative\.ts\(2,\d+\): error TS2322:/u.test(diagnosticOutput(error)),
  );
}

async function withInstalledModules(
  consumerRoot: string,
  qualify: (root: string) => Promise<void>,
): Promise<void> {
  const root = await mkdtemp(join(dirname(resolve(consumerRoot)), "TEST-packed-eslint-syntax-"));
  try {
    await symlink(
      resolve(consumerRoot, "node_modules"),
      join(root, "node_modules"),
      process.platform === "win32" ? "junction" : "dir",
    );
    await writeFile(join(root, "package.json"), '{"private":true,"type":"module"}\n');
    await qualify(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

/** Qualifies the installed public export with an explicit supported ESLint host. */
export async function qualifyInstalledEslintSyntax(consumerRoot: string): Promise<void> {
  const installed = createRequire(join(resolve(consumerRoot), "package.json"));
  assert.equal(
    await installedVersion(installed.resolve("eslint/package.json"), "eslint"),
    "10.16.0",
  );
  const toolchain = createRequire(installed.resolve("stack-toolchain/package.json"));
  const compilerManifest = toolchain.resolve("typescript/package.json");
  assert.equal(await installedVersion(compilerManifest, "typescript"), "7.0.2");
  await withInstalledModules(consumerRoot, async (root) => {
    await qualifyRuntime(root);
    await qualifyLazyRoot(root);
    await qualifyPublicTypes(root, join(dirname(compilerManifest), "bin/tsc"));
  });
}

/** Proves lazy initialization; ordinary no-explicit-host installs are separate cases. */
export async function qualifyInstalledEslintRoot(consumerRoot: string): Promise<void> {
  await withInstalledModules(consumerRoot, qualifyLazyRoot);
}

export interface EslintSyntaxArtifactExpectation {
  readonly packageVersion: string;
  readonly notices: string;
  readonly provenance: string;
}

/** Checks the actual installed candidate, including the notices shipped with retained source. */
export async function verifyInstalledEslintSyntaxArtifacts(
  consumerRoot: string,
  expected: EslintSyntaxArtifactExpectation,
): Promise<void> {
  const installed = createRequire(join(resolve(consumerRoot), "package.json"));
  const modules = await realpath(join(consumerRoot, "node_modules"));
  const manifest = await installedFile(modules, installed.resolve("stack-toolchain/package.json"));
  assert.equal(await installedVersion(manifest, "stack-toolchain"), expected.packageVersion);
  // Parser 0.1.1 publishes ranges for these dependencies. Qualification records
  // the actual manager-resolved graph without overrides or implementation loads.
  await verifyInstalledSyntaxGraph(manifest, modules);
  const metadata = record(JSON.parse(await readFile(manifest, "utf8")));
  assert.equal(metadata["license"], "Apache-2.0");
  const dependencies = record(metadata["dependencies"]);
  assert.equal(dependencies["typescript"], "7.0.2");
  assert.equal(dependencies["eslint-parser-oxc"], "0.1.1");
  assert.equal(dependencies["@typescript-eslint/scope-manager"], "8.73.0");
  // This artifact-owned pin constrains the parser's range without a direct runtime import.
  assert.equal(dependencies["@typescript-eslint/visitor-keys"], "8.73.0");
  assert.equal(dependencies["@eslint/core"], "1.2.1");
  assert.equal(record(metadata["peerDependencies"])["eslint"], "10.16.0");
  assert.equal(record(record(metadata["peerDependenciesMeta"])["eslint"])["optional"], true);
  const root = dirname(manifest);
  const notices = await readFile(join(root, "THIRD_PARTY_NOTICES.md"), "utf8");
  const provenance = await readFile(join(root, "eslint-syntax-provenance.json"), "utf8");
  assert.equal(notices, expected.notices);
  assert.equal(provenance, expected.provenance);
  for (const text of [
    "Permission is hereby granted",
    "Copyright (c) 2019 typescript-eslint",
    "Copyright OpenJS Foundation",
  ]) {
    assert.ok(notices.includes(text), text);
  }
  const ledger = record(JSON.parse(provenance));
  const upstream = record(ledger["upstream"]);
  assert.equal(upstream["version"], "8.59.1");
  assert.equal(upstream["commit"], "52457932e5507b5ca01e720a541f3f8d01e09b9d");
  assert.equal(record(ledger["eslintCore"])["version"], "10.3.0");
  assert.equal(record(ledger["typeContract"])["version"], "8.73.0");
  assert.equal(record(ledger["scopeContract"])["version"], "8.73.0");
  const files: unknown = ledger["files"];
  assert.ok(Array.isArray(files));
  const rules = files
    .map(record)
    .filter(
      (entry) =>
        typeof entry["source"] === "string" &&
        entry["source"].startsWith("packages/eslint-plugin/src/rules/"),
    );
  assert.equal(rules.length, 20);
  for (const entry of rules) {
    assert.ok(typeof entry["sha256"] === "string" && /^[a-f0-9]{64}$/u.test(entry["sha256"]));
    assert.ok(typeof entry["gitBlob"] === "string" && /^[a-f0-9]{40}$/u.test(entry["gitBlob"]));
  }
  for (const path of ["dist/eslint-syntax.js", "dist/eslint-syntax.d.ts"]) {
    assert.ok((await readFile(join(root, path))).length > 0, path);
  }
}
