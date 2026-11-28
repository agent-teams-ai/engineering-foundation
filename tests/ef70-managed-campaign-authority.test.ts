import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import filesystem, {
  linkSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  truncateSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire, syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { resolveInstalledPublicKernel } from "../tools/ef70-managed-campaign/installed-public-kernel.ts";
import { readStableLocalEvidenceFile } from "../tools/ef70-managed-campaign/stage-b/local-evidence-file.ts";
import {
  observeGet,
  type ObservationBudget,
  type ObservationRuntime,
  type ResponseObservation,
  type WaitObservation,
} from "../tools/ef70-managed-campaign/observation-transport.ts";
import {
  admitAuthoritySelection,
  assertCurrentAuthority,
  parseAuthorityRevision,
} from "../tools/ef70-managed-campaign/authority-selection.ts";

// Independent fixtures; these tests perform no GitHub or managed operation.
const revision = "b208d41f81029a39a7100ac04d3309d989b95c42";
const tree = "670e391ce66e343b99d005922a38797e0f2a48b1";
const otherRevision = "8636f328f4ac7b1b6eeb764d1414391849fdc783";

function branch() {
  return { name: "main", protected: true, commit: { sha: revision } };
}

function commit() {
  return { sha: revision, tree: { sha: tree } };
}

test("EF70 admits the explicit current protected Central commit and its immutable tree", () => {
  assert.equal(parseAuthorityRevision(revision), revision);
  const selection = admitAuthoritySelection(revision, branch(), commit());
  assert.deepEqual(selection, {
    revision: "b208d41f81029a39a7100ac04d3309d989b95c42",
    tree: "670e391ce66e343b99d005922a38797e0f2a48b1",
  });
  assert.equal(Object.isFrozen(selection), true);
});

test("EF70 authority input has no default, branch alias, abbreviated or malformed SHA", () => {
  for (const value of [
    undefined,
    null,
    "",
    "main",
    "refs/heads/main",
    "latest",
    "b208d41",
    "0".repeat(40),
    revision.toUpperCase(),
    " " + revision,
    revision + "\n",
    revision + "\0",
    42,
    { revision },
  ]) {
    assert.throws(() => parseAuthorityRevision(value), /explicit immutable/u);
  }
});

test("EF70 refuses a moved protected main instead of selecting its newer commit", () => {
  const current = branch();
  current.commit.sha = otherRevision;
  assert.throws(() => admitAuthoritySelection(revision, current, commit()), /no longer current/u);
});

test("EF70 refuses an unprotected branch and a response for another branch", () => {
  assert.throws(
    () => admitAuthoritySelection(revision, { ...branch(), protected: false }, commit()),
    /must remain protected/u,
  );
  assert.throws(
    () => admitAuthoritySelection(revision, { ...branch(), name: "candidate" }, commit()),
    /fixed Central main/u,
  );
});

test("EF70 refuses a different immutable commit even when its tree matches", () => {
  assert.throws(
    () => admitAuthoritySelection(revision, branch(), { sha: otherRevision, tree: { sha: tree } }),
    /must match the selection/u,
  );
});

test("EF70 requires an immutable Git tree identity from the selected commit", () => {
  for (const value of [
    undefined,
    null,
    {},
    { sha: "" },
    { sha: "0".repeat(40) },
    { sha: "main" },
  ]) {
    assert.throws(() =>
      admitAuthoritySelection(revision, branch(), { sha: revision, tree: value }),
    );
  }
});

test("EF70 refuses malformed authority observations without a fallback", () => {
  for (const value of [undefined, null, [], "main", {}, { protected: true, commit: null }]) {
    assert.throws(() => admitAuthoritySelection(revision, value, commit()));
    assert.throws(() => admitAuthoritySelection(revision, branch(), value));
  }
});

test("EF70 retains its original selection when a later current-main observation moves", () => {
  const initialBranch = branch();
  const initialCommit = commit();
  const selection = admitAuthoritySelection(revision, initialBranch, initialCommit);
  initialBranch.commit.sha = otherRevision;
  initialCommit.tree.sha = "7b932bebee5dc817e5bc643459972d0fff9c6747";
  assert.throws(
    () => assertCurrentAuthority(selection.revision, initialBranch),
    /no longer current/u,
  );
  assert.deepEqual(selection, { revision, tree });
  assertCurrentAuthority(selection.revision, branch());
});

const observationEpoch = 1_800_000_000_000;
const observationUrl = new URL(
  "https://api.github.com/repos/agent-teams-ai/engineering-foundation/actions/runs/42",
);
const observationHeaders = { Accept: "application/json", "User-Agent": "EF70-test" };

function transport(responses: (Response | Error)[]) {
  let clock = observationEpoch;
  const requests: {
    url: string;
    method: string | undefined;
    headers: HeadersInit | undefined;
    redirect: RequestRedirect | undefined;
    at: number;
  }[] = [];
  const captures: { body: Buffer; observation: ResponseObservation }[] = [];
  const waits: WaitObservation[] = [];
  const slices: number[] = [];
  const order: string[] = [];
  const runtime: ObservationRuntime = {
    request: async (url, init) => {
      order.push("request");
      requests.push({
        url,
        method: init.method,
        headers: init.headers,
        redirect: init.redirect,
        at: clock,
      });
      const response = responses.shift();
      assert(response, "Unexpected extra HTTP request");
      if (response instanceof Error) {
        throw response;
      }
      return response;
    },
    now: () => clock,
    wait: async (milliseconds) => {
      order.push("sleep");
      slices.push(milliseconds);
      clock += milliseconds;
    },
    capture: (body, observation) => {
      order.push("capture");
      captures.push({ body: Buffer.from(body), observation });
    },
    captureWait: (observation) => {
      order.push("wait-decision");
      waits.push(observation);
    },
  };
  return { runtime, requests, captures, waits, slices, order };
}

function readObservation(
  selected: ReturnType<typeof transport>,
  budget: ObservationBudget = { remainingWaitMs: 68 * 60_000 },
  maximum = 8 * 1024 * 1024,
  url = observationUrl,
  headers: Readonly<Record<string, string>> = observationHeaders,
) {
  return observeGet(
    { url, headers, label: "producer-preflight-run", maximum },
    budget,
    selected.runtime,
  );
}

test("EF70 retains an ordinary successful observation with no retry or waiting", async () => {
  const selected = transport([new Response('{"id":42}')]);
  const bytes = await readObservation(selected);
  assert.equal(bytes.toString(), '{"id":42}');
  assert.equal(selected.requests.length, 1);
  assert.deepEqual(selected.waits, []);
  assert.deepEqual(selected.order, ["request", "capture"]);
  const observation = selected.captures[0]!.observation;
  assert.equal(observation.status, 200);
  assert.equal(observation.attempt, 1);
  assert.equal(observation.bodyComplete, true);
  assert.equal(observation.successful, true);
  assert.equal(observation.authorizationHeaderSent, false);
});

test("EF70 retains primary quota refusals and waits until the recorded reset", async () => {
  for (const status of [403, 429]) {
    const selected = transport([
      new Response('{"message":"rate limit"}', {
        status,
        headers: {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String((observationEpoch + 90_000) / 1000),
        },
      }),
      new Response("accepted"),
    ]);
    const budget = { remainingWaitMs: 68 * 60_000 };
    assert.equal((await readObservation(selected, budget)).toString(), "accepted");
    assert.equal(selected.requests.length, 2);
    assert.equal(selected.requests[1]!.at, observationEpoch + 91_500);
    assert.equal(selected.waits[0]!.waitMs, 91_500);
    assert.equal(budget.remainingWaitMs, 68 * 60_000 - 91_500);
    assert.deepEqual(selected.order.slice(0, 4), ["request", "capture", "wait-decision", "sleep"]);
    assert.equal(selected.captures[0]!.observation.successful, false);
    assert.equal(selected.captures[0]!.body.toString(), '{"message":"rate limit"}');
    assert.equal(selected.captures[1]!.observation.successful, true);
    assert.equal(selected.captures[1]!.observation.attempt, 2);
  }
});

test("EF70 honors the later provider deadline and preserves the same request", async () => {
  for (const [retryAfter, resetSeconds, expectedWait] of [
    ["180", 90, 180_000],
    ["90", 180, 181_500],
  ] as const) {
    const selected = transport([
      new Response("rate limited", {
        status: 429,
        headers: {
          "retry-after": retryAfter,
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(observationEpoch / 1000 + resetSeconds),
          "set-cookie": "must-not-be-retained",
          "x-github-request-id": "independent-request-fixture",
        },
      }),
      new Response("ok"),
    ]);
    const headers = { ...observationHeaders, Authorization: "Bearer test-only-sentinel" };
    await readObservation(
      selected,
      undefined,
      undefined,
      new URL("https://api.github.com/repos/agent-teams-ai/.github/branches/main"),
      headers,
    );
    assert.equal(selected.waits[0]!.waitMs, expectedWait);
    assert.equal(selected.requests.length, 2);
    for (const request of selected.requests) {
      assert.equal(request.url, selected.requests[0]!.url);
      assert.equal(request.method, "GET");
      assert.equal(request.redirect, "error");
      assert.deepEqual(request.headers, headers);
    }
    assert.equal(selected.captures[0]!.observation.authorizationHeaderSent, true);
    assert.equal(
      selected.captures[0]!.observation.headers["x-github-request-id"],
      "independent-request-fixture",
    );
    const evidence = JSON.stringify([selected.captures, selected.waits]);
    assert.equal(evidence.includes("test-only-sentinel"), false);
    assert.equal(evidence.includes("must-not-be-retained"), false);
  }
});

test("EF70 stops unknown HTTP refusals without an authentication or host fallback", async () => {
  for (const status of [401, 403, 404, 429, 500, 503]) {
    const selected = transport([new Response("provider refusal", { status })]);
    await assert.rejects(readObservation(selected), /backoff/u);
    assert.equal(selected.requests.length, 1);
    assert.equal(selected.captures[0]!.body.toString(), "provider refusal");
    assert.equal(selected.captures[0]!.observation.successful, false);
    assert.deepEqual(selected.waits, []);
  }
  const npm = transport([
    new Response("registry refusal", { status: 403, headers: { "retry-after": "60" } }),
  ]);
  await assert.rejects(
    readObservation(npm, undefined, undefined, new URL("https://registry.npmjs.org/example")),
    /backoff/u,
  );
  assert.equal(npm.requests.length, 1);
  assert.deepEqual(npm.waits, []);
});

test("EF70 retains malformed provider metadata and refuses to guess a wait", async () => {
  const headers: Record<string, string>[] = [
    { "retry-after": "tomorrow" },
    { "retry-after": "-1" },
    { "retry-after": "1.5" },
    { "retry-after": "1e2" },
    { "retry-after": "9007199254740992" },
    { "x-ratelimit-remaining": "unknown" },
    { "x-ratelimit-remaining": "0" },
    { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "unknown" },
    { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "9007199254740991" },
    { "retry-after": "60", "x-ratelimit-remaining": "0" },
  ];
  for (const responseHeaders of headers) {
    const selected = transport([
      new Response("retained before metadata rejection", { status: 403, headers: responseHeaders }),
    ]);
    await assert.rejects(readObservation(selected), /header|deadline/u);
    assert.equal(selected.requests.length, 1);
    assert.equal(selected.captures.length, 1);
    assert.equal(selected.captures[0]!.body.toString(), "retained before metadata rejection");
    assert.deepEqual(selected.waits, []);
  }
});

test("EF70 bounds repeated rate replies to four requests and three increasing waits", async () => {
  const selected = transport(
    Array.from(
      { length: 4 },
      () => new Response("limited", { status: 429, headers: { "retry-after": "0" } }),
    ),
  );
  await assert.rejects(readObservation(selected), /attempts exhausted/u);
  assert.equal(selected.requests.length, 4);
  assert.equal(selected.captures.length, 4);
  assert.deepEqual(
    selected.waits.map((entry) => entry.waitMs),
    [60_000, 120_000, 240_000],
  );
  assert(selected.captures.every((entry) => entry.observation.successful === false));
});

test("EF70 shares its wait budget and never shortens a provider delay", async () => {
  const budget = { remainingWaitMs: 90_000 };
  const selected = transport([
    new Response("limited", { status: 429, headers: { "retry-after": "0" } }),
    new Response("first completed"),
    new Response("limited again", { status: 403, headers: { "retry-after": "60" } }),
    new Response("must not be requested"),
  ]);
  await readObservation(selected, budget);
  assert.equal(budget.remainingWaitMs, 30_000);
  await assert.rejects(readObservation(selected, budget), /shared bootstrap wait budget/u);
  assert.equal(selected.requests.length, 3);
  assert.equal(selected.captures.length, 3);
  assert.equal(selected.waits.length, 1);
  assert.equal(budget.remainingWaitMs, 30_000);
  const beyond = transport([
    new Response("provider requires a longer wait", {
      status: 429,
      headers: { "retry-after": "4081" },
    }),
  ]);
  await assert.rejects(readObservation(beyond), /shared bootstrap wait budget/u);
  assert.equal(beyond.requests.length, 1);
  assert.deepEqual(beyond.waits, []);
});

test("EF70 refuses another GET until the provider wait deadline elapsed", async () => {
  const selected = transport([
    new Response("limited", { status: 429, headers: { "retry-after": "60" } }),
    new Response("must not be requested"),
  ]);
  await assert.rejects(
    observeGet(
      {
        url: observationUrl,
        headers: observationHeaders,
        label: "provider-wait",
        maximum: 1024,
      },
      { remainingWaitMs: 68 * 60_000 },
      { ...selected.runtime, wait: async () => {} },
    ),
    /deadline has not elapsed/u,
  );
  assert.equal(selected.requests.length, 1);
});

test("EF70 enforces streaming bounds and marks retained prefixes as incomplete", async () => {
  const exact = transport([new Response("x".repeat(64))]);
  assert.equal((await readObservation(exact, undefined, 64)).length, 64);
  const overflow = transport([new Response("x".repeat(65))]);
  await assert.rejects(readObservation(overflow, undefined, 64), /Incomplete bounded/u);
  assert.equal(overflow.captures[0]!.body.length, 64);
  assert.equal(overflow.captures[0]!.observation.bodyComplete, false);
  assert.equal(overflow.captures[0]!.observation.bodyTruncated, true);
  assert.equal(overflow.captures[0]!.observation.successful, false);
  for (const bytes of [64 * 1024, 64 * 1024 + 1]) {
    const failed = transport([
      new Response("e".repeat(bytes), {
        status: 403,
        headers: bytes > 64 * 1024 ? { "retry-after": "60" } : {},
      }),
    ]);
    await assert.rejects(readObservation(failed), /Incomplete bounded|backoff/u);
    assert.equal(failed.captures[0]!.body.length, 64 * 1024);
    assert.equal(failed.captures[0]!.observation.bodyComplete, bytes === 64 * 1024);
    assert.equal(failed.requests.length, 1);
    assert.deepEqual(failed.waits, []);
  }
});

test("EF70 retains an interrupted response prefix and never retries a partial body", async () => {
  let pulls = 0;
  const selected = transport([
    new Response(
      new ReadableStream<Uint8Array>({
        pull(controller) {
          if (pulls++ === 0) {
            controller.enqueue(Buffer.from("prefix"));
          } else {
            controller.error(new Error("body interrupted"));
          }
        },
      }),
      { status: 429, headers: { "retry-after": "60" } },
    ),
  ]);
  await assert.rejects(readObservation(selected), /Incomplete bounded/u);
  const retained = selected.captures[0]!;
  assert.equal(retained.body.toString(), "prefix");
  assert.equal(retained.observation.bodyComplete, false);
  assert.equal(retained.observation.bodyReadError, "body interrupted");
  assert.equal(retained.observation.successful, false);
  assert.equal(selected.requests.length, 1);
  assert.deepEqual(selected.waits, []);
});

test("EF70 does not retry network errors or accept a missing response body", async () => {
  const network = transport([new Error("network unavailable")]);
  await assert.rejects(readObservation(network), /network unavailable/u);
  assert.equal(network.requests.length, 1);
  assert.deepEqual(network.captures, []);
  assert.deepEqual(network.waits, []);
  const missing = transport([new Response(null, { status: 204 })]);
  await assert.rejects(readObservation(missing), /Incomplete bounded/u);
  assert.equal(missing.captures[0]!.body.length, 0);
  assert.equal(missing.captures[0]!.observation.bodyComplete, false);
  assert.equal(missing.captures[0]!.observation.bodyReadError, "Response body is missing");
  assert.deepEqual(missing.waits, []);
});

function installedKernelFixture() {
  const installation = realpathSync(mkdtempSync(join(tmpdir(), "ef70-public-kernel-")));
  const kernelRoot = join(installation, "node_modules/@agent-teams/repository-mutation");
  const entry = join(kernelRoot, "public/runtime.js");
  mkdirSync(join(kernelRoot, "public"), { recursive: true });
  writeFileSync(join(installation, "package.json"), '{"private":true,"type":"module"}\n');
  writeFileSync(entry, 'export const fixtureIdentity = "selected-public-kernel";\n');
  writeFileSync(join(kernelRoot, "private.cjs"), 'throw new Error("Private fallback executed");\n');
  const manifest = (publicRoot: unknown) => {
    writeFileSync(
      join(kernelRoot, "package.json"),
      JSON.stringify({
        name: "@agent-teams/repository-mutation",
        version: "0.5.2",
        type: "module",
        main: "./private.cjs",
        exports: { ".": publicRoot, "./package.json": "./package.json" },
      }) + "\n",
    );
  };
  manifest({ types: "./public/runtime.d.ts", import: "./public/runtime.js" });
  return { installation, kernelRoot, entry, manifest };
}

test("EF70 loads the declared import-only kernel public entry when CommonJS resolution refuses", async (t) => {
  const fixture = installedKernelFixture();
  t.after(() => rmSync(fixture.installation, { recursive: true, force: true }));
  const legacy = createRequire(join(fixture.installation, "package.json"));
  assert.throws(() => legacy.resolve("@agent-teams/repository-mutation"), {
    code: "ERR_PACKAGE_PATH_NOT_EXPORTED",
  });
  const selected = resolveInstalledPublicKernel(fixture.installation);
  assert.equal(selected.kernelRoot, fixture.kernelRoot);
  assert.equal(selected.entrypointURL, pathToFileURL(fixture.entry).href);
  const module: unknown = await import(selected.entrypointURL);
  assert(module !== null && typeof module === "object");
  assert.equal(Reflect.get(module, "fixtureIdentity"), "selected-public-kernel");
});

test("EF70 refuses unsupported public conditions instead of bypassing their resolution order", (t) => {
  const fixture = installedKernelFixture();
  t.after(() => rmSync(fixture.installation, { recursive: true, force: true }));
  for (const condition of ["node", "default", "require"]) {
    fixture.manifest({
      [condition]: "./private.cjs",
      types: "./public/runtime.d.ts",
      import: "./public/runtime.js",
    });
    assert.throws(
      () => resolveInstalledPublicKernel(fixture.installation),
      /Unsupported installed kernel public export conditions/u,
    );
  }
});

test("EF70 refuses nonliteral and escaping declared public import targets", (t) => {
  const fixture = installedKernelFixture();
  t.after(() => rmSync(fixture.installation, { recursive: true, force: true }));
  const forbidden = join(fixture.kernelRoot, "NODE_MODULES/other");
  mkdirSync(forbidden, { recursive: true });
  writeFileSync(join(forbidden, "index.js"), 'throw new Error("Forbidden target executed");\n');
  for (const target of [
    "../private.cjs",
    "./../private.cjs",
    "/private.cjs",
    "file:///private.cjs",
    "./public//runtime.js",
    "./public/./runtime.js",
    "./node_modules/other/index.js",
    "./NODE_MODULES/other/index.js",
    "./Node_Modules/other/index.js",
    "./public/%2e%2e/private.cjs",
    "./public/runtime.js?selection=other",
    "./public/runtime.js#other",
  ]) {
    fixture.manifest({ types: "./public/runtime.d.ts", import: target });
    assert.throws(() => resolveInstalledPublicKernel(fixture.installation), /Public ESM target/u);
  }
});

test("EF70 refuses a public entry that escapes its physical kernel through a directory link", (t) => {
  const fixture = installedKernelFixture();
  t.after(() => rmSync(fixture.installation, { recursive: true, force: true }));
  const outside = join(fixture.installation, "outside-kernel");
  mkdirSync(outside);
  writeFileSync(join(outside, "runtime.js"), 'throw new Error("Escaped entry executed");\n');
  symlinkSync(outside, join(fixture.kernelRoot, "bridge"), "junction");
  fixture.manifest({ types: "./public/runtime.d.ts", import: "./bridge/runtime.js" });
  assert.throws(
    () => resolveInstalledPublicKernel(fixture.installation),
    /Public ESM entry must remain inside the selected physical kernel/u,
  );
});

test("EF70 refuses an ancestor kernel when the selected installation has no kernel", (t) => {
  const fixture = installedKernelFixture();
  t.after(() => rmSync(fixture.installation, { recursive: true, force: true }));
  const child = join(fixture.installation, "different-installation");
  mkdirSync(child);
  writeFileSync(join(child, "package.json"), '{"private":true,"type":"module"}\n');
  assert.equal(
    createRequire(join(child, "package.json")).resolve(
      "@agent-teams/repository-mutation/package.json",
    ),
    join(fixture.kernelRoot, "package.json"),
  );
  assert.throws(() => resolveInstalledPublicKernel(child), { code: "ENOENT" });
});

test("EF70 snapshots only the exact retained owner hardlink without following links", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-local-evidence-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const localRoot = join(root, ".agent-teams-local");
  const token = "03ff0fcf-d214-45db-8e34-133558d5d236";
  const retiredRoot = join(localRoot, ".foundation-retired-evidence-");
  const retiredDirectory = join(retiredRoot, token);
  mkdirSync(retiredDirectory, { recursive: true });
  const retained = join(root, "published-image");
  const observed = join(retiredDirectory, "owned-temporary");
  const relativePath = `.agent-teams-local/.foundation-retired-evidence-/${token}/owned-temporary`;
  writeFileSync(retained, "same immutable inode bytes", { mode: 0o600 });
  linkSync(retained, observed);

  const before = readStableLocalEvidenceFile(observed, relativePath);
  assert.equal(before.bytes.toString(), "same immutable inode bytes");
  assert.equal(before.mode, 0o600);
  assert.equal(before.links, "2");
  assert.deepEqual(readStableLocalEvidenceFile(observed, relativePath), before);

  unlinkSync(observed);
  const unrelatedDirectory = join(localRoot, "unrelated");
  mkdirSync(unrelatedDirectory);
  const unrelated = join(unrelatedDirectory, "owned-temporary");
  linkSync(retained, unrelated);
  assert.throws(
    () => readStableLocalEvidenceFile(unrelated, ".agent-teams-local/unrelated/owned-temporary"),
    /admitted link count/u,
  );
  unlinkSync(unrelated);

  linkSync(retained, observed);
  linkSync(retained, unrelated);
  assert.throws(() => readStableLocalEvidenceFile(observed, relativePath), /admitted link count/u);
  unlinkSync(unrelated);

  unlinkSync(observed);
  symlinkSync(retained, observed);
  assert.throws(() => readStableLocalEvidenceFile(observed, relativePath), /admitted link count/u);
});

