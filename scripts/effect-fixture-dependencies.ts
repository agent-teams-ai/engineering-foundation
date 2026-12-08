import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import { canonicalDigest, runCommand, runNpmCommand } from "./pack-test-support.mjs";
import {
  readEffectFixturePayload,
  readEffectFixtureRegularFile,
  type EffectFixtureDependencyRoot,
  type PayloadFile,
} from "./effect-fixture-payload.ts";
export type { EffectFixtureDependencyRoot } from "./effect-fixture-payload.ts";
import { assertNpmSignatureEvidence } from "./release-publish-ordered-runtime.mjs";

export interface EffectFixtureDependencies {
  readonly pins: Readonly<Record<string, string>>;
  readonly roots: readonly EffectFixtureDependencyRoot[];
  readonly receiptPath: string;
}

const registry = "https://registry.npmjs.org/";
const fixture = new URL("../tests/fixtures/effect-diagnostics/dependencies/", import.meta.url);
const packageNames = [
  "@effect/tsgo-linux-x64",
  "@get-modular/assembly",
  "@get-modular/core",
  "@get-modular/effect",
  "effect",
] as const;

function record(value: unknown): Record<string, unknown> {
  assert.ok(value !== null && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
}

function json(bytes: Buffer): Record<string, unknown> {
  return record(JSON.parse(bytes.toString("utf8")));
}

function digest(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** The seed owner adds only this exact manifest field to preserve executable modes. */
function normalizedManifest(
  actual: Record<string, unknown>,
  expected: EffectFixtureDependencyRoot,
): Record<string, unknown> {
  if (canonicalDigest(actual) === canonicalDigest(expected.manifest)) {
    return actual;
  }
  const publish = { ...record(actual["publishConfig"]) };
  assert.deepEqual(
    (publish["executableFiles"] as readonly unknown[]).toSorted(),
    expected.files
      .filter((file) => file.executable)
      .map((file) => file.path)
      .toSorted(),
    "Registry seed executableFiles differs from the observed upstream executable inventory",
  );
  const original = expected.manifest["publishConfig"];
  if (original === undefined) {
    delete publish["executableFiles"];
    assert.deepEqual(publish, {});
    const normalized = { ...actual };
    delete normalized["publishConfig"];
    return normalized;
  }
  const originalPublish = record(original);
  if (Object.hasOwn(originalPublish, "executableFiles")) {
    publish["executableFiles"] = originalPublish["executableFiles"];
  } else {
    delete publish["executableFiles"];
  }
  return { ...actual, publishConfig: publish };
}

function withoutManifest(files: readonly PayloadFile[]): readonly PayloadFile[] {
  return files.filter((file) => file.path !== "package.json");
}

/** No installation: binds the installed consumer to the verified public input payloads. */
export async function assertInstalledEffectFixtureDependencies(
  consumerRoot: string,
  cohort: EffectFixtureDependencies,
  layout: "strict" | "pnpm-self-bins" = "strict",
): Promise<void> {
  for (const expected of cohort.roots) {
    const name = String(expected.manifest["name"]);
    const root = await realpath(join(consumerRoot, "node_modules", ...name.split("/")));
    const actual = json(await readEffectFixtureRegularFile(join(root, "package.json")));
    assert.equal(
      canonicalDigest(normalizedManifest(actual, expected)),
      canonicalDigest(expected.manifest),
    );
    const observed = await readEffectFixturePayload(
      root,
      layout === "pnpm-self-bins" ? expected : undefined,
    );
    assert.deepEqual(
      withoutManifest(observed),
      withoutManifest(expected.files),
      `Installed Effect fixture payload differs from verified ${expected.identity}`,
    );
  }
}

/** Acquire only the selected Linux fixture through the existing bounded npm runner. */
export async function prepareEffectFixtureDependencies(
  temporaryRoot: string,
): Promise<EffectFixtureDependencies | undefined> {
  if (process.platform !== "linux" || process.arch !== "x64") {
    return undefined;
  }
  const root = join(temporaryRoot, "effect-fixture-dependencies");
  await mkdir(root);
  const manifestBytes = await readFile(new URL("package.json", fixture));
  const lockBytes = await readFile(new URL("package-lock.json", fixture));
  const pins = record(json(manifestBytes)["devDependencies"]);
  assert.deepEqual(Object.keys(pins).toSorted(), packageNames.toSorted());
  for (const version of Object.values(pins)) {
    assert.equal(typeof version, "string");
    assert.match(String(version), /^\d+\.\d+\.\d+$/u);
  }
  const locked = record(json(lockBytes)["packages"]);
  assert.deepEqual(
    Object.keys(locked).toSorted(),
    ["", ...packageNames.map((name) => `node_modules/${name}`)].toSorted(),
  );
  await writeFile(join(root, "package.json"), manifestBytes);
  await writeFile(join(root, "package-lock.json"), lockBytes);
  const userConfig = join(root, "empty-user.npmrc");
  const globalConfig = join(root, "empty-global.npmrc");
  await writeFile(userConfig, "");
  await writeFile(globalConfig, "");
  const cache = join(root, "npm-cache");
  const environment = Object.fromEntries(
    Object.entries(process.env).filter(
      ([name]) =>
        !/^npm_config_/iu.test(name) &&
        !/^(?:npm_token|node_auth_token|node_path|node_options)$/iu.test(name),
    ),
  );
  environment["NPM_CONFIG_USERCONFIG"] = userConfig;
  environment["NPM_CONFIG_GLOBALCONFIG"] = globalConfig;
  environment["NPM_CONFIG_CACHE"] = cache;
  const options = { environment, timeoutMs: 240_000 };
  const npmVersion = (await runNpmCommand(["--version"], root, options)).stdout.trim();
  await runNpmCommand(
    [
      "ci",
      "--ignore-scripts",
      "--include=dev",
      "--no-audit",
      "--no-fund",
      `--registry=${registry}`,
    ],
    root,
    options,
  );
  const audit = await runNpmCommand(
    [
      "audit",
      "signatures",
      "--json",
      "--include=dev",
      "--include-attestations",
      `--registry=${registry}`,
    ],
    root,
    options,
  );
  assert.deepEqual(await readFile(join(root, "package-lock.json")), lockBytes);
  const evidence: unknown = JSON.parse(audit.stdout);
  const roots: EffectFixtureDependencyRoot[] = [];
  for (const name of packageNames) {
    const version = pins[name];
    const lockedPackage = record(locked[`node_modules/${name}`]);
    assert.equal(lockedPackage["version"], version);
    assert.equal(new URL(String(lockedPackage["resolved"])).origin, new URL(registry).origin);
    assert.match(String(lockedPackage["integrity"]), /^sha512-[A-Za-z0-9+/]+=*$/u);
    assertNpmSignatureEvidence(evidence, { name, version });
    const packageRoot = await realpath(join(root, "node_modules", ...name.split("/")));
    assert.equal(packageRoot, resolve(root, "node_modules", ...name.split("/")));
    const manifest = json(await readEffectFixtureRegularFile(join(packageRoot, "package.json")));
    assert.equal(manifest["name"], name);
    assert.equal(manifest["version"], version);
    roots.push({
      identity: `${name}@${String(version)}`,
      root: packageRoot,
      manifest,
      integrity: String(lockedPackage["integrity"]),
      files: await readEffectFixturePayload(packageRoot),
    });
  }
  const receiptPath = join(root, "receipt.json");
  await writeFile(join(root, "npm-signatures.json"), audit.stdout);
  const receipt = {
    event: "effect-fixture-public-inputs",
    npmVersion,
    manifestSha256: digest(manifestBytes),
    lockSha256: digest(lockBytes),
    signatureAuditSha256: digest(Buffer.from(audit.stdout)),
    signaturesAndProvenanceVerified: true,
    packages: roots.map(({ identity, integrity, files }) => ({
      identity,
      integrity,
      payload: canonicalDigest(files),
      files: files.length,
      bytes: files.reduce((total, file) => total + file.size, 0),
      largestMembers: files.toSorted((left, right) => right.size - left.size).slice(0, 3),
    })),
    registryManifestNormalization:
      "canonical JSON and exact observed publishConfig.executableFiles only",
  };
  await writeFile(receiptPath, `${JSON.stringify(receipt, null, 2)}\n`);
  process.stdout.write(`${JSON.stringify(receipt)}\n`);
  await rm(cache, { recursive: true, force: true });
  return { pins: pins as Readonly<Record<string, string>>, roots, receiptPath };
}

export interface EffectBrowserInputs extends EffectFixtureDependencies {
  readonly browsersPath: string;
}

const browserPins = Object.freeze({
  "playwright-core": "1.65.1",
  esbuild: "0.28.2",
  "@esbuild/linux-x64": "0.28.2",
});
const esbuildIntegrities: Readonly<Record<string, string>> = Object.freeze({
  esbuild:
    "sha512-HKVLS8dvII+xoKW9kmqxbRKrnWEXfJJr/FZhhJmiqIB0e053QNYFqOBouTMO/k5sID4MvCiUCvv8b9M4h32wIA==",
  "@esbuild/linux-x64":
    "sha512-4xTZr1FUmSoQW4XIWmit3tzQrUTZM+N3P0XV8xROKYF50XfI7xeO90+1bZvNwxIufQ9hDQVRJH5YhgPVF8A/HQ==",
});
const playwrightArchiveSha256 = "6f5a60be62a4fddfbe7d10c448d8fbd54547da3358f2f8a04211440471ee863e";

async function browserInputEnvironment(root: string) {
  const userConfig = join(root, "empty-user.npmrc");
  const globalConfig = join(root, "empty-global.npmrc");
  await writeFile(userConfig, "");
  await writeFile(globalConfig, "");
  return {
    ...Object.fromEntries(
      Object.entries(process.env).filter(
        ([name]) =>
          !/^npm_config_/iu.test(name) &&
          !/^(?:npm_token|node_auth_token|node_path|node_options|node_tls_reject_unauthorized|playwright_.*)$/iu.test(
            name,
          ),
      ),
    ),
    NPM_CONFIG_USERCONFIG: userConfig,
    NPM_CONFIG_GLOBALCONFIG: globalConfig,
    NPM_CONFIG_CACHE: join(root, "cache"),
  };
}

async function verifyBrowserInputArchive(
  root: string,
  name: string,
  version: string,
  locked: Record<string, unknown>,
  environment: NodeJS.ProcessEnv,
): Promise<{ integrity: string; sha256: string }> {
  assert.equal(locked["version"], version);
  assert.equal(new URL(String(locked["resolved"])).origin, new URL(registry).origin);
  const integrity = String(locked["integrity"]);
  assert.match(integrity, /^sha512-[A-Za-z0-9+/]+=*$/u);
  if (name !== "playwright-core") {
    assert.equal(
      integrity,
      esbuildIntegrities[name],
      "Browser bundler differs from the inspected repository lock",
    );
  }
  const packed = await runNpmCommand(
    [
      "pack",
      `${name}@${version}`,
      "--json",
      "--ignore-scripts",
      "--pack-destination",
      root,
      `--registry=${registry}`,
    ],
    root,
    { environment, timeoutMs: 120_000 },
  );
  const entries: unknown = JSON.parse(packed.stdout);
  assert.ok(Array.isArray(entries) && entries.length === 1);
  const entry = record(entries[0]);
  assert.equal(entry["name"], name);
  assert.equal(entry["version"], version);
  assert.equal(entry["integrity"], integrity);
  const filename = entry["filename"];
  assert.equal(typeof filename, "string");
  assert.equal(basename(String(filename)), filename);
  const archive = join(root, String(filename));
  const bytes = await readEffectFixtureRegularFile(archive, 128 * 1024 * 1024);
  assert.equal("sha512-" + createHash("sha512").update(bytes).digest("base64"), integrity);
  const sha256 = digest(bytes);
  if (name === "playwright-core") {
    assert.equal(
      sha256,
      playwrightArchiveSha256,
      "Browser driver differs from the reviewed archive",
    );
  }
  return { integrity, sha256 };
}

async function admittedBrowserRoots(
  root: string,
  locked: Record<string, unknown>,
): Promise<EffectFixtureDependencyRoot[]> {
  const roots: EffectFixtureDependencyRoot[] = [];
  for (const [name, version] of Object.entries(browserPins)) {
    const packageRoot = await realpath(join(root, "node_modules", ...name.split("/")));
    assert.equal(packageRoot, resolve(root, "node_modules", ...name.split("/")));
    const manifest = json(await readEffectFixtureRegularFile(join(packageRoot, "package.json")));
    assert.equal(manifest["name"], name);
    assert.equal(manifest["version"], version);
    roots.push({
      identity: `${name}@${version}`,
      root: packageRoot,
      manifest,
      integrity: String(record(locked[`node_modules/${name}`])["integrity"]),
      files: await readEffectFixturePayload(packageRoot),
    });
  }
  return roots;
}

async function installReviewedBrowser(
  root: string,
  driver: EffectFixtureDependencyRoot,
  environment: NodeJS.ProcessEnv,
): Promise<string> {
  assert.deepEqual(driver.manifest["dependencies"] ?? {}, {});
  assert.equal(record(driver.manifest["bin"])["playwright-core"], "cli.js");
  const browsers = json(await readEffectFixtureRegularFile(join(driver.root, "browsers.json")));
  assert.ok(Array.isArray(browsers["browsers"]));
  const shell = browsers["browsers"]
    .map(record)
    .find((item) => item["name"] === "chromium-headless-shell");
  assert.ok(shell);
  assert.equal(shell["revision"], "1255");
  assert.equal(shell["browserVersion"], "159.0.8154.6");
  const browsersPath = join(root, "browsers");
  await runCommand(
    process.execPath,
    [join(driver.root, "cli.js"), "install", "chromium", "--only-shell"],
    root,
    { environment: { ...environment, PLAYWRIGHT_BROWSERS_PATH: browsersPath }, timeoutMs: 240_000 },
  );
  return browsersPath;
}

/** Separate Linux x64 browser-driver admission; the existing Effect cohort is unchanged. */
export async function prepareEffectBrowserInputs(
  temporaryRoot: string,
): Promise<EffectBrowserInputs> {
  assert.equal(process.platform, "linux");
  assert.equal(process.arch, "x64");
  const root = join(temporaryRoot, "effect-browser-inputs");
  await mkdir(root);
  const environment = await browserInputEnvironment(root);
  const options = { environment, timeoutMs: 240_000 };
  await writeFile(
    join(root, "package.json"),
    JSON.stringify({
      name: "foundation-effect-browser-inputs",
      private: true,
      devDependencies: browserPins,
    }),
  );
  await runNpmCommand(
    [
      "install",
      "--package-lock-only",
      "--ignore-scripts",
      "--no-audit",
      "--no-fund",
      `--registry=${registry}`,
    ],
    root,
    options,
  );
  const lockBytes = await readFile(join(root, "package-lock.json"));
  const locked = record(json(lockBytes)["packages"]);
  const archiveEvidence = [];
  for (const [name, version] of Object.entries(browserPins)) {
    archiveEvidence.push({
      name,
      version,
      ...(await verifyBrowserInputArchive(
        root,
        name,
        version,
        record(locked[`node_modules/${name}`]),
        environment,
      )),
    });
  }
  await runNpmCommand(
    [
      "ci",
      "--ignore-scripts",
      "--include=dev",
      "--omit=optional",
      "--no-audit",
      "--no-fund",
      `--registry=${registry}`,
    ],
    root,
    options,
  );
  const audit = await runNpmCommand(
    [
      "audit",
      "signatures",
      "--json",
      "--include=dev",
      "--omit=optional",
      "--include-attestations",
      `--registry=${registry}`,
    ],
    root,
    options,
  );
  const evidence: unknown = JSON.parse(audit.stdout);
  for (const [name, version] of Object.entries(browserPins)) {
    assertNpmSignatureEvidence(evidence, { name, version });
  }
  assert.deepEqual(await readFile(join(root, "package-lock.json")), lockBytes);
  const roots = await admittedBrowserRoots(root, locked);
  const driver = roots.find((entry) => entry.identity === "playwright-core@1.65.1");
  assert.ok(driver);
  const browsersPath = await installReviewedBrowser(root, driver, environment);
  const receiptPath = join(root, "receipt.json");
  const receipt = {
    event: "effect-browser-public-inputs",
    lockSha256: digest(lockBytes),
    archiveEvidence,
    installed: roots.map(({ identity, files }) => ({ identity, payload: canonicalDigest(files) })),
    browserRevision: "1255",
    signatureAuditSha256: digest(Buffer.from(audit.stdout)),
    registrySignatureAuditPassed: true,
  };
  await writeFile(join(root, "npm-signatures.json"), audit.stdout);
  await writeFile(receiptPath, JSON.stringify(receipt) + "\n");
  process.stdout.write(JSON.stringify(receipt) + "\n");
  return { pins: browserPins, roots, receiptPath, browsersPath };
}
