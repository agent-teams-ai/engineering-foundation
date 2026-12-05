import assert from "node:assert/strict";
import { lstat, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "node:test";
import { managedUpgradeRuntime } from "../dist/consumer-integration/adapters/node-consumer-upgrade-runtime.js";
import { setup } from "./managed-runtime-install-fixture.ts";

type ProbeObservation = {
  readonly cwd: string;
  readonly hasManifest: boolean;
  readonly lowerHookGuard: string;
  readonly upperHookGuard: string;
  readonly network: string;
};

for (const mode of [
  "default-match",
  "default-mismatch",
  "default-failure",
  "project-match",
] as const) {
  void test(`${process.versions.node}: Corepack version probe ${mode} preserves isolation and guards`, async () => {
    const major = Number(process.versions.node.split(".")[0]);
    assert.ok(major === 24 || major === 26);
    assert.equal(process.versions.node, major === 26 ? "26.12.1" : "24.22.3");
    const x = await setup(major === 26 ? "node26" : "node24", `version probe ${mode}`);
    try {
      const version = major === 26 ? "11.28.10" : "11.20.0";
      await writeFile(
        join(x.root, "package.json"),
        JSON.stringify({ private: true, packageManager: `pnpm@${version}` }),
      );
      const observationPath = join(x.f.root, "TEST-probe-observation.json");
      const corepack = join(x.f.root, "TEST-corepack-version-probe.ts");
      await writeFile(
        corepack,
        [
          'import { existsSync, writeFileSync } from "node:fs";',
          'import { join } from "node:path";',
          `writeFileSync(${JSON.stringify(observationPath)}, JSON.stringify({`,
          '  cwd: process.cwd(), hasManifest: existsSync(join(process.cwd(), "package.json")),',
          "  lowerHookGuard: process.env.pnpm_config_ignore_pnpmfile,",
          "  upperHookGuard: process.env.PNPM_CONFIG_IGNORE_PNPMFILE,",
          "  network: process.env.COREPACK_ENABLE_NETWORK,",
          "}));",
          `process.stdout.write(${JSON.stringify(`${mode === "default-mismatch" ? "11.18.0" : version}\n`)});`,
          `process.exit(${mode === "default-failure" ? 23 : 0});`,
          "",
        ].join("\n"),
        { mode: 0o600, flag: "wx" },
      );
      const observe = () =>
        managedUpgradeRuntime(
          { schemaVersion: major === 26 ? 3 : 2 } as Parameters<typeof managedUpgradeRuntime>[0],
          x.root,
          () => ({
            ...process.env,
            [`AGENT_TEAMS_DOCS_UPGRADE_NODE${major}_EXECUTABLE`]: process.execPath,
            AGENT_TEAMS_DOCS_UPGRADE_COREPACK_ENTRYPOINT: corepack,
            COREPACK_ENABLE_PROJECT_SPEC: mode === "project-match" ? "1" : "0",
            COREPACK_ENABLE_NETWORK: "1",
            pnpm_config_ignore_pnpmfile: "false",
            PNPM_CONFIG_IGNORE_PNPMFILE: "false",
          }),
          true,
        );
      let selectedRun: Awaited<ReturnType<typeof managedUpgradeRuntime>> | undefined;
      if (mode === "default-mismatch") {
        await assert.rejects(observe(), { code: "DOCS_CONSUMER_UPGRADE_RUNTIME_INVALID" });
      } else if (mode === "default-failure") {
        await assert.rejects(observe());
      } else {
        selectedRun = await observe();
        assert.equal(typeof selectedRun, "function");
      }
      const observed = JSON.parse(await readFile(observationPath, "utf8")) as ProbeObservation;
      assert.equal(observed.lowerHookGuard, "true");
      assert.equal(observed.upperHookGuard, "true");
      assert.equal(observed.network, "0");
      assert.equal(observed.hasManifest, mode === "project-match");
      if (mode === "project-match") {
        assert.equal(observed.cwd, x.root);
      } else {
        assert.notEqual(observed.cwd, x.root);
        await assert.rejects(lstat(observed.cwd), { code: "ENOENT" });
      }
      if (selectedRun !== undefined) {
        await selectedRun("corepack", ["pnpm", "install"], x.root);
        const command = JSON.parse(await readFile(observationPath, "utf8")) as ProbeObservation;
        assert.equal(command.cwd, x.root);
        assert.equal(command.hasManifest, true);
      }
    } finally {
      await x.scope.close();
      await x.f.cleanup();
    }
  });
}