test("EF70 snapshots both retained names of a published then completed known-file journal", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-completed-evidence-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const localRoot = join(root, ".agent-teams-local");
  const temporaryToken = "03ff0fcf-d214-45db-8e34-133558d5d236";
  const completedToken = "da21b178-de3c-4e16-9fb3-c32a0ba2daed";
  const temporaryName = `.agent-teams-local/.foundation-retired-evidence-/${temporaryToken}/owned-temporary`;
  const completedName = `.agent-teams-local/scaffolding-transaction.json.completed-known-file-evidence/${completedToken}/evidence`;
  mkdirSync(join(localRoot, ".foundation-retired-evidence-", temporaryToken), { recursive: true });
  mkdirSync(
    join(localRoot, "scaffolding-transaction.json.completed-known-file-evidence", completedToken),
    { recursive: true },
  );
  const candidate = join(localRoot, "scaffolding-transaction.json.known-file.tmp");
  const canonical = join(localRoot, "scaffolding-transaction.json");
  const temporary = join(root, temporaryName);
  const completed = join(root, completedName);
  const content = "same completed journal inode bytes";
  writeFileSync(candidate, content, { mode: 0o600 });
  linkSync(candidate, canonical);
  renameSync(candidate, temporary);
  renameSync(canonical, completed);
  assert.equal(
    lstatSync(temporary, { bigint: true }).ino,
    lstatSync(completed, { bigint: true }).ino,
  );
  for (const name of [temporaryName, completedName]) {
    const snapshot = readStableLocalEvidenceFile(join(root, name), name);
    assert.equal(snapshot.bytes.toString(), content);
    assert.equal(snapshot.mode, 0o600);
    assert.equal(snapshot.links, "2");
    assert.deepEqual(readStableLocalEvidenceFile(join(root, name), name), snapshot);
  }

  const unrelated = join(localRoot, "unrelated");
  linkSync(completed, unrelated);
  for (const name of [temporaryName, completedName]) {
    assert.throws(() => readStableLocalEvidenceFile(join(root, name), name), /"nlink":"3"/u);
  }
  unlinkSync(temporary);
  assert.throws(
    () => readStableLocalEvidenceFile(unrelated, ".agent-teams-local/unrelated"),
    /"nlink":"2"/u,
  );
  unlinkSync(unrelated);
  linkSync(completed, temporary);
  unlinkSync(completed);
  symlinkSync(temporary, completed);
  assert.throws(() => readStableLocalEvidenceFile(completed, completedName), /"kind":"symlink"/u);
});

