import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash, createPublicKey, verify as verifySignature } from "node:crypto";
import { appendFile, mkdir, mkdtemp, readFile, realpath, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { assertExplicitSourceGitAuthority } from "./profile-root.mts";

// Preparation only: authenticate two retained pnpm archives as data.
// Never invoke either retained package manager or change production state.
import {
  array,
  assertProvenanceClaims,
  assertStatementSubject,
  assertVerifiedOid,
  base64,
  digest,
  historicalSources,
  leafDigest,
  record,
  textValue,
  type HistoricalSource,
} from "./historical-pnpm-artifact-claims.ts";

const base = "714c772eb945f8718cbb611924cd19546f467a78";
const sourceRef = "refs/heads/prep/pnpm-historical-artifacts-20261202";
const workflow = ".github/workflows/pnpm-historical-artifact-verification.yml";
const repository = "agent-teams-ai/engineering-foundation";
const registry = "https://registry.npmjs.org";
const publishType = "https://github.com/npm/attestation/tree/main/specs/publish/v0.1";
const provenanceType = "https://slsa.dev/provenance/v1";
const expectedPaths = [
  workflow,
  "toolchain.config.json",
  "tools/historical-pnpm-artifact-claims.ts",
  "tools/verify-historical-pnpm-artifacts.test.ts",
  "tools/verify-historical-pnpm-artifacts.ts",
  "tsconfig.pnpm-artifact-verification.json",
].toSorted();

async function context() {
  assert.equal(process.env.GITHUB_ACTIONS, "true");
  assert.equal(process.env.GITHUB_REPOSITORY, repository);
  assert.equal(process.env.GITHUB_EVENT_NAME, "push");
  assert.equal(process.env.GITHUB_REF, sourceRef);
  assert.equal(process.env.GITHUB_RUN_ATTEMPT, "1");
  assert.equal(process.env.GITHUB_WORKFLOW_REF, repository + "/" + workflow + "@" + sourceRef);
  assert.equal(process.env.GITHUB_WORKFLOW_SHA, process.env.GITHUB_SHA);
  assert.equal(process.versions.node, "26.12.1");
  assert.equal(process.platform, "linux");
  assert.equal(process.arch, "x64");
  const authority = await assertExplicitSourceGitAuthority(await realpath(process.cwd()));
  assert.equal(authority.sourceCommit, process.env.GITHUB_SHA);
  const git = (args: readonly string[]) =>
    execFileSync("git", [...args], {
      cwd: authority.sourceRoot,
      env: authority.environment,
      encoding: "utf8",
    }).trim();
  assert.equal(git(["rev-parse", "refs/remotes/origin/main"]), base);
  git(["merge-base", "--is-ancestor", base, authority.sourceCommit]);
  assert.deepEqual(
    git(["diff", "--name-only", base, authority.sourceCommit]).split("\n").filter(Boolean).toSorted(),
    expectedPaths,
  );
  git(["diff", "--exit-code"]);
  git(["diff", "--cached", "--exit-code"]);
  const temporary = process.env.RUNNER_TEMP;
  assert.ok(temporary !== undefined && isAbsolute(temporary) && !/[\r\n]/u.test(temporary));
  assert.equal(await realpath(temporary), resolve(temporary));
  const runId = textValue(process.env.GITHUB_RUN_ID);
  assert.match(runId, /^[1-9][0-9]*$/u);
  return {
    temporary,
    identity: {
      repository,
      sourceCommit: authority.sourceCommit,
      sourceTree: git(["rev-parse", "HEAD^{tree}"]),
      base,
      sourceRef,
      workflow,
      runId,
      attempt: 1,
      nodeVersion: process.versions.node,
    },
  };
}

async function prepare(): Promise<void> {
  const current = await context();
  const stage = await mkdtemp(join(current.temporary, "historical-pnpm-verification-"));
  const tools = join(stage, "tools");
  const artifacts = join(stage, "artifacts");
  await mkdir(tools);
  await mkdir(artifacts);
  await writeFile(join(stage, "source.json"), JSON.stringify(current.identity, null, 2) + "\n");
  await writeFile(
    join(tools, "package.json"),
    JSON.stringify(
      {
        name: "historical-pnpm-verification-tooling",
        version: "0.0.0",
        private: true,
        type: "module",
        packageManager: "bun@1.4.3",
        devDependencies: { typescript: "7.0.2", "@types/node": "24.13.3" },
      },
      null,
      2,
    ) + "\n",
  );
  const output = process.env.GITHUB_OUTPUT;
  assert.ok(output !== undefined && isAbsolute(output));
  await appendFile(output, "tool-root=" + tools + "\nartifact-root=" + artifacts + "\n");
}

async function roots() {
  const current = await context();
  const tools = textValue(process.env.HISTORICAL_PNPM_TOOL_ROOT);
  assert.ok(isAbsolute(tools) && !/[\r\n]/u.test(tools));
  assert.equal(await realpath(tools), resolve(tools));
  const stage = dirname(tools);
  assert.equal(dirname(stage), current.temporary);
  assert.match(basename(stage), /^historical-pnpm-verification-[A-Za-z0-9]+$/u);
  assert.equal(basename(tools), "tools");
  const artifacts = join(stage, "artifacts");
  assert.equal(await realpath(artifacts), artifacts);
  assert.deepEqual(JSON.parse(await readFile(join(stage, "source.json"), "utf8")), current.identity);
  return { ...current, tools, artifacts };
}

async function admitTools() {
  const current = await roots();
  for (const [name, version] of [["typescript", "7.0.2"], ["@types/node", "24.13.3"]] as const) {
    const manifest = record(
      JSON.parse(
        await readFile(join(current.tools, "node_modules", name, "package.json"), "utf8"),
      ),
    );
    assert.equal(manifest["name"], name);
    assert.equal(manifest["version"], version);
  }
  const node = await realpath(process.execPath);
  const npmRoot = join(dirname(dirname(node)), "lib/node_modules/npm");
  assert.equal(await realpath(npmRoot), npmRoot);
  const npm = record(JSON.parse(await readFile(join(npmRoot, "package.json"), "utf8")));
  assert.equal(npm["name"], "npm");
  assert.equal(npm["version"], "11.20.0");
  const requireNpm = createRequire(join(npmRoot, "package.json"));
  const manifestPath = await realpath(requireNpm.resolve("sigstore/package.json"));
  assert.ok(manifestPath.startsWith(npmRoot + "/node_modules/sigstore/"));
  const sigstore = record(JSON.parse(await readFile(manifestPath, "utf8")));
  assert.equal(sigstore["name"], "sigstore");
  assert.equal(sigstore["version"], "4.1.1");
  return {
    ...current,
    requireNpm,
    node,
    npmRoot,
    sigstoreManifest: leafDigest(await readFile(manifestPath)),
  };
}

async function remote(url: string, limit: number, path: string): Promise<Buffer> {
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(30_000) });
  assert.ok(response.ok && response.body, "Public artifact request failed: " + response.status);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body) {
    size += chunk.length;
    assert.ok(size <= limit, "Public artifact exceeds its declared byte bound.");
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  await writeFile(path, bytes, { flag: "wx" });
  return bytes;
}

