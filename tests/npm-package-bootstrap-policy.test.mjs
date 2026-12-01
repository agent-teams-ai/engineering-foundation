// oxlint-disable max-lines -- Bootstrap security policy remains one auditable state-machine suite.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { gunzipSync, gzipSync } from "node:zlib";

import {
  NPM_PACKAGE_BOOTSTRAP,
  assertBootstrapReleaseApprovals,
  assertBootstrapMutationPreconditions,
  assertBootstrapPostconditions,
  assertBootstrapQuarantineCandidate,
  assertBootstrapQuarantinePostconditions,
  assertBootstrapReleasePolicy,
  assertReusableBootstrap,
  assertOneDayGranularTokenWindow,
  assertPublishedBootstrapArtifact,
  auditLivePackage,
  bootstrapPackageById,
  classifyRegistryPreflight,
  observeRegistryPreflight,
  parseBootstrapCatalog,
  validatePackEvidence,
  verifyLiveBootstrapBaselines,
  verifyReleaseBootstrapBaselines,
} from "../scripts/npm-package-bootstrap.mjs";
import { verifyPublishedCompatibilityBootstrapBaselines } from "../scripts/published-compatibility-e2e.mjs";
import {
  assertWorkspaceManifestMatchesProfile,
  main as bootstrapCliMain,
  prove as proveLiveBootstrap,
  proveQuarantine,
} from "../scripts/npm-package-bootstrap-cli.mjs";
import { main as releasePublishMain } from "../scripts/release-publish.mjs";

const adapterBootstrapProfile = bootstrapPackageById("docs-protocol-agent-teams");
const authoringProfile = bootstrapPackageById("document-authoring");
const reviewedCommit = "a".repeat(40);

// Fixed historical source manifest; current releases may add dependencies without
// changing the retired bootstrap authority exercised by these tests.
function historicalAuthoringManifest() {
  return {
    name: "@agent-teams/document-authoring",
    version: "0.0.0",
    publishConfig: {
      access: "public",
      provenance: true,
      registry: "https://registry.npmjs.org/",
    },
    dependencies: {
      "@agent-teams/repository-mutation": "workspace:*",
      ajv: "catalog:",
      "github-slugger": "catalog:",
      "mdast-util-to-string": "catalog:",
      "remark-frontmatter": "catalog:",
      "remark-gfm": "catalog:",
      "remark-parse": "catalog:",
      unified: "catalog:",
      "unist-util-visit": "catalog:",
      vfile: "catalog:",
      yaml: "catalog:",
    },
  };
}

function integrity(bytes) {
  return `sha512-${createHash("sha512").update(bytes).digest("base64")}`;
}

function approvedMcpCatalog(archiveBytes = Buffer.from("reviewed archive")) {
  const value = structuredClone(NPM_PACKAGE_BOOTSTRAP);
  value.packages = [structuredClone(adapterBootstrapProfile)];
  value.packages[0].state = "approved";
  value.packages[0].approval = {
    archiveIntegrity: integrity(archiveBytes),
    packageTree: "b".repeat(40),
  };
  return parseBootstrapCatalog(value);
}

function candidateMcpCatalog() {
  const value = structuredClone(NPM_PACKAGE_BOOTSTRAP);
  value.packages = [structuredClone(adapterBootstrapProfile)];
  value.packages[0].state = "candidate";
  value.packages[0].approval = null;
  return parseBootstrapCatalog(value);
}

const approvedCatalog = approvedMcpCatalog();
const mcpProfile = approvedCatalog.packages[0];
const approvedProfile = mcpProfile;

function auditEvidence(profile, commit = reviewedCommit) {
  const statement = {
    _type: "https://in-toto.io/Statement/v1",
    predicateType: "https://slsa.dev/provenance/v1",
    subject: [
      {
        name: `pkg:npm/%40${profile.name.slice(1)}@${profile.bootstrapVersion}`,
        digest: {
          sha512: Buffer.from(
            profile.approval.archiveIntegrity.slice("sha512-".length),
            "base64",
          ).toString("hex"),
        },
      },
    ],
    predicate: {
      buildDefinition: {
        externalParameters: {
          workflow: {
            repository: NPM_PACKAGE_BOOTSTRAP.repository,
            path: profile.provenance.workflowPath,
            ref: profile.provenance.ref,
          },
        },
        resolvedDependencies: [
          {
            uri: `git+${NPM_PACKAGE_BOOTSTRAP.repository}@${profile.provenance.ref}`,
            digest: { gitCommit: commit },
          },
        ],
      },
    },
  };
  return {
    invalid: [],
    missing: [],
    verified: [
      {
        name: profile.name,
        version: profile.bootstrapVersion,
        attestations: {
          provenance: { predicateType: "https://slsa.dev/provenance/v1" },
        },
        attestationBundles: [
          {
            predicateType: "https://slsa.dev/provenance/v1",
            bundle: {
              dsseEnvelope: {
                payloadType: "application/vnd.in-toto+json",
                payload: Buffer.from(JSON.stringify(statement), "utf8").toString("base64"),
              },
            },
          },
          {
            predicateType: "https://github.com/npm/attestation/tree/main/specs/publish/v0.1",
            bundle: {},
          },
        ],
      },
    ],
  };
}

function bootstrapMetadata(profile, extraVersions = []) {
  return {
    versions: [profile.bootstrapVersion, ...extraVersions],
    "dist-tags": { bootstrap: profile.bootstrapVersion, latest: profile.bootstrapVersion },
  };
}

function releaseState(profile, version) {
  return {
    packages: {
      private: [],
      public: [
        {
          manifestBytes: JSON.stringify({ name: profile.name, version }),
          name: profile.name,
          version,
        },
      ],
    },
  };
}

