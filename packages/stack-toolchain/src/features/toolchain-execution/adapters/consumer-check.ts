import fs from "node:fs";
import path from "node:path";
import { isProcessRuntimeError, type ProcessRunResult } from "node-or-bun";
import type { ConsumerProfile, ToolchainConfiguration } from "./configuration.js";
import { outsideTemporaryRoot } from "./format-files.js";
import { resolveCompilerExecutable } from "./executables.js";
import { invokingPackageManager, isolatedEnvironment } from "./node-process-inputs.js";
import type { CheckerExecutable } from "./process.js";

/** A finding about the consumer's packages, as opposed to a tooling failure. */
export class ConsumerFinding extends Error {
  readonly output: string;
  constructor(message: string, output = "") {
    super(message);
    this.output = output;
  }
}

export type ConsumerExecute = (
  executable: CheckerExecutable,
  args: readonly string[],
  cwd: string,
  timeoutMs: number,
  environment: Readonly<Record<string, string>>,
) => Promise<ProcessRunResult>;

export interface ConsumerCheckDetails {
  readonly schemaVersion: 1;
  readonly packages: readonly string[];
  readonly profiles: readonly string[];
}

interface WorkspacePackage {
  readonly name: string;
  readonly version: string;
  readonly directory: string;
}

interface Session {
  readonly root: string;
  readonly temporary: string;
  readonly pnpm: CheckerExecutable;
  run(
    executable: CheckerExecutable,
    args: readonly string[],
    cwd: string,
  ): Promise<ProcessRunResult>;
}

interface Installation {
  readonly packageManager: unknown;
  readonly releaseAge: Readonly<Record<string, unknown>>;
  readonly archives: Readonly<Record<string, string>>;
  readonly overrides: Readonly<Record<string, string>>;
}

function readObject(filename: string): Record<string, unknown> {
  const value: unknown = JSON.parse(fs.readFileSync(filename, "utf8"));
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`TOOLCHAIN_CONSUMER_MANIFEST:${filename}`);
  }
  return value as Record<string, unknown>;
}

function textField(value: Record<string, unknown>, key: string, filename: string): string {
  const field = value[key];
  if (typeof field !== "string" || field === "") {
    throw new Error(`TOOLCHAIN_CONSUMER_MANIFEST:${filename}`);
  }
  return field;
}

function discoverPackages(root: string, packageRoots: readonly string[]): WorkspacePackage[] {
  const packages = new Map<string, WorkspacePackage>();
  for (const packageRoot of packageRoots) {
    const parent = path.join(root, packageRoot);
    const before = packages.size;
    for (const entry of fs.readdirSync(parent, { withFileTypes: true })) {
      const directory = path.join(parent, entry.name);
      const manifest = path.join(directory, "package.json");
      // A linked package would otherwise escape the coverage rule.
      if (entry.isSymbolicLink() && fs.existsSync(manifest)) {
        throw new Error(`TOOLCHAIN_CONSUMER_LINKED_PACKAGE:${packageRoot}/${entry.name}`);
      }
      if (!entry.isDirectory() || !fs.existsSync(manifest)) {
        continue;
      }
      const content = readObject(manifest);
      const name = textField(content, "name", manifest);
      if (packages.has(name)) {
        throw new Error(`TOOLCHAIN_CONSUMER_DUPLICATE_PACKAGE:${name}`);
      }
      packages.set(name, { name, version: textField(content, "version", manifest), directory });
    }
    if (packages.size === before) {
      throw new Error(`TOOLCHAIN_CONSUMER_EMPTY_ROOT:${packageRoot}`);
    }
  }
  return [...packages.values()].toSorted((left, right) => left.name.localeCompare(right.name));
}

function assertCoverage(
  packages: readonly WorkspacePackage[],
  profiles: readonly ConsumerProfile[],
): void {
  const known = new Set(packages.map(({ name }) => name));
  const covered = new Set(profiles.flatMap((profile) => profile.packages));
  const unknown = [...covered].filter((name) => !known.has(name));
  if (unknown.length > 0) {
    throw new Error(`TOOLCHAIN_CONSUMER_UNKNOWN_PACKAGE:${unknown.join(",")}`);
  }
  const uncovered = [...known].filter((name) => !covered.has(name));
  if (uncovered.length > 0) {
    throw new ConsumerFinding(`TOOLCHAIN_CONSUMER_UNCOVERED:${uncovered.join(",")}`);
  }
}

/** Consumers install the versions the repository itself has installed. */
function installedVersion(root: string, name: string): string {
  const filename = path.join(root, "node_modules", name, "package.json");
  if (!fs.existsSync(filename)) {
    throw new Error(`TOOLCHAIN_CONSUMER_NOT_INSTALLED:${name}`);
  }
  return textField(readObject(filename), "version", filename);
}

function pnpmExecutable(): CheckerExecutable {
  const entry = invokingPackageManager();
  if (entry === undefined || !path.basename(entry).startsWith("pnpm")) {
    throw new Error("TOOLCHAIN_CONSUMER_PNPM_REQUIRED: run through a pnpm package script");
  }
  return /\.[cm]?js$/u.test(entry)
    ? { command: process.execPath, prefix: [entry] }
    : { command: entry, prefix: [] };
}

