import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import test from "node:test";
import { promisify } from "node:util";

import {
  canonicalJson,
  createEvidenceIdentity,
  currentHeadSha,
  materializeValidatedRawCoverage,
  sha256,
  parseCoverageEvidenceArguments,
  readBoundedRegularFile,
  requireContainedRealDirectory,
  validateCoverageEvidenceSet,
  writeShardEvidence,
} from "../scripts/coverage-evidence.mjs";
import { parseTestShardArguments, selectTestShardPaths } from "../scripts/run-test-shard.mjs";
import { validateTestManifests } from "../scripts/check-test-manifests.mjs";

const headSha = await currentHeadSha();
const executeFile = promisify(execFile);
const repositoryRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const testManifest = await validateTestManifests();

async function evidenceSet() {
  const root = await mkdtemp(join(tmpdir(), "foundation-coverage-evidence-test-"));
  for (const shardId of ["1", "2", "3", "4", "5", "6", "7", "8"]) {
    const artifact = join(root, `coverage-evidence-${headSha}-shard-${shardId}`);
    const raw = join(artifact, "raw");
    await mkdir(raw, { recursive: true });
    const tests = testManifest.coverageShards.get(shardId);
    for (const [index, testPath] of tests.entries()) {
      const processId = index === 0 ? shardId : `${shardId}${index}`;
      const testUrl = pathToFileURL(join(repositoryRoot, ...testPath.split("/"))).href;
      await writeFile(
        join(raw, `coverage-${processId}-1-0.json`),
        `${JSON.stringify({ result: [{ functions: [], url: testUrl }], timestamp: Number(shardId) * 1000 + index })}\n`,
      );
    }
    await writeShardEvidence({ directory: artifact, headSha, shardId });
  }
  return root;
}

async function padRawShard(root, shardId, fileCount) {
  const artifact = join(root, `coverage-evidence-${headSha}-shard-${shardId}`);
  const raw = join(artifact, "raw");
  const names = (await readdir(raw)).toSorted().slice(0, fileCount);
  assert.equal(names.length, fileCount);
  for (const name of names) {
    const path = join(raw, name);
    const source = await readFile(path, "utf8");
    // JSON whitespace preserves the existing worker report and test identity.
    await writeFile(path, source.padEnd(14 * 1024 * 1024, " "));
  }
  return artifact;
}

async function rewriteEvidence(path, mutate) {
  const evidence = JSON.parse(await readFile(path, "utf8"));
  mutate(evidence);
  evidence.evidenceDigest = sha256(
    canonicalJson({
      schemaVersion: evidence.schemaVersion,
      identity: evidence.identity,
      shard: evidence.shard,
      rawFiles: evidence.rawFiles,
    }),
  );
  await writeFile(path, `${JSON.stringify(evidence, null, 2)}\n`);
}

async function rewriteRawArtifact(root, shardId, mutate) {
  const artifact = join(root, `coverage-evidence-${headSha}-shard-${shardId}`);
  const evidencePath = join(artifact, "evidence.json");
  const evidence = JSON.parse(await readFile(evidencePath, "utf8"));
  const digests = new Map();
  for (const record of evidence.rawFiles) {
    const path = join(artifact, record.path);
    const report = JSON.parse(await readFile(path, "utf8"));
    mutate(report, record);
    const bytes = Buffer.from(`${JSON.stringify(report)}\n`);
    await writeFile(path, bytes);
    digests.set(record.path, { sha256: sha256(bytes), size: bytes.byteLength });
  }
  await rewriteEvidence(evidencePath, (sidecar) => {
    for (const record of sidecar.rawFiles) {
      Object.assign(record, digests.get(record.path));
    }
  });
}

async function pairedEvidenceSet() {
  const root = await evidenceSet();
  for (const shardId of ["1", "2", "3", "4", "5", "6", "7", "8"]) {
    const producer = Number(shardId) % 2 === 1 ? "a" : "b";
    await rewriteRawArtifact(root, shardId, (report, record) => {
      report.result[0].url = pathToFileURL(join(repositoryRoot, producer, record.test)).href;
    });
  }
  return root;
}