test("EF70 local evidence refuses oversized files with the selected path and observed metadata", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-evidence-bounds-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "oversized");
  const name = ".agent-teams-local/oversized";
  writeFileSync(path, "");
  truncateSync(path, 64 * 1024 * 1024 + 1);
  assert.throws(() => readStableLocalEvidenceFile(path, name), {
    message: `Local owner evidence is not one bounded regular file with an admitted link count: ${JSON.stringify({ path, name, kind: "file", nlink: "1", size: "67108865" })}`,
  });
});

test("EF70 refuses two-link completed evidence outside the exact UUIDv4 terminal name", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-evidence-names-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const retained = join(root, "retained");
  writeFileSync(retained, "retained evidence");
  const token = "da21b178-de3c-4e16-9fb3-c32a0ba2daed";
  const terminalRoot =
    ".agent-teams-local/scaffolding-transaction.json.completed-known-file-evidence";
  for (const name of [
    `.agent-teams-local/other.json.completed-known-file-evidence/${token}/evidence`,
    `${terminalRoot}/${token.replace("-4e16-", "-5e16-")}/evidence`,
    `${terminalRoot}/${token.replace("-9fb3-", "-7fb3-")}/evidence`,
    `${terminalRoot}/${token.toUpperCase()}/evidence`,
    `${terminalRoot}/${token}/owned-temporary`,
    `${terminalRoot}/${token}/evidence.extra`,
    `${terminalRoot}/${token}/nested/evidence`,
  ]) {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    linkSync(retained, path);
    assert.throws(() => readStableLocalEvidenceFile(path, name), /"nlink":"2"/u);
    unlinkSync(path);
  }
});

