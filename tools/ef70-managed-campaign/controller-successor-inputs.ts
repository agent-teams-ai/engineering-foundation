import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { lstatSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join, relative, sep } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { observeGet } from "./observation-transport.ts";

export type SuccessorRow = Record<string, unknown>;
export const successorProducerBase = "964366fcf10fafc8e3c15d24b1d24bf6693b8b1f";
export const successorRepository = "https://github.com/agent-teams-ai/engineering-foundation";
export const successorCoordinates = [
  {
    name: "@agent-teams/repository-mutation",
    version: "0.5.2",
    commit: "da1868240b96113582b508b0c15341c477d6334b",
    run: "45816094753",
  },
  {
    name: "@agent-teams/document-authoring",
    version: "0.3.9",
    commit: "da1868240b96113582b508b0c15341c477d6334b",
    run: "45816094753",
  },
  {
    name: "@agent-teams/docs-protocol",
    version: "0.7.1",
    commit: "3b9567633362e31834536c43a430389151481e5b",
    run: "46220559545",
  },
  {
    name: "@agent-teams/docs-protocol-agent-teams",
    version: "0.10.1",
    commit: "366105a55267a0bc0debec1192f4a70119200910",
    run: "46649638496",
  },
] as const;

export function successorRow(value: unknown, label: string): SuccessorRow {
  assert(value !== null && typeof value === "object" && !Array.isArray(value), label);
  return value as SuccessorRow;
}
export function successorText(value: unknown, label: string): string {
  assert(typeof value === "string" && value.length > 0 && !/[\0\r\n]/u.test(value), label);
  return value;
}
export function successorHash(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}
export function successorJson(path: string): SuccessorRow {
  const stat = lstatSync(path);
  assert(
    stat.isFile() && !stat.isSymbolicLink() && stat.nlink === 1 && stat.size <= 8 * 1024 * 1024,
  );
  return successorRow(JSON.parse(readFileSync(path, "utf8")), path);
}
export function invokeSuccessorOwner(
  module: SuccessorRow,
  name: string,
  arguments_: readonly unknown[],
): unknown {
  const implementation = module[name];
  assert(typeof implementation === "function", "Missing producer verifier: " + name);
  return Reflect.apply(implementation, undefined, arguments_) as unknown;
}
export function successorRecord(root: string, name: string, value: unknown): string {
  const path = join(root, name + ".json");
  writeFileSync(path, JSON.stringify(value, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  return path;
}
export function successorContained(parent: string, child: string): boolean {
  const path = relative(parent, child);
  return path === "" || (!isAbsolute(path) && path !== ".." && !path.startsWith(".." + sep));
}
export async function observeSuccessorRegistry(
  raw: string,
  url: string,
  label: string,
): Promise<Buffer> {
  assert.equal(new URL(url).origin, "https://registry.npmjs.org");
  return observeGet(
    { url: new URL(url), headers: {}, label, maximum: 8 * 1024 * 1024 },
    { remainingWaitMs: 0 },
    {
      request: (address, init) => fetch(address, init),
      now: Date.now,
      wait,
      capture: (body, observation) => {
        writeFileSync(join(raw, label + ".raw"), body, { flag: "wx", mode: 0o600 });
        successorRecord(raw, label + "-observation", observation);
      },
      captureWait: () => {
        throw new Error("Registry preparation does not authorize provider retry");
      },
    },
  );
}

export function admitSuccessorLock(input: string): SuccessorRow {
  const manifest = successorJson(join(input, "package.json"));
  assert.equal(manifest["private"], true);
  assert.equal(manifest["scripts"], undefined);
  assert.deepEqual(manifest["dependencies"], {
    "@agent-teams/docs-protocol-agent-teams": "0.10.1",
    "@agent-teams/repository-mutation": "0.5.2",
  });
  const lock = successorJson(join(input, "package-lock.json"));
  assert.equal(lock["lockfileVersion"], 3);
  const packages = successorRow(lock["packages"], "Locked package graph");
  assert.deepEqual(
    successorRow(packages[""], "Locked root")["dependencies"],
    manifest["dependencies"],
  );
  for (const [location, value] of Object.entries(packages)) {
    if (location === "") {
      continue;
    }
    assert(/^node_modules\/(?:@[^/]+\/)?[^/]+$/u.test(location), "Unexpected npm lock location");
    const locked = successorRow(value, "Locked package");
    const url = new URL(successorText(locked["resolved"], "Locked tarball URL"));
    assert(
      url.origin === "https://registry.npmjs.org" &&
        !url.username &&
        !url.password &&
        !url.search &&
        !url.hash,
    );
    assert.match(
      successorText(locked["integrity"], "Locked SRI"),
      /^sha512-[A-Za-z0-9+/]+={0,2}$/u,
    );
  }
  return packages;
}
