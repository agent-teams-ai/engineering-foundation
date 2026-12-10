import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { chmod, lstat, mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import {
  assertInstalledEffectFixtureDependencies,
  type EffectFixtureDependencies,
} from "../scripts/effect-fixture-dependencies.ts";
import { readEffectFixturePayload } from "../scripts/effect-fixture-payload.ts";
import { copyEffectBrowserFixture } from "../scripts/effect-browser-consumer-qualification.ts";
import { runCommand } from "../scripts/pack-test-support.mjs";
import { withoutGitRepositorySelectors } from "../tools/git-environment.ts";

async function fixture(
  t: TestContext,
  publishConfig?: Record<string, unknown>,
  bin?: Record<string, string>,
) {
  const consumerRoot = await mkdtemp(join(tmpdir(), "TEST-effect-payload-"));
  t.after(() => rm(consumerRoot, { recursive: true, force: true }));
  const packageRoot = join(consumerRoot, "node_modules", "@fixture", "native");
  await mkdir(join(packageRoot, "bin"), { recursive: true });
  const manifest = {
    name: "@fixture/native",
    version: "1.0.0",
    ...(publishConfig === undefined ? {} : { publishConfig }),
    ...(bin === undefined ? {} : { bin }),
  };
  const source = Buffer.from("inert fixture bytes\n");
  const program = join(packageRoot, "bin", "tool");
  await writeFile(program, source);
  await chmod(program, 0o755);
  const manifestPath = join(packageRoot, "package.json");
  const manifestBytes = Buffer.from(JSON.stringify(manifest));
  await writeFile(manifestPath, manifestBytes);
  const files = [];
  for (const [path, bytes] of [
    ["bin/tool", source],
    ["package.json", manifestBytes],
  ] as const) {
    files.push({
      path,
      size: bytes.length,
      sha256: createHash("sha256").update(bytes).digest("hex"),
      executable: ((await lstat(join(packageRoot, path))).mode & 0o111) !== 0,
    });
  }
  const cohort: EffectFixtureDependencies = {
    pins: { "@fixture/native": "1.0.0" },
    roots: [
      {
        identity: "@fixture/native@1.0.0",
        root: packageRoot,
        manifest,
        integrity: "fixture",
        files,
      },
    ],
    receiptPath: join(consumerRoot, "unused-receipt.json"),
  };
  return { consumerRoot, packageRoot, manifest, manifestPath, program, cohort };
}

test("installed fixture accepts original bytes and the exact seed executable normalization", async (t) => {
  for (const publish of [undefined, { access: "public" }, { executableFiles: ["historical"] }]) {
    const input = await fixture(t, publish);
    await assertInstalledEffectFixtureDependencies(input.consumerRoot, input.cohort);
    const executableFiles = input.cohort.roots[0]!.files.filter((file) => file.executable).map(
      (file) => file.path,
    );
    await writeFile(
      input.manifestPath,
      JSON.stringify(
        {
          ...input.manifest,
          publishConfig: { ...publish, executableFiles },
        },
        null,
        2,
      ),
    );
    await assertInstalledEffectFixtureDependencies(input.consumerRoot, input.cohort);
  }
});

test("executable normalization cannot conceal additional manifest changes", async (t) => {
  const input = await fixture(t);
  const executableFiles = input.cohort.roots[0]!.files.filter((file) => file.executable).map(
    (file) => file.path,
  );
  for (const manifest of [
    { ...input.manifest, publishConfig: { executableFiles: ["not-the-observed-member"] } },
    { ...input.manifest, publishConfig: { executableFiles, tag: "changed" } },
    { ...input.manifest, version: "2.0.0", publishConfig: { executableFiles } },
  ]) {
    await writeFile(input.manifestPath, JSON.stringify(manifest));
    await assert.rejects(
      assertInstalledEffectFixtureDependencies(input.consumerRoot, input.cohort),
    );
  }
});

test("installed fixture reads a regular payload member larger than the default package member limit", async (t) => {
  const input = await fixture(t);
  const bytes = Buffer.alloc(32 * 1024 * 1024 + 1, 0x5a);
  const filename = join(input.packageRoot, "large-native-payload.bin");
  await writeFile(filename, bytes);
  const files = await readEffectFixturePayload(input.packageRoot);
  const observed = files.find((file) => file.path === "large-native-payload.bin");
  assert.deepEqual(observed, {
    path: "large-native-payload.bin",
    size: bytes.length,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    executable: false,
  });
});

test("installed fixture rejects changed, additional and missing payload files", async (t) => {
  const input = await fixture(t);
  await writeFile(input.program, "changed fixture bytes\n");
  await assert.rejects(
    assertInstalledEffectFixtureDependencies(input.consumerRoot, input.cohort),
    /payload differs/u,
  );
  await writeFile(input.program, "inert fixture bytes\n");
  await writeFile(join(input.packageRoot, "additional"), "unverified");
  await assert.rejects(
    assertInstalledEffectFixtureDependencies(input.consumerRoot, input.cohort),
    /payload differs/u,
  );
  await rm(join(input.packageRoot, "additional"));
  await rm(input.program);
  await assert.rejects(
    assertInstalledEffectFixtureDependencies(input.consumerRoot, input.cohort),
    /payload differs/u,
  );
});

test("installed fixture rejects a payload file replaced by a link", async (t) => {
  const input = await fixture(t);
  const outside = join(input.consumerRoot, "outside");
  await mkdir(outside);
  await writeFile(join(outside, "tool"), "inert fixture bytes\n");
  await rm(join(input.packageRoot, "bin"), { recursive: true });
  await symlink(
    outside,
    join(input.packageRoot, "bin"),
    process.platform === "win32" ? "junction" : "dir",
  );
  await assert.rejects(
    assertInstalledEffectFixtureDependencies(input.consumerRoot, input.cohort),
    /contains a link/u,
  );
});

test("installed fixture rejects an unadmitted nested dependency tree", async (t) => {
  const input = await fixture(t);
  await mkdir(join(input.packageRoot, "node_modules", "unverified"), { recursive: true });
  await assert.rejects(
    assertInstalledEffectFixtureDependencies(input.consumerRoot, input.cohort),
    /unadmitted nested dependency/u,
  );
});

test(
  "browser pnpm layout accepts only verified self-bin links",
  { skip: process.platform !== "linux" },
  async (t) => {
    const input = await fixture(t, undefined, { tool: "bin/tool" });
    const nested = join(input.packageRoot, "node_modules");
    const bins = join(nested, ".bin");
    const shim = join(bins, "tool");
    await mkdir(bins, { recursive: true });
    await symlink(input.program, shim);
    const verify = () =>
      assertInstalledEffectFixtureDependencies(input.consumerRoot, input.cohort, "pnpm-self-bins");
    await assert.rejects(
      assertInstalledEffectFixtureDependencies(input.consumerRoot, input.cohort),
      /unadmitted nested dependency/u,
    );
    await verify();
    await mkdir(join(nested, "unverified"));
    await assert.rejects(verify(), /unadmitted nested dependency/u);
    await rm(join(nested, "unverified"), { recursive: true });
    await symlink(input.program, join(bins, "extra"));
    await assert.rejects(verify(), /unadmitted nested dependency/u);
    await rm(join(bins, "extra"));
    await rm(shim);
    await writeFile(shim, "unverified executable");
    await assert.rejects(verify(), /unadmitted nested dependency/u);
    await rm(shim);
    const outside = join(input.consumerRoot, "outside-tool");
    await writeFile(outside, "inert fixture bytes\n");
    await symlink(outside, shim);
    await assert.rejects(verify(), /unadmitted nested dependency/u);
  },
);

test(
  "browser fixture copies tracked source bytes through explicit Git authority",
  { skip: process.platform !== "linux" },
  async (t) => {
    const root = await mkdtemp(join(tmpdir(), "TEST-effect browser source-"));
    t.after(() => rm(root, { recursive: true, force: true }));
    const source = join(root, "source checkout");
    const projection = join(root, "projection");
    const fixturePath = "tests/fixtures/effect-consumer/scripts/check-runtime.ts";
    const tracked = "export const value = 1;\n";
    const environment = {
      ...withoutGitRepositorySelectors(),
      GIT_AUTHOR_NAME: "Foundation test",
      GIT_AUTHOR_EMAIL: "foundation-test@example.invalid",
      GIT_COMMITTER_NAME: "Foundation test",
      GIT_COMMITTER_EMAIL: "foundation-test@example.invalid",
    };
    for (const tree of [source, projection]) {
      await mkdir(join(tree, "tests/fixtures/effect-consumer/scripts"), { recursive: true });
      await writeFile(join(tree, fixturePath), tracked);
    }
    await runCommand("git", ["init", "--quiet"], source, { environment });
    await runCommand("git", ["add", "--", fixturePath], source, { environment });
    const commitArgs = ["commit", "--quiet", "--no-gpg-sign", "-m", "fixture"];
    await runCommand("git", commitArgs, source, { environment });
    await writeFile(join(source, "tests/fixtures/effect-consumer/untracked.ts"), "untracked\n");
    await writeFile(join(projection, "tests/fixtures/effect-consumer/untracked.ts"), "untracked\n");

    const destination = join(root, "consumer");
    const inventory = await copyEffectBrowserFixture(destination, projection, source);
    assert.deepEqual(inventory, [
      {
        path: "scripts/check-runtime.ts",
        sha256: createHash("sha256").update(tracked).digest("hex"),
      },
    ]);
    assert.equal(await readFile(join(destination, "scripts/check-runtime.ts"), "utf8"), tracked);
    await assert.rejects(readFile(join(destination, "untracked.ts")), { code: "ENOENT" });

    await writeFile(join(projection, fixturePath), "export const value = 2;\n");
    await assert.rejects(
      copyEffectBrowserFixture(join(root, "changed"), projection, source),
      /Projected browser fixture differs from source/u,
    );
    await assert.rejects(
      copyEffectBrowserFixture(join(root, "unowned"), projection, projection),
      /explicit repository \.git marker/u,
    );
  },
);
