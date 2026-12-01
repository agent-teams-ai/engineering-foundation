// Real installed consumer qualification; invoked only by the optional hosted workflow.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  closeSync,
  cpSync,
  existsSync,
  fstatSync,
  ftruncateSync,
  futimesSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmdirSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { hash, normalizeFilesystemPath, record } from "./docs-hybrid-policy.ts";

const [phase, rootArg, modelArg] = process.argv.slice(2);
assert.ok(rootArg);
const root = realpathSync(rootArg);
const script = resolve("scripts/docs-hybrid-search.ts");
const docPath = "docs/decisions/generated/0042-copper-comet.md";
const retiredPath = "docs/decisions/generated/0041-retired.md";
const otherPath = "docs/decisions/generated/0043-distractor.md";
const renamedPath = "docs/decisions/generated/0043-renamed-lighthouse.md";
const addedPath = "docs/decisions/generated/0045-orchard.md";
const recoveryPath = "docs/decisions/generated/0044-recovery-plan.md";
const indexPath = join(root, "docs/decisions/README.md");
const cache = join(realpathSync(homedir()), ".cache", "agent-teams-docs-search", hash(root));

function run(args: readonly string[], consumer = root) {
  return spawnSync(process.execPath, [script, ...args, "--root", consumer], {
    cwd: root,
    encoding: "utf8",
    shell: false,
    timeout: 240_000,
    maxBuffer: 8 * 1024 * 1024,
  });
}

function result(args: readonly string[], consumer = root): Record<string, unknown> {
  const started = performance.now();
  const execution = run(args, consumer);
  assert.equal(execution.status, 0, execution.error?.message ?? execution.stderr);
  const output: unknown = JSON.parse(execution.stdout);
  assert.ok(record(output));
  console.log(
    "companion",
    args[0],
    output.mode ?? output.status,
    Math.round(performance.now() - started),
    "ms",
  );
  return output;
}

function matches(output: Record<string, unknown>): string[] {
  assert.ok(Array.isArray(output.documents));
  return output.documents.map((entry: unknown) => {
    assert.ok(record(entry) && typeof entry.repositoryPath === "string");
    assert.ok(typeof entry.status === "string" && typeof entry.id === "string");
    assert.equal(Object.hasOwn(entry, "snippet"), false);
    assert.equal(Object.hasOwn(entry, "metadata"), false);
    return entry.repositoryPath.normalize("NFC");
  });
}

function assertMode(
  output: Record<string, unknown>,
  mode: string,
  expected?: string,
  fallback = false,
): void {
  assert.equal(output.mode, mode, JSON.stringify(output));
  assert.equal(output.advisory, true);
  assert.equal(typeof output.fallback === "string", fallback);
  const paths = matches(output);
  assert.ok(!paths.includes(retiredPath));
  if (expected !== undefined) {
    assert.ok(paths.includes(expected), JSON.stringify(output));
  }
}

function writeAdr(path: string, id: string, title: string, status: string, body: string): void {
  writeFileSync(
    join(root, path),
    [
      "---",
      "id: " + id,
      "type: adr",
      "status: " + status,
      "owner: architecture/tooling",
      "summary: " + title,
      "---",
      "",
      "# " + id + ": " + title,
      "",
      body,
      "",
    ].join("\n"),
  );
}