const registryFailure =
  /ERR_PNPM_(?:META_FETCH_FAIL|FETCH_5\d\d)|\b(?:ENOTFOUND|ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN)\b/u;

async function step(
  session: Session,
  label: string,
  executable: CheckerExecutable,
  args: readonly string[],
  cwd: string,
): Promise<string> {
  const result = await session.run(executable, args, cwd);
  if (result.exitCode !== 0) {
    const output = result.stdout + result.stderr;
    // An unreadable setting or an unreachable registry says nothing about the packages.
    if (label.startsWith("config:") || registryFailure.test(output)) {
      throw new Error(`TOOLCHAIN_CONSUMER_TOOL_FAILED:${label}\n${output.slice(-4000)}`);
    }
    throw new ConsumerFinding(`TOOLCHAIN_CONSUMER_FAILED:${label}`, output);
  }
  return result.stdout;
}

/** pnpm prints nothing for a setting the repository leaves at its default. */
async function releaseAge(session: Session): Promise<Record<string, unknown>> {
  const settings: Record<string, unknown> = {};
  for (const key of ["minimumReleaseAge", "minimumReleaseAgeExclude"]) {
    const output = await step(
      session,
      `config:${key}`,
      session.pnpm,
      ["config", "get", key, "--json"],
      session.root,
    );
    if (output.trim() !== "" && output.trim() !== "undefined") {
      settings[key] = JSON.parse(output) as unknown;
    }
  }
  return settings;
}

async function pack(
  session: Session,
  packages: readonly WorkspacePackage[],
): Promise<Record<string, string>> {
  const archives: Record<string, string> = {};
  for (const [index, { name, directory }] of packages.entries()) {
    const destination = path.join(session.temporary, "archives", String(index));
    fs.mkdirSync(destination, { recursive: true });
    await step(
      session,
      `pack:${name}`,
      session.pnpm,
      ["pack", "--pack-destination", destination],
      directory,
    );
    const [archive, ...others] = fs
      .readdirSync(destination)
      .filter((file) => file.endsWith(".tgz"));
    if (archive === undefined || others.length > 0) {
      throw new Error(`TOOLCHAIN_CONSUMER_ARCHIVE:${name}`);
    }
    archives[name] = `file:${path.join(destination, archive)}`;
  }
  return archives;
}

/** Every installed package name with the distinct versions found in the production closure. */
function dependencyVersions(report: unknown): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  const visit = (value: unknown): void => {
    if (typeof value !== "object" || value === null || !("dependencies" in value)) {
      return;
    }
    const dependencies = value.dependencies as Record<string, { readonly version?: unknown }>;
    for (const [name, dependency] of Object.entries(dependencies)) {
      const versions = found.get(name) ?? new Set<string>();
      found.set(name, versions.add(String(dependency.version)));
      visit(dependency);
    }
  };
  if (!Array.isArray(report) || report.length !== 1) {
    throw new Error("TOOLCHAIN_CONSUMER_DEPENDENCY_REPORT");
  }
  visit(report[0]);
  return found;
}

function writeConsumer(
  session: Session,
  profile: ConsumerProfile,
  installation: Installation,
  versions: ReadonlyMap<string, string>,
): string {
  const directory = path.join(session.temporary, "consumers", profile.id);
  fs.mkdirSync(directory, { recursive: true });
  // Sources keep their repository-relative paths, so their relative imports still resolve.
  for (const file of [profile.entry, ...profile.files]) {
    const target = path.join(directory, file);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.copyFileSync(path.join(session.root, file), target, fs.constants.COPYFILE_EXCL);
  }
  const write = (name: string, value: unknown) => {
    fs.writeFileSync(path.join(directory, name), `${JSON.stringify(value, null, 2)}\n`, {
      flag: "wx",
    });
  };
  write("package.json", {
    name: `isolated-${profile.id}`,
    private: true,
    type: "module",
    packageManager: installation.packageManager,
    dependencies: Object.fromEntries([
      ...profile.packages.map((name) => [name, installation.archives[name]] as const),
      ...profile.install.map((name) => [name, versions.get(name)] as const),
    ]),
    ...(profile.portable
      ? {}
      : { devDependencies: { "@types/node": versions.get("@types/node") } }),
  });
  // JSON is valid YAML. An override applies only to a range that accepts the packed version,
  // so a wrong range between packages still fails. Without hoisting, and with the store outside
  // the consumer, a package resolves nothing but its declared dependencies.
  write("pnpm-workspace.yaml", {
    overrides: installation.overrides,
    hoist: false,
    virtualStoreDir: path.join(session.temporary, "stores", profile.id),
    ...installation.releaseAge,
  });
  write("tsconfig.json", {
    compilerOptions: {
      target: "ES2024",
      lib: profile.portable ? ["ES2024"] : ["ES2024", "DOM"],
      module: "NodeNext",
      moduleResolution: "NodeNext",
      strict: true,
      exactOptionalPropertyTypes: true,
      noUncheckedIndexedAccess: true,
      skipLibCheck: false,
      noEmit: true,
      types: profile.portable ? [] : ["node"],
      allowImportingTsExtensions: true,
      verbatimModuleSyntax: true,
    },
    files: [profile.entry],
  });
  return directory;
}