test("coverage identity is deterministic across object insertion order", () => {
  const values = {
    configDigest: `sha256:${"b".repeat(64)}`,
    headSha,
    nodeVersion: "24.18.0",
    testManifestDigest: `sha256:${"c".repeat(64)}`,
    toolVersion: "12.0.0",
  };
  const identity = createEvidenceIdentity(values);
  const reordered = createEvidenceIdentity({
    toolVersion: values.toolVersion,
    testManifestDigest: values.testManifestDigest,
    nodeVersion: values.nodeVersion,
    headSha: values.headSha,
    configDigest: values.configDigest,
  });
  assert.equal(canonicalJson(identity), canonicalJson(reordered));
});

test("coverage evidence requires the complete exact shard set", async (context) => {
  const root = await evidenceSet();
  context.after(() => rm(root, { force: true, recursive: true }));
  const valid = await validateCoverageEvidenceSet({ headSha, inputDirectory: root });
  assert.equal(valid.artifacts.length, 8);

  await rm(join(root, `coverage-evidence-${headSha}-shard-8`), {
    force: true,
    recursive: true,
  });
  await assert.rejects(
    validateCoverageEvidenceSet({ headSha, inputDirectory: root }),
    /artifact set must be exactly/u,
  );
});

test("coverage evidence rejects a claimed SHA that is not checked out", async (context) => {
  const root = await evidenceSet();
  context.after(() => rm(root, { force: true, recursive: true }));
  await assert.rejects(
    validateCoverageEvidenceSet({ headSha: "b".repeat(40), inputDirectory: root }),
    /differs from the checked-out Git HEAD/u,
  );
});

test("coverage evidence rejects mixed identity and duplicate artifact claims", async (context) => {
  const root = await evidenceSet();
  context.after(() => rm(root, { force: true, recursive: true }));
  const secondSidecar = join(root, `coverage-evidence-${headSha}-shard-2`, "evidence.json");
  await rewriteEvidence(secondSidecar, (evidence) => {
    evidence.identity.headSha = "b".repeat(40);
  });
  await assert.rejects(
    validateCoverageEvidenceSet({ headSha, inputDirectory: root }),
    /mixed identity/u,
  );

  await rewriteEvidence(secondSidecar, (evidence) => {
    evidence.identity.headSha = headSha;
    evidence.shard.id = "1";
  });
  await assert.rejects(
    validateCoverageEvidenceSet({ headSha, inputDirectory: root }),
    /claims shard 1/u,
  );
});

test("coverage evidence rejects raw V8 replay across claimed shards", async (context) => {
  const root = await evidenceSet();
  context.after(() => rm(root, { force: true, recursive: true }));
  const firstRaw = await readFile(
    join(root, `coverage-evidence-${headSha}-shard-1`, "raw", "coverage-1-1-0.json"),
  );
  const secondRawPath = join(
    root,
    `coverage-evidence-${headSha}-shard-2`,
    "raw",
    "coverage-2-1-0.json",
  );
  await writeFile(secondRawPath, firstRaw);
  await rewriteEvidence(
    join(root, `coverage-evidence-${headSha}-shard-2`, "evidence.json"),
    (evidence) => {
      evidence.rawFiles[0].sha256 = sha256(firstRaw);
      evidence.rawFiles[0].size = firstRaw.byteLength;
    },
  );
  await assert.rejects(
    validateCoverageEvidenceSet({ headSha, inputDirectory: root }),
    /does not contain exactly one expected shard test/u,
  );
});

test("coverage evidence rejects raw bytes changed after sidecar creation", async (context) => {
  const root = await evidenceSet();
  context.after(() => rm(root, { force: true, recursive: true }));
  const rawPath = join(root, `coverage-evidence-${headSha}-shard-3`, "raw", "coverage-3-1-0.json");
  const changedRaw = JSON.parse(await readFile(rawPath, "utf8"));
  changedRaw.timestamp += 1;
  await writeFile(rawPath, `${JSON.stringify(changedRaw)}\n`);
  await assert.rejects(
    validateCoverageEvidenceSet({ headSha, inputDirectory: root }),
    /raw files differ from the sidecar/u,
  );
});

