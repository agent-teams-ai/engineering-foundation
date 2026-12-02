import { spawnSync, type SpawnSyncOptionsWithStringEncoding } from "node:child_process";
import { copyFileSync, lstatSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  resolveToolExecutable,
  toolchainPins,
} from "../packages/stack-toolchain/dist/features/toolchain-execution/adapters/executables.js";

function assertNoEditorConfig(start: string): void {
  let directory = resolve(start);
  for (let depth = 0; depth < 64; depth += 1) {
    const config = join(directory, ".editorconfig");
    if (lstatSync(config, { throwIfNoEntry: false }) !== undefined) {
      throw new Error(`Formatter diagnostic cannot preserve editorconfig context: ${config}`);
    }
    const parent = dirname(directory);
    if (parent === directory) {
      return;
    }
    directory = parent;
  }
  throw new Error("Formatter diagnostic ancestor limit exceeded.");
}

const repositoryRoot = fileURLToPath(new URL("../", import.meta.url));
const file = "tests/process-runtime-delegation-under-bun.mts";
const originalPath = join(repositoryRoot, file);
const temporaryRoot = process.env["RUNNER_TEMP"];
if (!temporaryRoot || toolchainPins.oxfmt !== "0.74.0") {
  throw new Error("Pinned formatter diagnostic prerequisites are unavailable.");
}
assertNoEditorConfig(dirname(originalPath));

const require = createRequire(join(repositoryRoot, "package.json"));
const installedRoot = dirname(require.resolve("stack-toolchain/package.json"));
const executable = resolveToolExecutable("oxfmt", installedRoot);
const preset = join(installedRoot, "presets", "format.json");
const originalBytes = readFileSync(originalPath);
const options: SpawnSyncOptionsWithStringEncoding = {
  cwd: repositoryRoot,
  encoding: "utf8",
  maxBuffer: 1024 * 1024,
};
const control = mkdtempSync(join(temporaryRoot, "foundation-format-b-"));
try {
  assertNoEditorConfig(control);
  const copy = join(control, basename(file));
  const ignore = join(control, "empty.ignore");
  copyFileSync(originalPath, copy);
  writeFileSync(ignore, "");

  const formatted = spawnSync(
    executable.command,
    [
      ...executable.prefix,
      "--config",
      preset,
      "--disable-nested-config",
      "--ignore-path",
      ignore,
      "--",
      copy,
    ],
    options,
  );
  process.stdout.write(formatted.stdout ?? "");
  process.stderr.write(formatted.stderr ?? "");
  if (formatted.error) {
    throw formatted.error;
  }
  if (formatted.status !== 0) {
    throw new Error(`Formatter diagnostic exited with ${formatted.status}.`);
  }

  const difference = spawnSync(
    "git",
    [
      "--no-pager",
      "diff",
      "--no-index",
      "--no-ext-diff",
      "--no-textconv",
      "--no-color",
      "--",
      file,
      copy,
    ],
    options,
  );
  process.stderr.write(difference.stderr ?? "");
  if (difference.error) {
    throw difference.error;
  }
  if (difference.status !== 0 && difference.status !== 1) {
    throw new Error(`Formatter diff exited with ${difference.status}.`);
  }
  writeFileSync(join(control, "format.diff"), difference.stdout);
  process.stdout.write(`Exact oxfmt ${toolchainPins.oxfmt} diff for ${file}:\n`);
  process.stdout.write(difference.stdout);
} finally {
  try {
    if (!originalBytes.equals(readFileSync(originalPath))) {
      throw new Error("Formatter diagnostic changed the tracked Bun custody fixture.");
    }
  } finally {
    rmSync(control, { recursive: true, force: true });
  }
}
