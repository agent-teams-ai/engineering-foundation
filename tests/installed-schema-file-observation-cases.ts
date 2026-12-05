import assert from "node:assert/strict";
import { realpath as callbackRealpath, realpathSync } from "node:fs";
import {
  appendFile,
  link,
  lstat,
  mkdir,
  mkdtemp,
  open,
  rm,
  stat,
  symlink,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test, type TestContext } from "node:test";
import { promisify } from "node:util";
import { createPackagedSchemaReader } from "../packages/engineering-foundation/dist/features/configuration-input/module.js";
import { CapabilityInputError } from "../packages/engineering-foundation/dist/features/validation-reporting/api.js";
import {
  ContainedFileReadError,
  containedFileObservation,
  readContainedRegularFile,
} from "../packages/engineering-foundation/dist/source-inventory/node.js";

const SCHEMA_BYTES = '{"type":"string"}\n';

async function fixture(t: TestContext) {
  const directory = await mkdtemp(join(tmpdir(), "foundation-installed-schema-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const root = realpathSync(directory);
  const packageRoot = join(root, "package");
  await mkdir(join(packageRoot, "schemas"), { recursive: true });
  return { root, packageRoot };
}

function reader(packageRoot: string, files = containedFileObservation) {
  return createPackagedSchemaReader({
    packageRoot,
    files,
    async readAuthoringSchema() {
      throw new Error("Installed schema observation must not delegate this fixture.");
    },
  });
}

function failsAs(failure: ContainedFileReadError["failure"]) {
  return (error: unknown) => error instanceof ContainedFileReadError && error.failure === failure;
}

export function registerInstalledSchemaFileObservationCases(): void {
  void test("installed schema observation accepts a regular member hardlinked to an external store", async (t) => {
    const { root, packageRoot } = await fixture(t);
    const stored = join(root, "store.schema.json");
    const member = join(packageRoot, "schemas/value.schema.json");
    await writeFile(stored, SCHEMA_BYTES);
    await link(stored, member);
    const storedIdentity = await lstat(stored, { bigint: true });
    const memberIdentity = await lstat(member, { bigint: true });
    assert.equal(memberIdentity.isFile(), true);
    assert.equal(memberIdentity.isSymbolicLink(), false);
    assert.ok(memberIdentity.nlink >= 2n);
    assert.equal(memberIdentity.dev, storedIdentity.dev);
    assert.equal(memberIdentity.ino, storedIdentity.ino);
    // Native canonical alias selection is not deterministic across filesystems.
    // The contract is the installed member and its bytes, not a chosen store name.
    assert.equal(await reader(packageRoot)("value"), SCHEMA_BYTES);
  });

  void test("installed schema observation resolves a package-root directory alias", async (t) => {
    const { root, packageRoot } = await fixture(t);
    await writeFile(join(packageRoot, "schemas/value.schema.json"), SCHEMA_BYTES);
    const alias = join(root, "package-alias");
    await symlink(packageRoot, alias, process.platform === "win32" ? "junction" : "dir");
    assert.equal(await reader(alias)("value"), SCHEMA_BYTES);
  });

  void test("installed schema observation preserves byte limits, regular-file admission and lexical boundaries", async (t) => {
    const { root, packageRoot } = await fixture(t);
    const read = reader(packageRoot);
    const member = join(packageRoot, "schemas/limit.schema.json");
    const limit = " ".repeat(1024 * 1024);
    await writeFile(member, limit);
    assert.equal(await read("limit"), limit);
    await appendFile(member, " ");
    await assert.rejects(read("limit"), failsAs("invalid"));
    await assert.rejects(read("missing"), failsAs("missing"));
    await mkdir(join(packageRoot, "schemas/directory.schema.json"));
    await assert.rejects(read("directory"), failsAs("invalid"));
    await assert.rejects(
      read("../outside"),
      (error) =>
        error instanceof CapabilityInputError && error.problem.code === "CONFIG_PATH_INVALID",
    );
    const outside = join(root, "outside.schema.json");
    await writeFile(outside, SCHEMA_BYTES);
    await assert.rejects(
      containedFileObservation.read({ root: packageRoot, candidate: outside, maxBytes: 1024 }),
      failsAs("escape"),
    );
  });

  void test("installed schema observation refuses below-root directory aliases and POSIX leaf symlinks", async (t) => {
    const { root, packageRoot } = await fixture(t);
    const external = join(root, "external");
    const internal = join(packageRoot, "resources");
    for (const target of [external, internal]) {
      await mkdir(target);
      await writeFile(join(target, "value.schema.json"), SCHEMA_BYTES);
    }
    const read = reader(packageRoot);
    for (const [name, target] of [
      ["external", external],
      ["internal", internal],
    ] as const) {
      await symlink(
        target,
        join(packageRoot, "schemas", name),
        process.platform === "win32" ? "junction" : "dir",
      );
      await assert.rejects(read(`${name}/value`), failsAs("symlink"));
    }
    // Windows directory junction coverage above always runs and needs no file
    // symlink privilege. This branch claims leaf-symlink coverage only on POSIX.
    if (process.platform !== "win32") {
      await symlink(
        join(internal, "value.schema.json"),
        join(packageRoot, "schemas/leaf.schema.json"),
      );
      await assert.rejects(read("leaf"), failsAs("symlink"));
    }
  });

  for (const scenario of ["stable", "growth", "close-failure"] as const) {
    void test(`installed schema observation preserves real handle lifecycle for ${scenario}`, async (t) => {
      const { packageRoot } = await fixture(t);
      const member = join(packageRoot, "schemas/value.schema.json");
      await writeFile(member, SCHEMA_BYTES);
      let openCalls = 0;
      let closeCalls = 0;
      let mutated = false;
      let release: (() => Promise<void>) | undefined;
      const observedFiles = {
        ...containedFileObservation,
        read: (input: Parameters<typeof readContainedRegularFile>[0]) =>
          readContainedRegularFile(input, {
            lstat,
            realpath: promisify(callbackRealpath),
            stat: (path) => stat(path, { bigint: true }),
            async open(path, flags) {
              const handle = await open(path, flags);
              openCalls += 1;
              release = () => handle.close();
              let observations = 0;
              return {
                read: (buffer, offset, length, position) =>
                  handle.read(buffer, offset, length, position),
                async stat() {
                  const metadata = await handle.stat({ bigint: true });
                  observations += 1;
                  if (scenario === "growth" && observations === 1) {
                    await appendFile(member, " ");
                    mutated = true;
                  }
                  return metadata;
                },
                async close() {
                  await handle.close();
                  closeCalls += 1;
                  release = undefined;
                  if (scenario === "close-failure") {
                    throw new Error("Fixture reports failure after closing its real handle.");
                  }
                },
              };
            },
          }),
      };
      try {
        const observed = reader(packageRoot, observedFiles)("value");
        if (scenario === "stable") {
          assert.equal(await observed, SCHEMA_BYTES);
        } else {
          await assert.rejects(
            observed,
            failsAs(scenario === "growth" ? "changed" : "unavailable"),
          );
        }
        assert.equal(openCalls, 1);
        assert.equal(closeCalls, 1);
        assert.equal(mutated, scenario === "growth");
        assert.equal(release, undefined);
      } finally {
        await release?.();
      }
    });
  }
}
