import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFile, readdir, mkdir, realpath, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { dirname, join, posix, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";

const SOURCE = "9655a4d5ccd97f1dee823fe7bc1660f72a58648c";
const args = process.argv.slice(2);
assert.equal(args.length, 3, "Expected immutable consumer, installed tools and evidence directories.");
const [consumerRoot, toolsRoot, outputRoot] = args.map((path) => resolve(path));
assert.ok(consumerRoot && toolsRoot && outputRoot);
const consumer = consumerRoot;
const output = outputRoot;
const hash = (bytes: Uint8Array | string) => `sha256:${createHash("sha256").update(bytes).digest("hex")}`;
const json = (value: unknown) => Buffer.from(`${JSON.stringify(value, null, 2)}\n`);
const record = (value: unknown): Record<string, unknown> => {
  assert.ok(typeof value === "object" && value !== null && !Array.isArray(value));
  return value as Record<string, unknown>;
};
const parse = (bytes: Uint8Array): unknown => JSON.parse(Buffer.from(bytes).toString("utf8")) as unknown;
const manifestAt = async (path: string) => record(parse(await readFile(path)));
const requireTools = createRequire(join(toolsRoot, "package.json"));
const foundationManifestPath = requireTools.resolve("@agent-teams/engineering-foundation/package.json");
const foundationManifest = await manifestAt(foundationManifestPath);
assert.equal(foundationManifest["version"], "4.1.0");
assert.equal(record(foundationManifest["bin"])["agent-teams-foundation"], "./dist/cli.js");
const cli = join(dirname(foundationManifestPath), "dist/cli.js");
const requireFoundation = createRequire(foundationManifestPath);
const sdkManifestPath = requireFoundation.resolve("typescript/package.json");
const sdkManifest = await manifestAt(sdkManifestPath);
assert.equal(sdkManifest["name"], "typescript");
assert.equal(sdkManifest["version"], "7.0.2");
const nativePackage = `@typescript/typescript-${process.platform}-${process.arch}`;
assert.equal(record(sdkManifest["optionalDependencies"])[nativePackage], "7.0.2");
const nativeManifestPath = createRequire(sdkManifestPath).resolve(`${nativePackage}/package.json`);
const nativeManifest = await manifestAt(nativeManifestPath);
assert.equal(nativeManifest["name"], nativePackage);
assert.equal(nativeManifest["version"], "7.0.2");

interface CheckReport {
  readonly reportSchemaVersion: number;
  readonly foundationVersion: string;
  readonly coverage: string;
  readonly outcome: string;
  readonly summary: { readonly errors: number; readonly warnings: number; readonly infos: number };
  readonly capabilities: readonly unknown[];
  readonly problem?: unknown;
}
const ajv = new Ajv2020({ strict: true, allErrors: true });
async function schema(name: string): Promise<Record<string, unknown>> {
  return record(parse(await readFile(requireTools.resolve(
    `@agent-teams/engineering-foundation/schemas/${name}/v1.schema.json`,
  ))));
}
const validateReport = ajv.compile<CheckReport>(await schema("foundation-check-report"));
const validateBaseline = ajv.compile(await schema("package-public-api-baseline"));
const validatePolicy = ajv.compile(await schema("package-public-api-compatibility"));

const providerRuntimeExports = [
  "OrdinaryCodexAuthCleanupIndeterminate", "OrdinaryCodexAuthRefused", "OrdinaryPaUnavailable",
  "createContainedTurnCredentialMaterializationAuthorizationV1", "createContainedTurnCredentialRenderingOwner",
  "createContainedTurnProviderAccessFeature", "createCredentialMaterializationRequestDigest",
  "createDispatchConsumptionRequestDigests", "createInMemoryContainedTurnDispatchConsumptionV1",
  "createInMemoryDispatchConsumptionRepository", "createMaterializationBindingRepository",
  "createOperationDispatchConsumption", "createOrdinaryCodexAuthCapture", "createPostgresCredentialRenderingOwner",
  "createPostgresCurrentProviderAccess", "createPostgresDispatchConsumption", "createPostgresMaterializationRepository",
  "createPostgresOperationDispatchConsumption", "createPostgresOrdinaryProviderAccessOwner", "createPostgresRouteSelectionOwner",
  "createSha256DispatchConsumptionDigest", "createStaticContainedTurnProviderAccessFeature", "dispatchOperationSchemaDigest",
  "materializationPostgresSchemaDigest", "routeSelectionDigest", "routeSelectionSchemaDigest",
  "snapshotRouteSelectionCurrent", "snapshotRouteSelectionFacts",
] as const;
const securityRuntimeExports = [
  "canonicalEgressValue", "captureCurrentEgressResolve", "containedTurnEgressProviderBindingDigest",
  "createContainedTurnDispatchAuthorityFeature", "createContainedTurnEgressGateway", "createCurrentEgressOwner",
  "createDispatchAcceptanceFeature", "createInMemoryDispatchConsumptionRepository", "createNodeEd25519EgressSigner",
  "createNodeEd25519ProviderProcessEgressAuthorizationV2Candidate", "createNodeHmacEgressDecisionSeal",
  "createNodePathCanonicalizer", "createNodeSha256DispatchDigest", "createNodeSha256EgressDigest", "createOrdinarySecurityOwner",
  "createPostgresDispatchAcceptanceStore", "createPostgresDispatchConsumptionRepository",
  "createProviderProcessEgressAuthorizationFeature", "createSetupInspectionAuthorizationFeature",
  "currentEgressDigest", "snapshotDispatchAuthorityHead",
] as const;
const providerSupported = [
  "CredentialGenerationField", "PostgresCredentialRenderingOwner", "PostgresDispatchConsumptionOwner",
  "PostgresMaterializationRepositoryOwner", "TrustedCredentialMaterialSeed",
] as const;
const providerPrivate = [
  "AuthorizationOwnerSelector", "BindingSlot", "CredentialGenerationMaterialLifetime", "DispatchConsumeCommand",
  "MaterializationPostgresTransactions", "OperationCredentialMaterial", "PaOperationPublication", "PendingWrites", "PrivateCredentialField",
] as const;
const securitySupported = [
  "DispatchConsumptionRepository", "DispatchPgPool", "EgressDispatchPortObservation", "PostgresDispatchAuthoritySnapshot",
  "PostgresDispatchConsumptionRepository", "RequestFinalEgressAuthorizationOutcomeV2", "StablePathCustodyOpener",
] as const;
const securityPrivate = ["ConsumeFact", "DispatchPgTransaction", "HeadChange", "OperationKey", "SettlementFact"] as const;
function curated(source: string, supported: readonly string[], forbidden: readonly string[]): void {
  for (const name of supported) assert.match(source, new RegExp(`\\b${name}\\b`, "u"), `SUPPORTED_COMPOSITION_TYPE_MISSING: ${name}`);
  for (const name of forbidden) assert.doesNotMatch(source, new RegExp(`\\b${name}\\b`, "u"), `PRIVATE_COMPOSITION_TYPE: ${name}`);
}
async function retainExistingSurfaceAssertions(): Promise<void> {
  const provider = join(consumer, "packages/contexts/provider-access/dist");
  const security = join(consumer, "packages/contexts/runtime-security/dist");
  assert.deepEqual(Object.keys(await import(pathToFileURL(join(provider, "composition.js")).href)).toSorted(), [...providerRuntimeExports]);
  const providerComposition = await readFile(join(provider, "composition.d.ts"), "utf8");
  curated(providerComposition, providerSupported, providerPrivate);
  const providerRoot = await readFile(join(provider, "index.d.ts"), "utf8");
  curated(providerRoot, [], ["CredentialGenerationField", "DispatchBindingHead", "MaterializationAuthorizationRepository", "PostgresCredentialRenderingOwner", "TrustedCredentialMaterialSeed"]);
  assert.throws(() => curated(`${providerRoot}\nexport type PrivateCredentialField = never;\n`, [], providerPrivate), /PRIVATE_COMPOSITION_TYPE: PrivateCredentialField/u);
  const securityRootExports = await import(pathToFileURL(join(security, "index.js")).href) as Record<string, unknown>;
  assert.deepEqual(Object.keys(securityRootExports), ["CONTAINED_TURN_PROVIDER_DISPATCH_PURPOSE"]);
  assert.equal("createContainedTurnEgressGateway" in securityRootExports, false);
  assert.equal("containedTurnEgressProviderBindingDigest" in securityRootExports, false);
  const securityRoot = await readFile(join(security, "index.d.ts"), "utf8");
  assert.match(securityRoot, /ContainedTurnDispatchAuthorityV1/u);
  curated(securityRoot, [], ["DispatchAuthorityHead", "DispatchConsumptionRepository", "DispatchControlClock", "DispatchDigest", "PersistedConsumption"]);
  assert.deepEqual(Object.keys(await import(pathToFileURL(join(security, "composition.js")).href)).toSorted(), [...securityRuntimeExports]);
  const securityComposition = await readFile(join(security, "composition.d.ts"), "utf8");
  curated(securityComposition, securitySupported, securityPrivate);
  assert.throws(() => curated(securityComposition.replaceAll("PostgresDispatchAuthoritySnapshot", "RemovedSupportedType"), securitySupported, securityPrivate), /SUPPORTED_COMPOSITION_TYPE_MISSING: PostgresDispatchAuthoritySnapshot/u);
  assert.throws(() => curated(`${securityComposition}\nexport type OperationKey = never;\n`, securitySupported, securityPrivate), /PRIVATE_COMPOSITION_TYPE: OperationKey/u);
}

async function packageInputFiles(root: string): Promise<Map<string, Buffer>> {
  const files = new Map<string, Buffer>();
  async function visit(directory: string): Promise<void> {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      const path = join(directory, entry.name);
      const local = relative(root, path).split("\\").join("/");
      if (entry.isDirectory()) await visit(path);
      else if (entry.isFile() && (local.startsWith("dist/") || entry.name === "package.json" || /\.d\.(?:ts|mts|cts)(?:\.map)?$/u.test(entry.name)
        || (local.startsWith("src/") && /\.(?:ts|mts|cts)$/u.test(entry.name)))) {
        files.set(local, await readFile(path));
      }
    }
  }
  await visit(root);
  return files;
}
async function dependenciesFor(packageRoot: string): Promise<Map<string, Buffer>> {
  const result = new Map<string, Buffer>();
  const visited = new Map<string, string>();
  async function add(name: string, root: string): Promise<void> {
    const canonical = await realpath(root);
    if (visited.has(name)) {
      assert.equal(visited.get(name), canonical, `Ambiguous declaration dependency ${name}.`);
      return;
    }
    visited.set(name, canonical);
    const manifest = await manifestAt(join(canonical, "package.json"));
    assert.equal(manifest["name"], name);
    for (const [path, bytes] of await packageInputFiles(canonical)) result.set(`node_modules/${name}/${path}`, bytes);
    for (const dependency of Object.keys(record(manifest["dependencies"] ?? {}))) {
      const require = createRequire(join(canonical, "package.json"));
      let manifestPath: string;
      try { manifestPath = require.resolve(`${dependency}/package.json`); }
      catch {
        let directory = dirname(require.resolve(dependency));
        for (;;) {
          try {
            if ((await manifestAt(join(directory, "package.json")))["name"] === dependency) break;
          } catch { /* Resolution is admitted only after matching the exact package name. */ }
          const parent = dirname(directory);
          assert.notEqual(parent, directory, `Missing package manifest for ${dependency}.`);
          directory = parent;
        }
        manifestPath = join(directory, "package.json");
      }
      await add(dependency, dirname(manifestPath));
    }
  }
  await add("@types/node", join(consumer, "node_modules/@types/node"));
  const manifest = await manifestAt(join(packageRoot, "package.json"));
  for (const dependency of Object.keys(record(manifest["dependencies"] ?? {}))) {
    await add(dependency, join(packageRoot, "node_modules", dependency));
  }
  return result;
}
const privateDeclaration = "dist/features/contained-turn-dispatch-authority/adapters/outbound/postgres/dispatch-consumption-repository.d.ts";
function assertOwnedDeclarationMaps(files: ReadonlyMap<string, Buffer>): void {
  for (const [path, bytes] of files) {
    if (!path.startsWith("dist/") || !/\.d\.(?:ts|mts|cts)\.map$/u.test(path)) continue;
    const map = record(parse(bytes));
    const sources = map["sources"];
    const sourceRoot = map["sourceRoot"] ?? "";
    assert.equal(typeof sourceRoot, "string");
    assert.ok(Array.isArray(sources) && sources.length > 0);
    for (const source of sources as unknown[]) {
      assert.equal(typeof source, "string");
      const target = posix.normalize(posix.join(posix.dirname(path), sourceRoot as string, source as string));
      assert.ok(files.has(target), `Declaration-map source is absent from the owned input inventory: ${path} -> ${target}.`);
    }
  }
}
function injectOperationKey(files: Map<string, Buffer>): void {
  const original = files.get(privateDeclaration);
  assert.ok(original);
  const source = original.toString("utf8");
  const importNeedle = 'import type { DispatchPgDeadlines, DispatchPgPool } from "./transaction.js";';
  const signatureNeedle = "readAuthority(key: DispatchPublicationKey)";
  assert.equal(source.split(importNeedle).length - 1, 1);
  assert.equal(source.split(signatureNeedle).length - 1, 1);
  const mutant = source.replace(importNeedle, `import type { OperationKey } from "./records.js";\n${importNeedle}`)
    .replace(signatureNeedle, "readAuthority(key: OperationKey)");
  assert.notEqual(mutant, source);
  assert.match(mutant, /readAuthority\(key: OperationKey\)/u);
  files.set(privateDeclaration, Buffer.from(mutant));
}
type PackageName = "provider-access" | "runtime-security";
interface Fixture {
  readonly root: string;
  readonly packageName: PackageName;
  readonly packagePrefix: string;
  readonly inputs: Map<string, Buffer>;
}
async function writeInputs(root: string, files: ReadonlyMap<string, Buffer>): Promise<void> {
  for (const [path, bytes] of files) {
    const target = join(root, path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes, { flag: "wx" });
  }
}
function inventory(files: ReadonlyMap<string, Buffer>): readonly { path: string; digest: string }[] {
  return [...files].map(([path, bytes]) => ({ path, digest: hash(bytes) })).toSorted((a, b) => a.path.localeCompare(b.path, "en"));
}
async function allFiles(root: string): Promise<Map<string, Buffer>> {
  const result = new Map<string, Buffer>();
  async function visit(directory: string): Promise<void> {
    for (const item of await readdir(directory, { withFileTypes: true })) {
      const target = join(directory, item.name);
      if (item.isDirectory()) await visit(target);
      else {
        assert.ok(item.isFile(), `Fixture contains a nonregular input: ${target}.`);
        result.set(relative(root, target).split("\\").join("/"), await readFile(target));
      }
    }
  }
  await visit(root);
  return result;
}
async function unchangedInputs(fixture: Fixture): Promise<void> {
  const actual = await allFiles(fixture.root);
  assert.deepEqual(inventory(actual), inventory(fixture.inputs), "The public command changed fixture inputs or baselines.");
}
async function originalPackageFiles(packageName: PackageName): Promise<Map<string, Buffer>> {
  const packageRoot = join(consumer, "packages/contexts", packageName);
  const original = await packageInputFiles(packageRoot);
  assertOwnedDeclarationMaps(original);
  const manifest = record(parse(original.get("package.json")!));
  assert.equal(manifest["name"], `@agent-teams/${packageName}`);
  assert.equal(manifest["version"], "0.0.0");
  assert.deepEqual(Object.keys(record(manifest["exports"])).toSorted(), [".", "./composition"]);
  original.set("tsconfig.source.json", await readFile(join(packageRoot, "tsconfig.json")));
  original.set("scaffold-tsconfig.source.json", await readFile(join(consumer, "architecture/foundation/scaffold-tsconfig.json")));
  for (const [path, bytes] of await dependenciesFor(packageRoot)) original.set(path, bytes);
  original.set("tsconfig.oracle.json", json({ compilerOptions: {
    target: "ES2024", module: "NodeNext", moduleResolution: "NodeNext", strict: true,
    skipLibCheck: false, lib: ["ES2024", "DOM"], types: ["node"],
  }, files: [...original.keys()].filter((path) => path.startsWith("dist/") && path.endsWith(".d.ts")).toSorted() }));
  return original;
}
async function createFixture(packageName: PackageName, label: string, packageFiles: ReadonlyMap<string, Buffer>): Promise<Fixture> {
  const root = join(output, packageName, label, "inputs");
  const packagePrefix = `packages/${packageName}`;
  const inputs = new Map([...packageFiles].map(([path, bytes]) => [`${packagePrefix}/${path}`, bytes]));
  const name = `@agent-teams/${packageName}`;
  const policy: unknown = {
    schemaVersion: 1, acceptedDecisionBaselinePath: "architecture/decisions/accepted-decisions.json", changesetDirectory: ".changeset",
    packages: [{ packageName: name, packageRoot: packagePrefix, manifestPath: `${packagePrefix}/package.json`,
      tsconfigPath: `${packagePrefix}/tsconfig.oracle.json`, releasedBaselinePath: `architecture/public-api/${packageName}.json`,
      entrypoints: [{ exportPath: ".", declarationEntryPoint: `${packagePrefix}/dist/index.d.ts` },
        { exportPath: "./composition", declarationEntryPoint: `${packagePrefix}/dist/composition.d.ts` }],
      nonTypeExports: [], approvedBreakingChanges: [] }],
  };
  assert.ok(validatePolicy(policy), JSON.stringify(validatePolicy.errors));
  inputs.set("policy.yaml", json(policy));
  inputs.set("foundation.config.yaml", json({ schemaVersion: 1, project: { id: "runtime-native-oracle-disposable-fixture" },
    capabilities: { "package.public-api-compatibility": { configPath: "policy.yaml" } } }));
  inputs.set("architecture/decisions/accepted-decisions.json", json({ schemaVersion: 1, algorithm: "sha256", decisions: [] }));
  inputs.set(".changeset/synthetic-oracle-bootstrap.md", Buffer.from(`---\n"${name}": minor\n---\n\nSynthetic native public API oracle fixture only; this is not product release history.\n`));
  await writeInputs(root, inputs);
  await mkdir(join(root, "architecture/public-api"), { recursive: true });
  await writeFile(join(dirname(root), "initial-inputs.json"), json({ source: SOURCE, packageName: name, label, files: inventory(inputs),
    custody: "Copied diagnostic inputs and a fresh synthetic initial-release fixture only; no product baseline, release or managed lifecycle qualification." }));
  return { root, packageName, packagePrefix, inputs };
}
async function invoke(fixture: Fixture, label: string, command: readonly string[], expectedStatus: number): Promise<unknown> {
  const before = inventory(await allFiles(fixture.root));
  const result = spawnSync(process.execPath, [cli, ...command, "--consumer", fixture.root, "--json"], {
    encoding: "utf8", timeout: 180_000, maxBuffer: 64 * 1024 * 1024, cwd: toolsRoot,
  });
  const directory = join(dirname(fixture.root), label);
  await mkdir(directory, { recursive: true });
  await writeFile(join(directory, "stdout.json"), result.stdout ?? "");
  await writeFile(join(directory, "stderr.log"), result.stderr ?? "");
  await writeFile(join(directory, "process.json"), json({ command, status: result.status, signal: result.signal,
    error: result.error === undefined ? null : String(result.error), before, after: inventory(await allFiles(fixture.root)) }));
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  assert.equal(result.status, expectedStatus, `${fixture.packageName}/${label}: ${result.stdout}${result.stderr}`);
  assert.equal(result.stderr, "");
  return JSON.parse(result.stdout) as unknown;
}
async function bootstrap(fixture: Fixture): Promise<void> {
  const result = record(await invoke(fixture, "bootstrap", ["public-api-promote-release"], 0));
  assert.deepEqual(Object.keys(result), ["promoted"]);
  const promoted = result["promoted"];
  assert.ok(Array.isArray(promoted));
  assert.equal(promoted.length, 1, "A new disposable fixture must create exactly its one typed package baseline.");
  const path = `architecture/public-api/${fixture.packageName}.json`;
  const bytes = await readFile(join(fixture.root, path));
  const baseline = record(parse(bytes));
  assert.ok(validateBaseline(baseline), JSON.stringify(validateBaseline.errors));
  assert.equal(baseline["packageName"], `@agent-teams/${fixture.packageName}`);
  assert.equal(baseline["packageVersion"], "0.0.0");
  assert.equal(baseline["extractorVersion"], "typescript-native/7.0.2");
  const entrypoints = baseline["entrypoints"] as readonly { readonly exportPath: string; readonly items: readonly unknown[] }[];
  assert.deepEqual(entrypoints.map((entry) => entry.exportPath), [".", "./composition"]);
  assert.ok(entrypoints.every((entry) => entry.items.length > 0));
  assert.deepEqual(promoted[0], baseline);
  fixture.inputs.set(path, bytes);
  // These packages have no wildcard/data exports: promotion must not add another namespace or evidence file.
  await unchangedInputs(fixture);
}
async function check(fixture: Fixture, label: string, hiddenOperationKey = false): Promise<void> {
  const parsed = await invoke(fixture, label, ["check", "package.public-api-compatibility"], hiddenOperationKey ? 2 : 0);
  assert.ok(validateReport(parsed), JSON.stringify(validateReport.errors));
  const outcome = hiddenOperationKey ? "invalid-input" : "passed";
  const summary = { errors: 0, warnings: 0, infos: 0 };
  const problem = { code: "PUBLIC_API_EXTRACTION_FAILED",
    message: "Native API extraction failed with message(s): ae-forgotten-export.", phase: "public-api-extraction", retryable: false };
  assert.deepEqual(parsed, {
    reportSchemaVersion: 1, foundationVersion: "4.1.0", coverage: "selected", outcome, summary,
    capabilities: [{ capabilityId: "package.public-api-compatibility", capabilityConfigSchemaVersion: 1,
      outcome, summary, diagnostics: [], ...(hiddenOperationKey ? { problem } : {}) }],
  }, "The native oracle must pass or return only the expected public forgotten-export failure.");
  await unchangedInputs(fixture);
}
async function securityControls(original: ReadonlyMap<string, Buffer>, fixture: Fixture): Promise<void> {
  const mutant = new Map(original);
  injectOperationKey(mutant);
  const changes = [...original].filter(([path, bytes]) => !bytes.equals(mutant.get(path) ?? Buffer.alloc(0))).map(([path]) => path);
  assert.deepEqual(changes, [privateDeclaration]);
  assert.deepEqual(mutant.get("dist/composition.d.ts"), original.get("dist/composition.d.ts"));
  curated(mutant.get("dist/composition.d.ts")!.toString("utf8"), securitySupported, securityPrivate);
  const target = `${fixture.packagePrefix}/${privateDeclaration}`;
  const initialBytes = original.get(privateDeclaration)!;
  const mutatedBytes = mutant.get(privateDeclaration)!;
  await writeFile(join(fixture.root, target), mutatedBytes);
  fixture.inputs.set(target, mutatedBytes);
  try { await check(fixture, "hidden-operation-key", true); }
  finally {
    await writeFile(join(fixture.root, target), initialBytes);
    fixture.inputs.set(target, initialBytes);
  }
  assert.deepEqual(await readFile(join(fixture.root, target)), initialBytes);
  await check(fixture, "restored-exact-bytes");

  const exported = new Map(mutant);
  const composition = original.get("dist/composition.d.ts")!;
  const recordsDeclaration = posix.join(posix.dirname(privateDeclaration), "records.d.ts");
  const recordsBytes = original.get(recordsDeclaration);
  assert.ok(recordsBytes);
  const recordsSource = recordsBytes.toString("utf8");
  for (const declaration of [
    'export type ConsumeKey = Parameters<DispatchConsumptionRepository["consumeAtomically"]>[0];',
    'export type OperationKey = Omit<ConsumeKey, "grantRequestId">;',
  ]) assert.equal(recordsSource.split(declaration).length - 1, 1);
  assert.deepEqual(exported.get(recordsDeclaration), recordsBytes);
  assert.deepEqual(exported.get(privateDeclaration), mutatedBytes);
  const explicitExport = 'export type { ConsumeKey, OperationKey } from "./features/contained-turn-dispatch-authority/adapters/outbound/postgres/records.js";';
  assert.doesNotMatch(composition.toString("utf8"), /\b(?:ConsumeKey|OperationKey)\b/u);
  const exportedComposition = Buffer.from(`${composition.toString("utf8")}\n${explicitExport}\n`);
  exported.set("dist/composition.d.ts", exportedComposition);
  assert.equal(exportedComposition.toString("utf8").split(explicitExport).length - 1, 1);
  assert.throws(() => curated(exportedComposition.toString("utf8"), securitySupported, securityPrivate), /PRIVATE_COMPOSITION_TYPE: OperationKey/u);
  const exportChanges = [...original].filter(([path, bytes]) => !bytes.equals(exported.get(path) ?? Buffer.alloc(0))).map(([path]) => path).toSorted();
  assert.deepEqual(exportChanges, ["dist/composition.d.ts", privateDeclaration].toSorted());
  const exportedFixture = await createFixture("runtime-security", "explicit-export-control", exported);
  await bootstrap(exportedFixture);
  await check(exportedFixture, "native-pass-with-private-export");
  await writeFile(join(output, "runtime-security", "semantic-controls.json"), json({
    source: SOURCE, hiddenMutationFiles: changes, hiddenBarrelUnchanged: true,
    originalDeclarationDigest: hash(initialBytes), hiddenDeclarationDigest: hash(mutatedBytes),
    originalCompositionDigest: hash(composition), exportedCompositionDigest: hash(exportedComposition),
    originalRecordsDigest: hash(recordsBytes), explicitExportClosure: ["ConsumeKey", "OperationKey"],
    originalNativePass: true, hiddenNativeFailure: "PUBLIC_API_EXTRACTION_FAILED/ae-forgotten-export",
    restoredNativePass: true, exportedSameTypeNativePass: true, exportedSameTypePrivacyRejected: true,
    evidence: "Public ordinary native extraction with cause-specific controls; no claim about private extractor diagnostic count or text.",
  }));
}
async function observe(packageName: PackageName): Promise<void> {
  const original = await originalPackageFiles(packageName);
  const fixture = await createFixture(packageName, "original-and-restoration", original);
  await bootstrap(fixture);
  await check(fixture, "original-baseline");
  if (packageName === "runtime-security") await securityControls(original, fixture);
}