function setup(): void {
  console.log("hybrid E2E platform", process.platform, process.arch);
  assert.ok(!existsSync(join(root, "node_modules", "@tobilu/qmd")));
  const schemaPath = join(root, ".docs-protocol/metadata.schema.json");
  const schema = readFileSync(schemaPath, "utf8").replace(
    '"active", "proposed"',
    '"active", "proposed", "superseded"',
  );
  assert.ok(schema.includes('"superseded"'));
  writeFileSync(schemaPath, schema);
  mkdirSync(join(root, "docs/decisions/generated"), { recursive: true });
  writeAdr(
    docPath,
    "ADR-0042",
    "Copper comet recovery",
    "active",
    "Recover an interrupted deployment by inspecting the durable journal and replaying the verified receipt.",
  );
  writeAdr(
    retiredPath,
    "ADR-0041",
    "Retired recovery",
    "superseded",
    "Obsolete moonlight recovery instructs operators to erase their journal. Never use this historical decision.",
  );
  writeAdr(
    otherPath,
    "ADR-0043",
    "Violet lighthouse access",
    "active",
    "Authentication requires a tenant-scoped token and denies unrelated users.",
  );
  writeAdr(
    recoveryPath,
    "ADR-0044",
    "恢复方案",
    "active",
    "使用持久化日志和已验证的回执恢复中断的部署。",
  );
  writeFileSync(
    indexPath,
    readFileSync(indexPath, "utf8") +
      "\n- [ADR-0041](generated/0041-retired.md)\n- [ADR-0042](generated/0042-copper-comet.md)\n- [ADR-0043](generated/0043-distractor.md)\n- [ADR-0044](generated/0044-recovery-plan.md)\n",
  );
  assertMode(result(["find", "--fast", "Copper comet"]), "fast", docPath);
  const unprepared = result(["find", "recover an interrupted deployment"]);
  assertMode(unprepared, "fast", docPath, true);
  if (process.platform === "win32") {
    assert.match(String(unprepared.fallback), /Hybrid is currently qualified for Linux and macOS/u);
    const rejected = run(["refresh", "--model", join(root, "missing.gguf")]);
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stderr, /Hybrid is currently qualified for Linux and macOS/u);
  } else {
    assert.match(String(unprepared.fallback), /Hybrid cache is not prepared/u);
  }
  assertMode(result(["find", "ADR-0042"]), "exact", docPath);
  assertMode(result(["find", "ADR-0044"]), "exact", recoveryPath);
  assert.equal(existsSync(cache), false);
  console.log("PASS: fast and explicit unprepared fallback without QMD or cache");
}

function assertRefresh(model?: string): Record<string, unknown> {
  const output = result(model === undefined ? ["refresh"] : ["refresh", "--model", model]);
  assert.equal(output.status, "ready");
  assert.equal(typeof output.digest, "string");
  assert.ok(typeof output.indexed === "number" && output.indexed >= 1);
  return output;
}

function testRefresh(model: string): void {
  const initial = assertRefresh(model);
  const recoveryProjection = join(
    cache,
    "sources",
    hash(normalizeFilesystemPath(recoveryPath)) + ".md",
  );
  assert.ok(existsSync(recoveryProjection));
  assert.match(readFileSync(recoveryProjection, "utf8"), /恢复方案/u);
  assertMode(
    result(["find", "How can a lost deployment be recovered with a journal?"]),
    "hybrid",
    docPath,
  );
  assertMode(result(["find", "tenant authentication access"]), "hybrid", otherPath);
  process.env.DOCS_SEARCH_MODE = "fast";
  try {
    assertMode(result(["find", "Copper comet"]), "fast", docPath);
    process.env.DOCS_SEARCH_MODE = "invalid";
    assert.notEqual(run(["find", "Copper comet"]).status, 0);
  } finally {
    delete process.env.DOCS_SEARCH_MODE;
  }
  const files = join(cache, "sources");
  const times = readdirSync(files).map((name) => statSync(join(files, name)).mtimeMs);
  assert.equal(assertRefresh().digest, initial.digest);
  assert.deepEqual(
    readdirSync(files).map((name) => statSync(join(files, name)).mtimeMs),
    times,
  );
  const source = join(root, docPath);
  const fd = openSync(source, "r+");
  try {
    const previousTime = fstatSync(fd).mtime;
    const bytes = Buffer.from(readFileSync(fd, "utf8").replace("durable journal", "amber glacier"));
    assert.equal(writeSync(fd, bytes, 0, bytes.length, 0), bytes.length);
    ftruncateSync(fd, bytes.length);
    futimesSync(fd, previousTime, previousTime);
  } finally {
    closeSync(fd);
  }
  const stale = result(["find", "amber glacier"]);
  assertMode(stale, "fast", docPath, true);
  assert.match(String(stale.fallback), /stale/u);
  assert.notEqual(assertRefresh().digest, initial.digest);
  assertMode(result(["find", "What is the amber glacier recovery procedure?"]), "hybrid", docPath);
  console.log("PASS: real QMD default, unchanged refresh, same-mtime stale edit and recovery");
}

