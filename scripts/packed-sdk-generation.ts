import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { runCommand } from "./pack-test-support.mjs";
import { sdkDocumentedExample } from "./sdk-documented-example.ts";

function reportsDrift(error: unknown): boolean {
  return (
    error instanceof Error &&
    "stderr" in error &&
    typeof error.stderr === "string" &&
    error.stderr.includes("Generated SDK drift:")
  );
}

export async function assertGeneratedSdkPublicApi(fixture: {
  readonly consumerRoot: string;
}): Promise<void> {
  const root = await mkdtemp(join(fixture.consumerRoot, "sdk-documented-"));
  try {
    const source = join(root, "check-generated.ts");
    await writeFile(source, await sdkDocumentedExample("check-generated"));
    const project = join(root, "tsconfig.json");
    await writeFile(
      project,
      JSON.stringify({
        compilerOptions: {
          strict: true,
          skipLibCheck: false,
          target: "ES2024",
          module: "NodeNext",
          moduleResolution: "NodeNext",
          outDir: "dist",
        },
        include: ["check-generated.ts"],
      }),
    );
    await runCommand(
      process.execPath,
      [join(fixture.consumerRoot, "node_modules/typescript/bin/tsc"), "--project", project],
      fixture.consumerRoot,
    );
    const expected = join(root, "expected");
    const regenerated = join(root, "regenerated");
    const original = "generated SDK fixture\n";
    for (const directory of [expected, regenerated]) {
      await mkdir(directory);
      await writeFile(join(directory, "client.ts"), original);
    }
    const run = () =>
      runCommand(
        process.execPath,
        [join(root, "dist/check-generated.js"), expected, regenerated],
        fixture.consumerRoot,
      );
    await run();
    await writeFile(join(regenerated, "client.ts"), "changed SDK fixture\n");
    await assert.rejects(run, reportsDrift);
    await rm(join(regenerated, "client.ts"));
    await writeFile(join(regenerated, "extra.ts"), original);
    await assert.rejects(run, reportsDrift);
    await writeFile(join(regenerated, "client.ts"), original);
    await assert.rejects(run, reportsDrift);
    await rm(join(regenerated, "extra.ts"));
    await run();
    assert.equal(await readFile(join(expected, "client.ts"), "utf8"), original);
    process.stdout.write(
      "Installed Universal SDK documentation example compiled and passed drift controls.\n",
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
