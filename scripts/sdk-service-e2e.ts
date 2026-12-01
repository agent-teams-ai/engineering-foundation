import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createPnpmRunner, runCommand } from "./pack-test-support.mjs";
import { sdkDocumentedExample } from "./sdk-documented-example.ts";

const runPnpm = createPnpmRunner();
const identityPath = process.argv[2];
assert.ok(identityPath, "Pass the provisioned, pinned Identity fixture checkout.");
const identityRoot = resolve(identityPath);
const root = await mkdtemp(join(tmpdir(), "sdk-service-consumer-"));

async function prepareContract(): Promise<string> {
  await runPnpm(
    ["exec", "stack-toolchain", "compile", "--build", "packages/contracts/tsconfig.json"],
    identityRoot,
  );
  const archives = join(root, "archives");
  await mkdir(archives);
  await runPnpm(["pack", "--pack-destination", archives], join(identityRoot, "packages/contracts"));
  const entries = await readdir(archives);
  assert.equal(entries.length, 1, "Expected exactly the built contract archive.");
  const name = entries[0];
  assert.ok(name.endsWith(".tgz"));
  return join(archives, name);
}

async function prepareGoConsumer(): Promise<string> {
  const contracts = join(root, "go-contracts");
  const consumer = join(root, "go-consumer");
  await cp(join(identityRoot, "packages/contracts/gen/go"), contracts, { recursive: true });
  await mkdir(consumer);
  const module = "github.com/agent-teams-ai/identity/packages/contracts/gen/go";
  await writeFile(
    join(consumer, "go.mod"),
    [
      "module example.test/sdk-consumer",
      "",
      "go 1.26.0",
      "",
      "require (",
      "\tconnectrpc.com/connect v1.21.1",
      "\tgoogle.golang.org/protobuf v1.36.12",
      `\t${module} v0.0.0`,
      ")",
      "",
      `replace ${module} => ${JSON.stringify(contracts)}`,
      "",
    ].join("\n"),
  );
  await cp(join(contracts, "go.sum"), join(consumer, "go.sum"));
  await cp(new URL("./fixtures/sdk-service-client.go", import.meta.url), join(consumer, "main.go"));
  return consumer;
}

async function prepareTypeScriptConsumer(archive: string): Promise<string> {
  const consumer = join(root, "typescript-consumer");
  await mkdir(consumer);
  await writeFile(
    join(consumer, "package.json"),
    JSON.stringify({
      name: "external-service-sdk-consumer",
      private: true,
      type: "module",
      dependencies: {
        "@agent-teams/identity-contracts": `file:${archive}`,
        "@connectrpc/connect": "2.3.0",
        "@connectrpc/connect-node": "2.3.0",
      },
      devDependencies: { "@types/node": "24.13.3", typescript: "7.0.2" },
    }),
  );
  await runPnpm(
    ["install", "--ignore-scripts", "--no-frozen-lockfile", "--engine-strict"],
    consumer,
  );
  const lock = await readFile(join(consumer, "pnpm-lock.yaml"));
  await runPnpm(["install", "--ignore-scripts", "--frozen-lockfile", "--engine-strict"], consumer);
  assert.deepEqual(await readFile(join(consumer, "pnpm-lock.yaml")), lock);
  await writeFile(join(consumer, "consumer.ts"), await sdkDocumentedExample("service-consumer"));
  await writeFile(
    join(consumer, "tsconfig.json"),
    JSON.stringify({
      compilerOptions: {
        strict: true,
        skipLibCheck: false,
        target: "ES2024",
        module: "NodeNext",
        moduleResolution: "NodeNext",
        types: ["node"],
        outDir: "dist",
      },
      include: ["consumer.ts"],
    }),
  );
  await runCommand(
    process.execPath,
    [join(consumer, "node_modules/typescript/bin/tsc"), "--project", "tsconfig.json"],
    consumer,
  );
  return consumer;
}

try {
  const archive = await prepareContract();
  const goConsumer = await prepareGoConsumer();
  const consumer = await prepareTypeScriptConsumer(archive);
  await runCommand(process.execPath, ["dist/consumer.js", goConsumer], consumer, {
    timeoutMs: 240_000,
  });
  process.stdout.write(
    "Documented installed TypeScript and external Go SDK service consumers passed.\n",
  );
} finally {
  await rm(root, { recursive: true, force: true });
}
