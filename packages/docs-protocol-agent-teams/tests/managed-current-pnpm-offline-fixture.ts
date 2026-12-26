import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { lstat, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join } from "node:path";
import type { TestContext } from "node:test";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";

export const packageName = "managed-offline-policy-fixture";
export const packageBody = "module.exports = 42;\n";
const markerScript = "node -e \"require('node:fs').writeFileSync('LIFECYCLE_RAN', 'unexpected')\"";
const packageManifest = {
  name: packageName,
  version: "1.0.0",
  scripts: { install: markerScript },
};

// A fixed two-file synthetic package, never a published package or receipt.
function packageArchive(): Buffer {
  const blocks: Buffer[] = [];
  for (const [name, text] of [
    ["package/package.json", JSON.stringify(packageManifest)],
    ["package/index.js", packageBody],
  ]) {
    assert.ok(name !== undefined && text !== undefined);
    const body = Buffer.from(text);
    const header = Buffer.alloc(512);
    header.write(name);
    header.write("0000644\0", 100, "ascii");
    header.write(body.length.toString(8).padStart(11, "0") + "\0", 124, "ascii");
    header.write("0", 156, "ascii");
    header.write("ustar\0", 257, "ascii");
    header.write("00", 263, "ascii");
    header.fill(32, 148, 156);
    const checksum = header.reduce((sum, byte) => sum + byte, 0);
    header.write(checksum.toString(8).padStart(6, "0") + "\0 ", 148, "ascii");
    blocks.push(header, body, Buffer.alloc((512 - (body.length % 512)) % 512));
  }
  return gzipSync(Buffer.concat([...blocks, Buffer.alloc(1024)]));
}

async function pnpmEntry(): Promise<string> {
  const supplied = process.env.CURRENT_MANAGED_TEST_PNPM_ROOT;
  assert.ok(supplied && isAbsolute(supplied), "CURRENT_MANAGED_TEST_PNPM_ROOT is required");
  const root = await realpath(supplied);
  const manifest: { name?: unknown; version?: unknown; bin?: { pnpm?: unknown } } = JSON.parse(
    await readFile(join(root, "package.json"), "utf8"),
  );
  assert.equal(manifest.name, "pnpm");
  assert.equal(manifest.version, "12.31.0");
  assert.equal(manifest.bin?.pnpm, "pnpm");
  const entry = join(root, "bin/pnpm.mjs");
  assert.ok((await lstat(entry)).isFile(), "current pnpm entry must be a regular file");
  return entry;
}

export interface PnpmResult {
  status: number;
  stdout: string;
  stderr: string;
}

function isolatedEnvironment(root: string): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {
    PATH: dirname(process.execPath),
    HOME: join(root, "home"),
    USERPROFILE: join(root, "home"),
    TMPDIR: root,
    TMP: root,
    TEMP: root,
    CI: "true",
  };
  if (process.env.SystemRoot !== undefined) {
    env.SystemRoot = process.env.SystemRoot;
  }
  return env;
}

function runPnpm(
  entry: string,
  args: readonly string[],
  project: string,
  root: string,
  environment = isolatedEnvironment(root),
) {
  return new Promise<PnpmResult>((resolve, reject) => {
    execFile(
      process.execPath,
      [entry, ...args],
      { cwd: project, env: environment, encoding: "utf8", timeout: 30_000, maxBuffer: 1024 * 1024 },
      (error, stdout, stderr) => {
        const status = error === null ? 0 : error.code;
        if (error?.killed || typeof status !== "number") {
          reject(error);
          return;
        }
        resolve({ status, stdout, stderr });
      },
    );
  });
}

const PNPM_INTEGRITY =
  "sha512-kM3+6MZe+YIIFSUmk7DKFNFrsVKD+1cp2Cs33DPEb2mg3CU5wMyop/c3paHiCjUdYwYRzggJUE+CTap+NvS50A==";
const PNPM_NATIVE = "@pnpm/exe.linux-x64";
const PNPM_NATIVE_INTEGRITY =
  "sha512-FbXjzFxWxRxmNgeD6M6/YIHQuA+z3/hyvlPqCvrfe8aN0vekv+QUp7FrutIwqd2iqhOSuZWQHCTulRdCV/Qz6g==";