test("bootstrap catalog is closed, data-only, and retains retired authorities", () => {
  assert.deepEqual(
    NPM_PACKAGE_BOOTSTRAP.packages.map(({ id, state }) => ({ id, state })),
    [
      { id: "repository-mutation", state: "historical" },
      { id: "document-authoring", state: "historical" },
      { id: "docs-protocol", state: "historical" },
      { id: "docs-protocol-agent-teams", state: "historical" },
      { id: "docs-protocol-mcp", state: "historical" },
      { id: "ci-input-proof", state: "historical" },
      { id: "feature-module-standard", state: "historical" },
      { id: "stack-toolchain", state: "approved" },
      { id: "release-checks", state: "approved" },
    ],
  );
  const authoring = bootstrapPackageById("document-authoring");
  const releaseChecks = bootstrapPackageById("release-checks", { approved: true });
  assert.equal(releaseChecks.state, "approved");
  assert.deepEqual(releaseChecks.approval, {
    archiveIntegrity:
      "sha512-N3Sfwq4C8TUdSHMJfzB1TjTOPo3I6/xlcPzSJJuHAKQKpFJ0z3XK4ywfwjV7duEjEkAKGKTaqKLgoCYRcEJ35g==",
    packageTree: "d9d922a360ba81eebcbecb50fa4baeddf9faa9bf",
  });
  assert.deepEqual(releaseChecks.dependencies, []);
  const pendingCatalog = structuredClone(NPM_PACKAGE_BOOTSTRAP);
  const pendingReleaseChecks = pendingCatalog.packages.find(({ id }) => id === "release-checks");
  pendingReleaseChecks.state = "candidate";
  pendingReleaseChecks.approval = null;
  delete pendingReleaseChecks.providerPlaceholder;
  delete pendingReleaseChecks.recovery;
  const candidateCatalog = parseBootstrapCatalog(pendingCatalog);
  assert.throws(
    () =>
      bootstrapPackageById("release-checks", {
        approved: true,
        catalog: candidateCatalog,
      }),
    /not approved/u,
  );
  assert.throws(
    () =>
      assertBootstrapReleasePolicy(
        releaseState(pendingReleaseChecks, "0.1.0"),
        [],
        candidateCatalog,
      ),
    /release-checks release requires reviewed bootstrap approval/u,
  );
  const standard = bootstrapPackageById("feature-module-standard");
  assert.deepEqual(standard.approval, {
    archiveIntegrity:
      "sha512-oE2OGPkhoa08Jr1LhwgePnuRImlE6b7fKK9C2pKcazLY2565SQHsZ2Tpn2WrHrzFJxN8jGh/QVCXhwVLrkhlGA==",
    packageTree: "d2686d208af115b731ba135fc1980aa9355ff747",
  });
  assert.throws(
    () => bootstrapPackageById("feature-module-standard", { approved: true }),
    /not approved/u,
  );
  const candidate = structuredClone(NPM_PACKAGE_BOOTSTRAP);
  const candidateStandard = candidate.packages.find(({ id }) => id === "feature-module-standard");
  candidateStandard.state = "candidate";
  candidateStandard.approval = null;
  assert.throws(
    () =>
      bootstrapPackageById("feature-module-standard", {
        approved: true,
        catalog: parseBootstrapCatalog(candidate),
      }),
    /not approved/u,
  );
  const inputProof = bootstrapPackageById("ci-input-proof");
  assert.deepEqual(inputProof.approval, {
    archiveIntegrity:
      "sha512-TfvqvgodFFHk8ZuM9rRByn+2WQIrL/lw08s7XlqzI8Ww1O9DU5S9cpaggylbmUjbyiqm7T2itDBmEF33C8DO4A==",
    packageTree: "7f534b4e0323045535fd9024d70e7e1d2ac63b3c",
  });
  assert.throws(() => bootstrapPackageById("ci-input-proof", { approved: true }), /not approved/u);
  assert.equal(authoring.bootstrapVersion, "0.0.0");
  assert.equal(authoring.approval.packageTree, "2dfd15f46cd3381f6c4ba1a2eaab090dd5c0f33f");
  assert.throws(
    () => bootstrapPackageById("document-authoring", { approved: true }),
    /not approved/u,
  );
  assert.equal(
    adapterBootstrapProfile.approval.packageTree,
    "9661dd72dedb23d05fa8b320f4e26b14d4aa67d8",
  );
  assert.throws(
    () => bootstrapPackageById("unknown", { approved: true }),
    /closed bootstrap catalog/u,
  );
  assert.throws(
    () => bootstrapPackageById("docs-protocol-agent-teams", { approved: true }),
    /not approved/u,
  );
  assert.throws(
    () => bootstrapPackageById("docs-protocol-mcp", { approved: true }),
    /not approved/u,
  );
  assert.deepEqual(mcpProfile.tags, {
    allowed: ["bootstrap", "latest"],
    required: ["bootstrap"],
  });

  for (const mutation of [
    (value) => {
      value.extra = true;
    },
    (value) => {
      value.schemaVersion = 1;
    },
    (value) => {
      value.packages[0].root = "../escape";
    },
    (value) => {
      value.packages[0].tags.required = ["latest"];
    },
    (value) => {
      value.packages[0].tags.allowed.push("next");
    },
    (value) => {
      value.packages.find(({ id }) => id === "docs-protocol-agent-teams").dependencies[0].version =
        "latest";
    },
    (value) => {
      value.packages.find(
        ({ id }) => id === "docs-protocol-agent-teams",
      ).dependencies[3].specifier = "latest";
    },
    (value) => {
      value.packages[0].contentPolicy.prefixes = ["dist/file.js"];
    },
    (value) => {
      const profile = value.packages.find(({ id }) => id === "docs-protocol-agent-teams");
      profile.state = "approved";
      profile.approval = { archiveIntegrity: "bad", packageTree: "not-a-tree" };
    },
    (value) => {
      value.packages.find(({ id }) => id === "document-authoring").approval = {
        archiveIntegrity: "bad",
        packageTree: "a".repeat(40),
      };
    },
  ]) {
    const value = structuredClone(NPM_PACKAGE_BOOTSTRAP);
    mutation(value);
    assert.throws(() => parseBootstrapCatalog(value), /bootstrap refused/u);
  }
});

test("bootstrap workspace authority distinguishes internal and catalog dependencies", () => {
  const manifest = historicalAuthoringManifest();
  assert.doesNotThrow(() => assertWorkspaceManifestMatchesProfile(authoringProfile, manifest));

  const catalogDrift = structuredClone(manifest);
  catalogDrift.dependencies.ajv = "workspace:*";
  assert.throws(
    () => assertWorkspaceManifestMatchesProfile(authoringProfile, catalogDrift),
    /specifier mismatch for ajv/u,
  );

  const unexpectedDependency = structuredClone(manifest);
  unexpectedDependency.dependencies["unexpected-package"] = "1.0.0";
  assert.throws(
    () => assertWorkspaceManifestMatchesProfile(authoringProfile, unexpectedDependency),
    /runtime dependency names differ/u,
  );

  const addedParserDependency = structuredClone(manifest);
  addedParserDependency.dependencies.parse5 = "catalog:";
  assert.throws(
    () => assertWorkspaceManifestMatchesProfile(authoringProfile, addedParserDependency),
    /runtime dependency names differ/u,
  );
});