test("EF70 local evidence refuses an inode mutated during its descriptor read", (t) => {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "ef70-evidence-mutation-")));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "changing");
  writeFileSync(path, "original");
  const originalRead = filesystem.readSync;
  let mutated = false;
  t.mock.method(filesystem, "readSync", (...args: Parameters<typeof originalRead>) => {
    const count = originalRead(...args);
    if (!mutated) {
      mutated = true;
      writeFileSync(path, "changed after read");
    }
    return count;
  });
  syncBuiltinESMExports();
  try {
    assert.throws(
      () => readStableLocalEvidenceFile(path, ".agent-teams-local/changing"),
      /Local owner evidence changed during its read/u,
    );
    assert.equal(mutated, true);
  } finally {
    t.mock.restoreAll();
    syncBuiltinESMExports();
  }
});

const campaignTools = new URL("../tools/ef70-managed-campaign/", import.meta.url);
const mebibyte = 1024 * 1024;

function observationEnvironment(runner: string): NodeJS.ProcessEnv {
  return {
    ...process.env,
    GITHUB_ACTIONS: "true",
    GITHUB_REPOSITORY: "agent-teams-ai/extension-foundation",
    GITHUB_REPOSITORY_ID: "1333298097",
    GITHUB_EVENT_NAME: "push",
    GITHUB_REF: "refs/heads/docs/coordinated-module-foundation-20261126",
    GITHUB_RUN_ID: "1",
    GITHUB_RUN_ATTEMPT: "1",
    RUNNER_TEMP: runner,
    EF_CAMPAIGN_OUTPUT: join(runner, "ef70-evidence-1-1", "capture"),
  };
}