/** Published identities pnpm 12 records about itself; no archive is ever served for them. */
function managerMetadata(route: string, origin: string): string | undefined {
  const name = [PNPM_NATIVE, "pnpm"].find((candidate) => route === `/${candidate}`);
  if (name === undefined) {
    return undefined;
  }
  const native = name === PNPM_NATIVE;
  const version = "12.31.0";
  return JSON.stringify({
    name,
    "dist-tags": { latest: version },
    modified: "2020-01-02T00:00:00.000Z",
    time: { [version]: "2020-01-01T00:00:00.000Z" },
    versions: {
      [version]: {
        name,
        version,
        ...(native
          ? { os: ["linux"], cpu: ["x64"], libc: ["glibc"] }
          : { bin: { pnpm: "pnpm" }, optionalDependencies: { [PNPM_NATIVE]: version } }),
        dist: {
          integrity: native ? PNPM_NATIVE_INTEGRITY : PNPM_INTEGRITY,
          tarball: `${origin}/${name}/-/${name.split("/").at(-1)}-${version}.tgz`,
        },
      },
    },
  });
}

async function registry(context: TestContext) {
  const archive = packageArchive();
  const integrity = `sha512-${createHash("sha512").update(archive).digest("base64")}`;
  const requests: string[] = [];
  let offline = false;
  let origin = "";
  const tarballPath = `/${packageName}/-/${packageName}-1.0.0.tgz`;
  const server = createServer((request, response) => {
    requests.push(`${request.method} ${request.url}`);
    if (offline) {
      response.writeHead(503).end("offline phase must make no HTTP requests");
    } else if (request.method === "GET" && request.url === tarballPath) {
      response.writeHead(200, { "content-type": "application/octet-stream" }).end(archive);
    } else if (request.method === "GET" && request.url === `/${packageName}`) {
      response.writeHead(200, { "content-type": "application/json" }).end(
        JSON.stringify({
          name: packageName,
          "dist-tags": { latest: "1.0.0" },
          modified: "2020-01-02T00:00:00.000Z",
          time: { "1.0.0": "2020-01-01T00:00:00.000Z" },
          versions: {
            "1.0.0": {
              ...packageManifest,
              dist: { integrity, tarball: `${origin}${tarballPath}` },
            },
          },
        }),
      );
    } else {
      const manager = managerMetadata(decodeURIComponent(request.url ?? ""), origin);
      if (request.method === "GET" && manager !== undefined) {
        response.writeHead(200, { "content-type": "application/json" }).end(manager);
        return;
      }
      response.writeHead(404).end("unknown fixture registry route");
    }
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  context.after(async () => {
    const closed = once(server, "close");
    server.close();
    server.closeAllConnections();
    await closed;
  });
  const address = server.address();
  assert.ok(address !== null && typeof address === "object");
  origin = `http://127.0.0.1:${address.port}`;
  return {
    origin,
    requests,
    tarballPath,
    disableRequests: () => {
      offline = true;
    },
  };
}

export async function offlineFixture(context: TestContext) {
  const entry = await pnpmEntry();
  const root = await mkdtemp(join(tmpdir(), "managed-current-pnpm-offline-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const project = join(root, "project");
  const cache = join(root, "metadata-cache");
  const store = join(root, "store");
  await Promise.all([
    mkdir(project),
    mkdir(join(root, "home")),
    writeFile(join(root, "empty.npmrc"), ""),
  ]);
  // Identify the provisioned tool before creating any consumer hook or configuration.
  const version = await runPnpm(entry, ["--version"], project, root);
  succeeded(version);
  assert.equal(version.stdout.trim(), "12.31.0");
  const server = await registry(context);
  const inputs = {
    "package.json":
      JSON.stringify({
        name: "managed-offline-policy-consumer",
        private: true,
        packageManager: "pnpm@12.31.0",
        dependencies: { [packageName]: "1.0.0" },
        scripts: { preinstall: markerScript },
      }) + "\n",
    "pnpm-workspace.yaml":
      "packages: []\nautoInstallPeers: false\nminimumReleaseAge: 1440\ntrustPolicy: no-downgrade\n",
    ".pnpmfile.cjs":
      "require('node:fs').writeFileSync('HOOK_RAN', 'unexpected');\nmodule.exports = {};\n",
  };
  await Promise.all(
    Object.entries(inputs).map(([name, bytes]) => writeFile(join(project, name), bytes)),
  );
  const common = [
    `--registry=${server.origin}/`,
    `--store-dir=${store}`,
    `--config.cache-dir=${cache}`,
    `--config.userconfig=${join(root, "empty.npmrc")}`,
    `--config.globalconfig=${join(root, "empty.npmrc")}`,
    "--config.manage-package-manager-versions=false",
    "--config.update-notifier=false",
    "--config.fetch-retries=0",
    "--ignore-scripts",
    "--config.ignore-pnpmfile=true",
    "--engine-strict",
    "--strict-peer-dependencies",
  ];
  return {
    project,
    cache,
    inputs,
    server,
    pnpm: (args: readonly string[]) => runPnpm(entry, [...common, ...args], project, root),
  };
}

export function succeeded(result: PnpmResult): void {
  assert.equal(result.status, 0, result.stdout + result.stderr);
}

function hookSource(marker: string): string {
  return `require("node:fs").appendFileSync(${JSON.stringify(marker)}, "ran\\n"); module.exports = {};\n`;
}

/** Test-only dispatch preserves real pnpm execution; it never supplies a version observation. */
export async function runtimeProbeFixture(context: TestContext) {
  const entry = await pnpmEntry();
  const root = await mkdtemp(join(tmpdir(), "managed-current-pnpm-probe-"));
  context.after(() => rm(root, { recursive: true, force: true }));
  const project = join(root, "project");
  await Promise.all([mkdir(project), mkdir(join(root, "home"))]);
  const markers = [join(root, "LOCAL_HOOK_RAN"), join(root, "GLOBAL_HOOK_RAN")];
  const dispatcher = join(root, "TEST-corepack-dispatch.mjs");
  const globalHook = join(root, "global-pnpmfile.cjs");
  const inputs = new Map([
    [join(project, "package.json"), '{"private":true,"packageManager":"pnpm@12.31.0"}\n'],
    [join(project, "pnpm-workspace.yaml"), "packages: []\nignorePnpmfile: false\n"],
    [join(project, ".pnpmfile.cjs"), hookSource(markers[0]!)],
    [globalHook, hookSource(markers[1]!)],
    [
      dispatcher,
      `import assert from "node:assert/strict";\nassert.equal(process.argv[2], "pnpm");\nprocess.argv.splice(1, 2, ${JSON.stringify(entry)});\nawait import(${JSON.stringify(pathToFileURL(entry).href)});\n`,
    ],
  ]);
  await Promise.all([...inputs].map(([path, bytes]) => writeFile(path, bytes)));
  const environment: NodeJS.ProcessEnv = {
    ...isolatedEnvironment(root),
    AGENT_TEAMS_DOCS_UPGRADE_NODE26_EXECUTABLE: process.execPath,
    AGENT_TEAMS_DOCS_UPGRADE_COREPACK_ENTRYPOINT: dispatcher,
    pnpm_config_ignore_pnpmfile: "false",
    PNPM_CONFIG_IGNORE_PNPMFILE: "false",
    PnPm_CoNfIg_Ignore_Pnpmfile: "false",
    pnpm_config_global_pnpmfile: globalHook,
    pnpm_config_manage_package_manager_versions: "false",
    pnpm_config_update_notifier: "false",
  };
  return {
    project,
    markers,
    inputs,
    environment,
    unguardedVersion: () => runPnpm(entry, ["--version"], project, root, environment),
    /** pnpm 12 loads hooks for project commands; this proves the poisoned settings are effective. */
    unguardedList: () => runPnpm(entry, ["list"], project, root, environment),
    guardedList: () =>
      runPnpm(entry, ["list"], project, root, {
        ...environment,
        pnpm_config_ignore_pnpmfile: "true",
        PNPM_CONFIG_IGNORE_PNPMFILE: "true",
      }),
  };
}