async function qualify(session: Session, profile: ConsumerProfile, directory: string) {
  const label = (name: string) => `${profile.id}:${name}`;
  await step(
    session,
    label("install"),
    session.pnpm,
    ["install", "--ignore-scripts", "--strict-peer-dependencies", "--config.engine-strict=true"],
    directory,
  );
  const listed = await step(
    session,
    label("closure"),
    session.pnpm,
    ["list", "--prod", "--depth", "Infinity", "--json"],
    directory,
  );
  const found = dependencyVersions(JSON.parse(listed));
  const actual = [...found.keys()].toSorted();
  const expected = [...profile.packages, ...profile.install].toSorted();
  const duplicated = [...found].filter(([, versions]) => versions.size > 1);
  if (duplicated.length > 0) {
    throw new ConsumerFinding(
      `TOOLCHAIN_CONSUMER_CLOSURE:${profile.id}`,
      duplicated.map(([name, versions]) => `${name}: ${[...versions].join(", ")}\n`).join(""),
    );
  }
  if (JSON.stringify(actual) !== JSON.stringify(expected)) {
    throw new ConsumerFinding(
      `TOOLCHAIN_CONSUMER_CLOSURE:${profile.id}`,
      `expected: ${expected.join(", ")}\nactual: ${actual.join(", ")}\n`,
    );
  }
  await step(
    session,
    label("typecheck"),
    resolveCompilerExecutable(),
    ["--project", "tsconfig.json", "--pretty", "false"],
    directory,
  );
  await step(
    session,
    label("run"),
    { command: process.execPath, prefix: [] },
    [path.join(directory, profile.entry)],
    directory,
  );
}

/** Pack each package once and prove every profile in its own disposable install. */
export async function checkConsumers(input: {
  readonly config: ToolchainConfiguration;
  readonly signal: AbortSignal;
  readonly deadline: number;
  readonly execute: ConsumerExecute;
}): Promise<ConsumerCheckDetails> {
  const { root, consumers } = input.config;
  if (consumers === undefined) {
    throw new Error("TOOLCHAIN_CONSUMERS_UNCONFIGURED");
  }
  const packages = discoverPackages(root, consumers.packageRoots);
  assertCoverage(packages, consumers.profiles);
  const versions = new Map<string, string>();
  for (const profile of consumers.profiles) {
    for (const file of [profile.entry, ...profile.files]) {
      const real = path.relative(fs.realpathSync(root), fs.realpathSync(path.join(root, file)));
      const escapes = real.startsWith("..") || path.isAbsolute(real);
      if (escapes || !fs.statSync(path.join(root, file)).isFile()) {
        throw new Error(`TOOLCHAIN_CONSUMER_FILE:${file}`);
      }
    }
    for (const name of [...profile.install, ...(profile.portable ? [] : ["@types/node"])]) {
      versions.set(name, installedVersion(root, name));
    }
  }
  const pnpm = pnpmExecutable();
  const { packageManager } = readObject(path.join(root, "package.json"));
  const temporary = fs.mkdtempSync(path.join(outsideTemporaryRoot(root), "stack-consumers-"));
  // A child that may still be running keeps its files.
  const custody = { retain: false };
  const session: Session = {
    root,
    temporary,
    pnpm,
    async run(executable, args, cwd) {
      input.signal.throwIfAborted();
      const remaining = Math.floor(input.deadline - performance.now());
      if (remaining <= 0) {
        throw new Error("TOOLCHAIN_DEADLINE");
      }
      try {
        // An inherited NODE_PATH would let a consumer load the repository's own modules.
        return await input.execute(executable, args, cwd, remaining, isolatedEnvironment());
      } catch (error) {
        custody.retain = !isProcessRuntimeError(error) || error.incompleteCustody;
        throw error;
      }
    },
  };
  try {
    const age = await releaseAge(session);
    const archives = await pack(session, packages);
    const installation: Installation = {
      packageManager,
      releaseAge: age,
      archives,
      overrides: Object.fromEntries(
        packages.map(({ name, version }) => [`${name}@${version}`, archives[name] ?? ""] as const),
      ),
    };
    for (const profile of consumers.profiles) {
      await qualify(session, profile, writeConsumer(session, profile, installation, versions));
    }
    return {
      schemaVersion: 1,
      packages: packages.map(({ name }) => name),
      profiles: consumers.profiles.map(({ id }) => id),
    };
  } finally {
    if (custody.retain) {
      process.stderr.write(`Retained consumer files: ${temporary}\n`);
    } else {
      // Windows releases handles of an exited child with a delay.
      fs.rmSync(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
    }
  }
}
