import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import { tmpdir } from "node:os";
import path, { join } from "node:path";
import { test, type TestContext } from "node:test";
import { fileURLToPath } from "node:url";
import { installedDependency } from "./installed-dependency.ts";

const cli = fileURLToPath(new URL("../dist/cli.js", import.meta.url));
const pnpm = join(installedDependency("pnpm"), "bin/pnpm.cjs");
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;

interface Profile {
  readonly id: string;
  readonly packages: readonly string[];
  readonly entry: string;
  readonly portable: boolean;
}

const feature: Profile = {
  id: "feature",
  packages: ["@fixture/contracts", "@fixture/feature"],
  entry: "tests/consumers/feature.ts",
  portable: true,
};

interface Manifests {
  readonly version?: string;
  readonly dependency?: string | null;
}

function fixture(
  t: TestContext,
  profiles: readonly Profile[] = [feature],
  manifests: Manifests = {},
) {
  const version = manifests.version ?? "1.2.0";
  const dependency = manifests.dependency === undefined ? "workspace:^" : manifests.dependency;
  const directory = fs.mkdtempSync(join(tmpdir(), "TEST-stack-consumers-"));
  t.after(() => fs.rmSync(directory, { recursive: true, force: true }));
  const root = join(directory, "repository");
  const temporary = join(directory, "temporary");
  fs.mkdirSync(temporary);
  const write = (name: string, source: string) => {
    const target = join(root, name);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, source);
  };
  write("package.json", json({ name: "fixture", private: true, packageManager: "pnpm@11.28.10" }));
  write("pnpm-workspace.yaml", "packages:\n  - packages/*\n");
  const library = (name: string, source: string, dependencies: Record<string, string>) => {
    write(
      `packages/${name}/package.json`,
      json({
        name: `@fixture/${name}`,
        version,
        private: true,
        type: "module",
        exports: { ".": { types: "./index.d.ts", import: "./index.js" } },
        scripts: { prepack: "node --version" },
        dependencies,
      }),
    );
    write(`packages/${name}/index.js`, source);
    write(`packages/${name}/index.d.ts`, "export declare const value: number;\n");
  };
  library("contracts", "export const value = 1;\n", {});
  library(
    "feature",
    'export { value } from "@fixture/contracts";\n',
    dependency === null ? {} : { "@fixture/contracts": dependency },
  );
  write(
    "tests/consumers/feature.ts",
    'import { value } from "@fixture/feature";\nif (value !== 1) {\n  throw new Error("broken");\n}\n',
  );
  write("src/index.ts", "export const source = 1;\n");
  write("tsconfig.json", json({ compilerOptions: { types: [] }, files: ["src/index.ts"] }));
  write(".oxlintrc.json", "{}\n");
  const configure = (selected: readonly Profile[]) => {
    write(
      "toolchain.config.json",
      json({
        schemaVersion: 1,
        profile: "typescript-node",
        typecheck: { projects: ["tsconfig.json"] },
        lint: { config: ".oxlintrc.json", paths: ["src"] },
        format: { paths: ["src"] },
        consumers: { packageRoots: ["packages"], profiles: selected },
      }),
    );
  };
  configure(profiles);
  const environment = {
    ...process.env,
    npm_execpath: pnpm,
    TMPDIR: temporary,
    TMP: temporary,
    TEMP: temporary,
  };
  const installed = spawnSync(
    process.execPath,
    [pnpm, "install", "--ignore-scripts", "--offline"],
    {
      cwd: root,
      env: environment,
      encoding: "utf8",
      timeout: 120_000,
    },
  );
  assert.equal(installed.status, 0, installed.stdout + installed.stderr);
  const check = () => {
    const result = spawnSync(process.execPath, [cli, "consumer:check", "--json"], {
      cwd: root,
      env: environment,
      encoding: "utf8",
      timeout: 180_000,
    });
    // Every outcome, passing or not, removes its disposable consumers.
    assert.deepEqual(
      fs.readdirSync(temporary).filter((name) => name.startsWith("stack-consumers-")),
      [],
    );
    return { status: result.status, output: result.stdout + result.stderr };
  };
  return { write, check, configure };
}

await test("an installed consumer of every package passes and leaves nothing behind", (t) => {
  const f = fixture(t);
  const result = f.check();
  assert.equal(result.status, 0, result.output);
  assert.match(result.output, /"profiles":\["feature"\]/u);
});

await test("a package without a consumer profile is refused", (t) => {
  const f = fixture(t, [{ ...feature, packages: ["@fixture/contracts"] }]);
  const result = f.check();
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /TOOLCHAIN_CONSUMER_UNCOVERED:@fixture\/feature/u);
});

await test("a dependency the profile does not declare is refused", (t) => {
  const f = fixture(t, [
    { ...feature, packages: ["@fixture/feature"] },
    { ...feature, id: "contracts", packages: ["@fixture/contracts"] },
  ]);
  const result = f.check();
  assert.equal(result.status, 1, result.output);
  assert.match(result.output, /TOOLCHAIN_CONSUMER_CLOSURE:feature/u);
});

await test("type errors and runtime failures fail the consumer", (t) => {
  const f = fixture(t);
  f.write(
    "tests/consumers/feature.ts",
    'import { value } from "@fixture/feature";\nexport const wrong: string = value;\n',
  );
  const typed = f.check();
  assert.equal(typed.status, 1, typed.output);
  assert.match(typed.output, /TOOLCHAIN_CONSUMER_FAILED:feature:typecheck/u);
  assert.match(typed.output, /TS2322/u);
  f.write(
    "tests/consumers/feature.ts",
    'import { value } from "@fixture/feature";\nif (value === 1) {\n  throw new Error("broken at runtime");\n}\n',
  );
  const run = f.check();
  assert.equal(run.status, 1, run.output);
  assert.match(run.output, /TOOLCHAIN_CONSUMER_FAILED:feature:run/u);
  assert.match(run.output, /broken at runtime/u);
});

await test("a package that relies on an undeclared or wrong internal dependency is refused", (t) => {
  const undeclared = fixture(t, [feature], { dependency: null }).check();
  assert.equal(undeclared.status, 1, undeclared.output);
  assert.match(undeclared.output, /TOOLCHAIN_CONSUMER_FAILED:feature:/u);
  // Changed after the repository install, which would refuse the range itself.
  const f = fixture(t);
  f.write(
    "packages/feature/package.json",
    json({
      name: "@fixture/feature",
      version: "1.2.0",
      private: true,
      type: "module",
      exports: { ".": { types: "./index.d.ts", import: "./index.js" } },
      dependencies: { "@fixture/contracts": "^9.0.0" },
    }),
  );
  const range = f.check();
  assert.notEqual(range.status, 0, range.output);
  assert.match(range.output, /feature:install/u);
});