test("bootstrap accepts only a live granular token window of at most one day", () => {
  assert.doesNotThrow(() =>
    assertOneDayGranularTokenWindow({
      createdAt: "2026-08-29T00:00:00Z",
      expiresAt: "2026-08-30T00:00:00Z",
      now: "2026-08-29T12:00:00Z",
    }),
  );
  for (const input of [
    {
      createdAt: "2026-08-29T00:00:00Z",
      expiresAt: "2026-08-30T00:00:01Z",
      now: "2026-08-29T12:00:00Z",
    },
    {
      createdAt: "2026-08-29T12:00:01Z",
      expiresAt: "2026-08-30T00:00:00Z",
      now: "2026-08-29T12:00:00Z",
    },
    {
      createdAt: "2026-08-29T00:00:00Z",
      expiresAt: "2026-08-29T12:14:59Z",
      now: "2026-08-29T12:00:00Z",
    },
  ]) {
    assert.throws(() => assertOneDayGranularTokenWindow(input), /bootstrap refused/u);
  }
});

test("pack evidence binds identity, dependency, allowlist, tree, and reviewed SRI", () => {
  const tarPayload = Buffer.from("portable tar payload".repeat(4_096));
  const archiveBytes = gzipSync(tarPayload, { level: 9 });
  const foreignGzipWrapper = gzipSync(tarPayload, { level: 1 });
  assert.deepEqual(gunzipSync(foreignGzipWrapper), gunzipSync(archiveBytes));
  assert.notDeepEqual(foreignGzipWrapper, archiveBytes);
  const catalog = approvedMcpCatalog(archiveBytes);
  const profile = catalog.packages[0];
  const archivePath = resolve("/tmp/agent-teams-docs-protocol-agent-teams-0.0.0.tgz");
  const files = [
    "CHANGELOG.md",
    "LICENSE",
    "README.md",
    "dist/index.js",
    "package.json",
    "skills/docs/SKILL.md",
  ];
  const input = {
    archivePath,
    archiveBytes,
    packageTree: profile.approval.packageTree,
    packedManifest: {
      name: profile.name,
      version: profile.bootstrapVersion,
      dependencies: Object.fromEntries(
        profile.dependencies.map(({ name, version }) => [name, version]),
      ),
      publishConfig: {
        access: "public",
        provenance: true,
        registry: NPM_PACKAGE_BOOTSTRAP.registry,
      },
    },
    packReport: [
      {
        filename: archivePath,
        files: files.map((path) => ({ path })),
        name: profile.name,
        version: profile.bootstrapVersion,
      },
    ],
    profile,
    tarEntries: files.map((path) => `package/${path}`),
    tarVerboseListing: files
      .map((path) => `-rw-r--r-- 0 0 0 1 Jan 1 00:00 package/${path}`)
      .join("\n"),
  };
  assert.deepEqual(validatePackEvidence(input), {
    archivePath: input.packReport[0].filename,
    integrity: profile.approval.archiveIntegrity,
  });
  for (const mutation of [
    (value) => {
      value.packageTree = "c".repeat(40);
    },
    (value) => {
      value.archiveBytes = Buffer.from("different");
    },
    (value) => {
      value.archiveBytes = foreignGzipWrapper;
    },
    (value) => {
      value.packedManifest.dependencies["@agent-teams/docs-protocol"] = "0.3.1";
    },
    (value) => {
      value.packedManifest.dependencies["unexpected-package"] = "1.0.0";
    },
    (value) => {
      value.packedManifest.optionalDependencies = {};
    },
    (value) => {
      value.archivePath = resolve("/tmp/different-archive.tgz");
    },
    (value) => {
      value.packReport[0].files.push({ path: "secret.env" });
    },
    (value) => {
      value.tarEntries.pop();
    },
    (value) => {
      value.tarVerboseListing = value.tarVerboseListing.replace(/^-/, "l");
    },
    (value) => {
      value.archiveBytes = Buffer.alloc(8 * 1024 * 1024 + 1);
    },
  ]) {
    const value = structuredClone(input);
    value.archiveBytes = Buffer.from(input.archiveBytes);
    mutation(value);
    assert.throws(() => validatePackEvidence(value), /bootstrap refused/u);
  }
});

test("registry preflight publishes only a proven absent namespace and resumes only exact bytes", () => {
  const profile = approvedMcpCatalog().packages[0];
  const base = {
    dependencyVersions: Object.fromEntries(
      profile.dependencies.map(({ name, version }) => [name, version]),
    ),
    localIntegrity: profile.approval.archiveIntegrity,
    profile,
  };
  assert.equal(
    classifyRegistryPreflight({
      ...base,
      packageMetadata: null,
      publishedIntegrity: null,
    }),
    "publish",
  );
  assert.equal(
    classifyRegistryPreflight({
      ...base,
      packageMetadata: bootstrapMetadata(profile),
      publishedIntegrity: profile.approval.archiveIntegrity,
    }),
    "reuse",
  );
  const partialMetadata = bootstrapMetadata(profile);
  delete partialMetadata["dist-tags"].latest;
  assert.equal(
    classifyRegistryPreflight({
      ...base,
      packageMetadata: partialMetadata,
      publishedIntegrity: profile.approval.archiveIntegrity,
    }),
    "reuse",
  );
  for (const mutation of [
    (value) => {
      value.dependencyVersions[profile.dependencies[0].name] = null;
    },
    (value) => {
      value.dependencyVersions[profile.dependencies.at(-1).name] = null;
    },
    (value) => {
      value.publishedIntegrity = integrity(Buffer.from("foreign"));
    },
    (value) => {
      value.packageMetadata.versions.push("0.0.1");
    },
    (value) => {
      value.packageMetadata["dist-tags"].foreign = "0.0.0";
    },
    (value) => {
      delete value.packageMetadata["dist-tags"].bootstrap;
    },
  ]) {
    const value = {
      ...base,
      dependencyVersions: { ...base.dependencyVersions },
      packageMetadata: structuredClone(bootstrapMetadata(profile)),
      publishedIntegrity: profile.approval.archiveIntegrity,
    };
    mutation(value);
    assert.throws(() => classifyRegistryPreflight(value), /bootstrap refused/u);
  }
});

test("registry preflight requires bounded repeated 404 evidence before publish", async () => {
  const profile = approvedMcpCatalog().packages[0];
  let packageAttempts = 0;
  const action = await observeRegistryPreflight(profile, profile.approval.archiveIntegrity, {
    fetchImplementation: async (url) => {
      const packageName = decodeURIComponent(new URL(url).pathname.slice(1));
      if (packageName === profile.name) {
        packageAttempts += 1;
        return new Response("not found", { status: 404 });
      }
      const dependency = profile.dependencies.find(({ name }) => name === packageName);
      return new Response(JSON.stringify({ versions: { [dependency.version]: {} } }), {
        status: 200,
      });
    },
    observationOptions: { attempts: 3, wait: async () => {} },
  });
  assert.equal(action, "publish");
  assert.equal(packageAttempts, 3);
});