test("coverage merger uses retained validated bytes after a source file is replaced", async (context) => {
  const root = await evidenceSet();
  const merged = await mkdtemp(join(tmpdir(), "foundation-coverage-merge-test-"));
  context.after(() =>
    Promise.all([
      rm(root, { force: true, recursive: true }),
      rm(merged, { force: true, recursive: true }),
    ]),
  );
  const rawPath = join(root, `coverage-evidence-${headSha}-shard-1`, "raw", "coverage-1-1-0.json");
  const validatedBytes = await readFile(rawPath);
  const validated = await validateCoverageEvidenceSet({ headSha, inputDirectory: root });

  await materializeValidatedRawCoverage(validated, merged, async ({ phase }) => {
    assert.equal(phase, "after-validation");
    await writeFile(rawPath, "hostile replacement");
  });

  assert.deepEqual(await readFile(join(merged, "1-coverage-1-1-0.json")), validatedBytes);
  assert.equal(await readFile(rawPath, "utf8"), "hostile replacement");
});

test("paired evidence materializes canonical URLs and source maps without changing counts or custody", async (context) => {
  const root = await pairedEvidenceSet();
  const merged = await mkdtemp(join(tmpdir(), "foundation-coverage-paired-merge-"));
  context.after(() =>
    Promise.all([
      rm(root, { force: true, recursive: true }),
      rm(merged, { force: true, recursive: true }),
    ]),
  );
  const sourceRoot = join(repositoryRoot, "a");
  const productionPath = "scripts/coverage-evidence.mjs";
  const productionUrl = pathToFileURL(join(sourceRoot, productionPath)).href;
  const foreignUrl = pathToFileURL(
    join(dirname(repositoryRoot), "outside-coverage", "foreign.mjs"),
  ).href;
  const functions = [
    {
      functionName: "paired-counts",
      isBlockCoverage: true,
      ranges: [{ startOffset: 0, endOffset: 40, count: 4 }],
    },
  ];
  const data = {
    version: 3,
    sourceRoot: "",
    file: join(sourceRoot, "scripts", "compiled.mjs"),
    sources: [
      productionUrl,
      join(sourceRoot, "scripts", "materialize-validated-coverage.mjs"),
      foreignUrl,
    ],
    sourcesContent: [
      "export const covered = 1;\n",
      "export const other = 2;\n",
      "export const foreign = 3;\n",
    ],
    names: [],
    mappings: "AAAA",
  };
  const foreignEntry = {
    data: { ...data, sources: [productionUrl] },
    lineLengths: [40],
    url: foreignUrl,
  };
  const cacheBusters = ["?instance=%2f#module", "?", "#", "?#"];
  await rewriteRawArtifact(root, "1", (report, record) => {
    if (record.test !== testManifest.coverageShards.get("1")[0]) {
      return;
    }
    report.result.push(
      { url: productionUrl, functions },
      { url: foreignUrl, functions },
      { url: "node:fs", functions: [] },
      ...cacheBusters.map((suffix) => ({ url: `${report.result[0].url}${suffix}`, functions: [] })),
    );
    report["source-map-cache"] = {
      [productionUrl]: { data, lineLengths: [40], url: `${productionUrl}.map` },
      [foreignUrl]: foreignEntry,
    };
  });
  await rewriteRawArtifact(root, "2", (report, record) => {
    if (record.test !== testManifest.coverageShards.get("2")[0]) {
      return;
    }
    const url = pathToFileURL(join(repositoryRoot, "b", productionPath)).href;
    report.result.push({
      url,
      functions: [
        {
          functionName: "paired-counts",
          isBlockCoverage: true,
          ranges: [{ startOffset: 0, endOffset: 40, count: 7 }],
        },
      ],
    });
    report["source-map-cache"] = {
      [url]: {
        data: {
          version: 3,
          sourceRoot: "",
          sources: [url],
          sourcesContent: ["export const covered = 1;\n"],
          names: [],
          mappings: "AAAA",
        },
        lineLengths: [40],
        url: null,
      },
    };
  });
  const validated = await validateCoverageEvidenceSet({ headSha, inputDirectory: root });
  const originals = new Map();
  for (const artifact of validated.artifacts) {
    assert.equal(
      artifact.sourceRoot,
      join(repositoryRoot, Number(artifact.evidence.shard.id) % 2 === 1 ? "a" : "b"),
    );
    const sidecar = join(artifact.artifactDirectory, "evidence.json");
    originals.set(sidecar, await readFile(sidecar));
    for (const file of artifact.validatedFiles) {
      originals.set(join(artifact.artifactDirectory, "raw", file.name), Buffer.from(file.bytes));
    }
  }
  await materializeValidatedRawCoverage(validated, merged);
  const projected = JSON.parse(await readFile(join(merged, "1-coverage-1-1-0.json"), "utf8"));
  const canonicalUrl = pathToFileURL(join(repositoryRoot, productionPath)).href;
  assert.equal(
    projected.result[0].url,
    pathToFileURL(join(repositoryRoot, testManifest.coverageShards.get("1")[0])).href,
  );
  assert.deepEqual(projected.result.slice(1), [
    { url: canonicalUrl, functions },
    { url: foreignUrl, functions },
    { url: "node:fs", functions: [] },
    ...cacheBusters.map((suffix) => ({
      url: `${pathToFileURL(join(repositoryRoot, testManifest.coverageShards.get("1")[0])).href}${suffix}`,
      functions: [],
    })),
  ]);
  assert.deepEqual(projected["source-map-cache"][canonicalUrl], {
    data: {
      ...data,
      file: join(repositoryRoot, "scripts", "compiled.mjs"),
      sources: [
        canonicalUrl,
        join(repositoryRoot, "scripts", "materialize-validated-coverage.mjs"),
        foreignUrl,
      ],
    },
    lineLengths: [40],
    url: `${canonicalUrl}.map`,
  });
  assert.deepEqual(projected["source-map-cache"][foreignUrl], foreignEntry);
  assert.equal(Object.hasOwn(projected["source-map-cache"], productionUrl), false);
  for (const [path, bytes] of originals) {
    assert.deepEqual(await readFile(path), bytes);
  }
  for (const artifact of validated.artifacts) {
    for (const file of artifact.validatedFiles) {
      assert.deepEqual(
        file.bytes,
        originals.get(join(artifact.artifactDirectory, "raw", file.name)),
      );
    }
  }

  const reports = join(merged, "reports");
  await executeFile(
    process.execPath,
    [
      join(repositoryRoot, "node_modules", "c8", "bin", "c8.js"),
      "report",
      "--temp-directory",
      merged,
      "--reports-dir",
      reports,
      "--reporter=json",
      "--include",
      productionPath,
    ],
    { cwd: repositoryRoot },
  );
  const coverage = JSON.parse(await readFile(join(reports, "coverage-final.json"), "utf8"));
  assert.equal(coverage[join(repositoryRoot, productionPath)].f["0"], 11);
  assert.deepEqual(Object.keys(coverage), [join(repositoryRoot, productionPath)]);
});

