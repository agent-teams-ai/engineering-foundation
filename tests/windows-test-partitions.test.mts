import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

import { validateTestManifests } from "../scripts/check-test-manifests.mjs";
import { parseTestShardArguments, selectTestShardPaths } from "../scripts/run-test-shard.mjs";
import {
  selectWindowsTestLanePaths,
  WINDOWS_TEST_LANES,
  type WindowsTestManifest,
} from "../scripts/windows-test-partitions.mts";

const lanes = ["a", "b", "c", "d", "e"] as const;
const loader = "tests/source-dependency-loader-cli.test.mjs";
const linuxOnly = [
  "packages/docs-protocol-agent-teams/tests/managed-current-pnpm-offline.test.ts",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-observation.test.mjs",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-process.test.mjs",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-attempt-close.test.mjs",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-attempt.test.mjs",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-corrective.test.mts",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-custody.test.mts",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-parent-environment.test.mts",
  "packages/docs-protocol-agent-teams/tests/managed-runtime-pnpm-enforcement.test.mjs",
  "tests/ef70-managed-campaign-linux-authority.test.ts",
];

function inventoriedPaths(value: unknown): readonly string[] {
  assert.ok(Array.isArray(value));
  return value.map((file: unknown) => {
    assert.ok(typeof file === "string");
    return file;
  });
}

function inventoriedShards(
  value: ReadonlyMap<unknown, unknown>,
): ReadonlyMap<string, readonly string[]> {
  const result = new Map<string, readonly string[]>();
  for (const [id, files] of value) {
    assert.ok(typeof id === "string");
    result.set(id, inventoriedPaths(files));
  }
  return result;
}

function inventoriedPathGroups(value: unknown): Record<string, readonly string[]> {
  assert.ok(value !== null && typeof value === "object" && !Array.isArray(value));
  return Object.fromEntries(
    Object.entries(value).map(([id, files]) => [id, inventoriedPaths(files)]),
  );
}

async function repositoryManifest(): Promise<WindowsTestManifest> {
  const manifest = await validateTestManifests();
  const coverageConfig: unknown = manifest.coverageConfig;
  assert.ok(
    coverageConfig !== null &&
      typeof coverageConfig === "object" &&
      "additionalTestsByShard" in coverageConfig,
  );
  const additionalTestsByShard = inventoriedPathGroups(coverageConfig.additionalTestsByShard);
  const testCount: unknown = manifest.testCount;
  assert.ok(typeof testCount === "number");
  return {
    tests: inventoriedPaths(manifest.tests),
    testCount,
    shards: inventoriedShards(manifest.shards),
    coverageShards: inventoriedShards(manifest.coverageShards),
    coverageConfig: { additionalTestsByShard },
  };
}

function fixture() {
  const shards = new Map<string, string[]>([
    ["1", ["tests/a.test.mjs"]],
    ["2", ["tests/b.test.mjs"]],
    ["3", [loader, "tests/remainder.test.mjs"]],
    ["4", ["tests/d.test.mjs", ...linuxOnly]],
    ["5", ["tests/e.test.mjs"]],
    ["6", ["tests/f.test.mjs"]],
    ["7", ["tests/g.test.mjs"]],
    ["8", ["tests/h.test.mjs"]],
  ]);
  const additionalTestsByShard: Record<string, string[]> = {
    "1": [],
    "2": ["tests/coverage-only.test.mjs"],
    "3": [],
    "4": [],
    "5": [],
    "6": [],
    "7": [],
    "8": [],
  };
  const coverageShards = new Map<string, string[]>();
  for (const [id, files] of shards) {
    coverageShards.set(id, [...files, ...additionalTestsByShard[id]]);
  }
  const tests = [...coverageShards.values()].flat();
  return {
    tests,
    testCount: tests.length,
    shards,
    coverageShards,
    coverageConfig: { additionalTestsByShard },
  };
}

function fixturePolicy() {
  return {
    schemaVersion: 1,
    source: { runId: 1, headSha: "a".repeat(40), strategy: "Runtime configuration fixture" },
    lanes: {
      a: ["tests/a.test.mjs", "tests/e.test.mjs"],
      b: ["tests/b.test.mjs", "tests/f.test.mjs"],
      c: [loader],
      d: ["tests/d.test.mjs", "tests/g.test.mjs"],
      e: ["tests/remainder.test.mjs", "tests/h.test.mjs"],
    },
  };
}

function selectFixtureLanePaths(
  manifest: WindowsTestManifest,
  lane: string,
  coverageEvidenceEnabled = false,
  platform: NodeJS.Platform = "win32",
  policy: unknown = fixturePolicy(),
): readonly string[] {
  return selectWindowsTestLanePaths(manifest, lane, coverageEvidenceEnabled, {
    platform,
    architecture: "x64",
    policy,
  });
}