test("reuse proof rejects a dist-tag race before token-bearing mutations", () => {
  const profile = approvedMcpCatalog().packages[0];
  const packageMetadata = bootstrapMetadata(profile);
  assert.equal(
    classifyRegistryPreflight({
      dependencyVersions: Object.fromEntries(
        profile.dependencies.map(({ name, version }) => [name, version]),
      ),
      localIntegrity: profile.approval.archiveIntegrity,
      packageMetadata,
      profile,
      publishedIntegrity: profile.approval.archiveIntegrity,
    }),
    "reuse",
  );
  delete packageMetadata["dist-tags"].latest;
  assert.doesNotThrow(() =>
    assertReusableBootstrap({
      auditEvidence: auditEvidence(profile),
      expectedCommit: reviewedCommit,
      localIntegrity: profile.approval.archiveIntegrity,
      packageMetadata,
      profile,
      publishedIntegrity: profile.approval.archiveIntegrity,
    }),
  );
  packageMetadata["dist-tags"].foreign = profile.bootstrapVersion;
  assert.throws(
    () =>
      assertReusableBootstrap({
        auditEvidence: auditEvidence(profile),
        expectedCommit: reviewedCommit,
        localIntegrity: profile.approval.archiveIntegrity,
        packageMetadata,
        profile,
        publishedIntegrity: profile.approval.archiveIntegrity,
      }),
    /unexpected bootstrap dist-tag/u,
  );
});

test("published artifact proof accepts only required bootstrap and optional registry-created latest", () => {
  const profile = approvedMcpCatalog().packages[0];
  const base = {
    auditEvidence: auditEvidence(profile),
    expectedCommit: reviewedCommit,
    localIntegrity: profile.approval.archiveIntegrity,
    packageMetadata: bootstrapMetadata(profile),
    profile,
    publishedIntegrity: profile.approval.archiveIntegrity,
  };
  delete base.packageMetadata["dist-tags"].latest;
  assert.doesNotThrow(() => assertPublishedBootstrapArtifact(base));
  assert.doesNotThrow(() => assertBootstrapMutationPreconditions(base));
  delete base.packageMetadata["dist-tags"].bootstrap;
  base.packageMetadata["dist-tags"].latest = profile.bootstrapVersion;
  assert.throws(
    () => assertPublishedBootstrapArtifact(base),
    /required bootstrap dist-tags are incomplete/u,
  );
});

test("mutation proof audits first and rejects registry state changed during the audit", async () => {
  const profile = approvedProfile;
  const mutableMetadata = bootstrapMetadata(profile);
  const events = [];
  await assert.rejects(
    () =>
      proveLiveBootstrap(
        [profile.id, profile.approval.archiveIntegrity, reviewedCommit, "unused.json"],
        assertBootstrapMutationPreconditions,
        "bootstrap mutation target remained absent.",
        {
          catalog: approvedCatalog,
          auditPackage: async () => {
            events.push("audit");
            mutableMetadata["dist-tags"].foreign = profile.bootstrapVersion;
            return auditEvidence(profile);
          },
          liveEvidence: async () => {
            events.push("fresh-registry-read");
            return {
              deprecatedMessage: null,
              integrity: profile.approval.archiveIntegrity,
              metadata: structuredClone(mutableMetadata),
            };
          },
          writeEvidence: async () => {
            events.push("write-evidence");
          },
        },
      ),
    /unexpected bootstrap dist-tag/u,
  );
  assert.deepEqual(events, ["audit", "fresh-registry-read"]);
});

test("mutation proof stores only validated evidence fields", async () => {
  const profile = approvedProfile;
  const remoteCanary = "UNTRUSTED_REMOTE_EVIDENCE_CANARY";
  let written;
  const audit = auditEvidence(profile);
  audit.remoteCanary = remoteCanary;
  await proveLiveBootstrap(
    [profile.id, profile.approval.archiveIntegrity, reviewedCommit, "evidence.json"],
    assertBootstrapMutationPreconditions,
    "bootstrap mutation target remained absent.",
    {
      catalog: approvedCatalog,
      auditPackage: async () => audit,
      liveEvidence: async () => ({
        deprecatedMessage: remoteCanary,
        integrity: profile.approval.archiveIntegrity,
        metadata: bootstrapMetadata(profile),
      }),
      writeEvidence: async (_path, value) => {
        written = value;
      },
    },
  );
  const evidence = JSON.parse(written);
  assert.equal(written.includes(remoteCanary), false);
  assert.equal(evidence.schemaVersion, 2);
  assert.equal(evidence.live.deprecationMatches, false);
  assert.deepEqual(evidence.live.distTags, {
    bootstrap: profile.bootstrapVersion,
    latest: profile.bootstrapVersion,
  });
  assert.equal(evidence.package.integrity, profile.approval.archiveIntegrity);
  assert.equal(evidence.provenance.commit, reviewedCommit);
  assert.equal(evidence.verified, true);
});

test("mutation proof retries stale registry metadata without repeating its audit", async () => {
  let audits = 0;
  const reads = [];
  const waits = [];
  let writes = 0;
  await proveLiveBootstrap(
    [
      approvedProfile.id,
      approvedProfile.approval.archiveIntegrity,
      reviewedCommit,
      "evidence.json",
    ],
    assertBootstrapMutationPreconditions,
    "bootstrap mutation target remained absent.",
    {
      catalog: approvedCatalog,
      assertionAttempts: 3,
      auditPackage: async () => {
        audits += 1;
        return auditEvidence(approvedProfile);
      },
      liveEvidence: async (_profile, _fetch, options) => {
        reads.push(options);
        return {
          deprecatedMessage: null,
          integrity: reads.length === 1 ? null : approvedProfile.approval.archiveIntegrity,
          metadata:
            reads.length === 1
              ? { versions: [], "dist-tags": {} }
              : bootstrapMetadata(approvedProfile),
        };
      },
      wait: async (milliseconds) => {
        waits.push(milliseconds);
      },
      writeEvidence: async () => {
        writes += 1;
      },
    },
  );
  assert.equal(audits, 1);
  assert.equal(reads.length, 2);
  assert.ok(reads.every((options) => options.attempts === 1 && options.retryNotFound === true));
  assert.deepEqual(waits, [5_000]);
  assert.equal(writes, 1);
});

test("mutation proof fails after bounded retries when registry metadata stays stale", async () => {
  let audits = 0;
  let reads = 0;
  const waits = [];
  let writes = 0;
  await assert.rejects(
    () =>
      proveLiveBootstrap(
        [
          approvedProfile.id,
          approvedProfile.approval.archiveIntegrity,
          reviewedCommit,
          "evidence.json",
        ],
        assertBootstrapMutationPreconditions,
        "bootstrap mutation target remained absent.",
        {
          catalog: approvedCatalog,
          assertionAttempts: 3,
          auditPackage: async () => {
            audits += 1;
            return auditEvidence(approvedProfile);
          },
          liveEvidence: async () => {
            reads += 1;
            return {
              deprecatedMessage: null,
              integrity: null,
              metadata: { versions: [], "dist-tags": {} },
            };
          },
          wait: async (milliseconds) => {
            waits.push(milliseconds);
          },
          writeEvidence: async () => {
            writes += 1;
          },
        },
      ),
    /registry versions/u,
  );
  assert.equal(audits, 1);
  assert.equal(reads, 3);
  assert.deepEqual(waits, [5_000, 5_000]);
  assert.equal(writes, 0);
});