function retainedJournalFixture(root: string, count: number): ReadonlyMap<string, string> {
  const expected = new Map<string, string>();
  // The original run captured 112 retired journals (largest: 443,761 bytes)
  // before its local census failed. This independent fixture models both admitted
  // terminal names for each journal at that size, not controller execution.
  for (let index = 0; index < count; index += 1) {
    const token = `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
    const names = [
      `.agent-teams-local/.foundation-retired-evidence-/${token}/owned-temporary`,
      `.agent-teams-local/scaffolding-transaction.json.completed-known-file-evidence/${token}/evidence`,
    ];
    const content = Buffer.from(
      JSON.stringify({
        schemaVersion: 6,
        format: "agent-teams.repository-mutation.transaction-envelope/v1",
        state: "APPLYING",
        payloadKind: "agent-teams.repository-mutation.known-file-journal/v1",
        payload: {
          schemaVersion: 1,
          operations: Array.from({ length: 6 }, (_, i) => ({ index: i })),
        },
        fixtureJournal: index,
      }).padEnd(443_760, " ") + "\n",
    );
    assert.equal(content.length, 443_761);
    const hash = `sha256:${createHash("sha256").update(content).digest("hex")}`;
    for (const name of names) {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      expected.set(name, hash);
    }
    writeFileSync(join(root, names[0]!), content, { mode: 0o600 });
    linkSync(join(root, names[0]!), join(root, names[1]!));
  }
  return expected;
}

function captureLocalEvidence(runner: string, root: string) {
  const initialize = new URL("owned-root.ts", campaignTools).href;
  const observer = new URL("stage-b/refusal-evidence.ts", campaignTools).href;
  // This isolated child invokes only the real read-only snapshot function.
  // No controller, managed operation, provider or qualification is executed.
  const source = [
    `const { initializeCampaignRoots } = await import(${JSON.stringify(initialize)});`,
    "initializeCampaignRoots();",
    `const { localEvidence } = await import(${JSON.stringify(observer)});`,
    `console.log(JSON.stringify(localEvidence(${JSON.stringify(root)}, "local-evidence-before")));`,
  ].join("\n");
  return spawnSync(process.execPath, ["--input-type=module", "--eval", source], {
    env: observationEnvironment(runner),
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
    timeout: 60_000,
  });
}

test("EF70 snapshots retained pairs at the observed 112-journal scale above 64 MiB", (t) => {
  const runner = realpathSync(mkdtempSync(join(tmpdir(), "ef70-local-budget-")));
  t.after(() => rmSync(runner, { recursive: true, force: true }));
  const root = join(runner, "fixture");
  const expected = retainedJournalFixture(root, 112);
  const captured = captureLocalEvidence(runner, root);
  assert.equal(captured.error, undefined);
  assert.equal(captured.status, 0, captured.stderr);
  const parsed: unknown = JSON.parse(captured.stdout);
  assert(Array.isArray(parsed));
  let bytes = 0;
  const observed = new Map<string, string>();
  for (const value of parsed) {
    assert(value && typeof value === "object" && !Array.isArray(value));
    const entry = value as Record<string, unknown>;
    if (entry["state"] !== "file") continue;
    assert.equal(entry["mode"], 0o600);
    assert.equal(entry["links"], "2");
    assert.equal(entry["bytes"], 443_761);
    assert.equal(typeof entry["path"], "string");
    assert.equal(typeof entry["sha256"], "string");
    observed.set(entry["path"] as string, entry["sha256"] as string);
    bytes += 443_761;
  }
  assert.deepEqual(observed, expected);
  assert.equal(bytes, 99_402_464);
  assert(bytes > 64 * mebibyte && bytes < 128 * mebibyte);
});

test("EF70 still refuses a retained-journal census above the finite 128 MiB budget", (t) => {
  const runner = realpathSync(mkdtempSync(join(tmpdir(), "ef70-local-over-budget-")));
  t.after(() => rmSync(runner, { recursive: true, force: true }));
  const root = join(runner, "fixture");
  retainedJournalFixture(root, 152);
  const captured = captureLocalEvidence(runner, root);
  assert.equal(captured.error, undefined);
  assert.notEqual(captured.status, 0);
  assert.match(captured.stderr, /Local owner evidence exceeds byte bound/u);
});

function sparseReportFixture(runner: string, count: number): string {
  const root = join(runner, "ef70-evidence-1-1");
  mkdirSync(root);
  for (let index = 0; index < count; index += 1) {
    const path = join(root, `retained-journal-${String(index).padStart(3, "0")}`);
    writeFileSync(path, "");
    truncateSync(path, 16 * mebibyte);
    const stat = lstatSync(path);
    assert(stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1);
    assert(stat.blocks * 512 <= 4096, "Raw-budget fixtures must remain sparse");
  }
  writeFileSync(join(root, "observation.json"), '{"fixture":"raw-census-only"}\n');
  return root;
}

function captureReport(runner: string, root: string) {
  return spawnSync(process.execPath, [fileURLToPath(new URL("report.ts", campaignTools)), root], {
    env: observationEnvironment(runner),
    encoding: "utf8",
    maxBuffer: 1024 * 1024,
    timeout: 60_000,
  });
}

test("EF70 reports more than 512 MiB raw evidence without expanding capsule selection", (t) => {
  const runner = realpathSync(mkdtempSync(join(tmpdir(), "ef70-report-budget-")));
  t.after(() => rmSync(runner, { recursive: true, force: true }));
  const root = sparseReportFixture(runner, 72);
  const captured = captureReport(runner, root);
  assert.equal(captured.error, undefined);
  assert.equal(captured.status, 0, captured.stderr);
  const line = captured.stdout
    .split("\n")
    .find((value) => value.startsWith("EF70_EVIDENCE_CAPSULE "));
  assert(line);
  const metadata: unknown = JSON.parse(line.slice("EF70_EVIDENCE_CAPSULE ".length));
  assert(metadata && typeof metadata === "object" && !Array.isArray(metadata));
  const actual = metadata as Record<string, unknown>;
  assert.equal(actual["fileCount"], 73);
  assert.equal(actual["transportedFileCount"], 1);
  assert.equal(actual["capturedBytes"], 72 * 16 * mebibyte + 30);
  assert.equal(actual["selectedBytes"], 30);
  assert.equal(actual["allCapturedMetadataUnchangedDuringRead"], true);
});

test("EF70 report still refuses more than 1280 MiB raw evidence", (t) => {
  const runner = realpathSync(mkdtempSync(join(tmpdir(), "ef70-report-over-budget-")));
  t.after(() => rmSync(runner, { recursive: true, force: true }));
  const root = sparseReportFixture(runner, 81);
  const captured = captureReport(runner, root);
  assert.equal(captured.error, undefined);
  assert.notEqual(captured.status, 0);
  assert.match(captured.stderr, /Evidence census exceeds total byte bound/u);
});
