import assert from "node:assert/strict";
import { createHash } from "node:crypto";

export const historicalSources = [
  {
    version: "11.18.0",
    commit: "925c33d78009b81503058d1c1f5a8c2978175ed2",
    retainedIntegrity: null,
  },
  {
    version: "11.20.0",
    commit: "ebc48abdc5510fa9bf9c0d3bc3be93ae2580d13c",
    retainedIntegrity:
      "sha512-mm8zCpW2ZEbqCI+vFSFAWooB8H/ecSTMmVjf7VLUu0NnN+ZbCPhfN7Rvy6N1CSVYrFEmK4FoRLIvY0Bu0Wa/7g==",
  },
] as const;
const provenanceType = "https://slsa.dev/provenance/v1";
export type HistoricalSource = (typeof historicalSources)[number];

export function record(value: unknown): Record<string, unknown> {
  assert.ok(value !== null && typeof value === "object" && !Array.isArray(value));
  return value as Record<string, unknown>;
}
export function array(value: unknown): readonly unknown[] {
  assert.ok(Array.isArray(value));
  return value;
}
export function textValue(value: unknown): string {
  assert.ok(typeof value === "string");
  return value;
}
export function digest(bytes: Uint8Array, algorithm: "sha1" | "sha256" | "sha512"): string {
  return createHash(algorithm).update(bytes).digest("hex");
}
export function leafDigest(bytes: Uint8Array) {
  return { bytes: bytes.length, sha256: digest(bytes, "sha256") };
}
export function base64(value: unknown): Buffer {
  const text = textValue(value);
  const bytes = Buffer.from(text, "base64");
  assert.equal(bytes.toString("base64"), text);
  return bytes;
}

export function assertStatementSubject(value: unknown, version: string, sha512: string) {
  const statement = record(value);
  const subjects = array(statement["subject"]);
  assert.equal(subjects.length, 1);
  const subject = record(subjects[0]);
  assert.equal(subject["name"], "pkg:npm/pnpm@" + version);
  assert.deepEqual(record(subject["digest"]), { sha512 });
  return statement;
}

export function assertProvenanceClaims(value: unknown, source: HistoricalSource) {
  const statement = record(value);
  assert.equal(statement["_type"], "https://in-toto.io/Statement/v1");
  assert.equal(statement["predicateType"], provenanceType);
  const predicate = record(statement["predicate"]);
  const definition = record(predicate["buildDefinition"]);
  assert.equal(
    definition["buildType"],
    "https://slsa-framework.github.io/github-actions-buildtypes/workflow/v1",
  );
  assert.deepEqual(record(record(definition["externalParameters"])["workflow"]), {
    ref: "refs/tags/v" + source.version,
    repository: "https://github.com/pnpm/pnpm",
    path: ".github/workflows/release.yml",
  });
  assert.deepEqual(array(definition["resolvedDependencies"]), [
    {
      uri: "git+https://github.com/pnpm/pnpm@refs/tags/v" + source.version,
      digest: { gitCommit: source.commit },
    },
  ]);
  const details = record(predicate["runDetails"]);
  assert.equal(
    record(details["builder"])["id"],
    "https://github.com/actions/runner/github-hosted",
  );
  const invocation = textValue(record(details["metadata"])["invocationId"]);
  assert.match(
    invocation,
    /^https:\/\/github\.com\/pnpm\/pnpm\/actions\/runs\/[1-9][0-9]*\/attempts\/[1-9][0-9]*$/u,
  );
  return invocation;
}

export function assertVerifiedOid(
  identity: Record<string, unknown>,
  modern: string,
  legacy: string,
  expected: { readonly modern: string; readonly legacy: string },
): void {
  const oidValues = array(identity["oids"]).map(record);
  let observed = 0;
  for (const [oid, derEncoded, value] of [
    [modern, true, expected.modern],
    [legacy, false, expected.legacy],
  ] as const) {
    const entries = oidValues.filter((entry) => {
      const id = array(record(entry["oid"])["id"]);
      return id.join(".") === oid;
    });
    assert.ok(entries.length <= 1);
    if (entries.length === 0) continue;
    observed += 1;
    const expectedBytes = Buffer.from(value);
    assert.ok(expectedBytes.length < 128);
    const bytes = derEncoded
      ? Buffer.concat([Buffer.from([0x0c, expectedBytes.length]), expectedBytes])
      : expectedBytes;
    assert.ok(Buffer.isBuffer(entries[0]?.["value"]));
    assert.deepEqual(entries[0]?.["value"], bytes);
  }
  assert.ok(observed > 0, "Verified signer lacks the required source identity extension.");
}
