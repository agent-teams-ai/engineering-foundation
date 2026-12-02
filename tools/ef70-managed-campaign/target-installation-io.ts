import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { archiveCommandEnvironment } from "../ef70-managed-adoption/artifact-zip.ts";
import {
  inventory,
  regularImage,
  relativePath,
  siblingRoots,
} from "../ef70-managed-adoption/files.ts";
import { row, type Row, digest } from "./campaign-io.ts";
import { observationChildEnvironment, ownedDirectory } from "./owned-root.ts";
import {
  admitTargetPreparation,
  preparationId,
  preparationSha,
  targetPreparationBranch,
} from "./target-installation-contract.ts";

export const targetProducerRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export function requiredTargetEnvironment(name: string): string {
  const value = process.env[name];
  assert(
    typeof value === "string" && value.length > 0 && !/[\0\r\n]/u.test(value),
    "Required preparation environment: " + name,
  );
  return value;
}
export class TargetPreparationIO {
  readonly stage: "preflight" | "authority" | "installation" | "intake";
  readonly root: string;
  private readonly commandCounts = new Map<string, number>();
  constructor(root: string, stage: TargetPreparationIO["stage"], create = false) {
    if (create) {
      ownedDirectory(dirname(root));
      mkdirSync(root, { mode: 0o700 });
    }
    ownedDirectory(root);
    this.root = root;
    this.stage = stage;
    if (!existsSync(join(root, "raw"))) {
      mkdirSync(join(root, "raw"), { mode: 0o700 });
    }
    ownedDirectory(join(root, "raw"));
  }
  retain(name: string, bytes: Buffer | string): string {
    relativePath(name);
    const path = join(this.root, name);
    assert.equal(resolve(path), path);
    ownedDirectory(dirname(path));
    writeFileSync(path, bytes, { flag: "wx", mode: 0o600 });
    return path;
  }
  record(name: string, value: unknown): string {
    return this.retain(name + ".json", JSON.stringify(value, null, 2) + "\n");
  }
  command(label: string, executable: string, args: readonly string[], cwd: string): Buffer {
    assert.match(label, /^[a-z0-9][a-z0-9-]{0,100}$/u);
    const count = (this.commandCounts.get(label) ?? 0) + 1;
    this.commandCounts.set(label, count);
    const stem = "raw/" + this.stage + "-" + label + (count === 1 ? "" : "-" + count);
    const startedAt = new Date().toISOString();
    const result = spawnSync(executable, args, {
      cwd,
      shell: false,
      env: archiveCommandEnvironment(observationChildEnvironment()),
      timeout: 1_200_000,
      maxBuffer: 32 * 1024 * 1024,
    });
    const streams: Row = {};
    for (const [stream, content] of [
      ["stdout", result.stdout],
      ["stderr", result.stderr],
    ] as const) {
      const bytes = content ?? Buffer.alloc(0);
      const name = stem + "." + stream;
      this.retain(name, bytes);
      streams[stream] = { path: name, bytes: bytes.length, digest: digest(bytes) };
    }
    this.record(stem, {
      label,
      executable,
      args,
      cwd,
      startedAt,
      completedAt: new Date().toISOString(),
      status: result.status,
      signal: result.signal,
      error: result.error?.message ?? null,
      streams,
    });
    assert.equal(result.error, undefined, label + " transport failure");
    assert.equal(result.signal, null, label + " interrupted");
    assert.equal(result.status, 0, label + " failed");
    return result.stdout;
  }
  git(label: string, root: string, args: readonly string[]): string {
    return this.command(label, "/usr/bin/git", args, root).toString("utf8").trim();
  }
  async github(path: string, label: string): Promise<Row> {
    assert.match(path, /^(engineering-foundation|\.github)\/[A-Za-z0-9._/?=&-]+$/u);
    assert(!path.includes(".."));
    const url = "https://api.github.com/repos/agent-teams-ai/" + path;
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
    };
    const token = process.env["EF70_GITHUB_READ_TOKEN"];
    if (token !== undefined && token !== "") {
      headers["Authorization"] = "Bearer " + token;
    }
    const response = await fetch(url, {
      headers,
      redirect: "error",
      signal: AbortSignal.timeout(30_000),
    });
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    assert(response.body !== null);
    for await (const chunk of response.body) {
      bytes += chunk.length;
      assert(bytes <= 8 * 1024 * 1024, "Provider response exceeds bounded read");
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    this.retain("raw/" + this.stage + "-" + label + ".raw", body);
    this.record("raw/" + this.stage + "-" + label + "-http", {
      url,
      status: response.status,
      bytes,
      digest: digest(body),
      observedAt: new Date().toISOString(),
    });
    assert.equal(response.status, 200, "Original provider read failed: " + label);
    return row(JSON.parse(body.toString("utf8")), label);
  }
}
export function hostedPreparation(stage: "preflight" | "authority" | "installation") {
  assert.equal(process.version, "v26.12.1");
  assert.equal(process.platform, "linux");
  assert.equal(process.arch, "x64");
  for (const [name, value] of Object.entries({
    GITHUB_ACTIONS: "true",
    GITHUB_REPOSITORY: "agent-teams-ai/engineering-foundation",
    GITHUB_REPOSITORY_ID: "1316243988",
    GITHUB_EVENT_NAME: "push",
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_REF: "refs/heads/" + targetPreparationBranch,
  })) {
    assert.equal(requiredTargetEnvironment(name), value);
  }
  const selection = admitTargetPreparation(
    JSON.parse(requiredTargetEnvironment("EF70_TARGET_SELECTION_JSON")),
  );
  const runId = preparationId(requiredTargetEnvironment("GITHUB_RUN_ID"), "Actual preparation run");
  const callerRevision = preparationSha(
    requiredTargetEnvironment("GITHUB_SHA"),
    "Actual installer caller",
  );
  const runnerTemp = realpathSync(requiredTargetEnvironment("RUNNER_TEMP"));
  ownedDirectory(runnerTemp);
  const root = join(runnerTemp, "ef70-evidence-" + runId + "-1");
  const io = new TargetPreparationIO(root, stage, stage === "preflight");
  const source = resolve(targetProducerRoot, "../target-source");
  const central = resolve(targetProducerRoot, "../target-authority");
  const caller = resolve(targetProducerRoot, "../target-caller");
  siblingRoots([targetProducerRoot, source, central, caller, root]);
  return { selection, runId, callerRevision, runnerTemp, io, source, central, caller };
}
export function unchangedCheckout(
  io: TargetPreparationIO,
  label: string,
  root: string,
  revision: string,
  tree?: string,
): void {
  assert.equal(io.git(label + "-head", root, ["rev-parse", "HEAD"]), revision);
  if (tree !== undefined) {
    assert.equal(io.git(label + "-tree", root, ["rev-parse", "HEAD^{tree}"]), tree);
  }
  assert.equal(
    io.git(label + "-clean", root, ["status", "--porcelain=v1", "--untracked-files=all"]),
    "",
  );
}
export function retainedPreparationFiles(io: TargetPreparationIO): Row[] {
  return inventory(io.root, false).map(({ path, bytes, mode, sha256 }) => ({
    path,
    bytes,
    mode,
    digest: "sha256:" + sha256,
  }));
}
export function targetJson(path: string): Row {
  regularImage(path, 8 * 1024 * 1024);
  return row(JSON.parse(readFileSync(path, "utf8")), path);
}
