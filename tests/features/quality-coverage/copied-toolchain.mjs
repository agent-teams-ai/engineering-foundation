import { constants } from "node:fs";
import { cp, lstat, mkdir, open, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { dirname, isAbsolute, join, relative, sep } from "node:path";

const repositoryRoot = dirname(dirname(dirname(dirname(fileURLToPath(import.meta.url)))));
function contained(root, filename) {
  const suffix = relative(root, filename);
  return suffix !== ".." && !suffix.startsWith(`..${sep}`) && !isAbsolute(suffix);
}

function sameManifestFile(left, right) {
  return (
    left.isFile() &&
    right.isFile() &&
    ["dev", "ino", "mode", "size", "mtimeNs", "ctimeNs"].every((key) => left[key] === right[key])
  );
}

// Read and validate the same file handle; hardlinks are valid installed files.
export async function readInstalledManifest(manifest) {
  const flags =
    constants.O_RDONLY |
    (process.platform === "win32" ? 0 : constants.O_NOFOLLOW | constants.O_NONBLOCK);
  const handle = await open(manifest, flags);
  try {
    const opened = await handle.stat({ bigint: true });
    if (!sameManifestFile(opened, await lstat(manifest, { bigint: true }))) {
      throw new Error("Fixture installed manifest must be a stable regular file");
    }
    const data = JSON.parse(await handle.readFile("utf8"));
    if (
      !sameManifestFile(opened, await handle.stat({ bigint: true })) ||
      !sameManifestFile(opened, await lstat(manifest, { bigint: true }))
    ) {
      throw new Error("Fixture installed manifest changed during reading");
    }
    return data;
  } finally {
    await handle.close();
  }
}

// Package manifests are filesystem metadata, not necessarily public exports.
// Follow only the issuer's Node lookup paths inside this installed repository.
async function installedManifest(name, resolveFrom) {
  for (const modules of resolveFrom.resolve.paths(name) ?? []) {
    if (!contained(repositoryRoot, modules)) {
      continue;
    }
    let manifest;
    let data;
    try {
      manifest = join(await realpath(join(modules, name)), "package.json");
      if (!contained(join(repositoryRoot, "node_modules"), manifest)) {
        throw new Error(`Fixture dependency escapes installed graph: ${name}`);
      }
      data = await readInstalledManifest(manifest);
    } catch (error) {
      if (error.code === "ENOENT" || error.code === "ENOTDIR") {
        continue;
      }
      throw error;
    }
    if (data.name !== name) {
      throw new Error(`Fixture dependency identity differs: ${name}`);
    }
    return { manifest, data };
  }
  throw Object.assign(new Error(`Fixture installed dependency is missing: ${name}`), {
    code: "MODULE_NOT_FOUND",
  });
}

/** Disposable real tool inputs; no links to the source installation survive copying. */
export async function copyPinnedToolchain(consumerRoot) {
  const resolveFromTest = createRequire(import.meta.url);
  const copied = new Set();
  async function copy(name, resolveFrom) {
    if (copied.has(name)) {
      return;
    }
    const { manifest, data } = await installedManifest(name, resolveFrom);
    copied.add(name);
    const destination = join(consumerRoot, "node_modules", name);
    await mkdir(dirname(destination), { recursive: true });
    await cp(dirname(manifest), destination, { recursive: true, dereference: true });
    const local = createRequire(manifest);
    for (const dependency of Object.keys(data.dependencies ?? {})) {
      await copy(dependency, local);
    }
    for (const dependency of Object.keys(data.optionalDependencies ?? {})) {
      try {
        await installedManifest(dependency, local);
      } catch (error) {
        if (error.code === "MODULE_NOT_FOUND") {
          continue;
        }
        throw error;
      }
      await copy(dependency, local);
    }
  }
  const { installed } = await installedToolchain();
  await copy("stack-toolchain", resolveFromTest);
  return { "stack-toolchain": installed.version };
}

async function installedToolchain() {
  const resolveFromTest = createRequire(import.meta.url);
  const { manifest: manifestPath, data: installed } = await installedManifest(
    "stack-toolchain",
    resolveFromTest,
  );
  if (installed.name !== "stack-toolchain" || !/^\d+\.\d+\.\d+$/u.test(installed.version)) {
    throw new Error("Fixture requires an installed released Stack Toolchain identity");
  }
  const sourceRoot = await realpath(join(repositoryRoot, "packages/stack-toolchain"));
  if (dirname(manifestPath) === sourceRoot) {
    throw new Error("Fixture refuses producer workspace Stack Toolchain source");
  }
  return { manifestPath, installed };
}

/** Static protected-config fixtures need presets, not compiler executables. */
export async function copyInstalledToolchainPresets(consumerRoot) {
  const { manifestPath } = await installedToolchain();
  const source = dirname(manifestPath);
  const destination = join(consumerRoot, "node_modules/stack-toolchain");
  await mkdir(destination, { recursive: true });
  for (const entry of ["package.json", "toolchain-manifest.json", "presets"]) {
    await cp(join(source, entry), join(destination, entry), { recursive: true, dereference: true });
  }
}