await mkdir(output, { recursive: true });
const git = spawnSync("git", ["rev-parse", "HEAD"], { cwd: consumer, encoding: "utf8" });
assert.equal(git.status, 0);
assert.equal(git.stdout.trim(), SOURCE);
await writeFile(join(output, "run.json"), json({ source: SOURCE, node: process.version, executable: process.execPath,
  foundation: { version: foundationManifest["version"], manifestDigest: hash(await readFile(foundationManifestPath)) },
  nativeCompiler: { version: "7.0.2", package: nativePackage, manifestDigest: hash(await readFile(nativeManifestPath)) },
  sourceLockDigest: hash(await readFile(join(consumer, "pnpm-lock.yaml"))),
  toolingLockDigest: hash(await readFile(join(toolsRoot, "pnpm-lock.yaml"))),
  scope: "Ordinary public native oracle feasibility diagnostic with four semantic controls. No managed upgrade, full consumer CI, release or source restoration qualification.",
  probeSourceDigest: hash(await readFile(new URL(import.meta.url))),
}));
const failures: { scope: string; error: string }[] = [];
try { await retainExistingSurfaceAssertions(); }
catch (error) { failures.push({ scope: "retained-surface-assertions", error: String(error) }); }
for (const packageName of ["provider-access", "runtime-security"] as const) {
  try { await observe(packageName); }
  catch (error) { failures.push({ scope: packageName, error: error instanceof Error ? error.stack ?? error.message : String(error) }); }
}
const clean = spawnSync("git", ["status", "--porcelain", "--untracked-files=no"], { cwd: consumer, encoding: "utf8" });
if (clean.status !== 0 || clean.stdout !== "") failures.push({ scope: "immutable-source", error: `${clean.status}: ${clean.stdout}${clean.stderr}` });
await writeFile(join(output, "summary.json"), json({ passed: failures.length === 0, failures }));
console.log(JSON.stringify({ passed: failures.length === 0, failures }, null, 2));
if (failures.length !== 0) process.exitCode = 1;