void test("five fixed Windows lanes retain exact real canonical inventory and mandatory files", async () => {
  const manifest = await repositoryManifest();
  const before = structuredClone(manifest);
  const ids = ["1", "2", "3", "4", "5", "6", "7", "8"];
  const canonical = [...manifest.shards.values()].flat();
  const admitted = canonical.filter((file) => !linuxOnly.includes(file));
  const byLane = new Map<string, readonly string[]>();
  assert.deepEqual(WINDOWS_TEST_LANES, lanes);
  for (const lane of lanes) {
    byLane.set(
      lane,
      selectWindowsTestLanePaths(manifest, lane, false, { platform: "win32", architecture: "x64" }),
    );
  }
  const selected = [...byLane.values()].flat();
  assert.equal(new Set(selected).size, selected.length);
  assert.deepEqual(selected.toSorted(), admitted.toSorted());
  assert.deepEqual(byLane.get("c"), [loader]);
  const successor = "tests/npm-package-bootstrap-successor-policy.test.mts";
  const comparator = "tests/features/input-comparison/ci-input-proof.test.mts";
  const bunRegistry = "tests/local-mode-bun.test.ts";
  const qualificationCohort =
    "packages/docs-protocol-agent-teams/tests/qualification-cohort-v3.test.mts";
  const canaryGeneration3 = "tests/public-managed-registry-canary-generation3.test.mts";
  assert.deepEqual(
    [
      canonical.indexOf(successor),
      canonical.indexOf(comparator),
      canonical.indexOf(bunRegistry),
      canonical.indexOf(qualificationCohort),
      canonical.indexOf(canaryGeneration3),
    ],
    [14, 35, 115, 151, 235],
  );
  const lanePolicy: unknown = JSON.parse(
    await readFile(new URL("../tests/manifests/windows-lanes.v1.json", import.meta.url), "utf8"),
  );
  assert.ok(lanePolicy !== null && typeof lanePolicy === "object" && "lanes" in lanePolicy);
  const lanePaths = inventoriedPathGroups(lanePolicy.lanes);
  assert.deepEqual(Object.fromEntries(byLane), lanePaths);
  const laneB = byLane.get("b")!;
  assert.ok(laneB.indexOf(successor) < laneB.indexOf(comparator));
  for (const [lane, files] of byLane) {
    assert.ok(files.length > 0);
    assert.deepEqual(files, lanePaths[lane]);
  }
  assert.deepEqual(selectTestShardPaths(manifest, ids, false, "linux", "x64"), canonical);
  assert.deepEqual(
    inventoriedPaths(selectTestShardPaths(manifest, ids, true, "linux", "x64")).toSorted(),
    manifest.tests.toSorted(),
  );
  const contract: unknown = JSON.parse(
    await readFile(
      new URL("../architecture/foundation/node-test-execution.json", import.meta.url),
      "utf8",
    ),
  );
  assert.ok(contract !== null && typeof contract === "object" && "required" in contract);
  assert.ok(Array.isArray(contract.required));
  const required: readonly unknown[] = contract.required;
  for (const entry of required) {
    assert.ok(
      entry !== null &&
        typeof entry === "object" &&
        "file" in entry &&
        typeof entry.file === "string",
    );
    const file = entry.file;
    assert.equal(selected.filter((path) => path === file).length, 1, file);
  }
  assert.deepEqual(manifest, before);
});

void test("new canonical files fail closed until explicitly assigned to the Windows policy", () => {
  for (const id of ["1", "2", "3", "4", "5", "6", "7", "8"]) {
    const manifest = fixture();
    const added = `tests/future-shard-${id}.test.mts`;
    manifest.shards.get(id)!.push(added);
    manifest.coverageShards.set(id, [
      ...manifest.shards.get(id)!,
      ...manifest.coverageConfig.additionalTestsByShard[id],
    ]);
    manifest.tests.push(added);
    manifest.testCount += 1;
    const policy = fixturePolicy();
    for (const lane of lanes) {
      assert.throws(
        () => selectFixtureLanePaths(manifest, lane, false, "win32", policy),
        /Windows lane union differs from admitted canonical inventory/u,
      );
    }
    policy.lanes.a.push(added);
    const before = structuredClone(policy);
    const selected = lanes.flatMap((lane) =>
      selectFixtureLanePaths(manifest, lane, false, "win32", policy),
    );
    assert.equal(selected.filter((file) => file === added).length, 1);
    assert.ok(!selected.includes("tests/coverage-only.test.mjs"));
    assert.deepEqual(policy, before);
  }
});