function registryKey(keys: readonly unknown[], keyid: string, timestamp: number) {
  const matches = keys.map(record).filter((key) => key["keyid"] === keyid);
  assert.equal(matches.length, 1);
  const key = matches[0];
  assert.ok(key !== undefined);
  const expires = key["expires"];
  if (expires !== null && expires !== undefined) {
    const expiry = Date.parse(textValue(expires));
    assert.ok(Number.isFinite(expiry) && timestamp < expiry);
  }
  const publicKey = createPublicKey({ key: base64(key["key"]), format: "der", type: "spki" });
  assert.equal(publicKey.asymmetricKeyType, "ec");
  assert.equal(publicKey.asymmetricKeyDetails?.namedCurve, "prime256v1");
  return publicKey;
}

async function attestations(
  source: HistoricalSource,
  dist: Record<string, unknown>,
  archive: Buffer,
  keys: readonly unknown[],
  tools: Awaited<ReturnType<typeof admitTools>>,
) {
  const metadata = record(dist["attestations"]);
  const url = new URL(textValue(metadata["url"]));
  assert.equal(url.origin, registry);
  assert.equal(
    decodeURIComponent(url.pathname),
    "/-/npm/v1/attestations/pnpm@" + source.version,
  );
  assert.equal(url.search + url.hash + url.username + url.password, "");
  const bytes = await remote(
    url.href,
    4 * 1024 * 1024,
    join(tools.artifacts, source.version + "-attestations.json"),
  );
  const entries = array(record(JSON.parse(bytes.toString("utf8")))["attestations"]).map(record);
  assert.deepEqual(
    entries.map((entry) => entry["predicateType"]).toSorted(),
    [publishType, provenanceType].toSorted(),
  );
  const client = record(tools.requireNpm("sigstore") as unknown);
  const verifyBundle = client["verify"];
  assert.ok(typeof verifyBundle === "function");
  const proofs: Record<string, unknown>[] = [];
  for (const entry of entries) {
    const bundle = record(entry["bundle"]);
    const envelope = record(bundle["dsseEnvelope"]);
    assert.equal(envelope["payloadType"], "application/vnd.in-toto+json");
    const statement = assertStatementSubject(
      JSON.parse(base64(envelope["payload"]).toString("utf8")),
      source.version,
      digest(archive, "sha512"),
    );
    assert.equal(statement["predicateType"], entry["predicateType"]);
    const signatures = array(envelope["signatures"]).map(record);
    assert.equal(signatures.length, 1);
    const signature = signatures[0];
    assert.ok(signature !== undefined);
    const material = record(bundle["verificationMaterial"]);
    let options: Record<string, unknown>;
    if (entry["predicateType"] === publishType) {
      const keyid = textValue(signature["keyid"]);
      assert.ok(keyid.length > 0);
      assert.equal(record(material["publicKey"])["hint"], keyid);
      assert.ok(
        !Object.hasOwn(material, "certificate") &&
          !Object.hasOwn(material, "x509CertificateChain"),
      );
      const times = array(material["tlogEntries"]).map(
        (value) => Number(record(value)["integratedTime"]) * 1000,
      );
      assert.ok(
        times.length > 0 &&
          times.every((time) => Number.isSafeInteger(time) && time > 0),
      );
      const key = registryKey(keys, keyid, Math.max(...times));
      const pem = key.export({ type: "spki", format: "pem" });
      options = { keySelector: (hint: string) => hint === keyid ? pem : undefined };
      assert.equal(statement["_type"], "https://in-toto.io/Statement/v0.1");
      assert.deepEqual(record(statement["predicate"]), {
        name: "pnpm",
        version: source.version,
        registry,
      });
    } else {
      assert.ok(signature["keyid"] === "" || signature["keyid"] === undefined);
      assert.ok(!Object.hasOwn(material, "publicKey"));
      const identity =
        "https://github.com/pnpm/pnpm/.github/workflows/release.yml@refs/tags/v" +
        source.version;
      options = {
        certificateIssuer: "https://token.actions.githubusercontent.com",
        certificateIdentityURI: "^" + identity.replace(/[.*+?^{}$()|[\]\\]/gu, "\\$&") + "$",
      };
      assertProvenanceClaims(statement, source);
    }
    // Public two-argument DSSE API. All TUF/transparency trust settings remain defaults.
    const signer: unknown = await Reflect.apply(verifyBundle, undefined, [bundle, options]);
    if (entry["predicateType"] === provenanceType) {
      const identity = record(record(signer)["identity"]);
      assertVerifiedOid(
        identity,
        "1.3.6.1.4.1.57264.1.12",
        "1.3.6.1.4.1.57264.1.5",
        { modern: "https://github.com/pnpm/pnpm", legacy: "pnpm/pnpm" },
      );
      assertVerifiedOid(
        identity,
        "1.3.6.1.4.1.57264.1.13",
        "1.3.6.1.4.1.57264.1.3",
        { modern: source.commit, legacy: source.commit },
      );
      const ref = "refs/tags/v" + source.version;
      assertVerifiedOid(
        identity,
        "1.3.6.1.4.1.57264.1.14",
        "1.3.6.1.4.1.57264.1.6",
        { modern: ref, legacy: ref },
      );
    }
    proofs.push({ predicateType: entry["predicateType"], verified: true, statement });
  }
  return { raw: leafDigest(bytes), proofs };
}