test("npm signature audit uses the shared cross-platform command runner", async () => {
  const root = await mkdtemp(join(tmpdir(), "npm-bootstrap-runner-test-"));
  const calls = [];
  const expected = { invalid: [], missing: [], verified: [] };
  try {
    const result = await auditLivePackage(mcpProfile, root, {
      attempts: 1,
      availability: async () => {},
      runNpm: async (args, cwd, options) => {
        calls.push({ args, cwd, options });
        return {
          stderr: "",
          stdout: args[0] === "audit" ? JSON.stringify(expected) : "",
        };
      },
    });
    assert.deepEqual(result, expected);
    assert.deepEqual(
      calls.map(({ args }) => args[0]),
      ["install", "audit"],
    );
    assert.equal(calls[0].cwd, calls[1].cwd);
    assert.ok(calls.every(({ options }) => options.timeoutMs === 120_000));
    assert.deepEqual(await readdir(root), []);
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});

test("quarantine deprecates exact bytes but never substitutes for provenance", () => {
  const profile = approvedMcpCatalog().packages[0];
  const artifact = {
    localIntegrity: profile.approval.archiveIntegrity,
    packageMetadata: bootstrapMetadata(profile),
    profile,
    publishedIntegrity: profile.approval.archiveIntegrity,
  };
  assert.doesNotThrow(() => assertBootstrapQuarantineCandidate(artifact));
  assert.doesNotThrow(() =>
    assertBootstrapQuarantinePostconditions({
      ...artifact,
      deprecatedMessage: profile.deprecationMessage,
    }),
  );
  assert.throws(
    () =>
      assertBootstrapQuarantinePostconditions({
        ...artifact,
        deprecatedMessage: null,
      }),
    /exact deprecation message/u,
  );
  const missingProvenance = auditEvidence(profile);
  missingProvenance.missing.push({ name: profile.name });
  assert.throws(
    () =>
      assertBootstrapMutationPreconditions({
        ...artifact,
        auditEvidence: missingProvenance,
        expectedCommit: reviewedCommit,
      }),
    /bootstrap refused/u,
  );
});

test("quarantine postconditions retry a stale deprecation before writing evidence", async () => {
  const reads = [];
  const waits = [];
  let writes = 0;
  await proveQuarantine(
    [approvedProfile.id, approvedProfile.approval.archiveIntegrity, "evidence.json"],
    assertBootstrapQuarantinePostconditions,
    {
      catalog: approvedCatalog,
      assertionAttempts: 3,
      liveEvidence: async (_profile, _fetch, options) => {
        reads.push(options);
        return {
          deprecatedMessage: reads.length === 1 ? null : approvedProfile.deprecationMessage,
          integrity: approvedProfile.approval.archiveIntegrity,
          metadata: bootstrapMetadata(approvedProfile),
        };
      },
      wait: async (milliseconds) => {
        waits.push(milliseconds);
      },
      writeEvidence: async () => {
        writes += 1;
      },
    },
  );
  assert.equal(reads.length, 2);
  assert.ok(reads.every((options) => options.attempts === 1 && options.retryNotFound === true));
  assert.deepEqual(waits, [5_000]);
  assert.equal(writes, 1);
});

test("quarantine postconditions fail boundedly when deprecation stays stale", async () => {
  let reads = 0;
  const waits = [];
  let writes = 0;
  await assert.rejects(
    () =>
      proveQuarantine(
        [approvedProfile.id, approvedProfile.approval.archiveIntegrity, "evidence.json"],
        assertBootstrapQuarantinePostconditions,
        {
          catalog: approvedCatalog,
          assertionAttempts: 3,
          liveEvidence: async () => {
            reads += 1;
            return {
              deprecatedMessage: null,
              integrity: approvedProfile.approval.archiveIntegrity,
              metadata: bootstrapMetadata(approvedProfile),
            };
          },
          wait: async (milliseconds) => {
            waits.push(milliseconds);
          },
          writeEvidence: async () => {
            writes += 1;
          },
        },
      ),
    /exact deprecation message/u,
  );
  assert.equal(reads, 3);
  assert.deepEqual(waits, [5_000, 5_000]);
  assert.equal(writes, 0);
});

test("postconditions require exact registry state, deprecation, signature audit, and provenance", () => {
  const profile = approvedMcpCatalog().packages[0];
  const input = {
    auditEvidence: auditEvidence(profile),
    deprecatedMessage: profile.deprecationMessage,
    expectedCommit: reviewedCommit,
    localIntegrity: profile.approval.archiveIntegrity,
    packageMetadata: bootstrapMetadata(profile),
    profile,
    publishedIntegrity: profile.approval.archiveIntegrity,
  };
  assert.doesNotThrow(() => assertBootstrapPostconditions(input));
  const bootstrapOnly = structuredClone(input);
  delete bootstrapOnly.packageMetadata["dist-tags"].latest;
  assert.doesNotThrow(() => assertBootstrapPostconditions(bootstrapOnly));
  for (const mutation of [
    (value) => {
      value.deprecatedMessage = "different deprecation";
    },
    (value) => {
      value.expectedCommit = "c".repeat(40);
    },
    (value) => {
      value.auditEvidence.invalid.push({ name: profile.name });
    },
    (value) => {
      value.packageMetadata["dist-tags"].latest = "0.0.1";
    },
  ]) {
    const value = structuredClone(input);
    mutation(value);
    assert.throws(() => assertBootstrapPostconditions(value), /bootstrap refused/u);
  }
});

test("quarantine accepts both registry-created tag shapes but rejects conflicting tags", () => {
  const profile = approvedMcpCatalog().packages[0];
  const input = {
    deprecatedMessage: profile.deprecationMessage,
    localIntegrity: profile.approval.archiveIntegrity,
    packageMetadata: bootstrapMetadata(profile),
    profile,
    publishedIntegrity: profile.approval.archiveIntegrity,
  };
  assert.doesNotThrow(() => assertBootstrapQuarantineCandidate(input));
  assert.doesNotThrow(() => assertBootstrapQuarantinePostconditions(input));
  const bootstrapOnly = structuredClone(input);
  delete bootstrapOnly.packageMetadata["dist-tags"].latest;
  assert.doesNotThrow(() => assertBootstrapQuarantineCandidate(bootstrapOnly));
  assert.doesNotThrow(() => assertBootstrapQuarantinePostconditions(bootstrapOnly));
  for (const mutation of [
    (value) => {
      value.packageMetadata["dist-tags"].latest = "0.0.1";
    },
    (value) => {
      value.packageMetadata["dist-tags"].foreign = profile.bootstrapVersion;
    },
    (value) => {
      delete value.packageMetadata["dist-tags"].bootstrap;
    },
  ]) {
    const value = structuredClone(input);
    mutation(value);
    assert.throws(() => assertBootstrapQuarantineCandidate(value), /bootstrap refused/u);
  }
});

test("postconditions retry stale registry metadata until the exact deprecation converges", async () => {
  let audits = 0;
  const reads = [];
  const waits = [];
  let written;
  await proveLiveBootstrap(
    [
      approvedProfile.id,
      approvedProfile.approval.archiveIntegrity,
      reviewedCommit,
      "evidence.json",
    ],
    assertBootstrapPostconditions,
    "published bootstrap package remained absent.",
    {
      catalog: approvedCatalog,
      assertionAttempts: 3,
      auditPackage: async () => {
        audits += 1;
        return auditEvidence(approvedProfile);
      },
      liveEvidence: async (_profile, _fetch, options) => {
        reads.push(options);
        return {
          deprecatedMessage: reads.length === 1 ? null : approvedProfile.deprecationMessage,
          integrity: approvedProfile.approval.archiveIntegrity,
          metadata: bootstrapMetadata(approvedProfile),
        };
      },
      wait: async (milliseconds) => {
        waits.push(milliseconds);
      },
      writeEvidence: async (_path, value) => {
        written = value;
      },
    },
  );
  assert.equal(audits, 1);
  assert.equal(reads.length, 2);
  assert.ok(reads.every((options) => options.attempts === 1 && options.retryNotFound === true));
  assert.deepEqual(waits, [5_000]);
  assert.equal(JSON.parse(written).live.deprecationMatches, true);
});

test("postconditions fail after the bounded attempts when registry metadata stays stale", async () => {
  let audits = 0;
  let reads = 0;
  const waits = [];
  let writes = 0;
  await assert.rejects(
    () =>
      proveLiveBootstrap(
        [
          approvedProfile.id,
          approvedProfile.approval.archiveIntegrity,
          reviewedCommit,
          "evidence.json",
        ],
        assertBootstrapPostconditions,
        "published bootstrap package remained absent.",
        {
          catalog: approvedCatalog,
          assertionAttempts: 3,
          auditPackage: async () => {
            audits += 1;
            return auditEvidence(approvedProfile);
          },
          liveEvidence: async () => {
            reads += 1;
            return {
              deprecatedMessage: null,
              integrity: approvedProfile.approval.archiveIntegrity,
              metadata: bootstrapMetadata(approvedProfile),
            };
          },
          wait: async (milliseconds) => {
            waits.push(milliseconds);
          },
          writeEvidence: async () => {
            writes += 1;
          },
        },
      ),
    /exact deprecation message/u,
  );
  assert.equal(audits, 1);
  assert.equal(reads, 3);
  assert.deepEqual(waits, [5_000, 5_000]);
  assert.equal(writes, 0);
});

test("release policy blocks a package transition until approved baseline exists", () => {
  const candidateCatalog = candidateMcpCatalog();
  const candidate = candidateCatalog.packages[0];
  assert.throws(
    () =>
      assertBootstrapReleasePolicy(
        releaseState(candidate, "0.0.0"),
        [{ name: candidate.name, versions: [] }],
        candidateCatalog,
      ),
    /reviewed bootstrap approval/u,
  );
  assert.throws(
    () =>
      assertBootstrapReleasePolicy(
        releaseState(candidate, "0.1.0"),
        [{ name: candidate.name, versions: [] }],
        candidateCatalog,
      ),
    /reviewed bootstrap approval/u,
  );

  const approvedCatalogFixture = approvedMcpCatalog();
  const profile = approvedCatalogFixture.packages[0];
  assert.throws(
    () =>
      assertBootstrapReleasePolicy(
        releaseState(profile, "0.0.0"),
        [{ name: profile.name, versions: [] }],
        approvedCatalogFixture,
      ),
    /immutable 0\.0\.0 npm baseline/u,
  );
  assert.throws(
    () =>
      assertBootstrapReleasePolicy(
        releaseState(profile, "0.1.0"),
        [{ name: profile.name, versions: [] }],
        approvedCatalogFixture,
      ),
    /immutable 0\.0\.0 npm baseline/u,
  );
  assert.doesNotThrow(() =>
    assertBootstrapReleasePolicy(
      releaseState(profile, "0.1.0"),
      [{ name: profile.name, versions: ["0.0.0"] }],
      approvedCatalogFixture,
    ),
  );
});

test("ordinary release proves full bootstrap evidence before registry reads or writes", async () => {
  const state = {
    inventory: { metadata: ["README.md", "config.json"], pending: [], unexpected: [] },
    packages: { private: [], public: [{ manifestBytes: "{}", name: "fixture", version: "1.0.0" }] },
    preState: undefined,
  };
  const events = [];
  await assert.rejects(
    () =>
      releasePublishMain({
        inspectReleaseState: async () => state,
        publishOrdered: async () => {
          events.push("publish");
        },
        verifyBootstrapBaselines: async () => {
          events.push("bootstrap");
          throw new Error("baseline proof failed");
        },
        verifyRegistry: async () => {
          events.push("registry");
        },
      }),
    /baseline proof failed/u,
  );
  assert.deepEqual(events, ["bootstrap"]);
});

test("ordinary release baseline proof never skips a historical bootstrap manifest", async () => {
  const value = structuredClone(approvedMcpCatalog());
  value.packages[0].state = "historical";
  const catalog = parseBootstrapCatalog(value);
  const profile = catalog.packages[0];
  let audits = 0;
  let fetches = 0;
  await assert.rejects(
    () =>
      verifyReleaseBootstrapBaselines({
        auditPackage: async () => {
          audits += 1;
          return auditEvidence(profile);
        },
        catalog,
        fetchImplementation: async () => {
          fetches += 1;
          return new Response(
            JSON.stringify({
              versions: {
                "0.0.0": {
                  deprecated: profile.deprecationMessage,
                  dist: { integrity: integrity(Buffer.from("foreign archive")) },
                },
              },
              "dist-tags": { bootstrap: "0.0.0", latest: "0.0.0" },
            }),
            { status: 200 },
          );
        },
        observationOptions: { attempts: 1, wait: async () => {} },
        readManifest: async () => ({ name: profile.name, version: profile.bootstrapVersion }),
      }),
    /does not match reviewed immutable evidence/u,
  );
  assert.equal(audits, 1);
  assert.equal(fetches, 2);
});

test("live baseline verification distinguishes absent, unknown, conflict, and verified evidence", async () => {
  const catalog = approvedMcpCatalog();
  const profile = catalog.packages[0];
  const packument = {
    versions: {
      "0.0.0": {
        deprecated: profile.deprecationMessage,
        dist: { integrity: profile.approval.archiveIntegrity },
      },
      "0.1.0": { dist: { integrity: integrity(Buffer.from("release")) } },
    },
    "dist-tags": { bootstrap: "0.0.0", latest: "0.1.0" },
  };
  const common = {
    auditPackage: async () => auditEvidence(profile),
    catalog,
    observationOptions: { attempts: 3, wait: async () => {} },
    readManifest: async () => ({ name: profile.name, version: "0.1.0" }),
  };
  assert.deepEqual(
    await verifyLiveBootstrapBaselines({
      ...common,
      fetchImplementation: async () => new Response(JSON.stringify(packument), { status: 200 }),
    }),
    [`${profile.name}@0.0.0`],
  );

  await assert.rejects(
    () =>
      verifyLiveBootstrapBaselines({
        ...common,
        fetchImplementation: async () => new Response("not found", { status: 404 }),
      }),
    /baseline is absent/u,
  );

  let attempts = 0;
  await assert.rejects(
    () =>
      verifyLiveBootstrapBaselines({
        ...common,
        fetchImplementation: async () => {
          attempts += 1;
          return new Response("unavailable", { status: 503 });
        },
      }),
    /remained unknown/u,
  );
  assert.equal(attempts, 3);

  const conflict = structuredClone(packument);
  delete conflict.versions["0.0.0"];
  await assert.rejects(
    () =>
      verifyLiveBootstrapBaselines({
        ...common,
        fetchImplementation: async () => new Response(JSON.stringify(conflict), { status: 200 }),
      }),
    /baseline is missing/u,
  );
});

test("release baseline proof audits before its fresh mutable registry snapshot", async () => {
  const catalog = approvedMcpCatalog();
  const profile = catalog.packages[0];
  const events = [];
  let registryReads = 0;
  await assert.rejects(
    () =>
      verifyReleaseBootstrapBaselines({
        auditPackage: async () => {
          events.push("audit");
          return auditEvidence(profile);
        },
        catalog,
        fetchImplementation: async () => {
          registryReads += 1;
          events.push(registryReads === 1 ? "initial-registry-read" : "fresh-registry-read");
          return new Response(
            JSON.stringify({
              versions: {
                "0.0.0": {
                  deprecated: profile.deprecationMessage,
                  dist: { integrity: profile.approval.archiveIntegrity },
                },
              },
              "dist-tags":
                registryReads === 1
                  ? { bootstrap: "0.0.0", latest: "0.1.0" }
                  : { bootstrap: "0.1.0", latest: "0.1.0" },
            }),
            { status: 200 },
          );
        },
        observationOptions: { attempts: 1, wait: async () => {} },
        readManifest: async () => ({ name: profile.name, version: "0.1.0" }),
      }),
    /bootstrap tag does not resolve/u,
  );
  assert.deepEqual(events, ["initial-registry-read", "audit", "fresh-registry-read"]);
});

test("live baseline verification blocks a candidate before network access", async () => {
  const catalog = candidateMcpCatalog();
  const candidate = catalog.packages[0];
  let fetched = false;
  await assert.rejects(
    () =>
      verifyLiveBootstrapBaselines({
        catalog,
        fetchImplementation: async () => {
          fetched = true;
          return new Response("not found", { status: 404 });
        },
        readManifest: async () => ({ name: candidate.name, version: "0.1.0" }),
      }),
    /before reviewed bootstrap approval/u,
  );
  assert.equal(fetched, false);
});

function compatibilityCatalog(state = "candidate") {
  const value = structuredClone(approvedMcpCatalog());
  const pending = structuredClone(bootstrapPackageById("release-checks"));
  pending.state = state;
  pending.approval = state === "candidate" ? null : structuredClone(mcpProfile.approval);
  delete pending.providerPlaceholder;
  delete pending.recovery;
  value.packages = [structuredClone(authoringProfile), pending, ...value.packages];
  return parseBootstrapCatalog(value);
}

test("historical compatibility preserves every old baseline through admission and approval staging", async () => {
  for (const state of ["candidate", "approved"]) {
    const catalog = compatibilityCatalog(state);
    const pending = catalog.packages[1];
    const events = [];
    const result = await verifyPublishedCompatibilityBootstrapBaselines({
      auditPackage: async (profile) => {
        events.push(`audit:${profile.name}`);
        assert.notEqual(profile.name, pending.name);
        return auditEvidence(profile);
      },
      catalog,
      fetchImplementation: async (url) => {
        const name = decodeURIComponent(new URL(url).pathname.slice(1));
        const profile = catalog.packages.find((entry) => entry.name === name);
        assert.notEqual(name, pending.name);
        events.push(`registry:${name}`);
        return new Response(
          JSON.stringify({
            versions: {
              "0.0.0": {
                deprecated: profile.deprecationMessage,
                dist: { integrity: profile.approval.archiveIntegrity },
              },
            },
            "dist-tags": { bootstrap: "0.0.0", latest: "1.0.0" },
          }),
          { status: 200 },
        );
      },
      observationOptions: { attempts: 1, wait: async () => {} },
      readManifest: async (path) => {
        const profile = catalog.packages.find((entry) => resolve(entry.manifestPath) === path);
        events.push(`manifest:${profile.name}`);
        return { name: profile.name, version: profile.name === pending.name ? "0.0.0" : "1.0.0" };
      },
    });
    const oldProfiles = catalog.packages.filter((profile) => profile.name !== pending.name);
    assert.deepEqual(result, {
      pending: [`${pending.name}@0.0.0`],
      verified: oldProfiles.map((profile) => `${profile.name}@0.0.0`),
    });
    assert.deepEqual(
      events.slice(0, 3),
      catalog.packages.map((profile) => `manifest:${profile.name}`),
    );
    assert.deepEqual(
      events.filter((entry) => entry.startsWith("audit:")),
      oldProfiles.map((profile) => `audit:${profile.name}`),
    );
    assert.equal(
      events.filter((entry) => entry.startsWith("registry:")).length,
      oldProfiles.length * 2,
    );
    assert.equal(
      Object.isFrozen(result) &&
        Object.isFrozen(result.pending) &&
        Object.isFrozen(result.verified),
      true,
    );
  }
});

test("historical compatibility rejects advanced or malformed pending candidates before qualification IO", async () => {
  const catalog = compatibilityCatalog();
  const pending = catalog.packages[1];
  for (const manifest of [
    { name: pending.name, version: "0.1.0" },
    { name: "wrong-package", version: "0.0.0" },
    { name: pending.name, version: null },
    { name: pending.name },
    null,
  ]) {
    const io = [];
    await assert.rejects(
      () =>
        verifyPublishedCompatibilityBootstrapBaselines({
          auditPackage: async () => {
            io.push("audit");
          },
          catalog,
          fetchImplementation: async () => {
            io.push("registry");
          },
          readManifest: async (path) =>
            path === resolve(pending.manifestPath)
              ? manifest
              : {
                  name: catalog.packages.find((profile) => resolve(profile.manifestPath) === path)
                    .name,
                  version: "1.0.0",
                },
        }),
      /bootstrap catalog identity|unapproved 0\.0\.0 bootstrap identity/u,
    );
    assert.deepEqual(io, []);
  }
  const malformed = structuredClone(catalog);
  malformed.packages[1].approval = structuredClone(mcpProfile.approval);
  await assert.rejects(
    () =>
      verifyPublishedCompatibilityBootstrapBaselines({
        catalog: malformed,
        readManifest: async (path) => ({
          name: catalog.packages.find((profile) => resolve(profile.manifestPath) === path).name,
          version: "0.0.0",
        }),
      }),
    /unapproved 0\.0\.0 bootstrap identity/u,
  );
});

test("compatibility staging never relaxes default, full-baseline, release-subset or CLI approval holds", async () => {
  const catalog = compatibilityCatalog();
  const old = catalog.packages[0];
  const io = [];
  const options = {
    auditPackage: async () => {
      io.push("audit");
    },
    catalog,
    fetchImplementation: async () => {
      io.push("registry");
    },
    readManifest: async () => {
      io.push("manifest");
    },
  };
  assert.throws(
    () => assertBootstrapReleaseApprovals(catalog),
    /before reviewed bootstrap approval/u,
  );
  for (const verify of [
    () => verifyLiveBootstrapBaselines(options),
    () => verifyLiveBootstrapBaselines({ ...options, requireAllBaselines: true }),
    () => verifyReleaseBootstrapBaselines(options),
    () => verifyReleaseBootstrapBaselines({ ...options, releaseVersions: { [old.name]: "1.0.1" } }),
    () => verifyReleaseBootstrapBaselines({ ...options, releaseState: releaseState(old, "1.0.1") }),
    () =>
      bootstrapCliMain(["check-release"], {
        ...options,
        plannedReleaseVersions: { [old.name]: "1.0.1" },
      }),
  ]) {
    await assert.rejects(verify, /before reviewed bootstrap approval/u);
  }
  assert.deepEqual(io, []);
  await assert.rejects(
    () =>
      verifyLiveBootstrapBaselines({
        catalog: approvedMcpCatalog(),
        fetchImplementation: async () => new Response("not found", { status: 404 }),
        observationOptions: { attempts: 1, wait: async () => {} },
        readManifest: async () => ({ name: mcpProfile.name, version: "0.0.0" }),
        requireAllBaselines: true,
      }),
    /baseline is absent/u,
  );
});

test("optional bootstrap dependencies require a disjoint exact reviewed map", async () => {
  const { assertOptionalDependencyManifest } =
    await import("../scripts/npm-package-bootstrap-catalog.mjs");
  const value = JSON.parse(
    await readFile(
      new URL("../architecture/foundation/npm-package-bootstrap.json", import.meta.url),
      "utf8",
    ),
  );
  const entry = value.packages[0];
  entry.optionalDependencies = [{ name: "bun", version: "1.4.3", specifier: "catalog:" }];
  const profile = parseBootstrapCatalog(value).packages[0];
  assert.doesNotThrow(() =>
    assertOptionalDependencyManifest(profile, { optionalDependencies: { bun: "catalog:" } }),
  );
  assert.doesNotThrow(() =>
    assertOptionalDependencyManifest(profile, { optionalDependencies: { bun: "1.4.3" } }, true),
  );
  for (const actual of [undefined, {}, { bun: "^1.4.3" }, { bun: "1.4.3", extra: "1.0.0" }]) {
    assert.throws(
      () => assertOptionalDependencyManifest(profile, { optionalDependencies: actual }, true),
      /optionalDependencies/u,
    );
  }
  assert.throws(
    () => assertOptionalDependencyManifest({ dependencies: [] }, { optionalDependencies: {} }),
    /unreviewed/u,
  );
  for (const optional of [
    [],
    [{ name: "bun", version: "^1.4.3", specifier: "catalog:" }],
    [...entry.optionalDependencies, ...entry.optionalDependencies],
  ]) {
    const changed = structuredClone(value);
    changed.packages[0].optionalDependencies = optional;
    assert.throws(() => parseBootstrapCatalog(changed), /optionalDependencies/u);
  }
  const overlap = structuredClone(value);
  overlap.packages[0].dependencies = entry.optionalDependencies;
  assert.throws(() => parseBootstrapCatalog(overlap), /disjoint/u);
});

const fetchManifest = (optionalDependencies) => async () => ({
  status: 200,
  ok: true,
  json: async () => ({ versions: { "0.0.0": { optionalDependencies } }, "dist-tags": {} }),
});

test("optional bootstrap maps bind source manifests and registry observations", async () => {
  const { liveDependencyVersions, livePackageEvidence } =
    await import("../scripts/npm-package-bootstrap-registry.mjs");
  const profile = {
    ...authoringProfile,
    optionalDependencies: [{ name: "bun", version: "1.4.3", specifier: "catalog:" }],
  };
  const source = historicalAuthoringManifest();
  source.optionalDependencies = { bun: "catalog:" };
  assert.doesNotThrow(() => assertWorkspaceManifestMatchesProfile(profile, source));
  source.optionalDependencies.bun = "^1.4.3";
  assert.throws(
    () => assertWorkspaceManifestMatchesProfile(profile, source),
    /optionalDependencies/u,
  );
  const requested = [];
  const versions = await liveDependencyVersions(profile, async (url) => {
    requested.push(String(url));
    return {
      status: 200,
      ok: true,
      json: async () => ({
        versions: Object.fromEntries(
          [...profile.dependencies, ...profile.optionalDependencies].map(({ version }) => [
            version,
            {},
          ]),
        ),
      }),
    };
  });
  assert.equal(versions.bun, "1.4.3");
  assert.ok(requested.some((url) => url.endsWith("/bun")));
  await assert.doesNotReject(() => livePackageEvidence(profile, fetchManifest({ bun: "1.4.3" })));
  await assert.rejects(
    () => livePackageEvidence(profile, fetchManifest({ bun: "^1.4.3" })),
    /optionalDependencies/u,
  );
  await assert.rejects(
    () => livePackageEvidence(authoringProfile, fetchManifest({})),
    /unreviewed/u,
  );
});
