import assert from "node:assert/strict";
import test from "node:test";
import {
  assertProvenanceClaims,
  assertStatementSubject,
  assertVerifiedOid,
  historicalSources,
} from "./historical-pnpm-artifact-claims.ts";

const source = historicalSources[0];
const sha512 = "a".repeat(128);
function statement() {
  return {
    _type: "https://in-toto.io/Statement/v1",
    subject: [{ name: "pkg:npm/pnpm@" + source.version, digest: { sha512 } }],
    predicateType: "https://slsa.dev/provenance/v1",
    predicate: {
      buildDefinition: {
        buildType: "https://slsa-framework.github.io/github-actions-buildtypes/workflow/v1",
        externalParameters: {
          workflow: {
            ref: "refs/tags/v" + source.version,
            repository: "https://github.com/pnpm/pnpm",
            path: ".github/workflows/release.yml",
          },
        },
        resolvedDependencies: [
          {
            uri: "git+https://github.com/pnpm/pnpm@refs/tags/v" + source.version,
            digest: { gitCommit: String(source.commit) },
          },
        ],
      },
      runDetails: {
        builder: { id: "https://github.com/actions/runner/github-hosted" },
        metadata: { invocationId: "https://github.com/pnpm/pnpm/actions/runs/123/attempts/1" },
      },
    },
  };
}

test("exact package subject and pinned release claims are admitted", () => {
  const value = statement();
  assert.equal(assertStatementSubject(value, source.version, sha512), value);
  assert.equal(
    assertProvenanceClaims(value, source),
    "https://github.com/pnpm/pnpm/actions/runs/123/attempts/1",
  );
});

test("subject census, package identity and actual archive digest are closed", () => {
  const wrongName = statement();
  wrongName.subject[0]!.name = "pkg:npm/other@" + source.version;
  assert.throws(() => assertStatementSubject(wrongName, source.version, sha512));
  const wrongDigest = statement();
  wrongDigest.subject[0]!.digest.sha512 = "b".repeat(128);
  assert.throws(() => assertStatementSubject(wrongDigest, source.version, sha512));
  const extra = statement();
  extra.subject.push({ name: "pkg:npm/pnpm@" + source.version, digest: { sha512 } });
  assert.throws(() => assertStatementSubject(extra, source.version, sha512));
  assert.throws(() => assertStatementSubject({ subject: [] }, source.version, sha512));
});

test("release claims refuse a different repository, workflow, ref or source commit", () => {
  for (const mutate of [
    (value: ReturnType<typeof statement>) => {
      value.predicate.buildDefinition.externalParameters.workflow.repository =
        "https://github.com/pnpm/other";
    },
    (value: ReturnType<typeof statement>) => {
      value.predicate.buildDefinition.externalParameters.workflow.path = ".github/workflows/other.yml";
    },
    (value: ReturnType<typeof statement>) => {
      value.predicate.buildDefinition.externalParameters.workflow.ref = "refs/heads/main";
    },
    (value: ReturnType<typeof statement>) => {
      value.predicate.buildDefinition.resolvedDependencies[0]!.digest.gitCommit = "b".repeat(40);
    },
    (value: ReturnType<typeof statement>) => {
      value.predicate.buildDefinition.resolvedDependencies[0]!.uri =
        "git+https://github.com/pnpm/pnpm@refs/heads/main";
    },
  ]) {
    const value = statement();
    mutate(value);
    assert.throws(() => assertProvenanceClaims(value, source));
  }
});

test("provenance type, builder and invocation origin are required", () => {
  for (const mutate of [
    (value: ReturnType<typeof statement>) => { value._type = "https://in-toto.io/Statement/v0.1"; },
    (value: ReturnType<typeof statement>) => { value.predicateType = "https://example.test/predicate"; },
    (value: ReturnType<typeof statement>) => {
      value.predicate.buildDefinition.buildType = "https://example.test/build";
    },
    (value: ReturnType<typeof statement>) => {
      value.predicate.runDetails.builder.id = "https://example.test/builder";
    },
    (value: ReturnType<typeof statement>) => {
      value.predicate.runDetails.metadata.invocationId =
        "https://github.com/pnpm/other/actions/runs/123/attempts/1";
    },
  ]) {
    const value = statement();
    mutate(value);
    assert.throws(() => assertProvenanceClaims(value, source));
  }
});

const modern = "1.3.6.1.4.1.57264.1.12";
const legacy = "1.3.6.1.4.1.57264.1.5";
const expected = { modern: "https://github.com/pnpm/pnpm", legacy: "pnpm/pnpm" };
function oid(id: string, value: string, derEncoded: boolean) {
  const bytes = Buffer.from(value);
  return {
    oid: { id: id.split(".").map(Number) },
    value: derEncoded ? Buffer.concat([Buffer.from([0x0c, bytes.length]), bytes]) : bytes,
  };
}
test("verified modern and legacy source extensions retain their exact encodings", () => {
  for (const oids of [
    [oid(modern, expected.modern, true)],
    [oid(legacy, expected.legacy, false)],
    [oid(modern, expected.modern, true), oid(legacy, expected.legacy, false)],
  ]) assert.doesNotThrow(() => assertVerifiedOid({ oids }, modern, legacy, expected));
});

test("missing, duplicate, mismatched and incorrectly encoded signer extensions are refused", () => {
  for (const oids of [
    [],
    [oid(modern, expected.modern, true), oid(modern, expected.modern, true)],
    [oid(modern, expected.modern, true), oid(legacy, "pnpm/other", false)],
    [oid(modern, expected.modern, false)],
    [oid(legacy, expected.legacy, true)],
  ]) assert.throws(() => assertVerifiedOid({ oids }, modern, legacy, expected));
});