async function verifyArchive(
  source: HistoricalSource,
  packument: Record<string, unknown>,
  keys: readonly unknown[],
  tools: Awaited<ReturnType<typeof admitTools>>,
) {
  const manifest = record(record(packument["versions"])[source.version]);
  assert.equal(manifest["name"], "pnpm");
  assert.equal(manifest["version"], source.version);
  const publishedAt = textValue(record(packument["time"])[source.version]);
  const publicationTime = Date.parse(publishedAt);
  assert.ok(Number.isFinite(publicationTime));
  const dist = record(manifest["dist"]);
  const integrity = textValue(dist["integrity"]);
  assert.match(integrity, /^sha512-[A-Za-z0-9+/]{86}==$/u);
  if (source.retainedIntegrity !== null) assert.equal(integrity, source.retainedIntegrity);
  const url = registry + "/pnpm/-/pnpm-" + source.version + ".tgz";
  assert.equal(dist["tarball"], url);
  const archivePath = join(tools.artifacts, "pnpm-" + source.version + ".tgz");
  const archive = await remote(url, 20 * 1024 * 1024, archivePath);
  assert.equal("sha512-" + createHash("sha512").update(archive).digest("base64"), integrity);
  assert.equal(digest(archive, "sha1"), dist["shasum"]);
  const signatures = array(dist["signatures"]).map(record);
  assert.ok(signatures.length > 0);
  const keyids: string[] = [];
  for (const signature of signatures) {
    const keyid = textValue(signature["keyid"]);
    const key = registryKey(keys, keyid, publicationTime);
    assert.ok(
      verifySignature(
        "sha256",
        Buffer.from("pnpm@" + source.version + ":" + integrity),
        key,
        base64(signature["sig"]),
      ),
      "Registry ECDSA signature did not verify.",
    );
    keyids.push(keyid);
  }
  const attestationProof = await attestations(source, dist, archive, keys, tools);
  // Read one authenticated archive member to stdout. Never extract or invoke pnpm.
  const packageBytes = execFileSync(
    "/usr/bin/tar",
    ["--use-compress-program=/usr/bin/gzip", "-xOf", archivePath, "package/package.json"],
    { maxBuffer: 1024 * 1024, timeout: 30_000 },
  );
  const packed = record(JSON.parse(packageBytes.toString("utf8")));
  assert.equal(packed["name"], "pnpm");
  assert.equal(packed["version"], source.version);
  assert.equal(record(packed["bin"])["pnpm"], "bin/pnpm.mjs");
  const descriptor = {
    schemaVersion: 1,
    name: "pnpm",
    version: source.version,
    source: {
      repository: "https://github.com/pnpm/pnpm",
      ref: "refs/tags/v" + source.version,
      commit: source.commit,
      workflow: ".github/workflows/release.yml",
    },
    archive: {
      url,
      ...leafDigest(archive),
      sha512Integrity: integrity,
      sha1: digest(archive, "sha1"),
    },
    registrySignatures: { verified: true, keyids, publishedAt },
    attestations: attestationProof,
    packedManifest: { ...leafDigest(packageBytes), bin: "bin/pnpm.mjs" },
    historicalManagerInvoked: false,
  };
  await writeFile(
    join(tools.artifacts, source.version + "-descriptor.json"),
    JSON.stringify(descriptor, null, 2) + "\n",
    { flag: "wx" },
  );
  return descriptor;
}