test("coverage evidence rejects mixed layouts, wrong producers and arbitrary source roots", async (context) => {
  const outsideUrl = pathToFileURL(join(dirname(repositoryRoot), "outside-coverage")).href;
  const rootSegment = encodeURIComponent(basename(repositoryRoot));
  const pairedUrl = pathToFileURL(
    join(repositoryRoot, "a", "scripts", "coverage-evidence.mjs"),
  ).href;
  const aliases = {
    "foreign-canonical-alias": `${outsideUrl}/../${rootSegment}/scripts/coverage-evidence.mjs`,
    "encoded-dot-canonical-alias": `${outsideUrl}/%2e%2e/${rootSegment}/scripts/coverage-evidence.mjs`,
    "foreign-paired-alias": `${outsideUrl}/../${rootSegment}/a/scripts/coverage-evidence.mjs`,
    "protocol-file-alias": pairedUrl.replace(/^file:\/\//u, "FILE:"),
    "encoded-separator": `${pathToFileURL(join(repositoryRoot, "a")).href}/scripts%2fcoverage-evidence.mjs`,
  };
  for (const scenario of [
    "mixed-set",
    "mixed-artifact",
    "mixed-script",
    "mixed-map-source",
    "wrong-producer",
    "arbitrary-root",
    ...Object.keys(aliases),
  ]) {
    await context.test(scenario, async (subcontext) => {
      const root = Object.hasOwn(aliases, scenario)
        ? await pairedEvidenceSet()
        : await evidenceSet();
      subcontext.after(() => rm(root, { force: true, recursive: true }));
      await rewriteRawArtifact(root, "1", (report, record) => {
        if (
          scenario === "mixed-artifact" &&
          record.test !== testManifest.coverageShards.get("1")[0]
        ) {
          return;
        }
        const producerRoot =
          scenario === "wrong-producer"
            ? join(repositoryRoot, "b")
            : scenario === "arbitrary-root"
              ? join(dirname(repositoryRoot), "untrusted-producer")
              : join(repositoryRoot, "a");
        report.result[0].url = pathToFileURL(join(producerRoot, record.test)).href;
        if (scenario === "mixed-script") {
          report.result.push({
            url: join(repositoryRoot, "scripts", "coverage-evidence.mjs"),
            functions: [],
          });
        }
        if (scenario === "mixed-map-source") {
          report["source-map-cache"] = {
            [report.result[0].url]: {
              data: {
                sources: [
                  pathToFileURL(join(repositoryRoot, "scripts", "coverage-evidence.mjs")).href,
                ],
              },
            },
          };
        }
        if (Object.hasOwn(aliases, scenario)) {
          report.result.push({ url: aliases[scenario], functions: [] });
        }
      });
      await assert.rejects(
        validateCoverageEvidenceSet({ headSha, inputDirectory: root }),
        scenario === "wrong-producer" || scenario === "arbitrary-root"
          ? /does not contain exactly one expected shard test/u
          : Object.hasOwn(aliases, scenario)
            ? /non-canonical coverage source alias|invalid local coverage address/u
            : /mixes.*source roots/u,
      );
    });
  }
});

test("paired coverage rejects source map relocation ambiguity and key collisions", async (context) => {
  for (const scenario of [
    "relative-source",
    "nonempty-source-root",
    "key-collision",
    "absolute-key-collision",
    "escaping-url",
  ]) {
    await context.test(scenario, async (subcontext) => {
      const root = await pairedEvidenceSet();
      const merged = await mkdtemp(join(tmpdir(), "foundation-coverage-paired-rejection-"));
      subcontext.after(() =>
        Promise.all([
          rm(root, { force: true, recursive: true }),
          rm(merged, { force: true, recursive: true }),
        ]),
      );
      const url = pathToFileURL(join(repositoryRoot, "a", "scripts", "compiled.mjs")).href;
      await rewriteRawArtifact(root, "1", (report, record) => {
        if (record.test !== testManifest.coverageShards.get("1")[0]) {
          return;
        }
        const entry = { data: { sources: [url], sourceRoot: "" }, url: null };
        if (scenario === "relative-source") {
          entry.data.sources = ["../../scripts/coverage-evidence.mjs"];
        }
        if (scenario === "nonempty-source-root") {
          entry.data.sourceRoot = "../";
        }
        report["source-map-cache"] = { [url]: entry };
        if (scenario === "key-collision") {
          report["source-map-cache"][`${url}?duplicate`] = entry;
        }
        if (scenario === "absolute-key-collision") {
          report["source-map-cache"][fileURLToPath(url)] = entry;
        }
        if (scenario === "escaping-url") {
          report.result.push({
            url: `${pathToFileURL(join(repositoryRoot, "a")).href}/../scripts/coverage-evidence.mjs`,
            functions: [],
          });
        }
      });
      if (scenario === "escaping-url") {
        await assert.rejects(
          validateCoverageEvidenceSet({ headSha, inputDirectory: root }),
          /escapes its source root/u,
        );
        return;
      }
      const validated = await validateCoverageEvidenceSet({ headSha, inputDirectory: root });
      await assert.rejects(
        materializeValidatedRawCoverage(validated, merged),
        scenario === "key-collision" || scenario === "absolute-key-collision"
          ? /key projection collides/u
          : /sources must be absolute/u,
      );
    });
  }
});

test("coverage evidence rejects an oversized sidecar before parsing", async (context) => {
  const root = await evidenceSet();
  context.after(() => rm(root, { force: true, recursive: true }));
  await writeFile(
    join(root, `coverage-evidence-${headSha}-shard-1`, "evidence.json"),
    "x".repeat(1024 * 1024 + 1),
  );
  await assert.rejects(
    validateCoverageEvidenceSet({ headSha, inputDirectory: root }),
    /not a bounded regular file/u,
  );
});

test(
  "bounded evidence reads reject a path swapped after its file handle is opened",
  { skip: process.platform === "win32" },
  async (context) => {
    const root = await mkdtemp(join(tmpdir(), "foundation-coverage-file-swap-"));
    context.after(() => rm(root, { force: true, recursive: true }));
    const path = join(root, "evidence.json");
    const detachedPath = join(root, "detached-evidence.json");
    await writeFile(path, "trusted");

    await assert.rejects(
      readBoundedRegularFile(path, 1024, "swapped evidence", async ({ phase }) => {
        assert.equal(phase, "before-stability-check");
        await rename(path, detachedPath);
        await writeFile(path, "hostile");
      }),
      /changed during its bounded read/u,
    );
    assert.equal(await readFile(detachedPath, "utf8"), "trusted");
    assert.equal(await readFile(path, "utf8"), "hostile");
  },
);

test(
  "coverage evidence containment rejects a symlinked parent path",
  { skip: process.platform === "win32" },
  async (context) => {
    const root = await mkdtemp(join(tmpdir(), "foundation-coverage-contained-root-"));
    const outside = await mkdtemp(join(tmpdir(), "foundation-coverage-contained-outside-"));
    context.after(() =>
      Promise.all([
        rm(root, { force: true, recursive: true }),
        rm(outside, { force: true, recursive: true }),
      ]),
    );
    await mkdir(join(outside, "evidence"));
    await symlink(outside, join(root, "linked"), "dir");
    await assert.rejects(
      requireContainedRealDirectory(
        join(root, "linked", "evidence"),
        root,
        "coverage evidence parent directory",
      ),
      /must not traverse a symlink/u,
    );
  },
);

test("coverage evidence finalizes all eight shards at the observed CI scale", async (context) => {
  const root = await evidenceSet();
  context.after(() => rm(root, { force: true, recursive: true }));
  // 24 * 14 MiB exceeds the former aggregate cap and preserves shard 2's
  // observed 98 MiB acceptance case, retaining every raw file.
  for (const shardId of testManifest.coverageShards.keys()) {
    const fileCount = shardId === "2" ? 7 : ["1", "3", "4", "5"].includes(shardId) ? 2 : 3;
    const artifact = await padRawShard(root, shardId, fileCount);
    await rm(join(artifact, "evidence.json"));
    await writeShardEvidence({ directory: artifact, headSha, shardId });
  }
  const result = await validateCoverageEvidenceSet({ headSha, inputDirectory: root });
  assert.equal(result.artifacts.length, 8);
  const totalRawBytes = result.artifacts.reduce((total, artifact) => {
    assert.equal(
      artifact.validatedFiles.length,
      testManifest.coverageShards.get(artifact.evidence.shard.id).length,
    );
    return total + artifact.validatedFiles.reduce((sum, file) => sum + file.bytes.byteLength, 0);
  }, 0);
  assert.ok(totalRawBytes >= 336 * 1024 * 1024);
  assert.ok(totalRawBytes < 337 * 1024 * 1024);
});

test("coverage evidence rejects a shard above its raw byte budget using bounded reads", async (context) => {
  const root = await evidenceSet();
  context.after(() => rm(root, { force: true, recursive: true }));
  // Ten existing valid JSON reports total 140 MiB, each below the 16 MiB cap.
  await padRawShard(root, "1", 10);
  await assert.rejects(
    validateCoverageEvidenceSet({ headSha, inputDirectory: root }),
    /raw coverage directory exceeds its total byte budget/u,
  );
});

test("coverage evidence rejects a complete set at 384 MiB plus one byte", async (context) => {
  const root = await evidenceSet();
  context.after(() => rm(root, { force: true, recursive: true }));
  // Fixed fixture: alternating 40/56 MiB shards plus one byte total 384 MiB + 1.
  const rawDigests = new Set();
  let totalRawBytes = 0;
  for (const shardId of ["1", "2", "3", "4", "5", "6", "7", "8"]) {
    const artifact = join(root, `coverage-evidence-${headSha}-shard-${shardId}`);
    const evidencePath = join(artifact, "evidence.json");
    const seed = JSON.parse(await readFile(evidencePath, "utf8"));
    const targetShardBytes =
      (Number(shardId) % 2 === 0 ? 56 : 40) * 1024 * 1024 + (shardId === "7" ? 1 : 0);
    const perFileBytes = Math.floor(targetShardBytes / seed.rawFiles.length);
    let shardBytes = 0;
    for (const [index, record] of seed.rawFiles.entries()) {
      const size =
        index === seed.rawFiles.length - 1 ? targetShardBytes - shardBytes : perFileBytes;
      assert.ok(size <= 16 * 1024 * 1024);
      const path = join(artifact, record.path);
      const source = await readFile(path);
      assert.ok(source.byteLength <= size);
      const padded = Buffer.alloc(size, " ");
      source.copy(padded);
      await writeFile(path, padded);
      shardBytes += size;
    }
    await rm(evidencePath);
    const evidence = await writeShardEvidence({ directory: artifact, headSha, shardId });
    const recordedBytes = evidence.rawFiles.reduce((total, record) => total + record.size, 0);
    assert.equal(recordedBytes, targetShardBytes);
    assert.ok(recordedBytes <= 128 * 1024 * 1024);
    totalRawBytes += recordedBytes;
    for (const record of evidence.rawFiles) {
      assert.equal(rawDigests.has(record.sha256), false);
      rawDigests.add(record.sha256);
    }
  }
  assert.equal(totalRawBytes, 384 * 1024 * 1024 + 1);
  await assert.rejects(
    validateCoverageEvidenceSet({ headSha, inputDirectory: root }),
    /^Error: Coverage evidence is invalid: complete evidence set exceeds its total byte budget$/u,
  );
});

test("coverage evidence rejects a complete set above the aggregate raw byte budget", async (context) => {
  const root = await evidenceSet();
  context.after(() => rm(root, { force: true, recursive: true }));
  let totalRawBytes = 0;
  // 8 * 4 * 14 MiB = 448 MiB; every shard remains below its 128 MiB cap.
  for (const shardId of testManifest.coverageShards.keys()) {
    const artifact = await padRawShard(root, shardId, 4);
    await rm(join(artifact, "evidence.json"));
    const evidence = await writeShardEvidence({ directory: artifact, headSha, shardId });
    const shardBytes = evidence.rawFiles.reduce((sum, record) => sum + record.size, 0);
    assert.ok(shardBytes < 128 * 1024 * 1024);
    totalRawBytes += shardBytes;
  }
  assert.ok(totalRawBytes > 384 * 1024 * 1024);
  await assert.rejects(
    validateCoverageEvidenceSet({ headSha, inputDirectory: root }),
    /complete evidence set exceeds its total byte budget/u,
  );
});

test("coverage shard arguments enforce one isolated shard and repository containment", () => {
  assert.deepEqual(parseTestShardArguments(["--shards", "1"]), {
    evidenceDirectory: undefined,
    headSha: undefined,
    ids: ["1"],
    timingDirectory: undefined,
  });
  assert.deepEqual(parseTestShardArguments(["--", "--shards", "1"]).ids, ["1"]);
  assert.equal(
    parseCoverageEvidenceArguments(["--", "--input", ".coverage", "--head-sha", headSha]).headSha,
    headSha,
  );
  assert.throws(
    () =>
      parseTestShardArguments([
        "--shards",
        "1,2",
        "--coverage-evidence-dir",
        ".coverage/shard",
        "--head-sha",
        headSha,
      ]),
    /exactly one shard/u,
  );
  assert.throws(
    () =>
      parseTestShardArguments([
        "--shards",
        "1",
        "--coverage-evidence-dir",
        "../outside",
        "--head-sha",
        headSha,
      ]),
    /inside the repository/u,
  );
});

test("coverage keeps Linux shards complete and adds package evidence", () => {
  const ids = ["1", "2", "3", "4", "5", "6", "7", "8"];
  const crossPlatformTests = selectTestShardPaths(testManifest, ids, false, "linux", "x64");
  const coverageTests = selectTestShardPaths(testManifest, ids, true, "linux", "x64");
  const coverageOnlyCount = Object.values(testManifest.coverageConfig.additionalTestsByShard).flat()
    .length;
  assert.equal(crossPlatformTests.length, testManifest.testCount - coverageOnlyCount);
  assert.equal(coverageTests.length - crossPlatformTests.length, coverageOnlyCount);
  assert.deepEqual(
    crossPlatformTests
      .filter((path) => path.startsWith("packages/docs-protocol/tests/"))
      .toSorted(),
    [
      "packages/docs-protocol/tests/bounded-adoption-input.test.ts",
      "packages/docs-protocol/tests/consumer-taxonomy.test.mjs",
      "packages/docs-protocol/tests/portable-dx.test.mjs",
      "packages/docs-protocol/tests/qualification-application.test.mjs",
      "packages/docs-protocol/tests/query-evidence.test.ts",
      "packages/docs-protocol/tests/reviewed-authoring.test.mjs",
    ],
  );
  assert.equal(coverageTests.length, testManifest.testCount);
  assert.deepEqual(
    coverageTests.filter((path) => path.startsWith("packages/docs-protocol/tests/")).toSorted(),
    [...new Set([...testManifest.coverageTests, ...crossPlatformTests])]
      .filter((path) => path.startsWith("packages/docs-protocol/tests/"))
      .toSorted(),
  );
  assert.equal(
    coverageTests.filter((path) => path.startsWith("packages/docs-protocol-mcp/tests/")).length,
    3,
  );
});

test("coverage bootstrap prevents raw evidence from leaking to test subprocesses", async (context) => {
  const bootstrap = pathToFileURL(
    join(repositoryRoot, "scripts", "coverage-process-bootstrap.mjs"),
  ).href;
  const coverageDirectory = await mkdtemp(join(tmpdir(), "foundation-coverage-bootstrap-"));
  context.after(() => rm(coverageDirectory, { force: true, recursive: true }));
  const { stdout: childStdout } = await executeFile(
    process.execPath,
    ["--import", bootstrap, "--eval", "process.stdout.write(String(process.env.NODE_V8_COVERAGE))"],
    {
      env: { ...process.env, NODE_TEST_CONTEXT: "child-v8", NODE_V8_COVERAGE: coverageDirectory },
      encoding: "utf8",
    },
  );
  assert.equal(childStdout, "undefined");

  const parentEnvironment = { ...process.env, NODE_V8_COVERAGE: coverageDirectory };
  delete parentEnvironment.NODE_TEST_CONTEXT;
  const { stdout: parentStdout } = await executeFile(
    process.execPath,
    ["--import", bootstrap, "--eval", "process.stdout.write(String(process.env.NODE_V8_COVERAGE))"],
    { env: parentEnvironment, encoding: "utf8" },
  );
  assert.equal(parentStdout, coverageDirectory);
});

test("a real node:test worker emits raw coverage without instrumenting its grandchild", async (context) => {
  const bootstrap = pathToFileURL(
    join(repositoryRoot, "scripts", "coverage-process-bootstrap.mjs"),
  ).href;
  const fixture = join(repositoryRoot, "tests", "fixtures", "coverage-process-tree.fixture.mjs");
  const coverageDirectory = await mkdtemp(join(tmpdir(), "foundation-coverage-process-tree-"));
  context.after(() => rm(coverageDirectory, { force: true, recursive: true }));
  const environment = { ...process.env, NODE_V8_COVERAGE: coverageDirectory };
  delete environment.NODE_TEST_CONTEXT;
  const { stdout } = await executeFile(
    process.execPath,
    ["--import", bootstrap, "--test", "--test-concurrency=1", fixture],
    { env: environment, encoding: "utf8" },
  );
  const workerPid = /worker-pid:(\d+)/u.exec(stdout)?.[1];
  const grandchildPid = /grandchild-pid:(\d+)/u.exec(stdout)?.[1];
  assert.match(workerPid, /^\d+$/u);
  assert.match(grandchildPid, /^\d+$/u);
  const rawFiles = await readdir(coverageDirectory);
  assert.equal(
    rawFiles.some((name) => name.startsWith(`coverage-${workerPid}-`)),
    true,
  );
  assert.equal(
    rawFiles.some((name) => name.startsWith(`coverage-${grandchildPid}-`)),
    false,
  );
});
