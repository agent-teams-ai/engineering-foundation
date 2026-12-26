import fs from "node:fs";
import path from "node:path";
import { parse, type ParseError } from "jsonc-parser";
import { createProcessExecutor } from "node-or-bun";
import { createNodeProcessAdapter } from "node-or-bun/node";
import { resolveCompilerExecutable } from "./executables.js";

export interface LintScope {
  readonly config: string;
  readonly paths: readonly string[];
}
export interface ConsumerProfile {
  readonly id: string;
  readonly packages: readonly string[];
  readonly install: readonly string[];
  readonly entry: string;
  readonly files: readonly string[];
  readonly portable: boolean;
}
export interface ConsumersConfiguration {
  readonly packageRoots: readonly string[];
  readonly profiles: readonly ConsumerProfile[];
}
export interface ToolchainConfiguration {
  readonly root: string;
  readonly profile: "typescript-node" | "typescript-bun";
  readonly projects: readonly string[];
  readonly lint: LintScope & { readonly syntax?: LintScope };
  readonly format: { readonly paths: readonly string[] };
  readonly consumers?: ConsumersConfiguration;
}
function object(
  value: unknown,
  fields: readonly string[],
  optional: readonly string[] = [],
): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("TOOLCHAIN_CONFIG_OBJECT");
  }
  const record = value as Record<string, unknown>;
  if (
    Object.keys(record).some((key) => !fields.includes(key) && !optional.includes(key)) ||
    fields.some((key) => !(key in record))
  ) {
    throw new Error("TOOLCHAIN_CONFIG_FIELDS");
  }
  return record;
}
function relative(value: unknown): string {
  if (
    typeof value !== "string" ||
    !value ||
    value.startsWith("-") ||
    path.isAbsolute(value) ||
    value.includes("\\") ||
    value.split("/").includes("..")
  ) {
    throw new Error("TOOLCHAIN_CONFIG_PATH");
  }
  return value;
}
function paths(value: unknown): readonly string[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("TOOLCHAIN_CONFIG_EMPTY");
  }
  const result = value.map(relative);
  if (new Set(result.map((item) => path.normalize(item))).size !== result.length) {
    throw new Error("TOOLCHAIN_CONFIG_DUPLICATE");
  }
  return result;
}
function names(value: unknown): readonly string[] {
  if (
    !Array.isArray(value) ||
    value.some(
      (item) => typeof item !== "string" || !/^(?:@[^/@\s]+\/)?[^/@.\s][^/@\s]*$/u.test(item),
    ) ||
    new Set(value).size !== value.length
  ) {
    throw new Error("TOOLCHAIN_CONSUMER_NAMES");
  }
  return value as string[];
}
function consumerProfile(value: unknown): ConsumerProfile {
  const profile = object(value, ["id", "packages", "entry"], ["install", "files", "portable"]);
  const id = profile["id"];
  const packages = names(profile["packages"]);
  const install = names(profile["install"] ?? []);
  const portable = profile["portable"] ?? false;
  if (
    typeof id !== "string" ||
    !/^[a-z0-9][a-z0-9-]*$/u.test(id) ||
    typeof portable !== "boolean" ||
    packages.length === 0 ||
    install.some((name) => packages.includes(name))
  ) {
    throw new Error("TOOLCHAIN_CONSUMER_PROFILE");
  }
  return {
    id,
    packages,
    install,
    entry: relative(profile["entry"]),
    files: profile["files"] === undefined ? [] : paths(profile["files"]),
    portable,
  };
}
function consumerConfiguration(value: unknown): ConsumersConfiguration {
  const consumers = object(value, ["packageRoots", "profiles"]);
  const profiles = consumers["profiles"];
  if (!Array.isArray(profiles) || profiles.length === 0) {
    throw new Error("TOOLCHAIN_CONFIG_EMPTY");
  }
  const result = profiles.map(consumerProfile);
  if (new Set(result.map(({ id }) => id)).size !== result.length) {
    throw new Error("TOOLCHAIN_CONFIG_DUPLICATE");
  }
  return { packageRoots: paths(consumers["packageRoots"]), profiles: result };
}
function readLintConfiguration(filename: string): string {
  // O_NONBLOCK makes rejecting an inherited FIFO independent of a writer opening it.
  const flags =
    fs.constants.O_RDONLY | (process.platform === "win32" ? 0 : fs.constants.O_NONBLOCK);
  const fd = fs.openSync(filename, flags);
  try {
    const stat = fs.fstatSync(fd);
    if (!stat.isFile()) {
      throw new Error("TOOLCHAIN_LINT_CONFIG_FILE");
    }
    // Keep the existing decoded-length limit, but bound allocation before reading UTF-8.
    const maxLength = 1_000_000;
    if (stat.size > maxLength * 4) {
      throw new Error("TOOLCHAIN_LINT_CONFIG_LIMIT");
    }
    const source = fs.readFileSync(fd, "utf8");
    if (source.length > maxLength) {
      throw new Error("TOOLCHAIN_LINT_CONFIG_LIMIT");
    }
    return source;
  } finally {
    fs.closeSync(fd);
  }
}
export function validateLintConfiguration(
  filename: string,
  syntaxOnly: boolean,
  seen = new Set<string>(),
  active = new Set<string>(),
): void {
  // Resolve the parent with native filesystem semantics, preserving symlink/.. order.
  // A symlinked file inherits beside its requested name, not its physical target.
  const resolved = path.join(
    fs.realpathSync.native(path.dirname(filename)),
    path.basename(filename),
  );
  const canonical = fs.realpathSync.native(resolved);
  if (
    active.has(resolved) ||
    seen.size >= 32 ||
    [resolved, canonical].some((item) => !/\.jsonc?$/u.test(item))
  ) {
    throw new Error("TOOLCHAIN_LINT_CONFIG_EXECUTABLE_OR_CYCLE");
  }
  if (seen.has(resolved)) {
    return;
  }
  seen.add(resolved);
  active.add(resolved);
  const source = readLintConfiguration(canonical);
  const errors: ParseError[] = [];
  const value: unknown = parse(source, errors, { allowTrailingComma: true });
  if (errors.length) {
    throw new Error("TOOLCHAIN_LINT_CONFIG_JSON");
  }
  const inspect = (item: unknown): void => {
    if (Array.isArray(item)) {
      for (const child of item) {
        inspect(child);
      }
      return;
    }
    if (item === null || typeof item !== "object") {
      return;
    }
    for (const [key, child] of Object.entries(item)) {
      if (key === "typeCheck" && child === true) {
        throw new Error("TOOLCHAIN_LINT_SEMANTIC_CHECK_UNSUPPORTED");
      }
      if (syntaxOnly && key === "typeAware" && child === true) {
        throw new Error("TOOLCHAIN_SYNTAX_LINT_TYPE_AWARE");
      }
      if (key === "jsPlugins") {
        throw new Error("TOOLCHAIN_LINT_CONFIG_EXECUTABLE");
      }
      if (key === "extends") {
        if (
          !Array.isArray(child) ||
          child.some((entry) => typeof entry !== "string" || !entry.startsWith("."))
        ) {
          throw new Error("TOOLCHAIN_LINT_CONFIG_EXTENDS");
        }
        for (const entry of child as string[]) {
          validateLintConfiguration(
            `${path.dirname(resolved)}${path.sep}${entry}`,
            syntaxOnly,
            seen,
            active,
          );
        }
      } else {
        inspect(child);
      }
    }
  };
  inspect(value);
  active.delete(resolved);
}
function lintScope(root: string, value: unknown, syntaxOnly: boolean): LintScope {
  const scope = object(value, ["config", "paths"]);
  const config = path.resolve(root, relative(scope["config"]));
  if (!fs.statSync(config).isFile()) {
    throw new Error("TOOLCHAIN_LINT_CONFIG_MISSING");
  }
  validateLintConfiguration(config, syntaxOnly);
  return { config, paths: paths(scope["paths"]) };
}
export async function loadConfiguration(input: {
  readonly cwd: string;
  readonly configPath?: string;
  readonly signal?: AbortSignal;
}): Promise<ToolchainConfiguration> {
  const root = path.resolve(input.cwd);
  const filename = path.resolve(root, relative(input.configPath ?? "toolchain.config.json"));
  const config = object(
    JSON.parse(fs.readFileSync(filename, "utf8")) as unknown,
    ["schemaVersion", "profile", "typecheck", "lint", "format"],
    ["consumers"],
  );
  if (
    config["schemaVersion"] !== 1 ||
    !["typescript-node", "typescript-bun"].includes(String(config["profile"]))
  ) {
    throw new Error("TOOLCHAIN_CONFIG_PROFILE");
  }
  const typecheck = object(config["typecheck"], ["projects"]);
  const lint = object(config["lint"], ["config", "paths"], ["syntax"]);
  const format = object(config["format"], ["paths"]);
  const projects = paths(typecheck["projects"]).map((item) => path.resolve(root, item));
  for (const project of projects) {
    const executable = resolveCompilerExecutable();
    const result = await createProcessExecutor(createNodeProcessAdapter()).run({
      command: executable.command,
      args: [...executable.prefix, "--showConfig", "--project", project],
      cwd: root,
      timeoutMs: 30_000,
      ...(input.signal === undefined ? {} : { signal: input.signal }),
      strictUtf8: true,
    });
    if (
      result.exitCode !== 0 ||
      !result.facts.outputBounded ||
      result.facts.incompleteCustody ||
      result.facts.lateFailureCodes.length
    ) {
      throw new Error("TOOLCHAIN_CONFIG_PARSE_FAILED");
    }
    const parsed = JSON.parse(result.stdout) as Record<string, unknown>;
    const options = parsed["compilerOptions"] as Record<string, unknown> | undefined;
    if (options?.["noCheck"] === true) {
      throw new Error("TOOLCHAIN_NOCHECK_UNSUPPORTED");
    }
    if ("references" in parsed) {
      throw new Error("TOOLCHAIN_PROJECT_REFERENCES_UNSUPPORTED");
    }
    if (!Array.isArray(parsed["files"]) || parsed["files"].length === 0) {
      throw new Error("TOOLCHAIN_CONFIG_EMPTY_INPUTS");
    }
  }
  const typed = lintScope(root, { config: lint["config"], paths: lint["paths"] }, false);
  const syntax = Object.hasOwn(lint, "syntax") ? lintScope(root, lint["syntax"], true) : undefined;
  return {
    root,
    profile: config["profile"] as ToolchainConfiguration["profile"],
    projects,
    lint: { ...typed, ...(syntax === undefined ? {} : { syntax }) },
    format: { paths: paths(format["paths"]) },
    ...(Object.hasOwn(config, "consumers")
      ? { consumers: consumerConfiguration(config["consumers"]) }
      : {}),
  };
}