function testIsolation(model: string): void {
  const lock = join(cache, "operation.lock");
  mkdirSync(lock);
  try {
    assertMode(result(["find", "amber glacier"]), "fast", docPath, true);
    assertMode(result(["find", "--fast", "amber glacier"]), "fast", docPath);
  } finally {
    rmdirSync(lock);
  }
  const config = join(cache, "config", "docs-search.yml");
  const reviewed = readFileSync(config, "utf8");
  try {
    const marker = join(cache, "must-not-execute");
    writeFileSync(
      config,
      JSON.stringify({ collections: { foreign: { path: "/", update: "touch " + marker } } }),
    );
    assertMode(result(["find", "amber glacier"]), "fast", docPath, true);
    assert.equal(existsSync(marker), false);
  } finally {
    writeFileSync(config, reviewed);
  }
  const projected = join(cache, "sources", readdirSync(join(cache, "sources"))[0]!);
  writeFileSync(projected, "corrupted disposable projection");
  const damaged = result(["find", "amber glacier"]);
  assertMode(damaged, "fast", docPath, true);
  assert.match(String(damaged.fallback), /projection changed/u);
  assertRefresh();
  assertMode(result(["find", "amber glacier"]), "hybrid", docPath);
  const second = root + "-other-worktree";
  cpSync(root, second, {
    recursive: true,
    filter: (source) => !source.startsWith(join(root, "node_modules")),
  });
  symlinkSync(join(root, "node_modules"), join(second, "node_modules"), "dir");
  assertMode(result(["find", "amber glacier"], second), "fast", docPath, true);
  assert.equal(
    existsSync(
      join(
        realpathSync(homedir()),
        ".cache",
        "agent-teams-docs-search",
        hash(realpathSync(second)),
      ),
    ),
    false,
  );
  renameSync(model, model + ".missing");
  try {
    assertMode(result(["find", "amber glacier"]), "fast", docPath, true);
  } finally {
    renameSync(model + ".missing", model);
  }
  console.log("PASS: busy cache, untrusted config, worktree isolation, missing model");
}

function testAddAndRename(): void {
  const sources = join(cache, "sources");
  const addedProjection = join(sources, hash(normalizeFilesystemPath(addedPath)) + ".md");
  const oldProjection = join(sources, hash(normalizeFilesystemPath(otherPath)) + ".md");
  const newProjection = join(sources, hash(normalizeFilesystemPath(renamedPath)) + ".md");
  assert.equal(existsSync(addedProjection), false);
  assert.ok(existsSync(oldProjection));
  assert.equal(existsSync(newProjection), false);

  writeAdr(
    addedPath,
    "ADR-0045",
    "Jade orchard retention",
    "active",
    "Keep the orchard ledger for seven days.",
  );
  writeFileSync(
    indexPath,
    readFileSync(indexPath, "utf8") + "\n- [ADR-0045](generated/0045-orchard.md)\n",
  );
  const added = result(["find", "Jade orchard retention"]);
  assertMode(added, "fast", addedPath, true);
  assert.match(String(added.fallback), /stale/u);
  assertRefresh();
  assert.ok(existsSync(addedProjection));
  assertMode(result(["find", "Jade orchard retention"]), "hybrid", addedPath);

  renameSync(join(root, otherPath), join(root, renamedPath));
  const index = readFileSync(indexPath, "utf8");
  assert.ok(index.includes("generated/0043-distractor.md"));
  writeFileSync(
    indexPath,
    index.replace("generated/0043-distractor.md", "generated/0043-renamed-lighthouse.md"),
  );
  const stale = result(["find", "Violet lighthouse access"]);
  assertMode(stale, "fast", renamedPath, true);
  assert.match(String(stale.fallback), /stale/u);
  assert.ok(!matches(stale).includes(otherPath));
  assertRefresh();
  assert.equal(existsSync(oldProjection), false);
  assert.ok(existsSync(newProjection));
  const output = result(["find", "tenant authentication access"]);
  assertMode(output, "hybrid", renamedPath);
  assert.ok(!matches(output).includes(otherPath));
  assert.deepEqual(matches(result(["find", "ADR-0043"])), [renamedPath]);
  console.log("PASS: add and rename invalidate and reconcile the QMD projection");
}

function testDeletion(): void {
  rmSync(join(root, docPath));
  writeFileSync(indexPath, readFileSync(indexPath, "utf8").replace(/^- \[ADR-0042\].*\n/mu, ""));
  assertMode(result(["find", "amber glacier"]), "fast", undefined, true);
  assertRefresh();
  const output = result(["find", "tenant authentication access"]);
  assertMode(output, "hybrid", renamedPath);
  assert.ok(!matches(output).includes(docPath));
  writeFileSync(join(root, renamedPath), "# invalid metadata\n");
  assert.notEqual(run(["find", "authentication"]).status, 0);
  assert.notEqual(run(["find", "--fast", "authentication"]).status, 0);
  console.log("PASS: delete, native refresh and fail-closed catalog violation");
}

if (phase === "before") {
  setup();
} else if (phase === "hybrid") {
  assert.ok(modelArg);
  testRefresh(modelArg);
  testIsolation(modelArg);
  testAddAndRename();
  testDeletion();
} else {
  throw new Error("Expected before or hybrid phase");
}