void test("runtime Windows policy rejects open, malformed and unsupported configuration", () => {
  const policy = fixturePolicy();
  const invalid: readonly [string, unknown][] = [
    ["null policy", null],
    ["array policy", []],
    ["missing policy fields", { schemaVersion: 1 }],
    ["extra policy field", { ...policy, extra: true }],
    ["unsupported schema", { ...policy, schemaVersion: 2 }],
    ["untyped schema", { ...policy, schemaVersion: "1" }],
    ["null source", { ...policy, source: null }],
    ["missing source field", { ...policy, source: { runId: 1, headSha: "a".repeat(40) } }],
    ["extra source field", { ...policy, source: { ...policy.source, extra: true } }],
    ["invalid run", { ...policy, source: { ...policy.source, runId: 0 } }],
    ["fractional run", { ...policy, source: { ...policy.source, runId: 1.5 } }],
    ["unsafe run", { ...policy, source: { ...policy.source, runId: Number.MAX_SAFE_INTEGER + 1 } }],
    ["incomplete head", { ...policy, source: { ...policy.source, headSha: "a" } }],
    ["empty strategy", { ...policy, source: { ...policy.source, strategy: " " } }],
    ["null lanes", { ...policy, lanes: null }],
    ["array lanes", { ...policy, lanes: [] }],
    [
      "missing lane",
      {
        ...policy,
        lanes: Object.fromEntries(Object.entries(policy.lanes).filter(([lane]) => lane !== "e")),
      },
    ],
    ["unknown lane", { ...policy, lanes: { ...policy.lanes, f: ["tests/h.test.mjs"] } }],
    ["non-array paths", { ...policy, lanes: { ...policy.lanes, a: "tests/a.test.mjs" } }],
    ["non-string path", { ...policy, lanes: { ...policy.lanes, a: [1] } }],
    ["empty path", { ...policy, lanes: { ...policy.lanes, a: [""] } }],
  ];
  for (const [label, input] of invalid) {
    assert.throws(
      () => selectFixtureLanePaths(fixture(), "a", false, "win32", input),
      /Windows test partition is invalid/u,
      label,
    );
  }
});

void test("every lane rejects policy omission, duplicate, raw-only, Linux-only and loader contamination", () => {
  const policy = fixturePolicy();
  const invalid: readonly [string, unknown][] = [
    ["missing canonical path", { ...policy.lanes, a: ["tests/a.test.mjs"] }],
    ["duplicate within lane", { ...policy.lanes, a: [...policy.lanes.a, "tests/a.test.mjs"] }],
    ["duplicate across lanes", { ...policy.lanes, b: [...policy.lanes.b, "tests/a.test.mjs"] }],
    [
      "coverage-only path",
      { ...policy.lanes, a: [...policy.lanes.a, "tests/coverage-only.test.mjs"] },
    ],
    ["Linux-only path", { ...policy.lanes, a: [...policy.lanes.a, linuxOnly[0]] }],
    ["uninventoried path", { ...policy.lanes, a: [...policy.lanes.a, "tests/alien.test.mjs"] }],
    ["contaminated loader lane", { ...policy.lanes, c: [loader, "tests/remainder.test.mjs"] }],
    [
      "moved loader",
      { ...policy.lanes, a: [...policy.lanes.a, loader], c: ["tests/remainder.test.mjs"] },
    ],
  ];
  for (const [label, lanePolicy] of invalid) {
    for (const lane of lanes) {
      assert.throws(
        () =>
          selectFixtureLanePaths(fixture(), lane, false, "win32", {
            ...policy,
            lanes: lanePolicy,
          }),
        /Windows test partition is invalid/u,
        `${label}: ${lane}`,
      );
    }
  }
});

void test("Windows selection rejects partial, unknown and duplicated inventory before dispatch", () => {
  const mutations: readonly [string, (manifest: ReturnType<typeof fixture>) => void][] = [
    [
      "missing canonical id",
      (manifest) => {
        manifest.shards.delete("4");
      },
    ],
    [
      "unknown canonical id",
      (manifest) => {
        manifest.shards.set("9", ["tests/alien.test.mjs"]);
      },
    ],
    [
      "missing coverage id",
      (manifest) => {
        manifest.coverageShards.delete("2");
      },
    ],
    [
      "unknown coverage id",
      (manifest) => {
        manifest.coverageShards.set("9", ["tests/alien.test.mjs"]);
      },
    ],
    [
      "unknown addition id",
      (manifest) => {
        manifest.coverageConfig.additionalTestsByShard["9"] = [];
      },
    ],
    [
      "partial canonical projection",
      (manifest) => {
        manifest.shards.get("3")!.pop();
      },
    ],
    [
      "partial full inventory",
      (manifest) => {
        manifest.shards.get("3")!.pop();
        manifest.coverageShards.get("3")!.pop();
      },
    ],
    [
      "stale coverage addition",
      (manifest) => {
        manifest.coverageConfig.additionalTestsByShard["2"] = [];
      },
    ],
    [
      "duplicate canonical assignment",
      (manifest) => {
        const duplicated = manifest.shards.get("1")![0];
        manifest.shards.get("2")!.unshift(duplicated);
        manifest.coverageShards.get("2")!.unshift(duplicated);
      },
    ],
    [
      "duplicate test identity",
      (manifest) => {
        manifest.tests.push(manifest.tests[0]);
        manifest.testCount += 1;
      },
    ],
    [
      "uninventoried selection",
      (manifest) => {
        manifest.tests.pop();
        manifest.testCount -= 1;
      },
    ],
    [
      "missing selection",
      (manifest) => {
        manifest.tests.push("tests/unassigned.test.mjs");
        manifest.testCount += 1;
      },
    ],
    [
      "inconsistent test count",
      (manifest) => {
        manifest.testCount += 1;
      },
    ],
  ];
  for (const [label, mutate] of mutations) {
    const manifest = fixture();
    mutate(manifest);
    assert.throws(
      () => selectFixtureLanePaths(manifest, "a", false, "win32"),
      /Windows test partition is invalid/u,
      label,
    );
  }
});