async function verifyArchives(): Promise<void> {
  const tools = await admitTools();
  const packumentBytes = await remote(
    registry + "/pnpm",
    64 * 1024 * 1024,
    join(tools.artifacts, "pnpm-packument.json"),
  );
  const packument = record(JSON.parse(packumentBytes.toString("utf8")));
  assert.equal(packument["name"], "pnpm");
  const keyBytes = await remote(
    registry + "/-/npm/v1/keys",
    1024 * 1024,
    join(tools.artifacts, "npm-registry-keys.json"),
  );
  const keys = array(record(JSON.parse(keyBytes.toString("utf8")))["keys"]);
  const archives = [];
  for (const source of historicalSources) {
    archives.push(await verifyArchive(source, packument, keys, tools));
  }
  const lockBytes = await readFile(join(tools.tools, "bun.lock"));
  await writeFile(join(tools.artifacts, "tooling-bun.lock"), lockBytes, { flag: "wx" });
  const receipt = {
    schemaVersion: 1,
    result: "pass",
    source: tools.identity,
    verificationRuntime: {
      node: process.versions.node,
      nodeExecutable: tools.node,
      npm: "11.20.0",
      sigstore: "4.1.1",
      sigstoreManifest: tools.sigstoreManifest,
      trust: "Public Sigstore defaults for TUF, certificate transparency and transparency logs",
    },
    inputs: { packument: leafDigest(packumentBytes), registryKeys: leafDigest(keyBytes) },
    toolingLock: leafDigest(lockBytes),
    archives,
    historicalManagerInvoked: false,
    sourceQualification: false,
    publication: false,
    acceptedTarget: null,
  };
  await context();
  await writeFile(
    join(tools.artifacts, "verification-receipt.json"),
    JSON.stringify(receipt, null, 2) + "\n",
    { flag: "wx" },
  );
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  assert.equal(process.argv.length, 3);
  switch (process.argv[2]) {
    case "prepare":
      await prepare();
      break;
    case "tooling":
      await admitTools();
      break;
    case "verify":
      await verifyArchives();
      break;
    default:
      assert.fail("Expected prepare, tooling or verify.");
  }
}