void test("missing or moved pinned loader and an empty residual lane cannot dispatch", () => {
  for (const destination of [undefined, "2"]) {
    const manifest = fixture();
    for (const shards of [manifest.shards, manifest.coverageShards]) {
      shards.set(
        "3",
        shards.get("3")!.filter((file) => file !== loader),
      );
    }
    if (destination === undefined) {
      manifest.tests = manifest.tests.filter((file) => file !== loader);
      manifest.testCount -= 1;
    } else {
      manifest.shards.get(destination)!.unshift(loader);
      manifest.coverageShards.get(destination)!.unshift(loader);
    }
    assert.throws(
      () => selectFixtureLanePaths(manifest, "a", false, "win32"),
      /pinned loader test must remain in canonical shard 3/u,
    );
  }
  const policy = fixturePolicy();
  policy.lanes.e = [];
  assert.throws(
    () => selectFixtureLanePaths(fixture(), "a", false, "win32", policy),
    /lane e requires unique non-empty test paths/u,
  );
});

void test("Windows selection retains the managed-platform inventory authority", () => {
  for (const removed of linuxOnly) {
    const manifest = fixture();
    for (const shards of [manifest.shards, manifest.coverageShards]) {
      const owners = [...shards].filter(([, files]) => files.includes(removed));
      assert.equal(owners.length, 1, removed);
      const [id, files] = owners[0]!;
      shards.set(id, files.filter((file) => file !== removed));
    }
    manifest.tests = manifest.tests.filter((file) => file !== removed);
    manifest.testCount -= 1;
    assert.throws(
      () => selectFixtureLanePaths(manifest, "a", false, "win32"),
      /platform policy review/u,
      removed,
    );
  }
});

void test("closed Windows CLI preserves shard mode and rejects invalid dispatch and coverage", () => {
  const manifest = fixture();
  const parsed = parseTestShardArguments([
    "--",
    "--windows-lane",
    "e",
    "--timing-output",
    "test-timing",
  ]);
  assert.equal(parsed.windowsLane, "e");
  assert.deepEqual(parsed.ids, []);
  assert.equal(parsed.evidenceDirectory, undefined);
  assert.deepEqual(parseTestShardArguments(["--shards", "1,3"]).ids, ["1", "3"]);
  for (const lane of ["", "A", "f", "g", "h", "i", "j", "1", "a,b", "a,a"]) {
    assert.throws(
      () => parseTestShardArguments(["--windows-lane", lane]),
      /Windows lane must be exactly one/u,
    );
    assert.throws(
      () => selectFixtureLanePaths(manifest, lane, false, "win32"),
      /Windows lane must be exactly one/u,
    );
  }
  for (const args of [
    [],
    ["--windows-lane"],
    ["--unknown", "a"],
    ["--shards", "1", "--windows-lane", "a"],
    ["--windows-lane", "a", "--windows-lane", "b"],
    [
      "--windows-lane",
      "a",
      "--coverage-evidence-dir",
      ".coverage-evidence/windows-a",
      "--head-sha",
      "a".repeat(40),
    ],
  ]) {
    assert.throws(() => parseTestShardArguments(args));
  }
  for (const ids of ["", "0", "9", "1,1", "1,2,3,4,5,6,7,8,9"]) {
    assert.throws(() => parseTestShardArguments(["--shards", ids]), /Shard ids must be unique/u);
  }
  for (const platform of ["linux", "darwin"] as const) {
    assert.throws(
      () => selectFixtureLanePaths(manifest, "a", false, platform),
      /Windows lanes require win32 dispatch/u,
    );
  }
  assert.throws(
    () => selectFixtureLanePaths(manifest, "a", true, "win32"),
    /cannot collect raw coverage evidence/u,
  );
});
