import assert from "node:assert/strict";
import { lstat, readFile, readdir, rename, rm } from "node:fs/promises";
import { basename, join, sep } from "node:path";
import test from "node:test";
import { managedUpgradeRuntime } from "../dist/consumer-integration/adapters/node-consumer-upgrade-runtime.js";
import { readPnpmLockfile } from "../dist/consumer-integration/adapters/pnpm-lockfile-document.js";
import { managedDesired } from "./consumer-plan-v3-fixture.ts";
import {
  offlineFixture,
  packageBody,
  packageName,
  runtimeProbeFixture,
  succeeded,
} from "./managed-current-pnpm-offline-fixture.ts";

type Fixture = Awaited<ReturnType<typeof offlineFixture>>;
const install = ["install", "--frozen-lockfile", "--package-import-method=copy"];

async function unchanged(fixture: Fixture, lock: Buffer): Promise<void> {
  assert.deepEqual(await readFile(join(fixture.project, "pnpm-lock.yaml")), lock);
  for (const [name, bytes] of Object.entries(fixture.inputs)) {
    assert.equal(await readFile(join(fixture.project, name), "utf8"), bytes);
  }
  const paths = await readdir(fixture.project, { recursive: true });
  assert.deepEqual(
    paths.filter((path) => ["HOOK_RAN", "LIFECYCLE_RAN"].includes(basename(path))),
    [],
    "unexpected lifecycle or hook effect, including an incompletely linked virtual store",
  );
}

async function warmOnline(fixture: Fixture): Promise<Buffer> {
  succeeded(
    await fixture.pnpm(["install", "--no-frozen-lockfile", "--package-import-method=copy"]),
  );
  const lock = await readFile(join(fixture.project, "pnpm-lock.yaml"));
  assert.equal(readPnpmLockfile(lock.toString("utf8"))?.managerVersion, "12.31.0");
  await rm(join(fixture.project, "node_modules"), { recursive: true, force: true });
  await rm(join(fixture.cache, "lockfile-verified.jsonl"), { force: true });
  // Resolving creates filtered metadata; a real frozen install warms the verifier's full metadata.
  succeeded(await fixture.pnpm(install));
  assert.ok(fixture.server.requests.includes(`GET /${packageName}`));
  assert.ok(fixture.server.requests.includes(`GET ${fixture.server.tarballPath}`));
  const cached = await readdir(fixture.cache, { recursive: true });
  assert.ok(
    cached.some(
      (path) =>
        path.startsWith(join("v12", "metadata-full") + sep) &&
        path.endsWith(`${packageName}.jsonl`),
    ),
    "real warmup must retain full policy metadata",
  );
  await unchanged(fixture, lock);
  return lock;
}

void test(
  "current pnpm refuses cold offline policy metadata and reuses genuine warm metadata without network or hooks",
  { timeout: 120_000 },
  async (context) => {
    const fixture = await offlineFixture(context);
    const lock = await warmOnline(fixture);
    fixture.server.disableRequests();
    const requests = [...fixture.server.requests];
    await rm(join(fixture.project, "node_modules"), { recursive: true, force: true });

    // Keep the real tarball store warm; remove only metadata and its verification cache.
    const retainedCache = `${fixture.cache}.retained`;
    await rename(fixture.cache, retainedCache);
    const cold = await fixture.pnpm([...install, "--offline"]);
    assert.notEqual(cold.status, 0);
    assert.match(cold.stdout + cold.stderr, /ERR_PNPM_NO_OFFLINE_META/u);
    assert.deepEqual(
      fixture.server.requests,
      requests,
      "cold offline verification contacted registry",
    );
    await unchanged(fixture, lock);

    await rm(join(fixture.project, "node_modules"), { recursive: true, force: true });
    await rm(fixture.cache, { recursive: true, force: true });
    await rename(retainedCache, fixture.cache);
    // Remove only pnpm's success shortcut, forcing both fresh processes to read real metadata.
    await rm(join(fixture.cache, "lockfile-verified.jsonl"), { force: true });
    succeeded(await fixture.pnpm(["fetch", "--offline", "--frozen-lockfile"]));
    assert.deepEqual(fixture.server.requests, requests, "offline fetch contacted registry");
    await unchanged(fixture, lock);

    await rm(join(fixture.project, "node_modules"), { recursive: true, force: true });
    await rm(join(fixture.cache, "lockfile-verified.jsonl"), { force: true });
    succeeded(await fixture.pnpm([...install, "--offline"]));
    assert.deepEqual(fixture.server.requests, requests, "offline install contacted registry");
    assert.equal(
      await readFile(join(fixture.project, "node_modules", packageName, "index.js"), "utf8"),
      packageBody,
    );
    await unchanged(fixture, lock);
  },
);

void test("managed runtime observes genuine pnpm without local or global hook execution despite poisoned settings", async (context) => {
  assert.equal(process.versions.node, "26.15.1");
  assert.equal(process.platform, "linux");
  assert.equal(process.arch, "x64");
  const fixture = await runtimeProbeFixture(context);
  const ambient = { ...fixture.environment };
  const unguarded = await fixture.unguardedVersion();
  succeeded(unguarded);
  assert.equal(unguarded.stdout.trim(), "12.31.0");
  succeeded(await fixture.unguardedList());
  for (const marker of fixture.markers) {
    assert.match(await readFile(marker, "utf8"), /^ran$/mu, "hook control must actually execute");
    await rm(marker);
  }
  succeeded(await fixture.guardedList());
  for (const marker of fixture.markers) {
    await assert.rejects(lstat(marker), { code: "ENOENT" });
  }
  await managedUpgradeRuntime(managedDesired().cohort, fixture.project, () => fixture.environment);
  for (const marker of fixture.markers) {
    await assert.rejects(lstat(marker), { code: "ENOENT" });
  }
  for (const [path, bytes] of fixture.inputs) {
    assert.equal(await readFile(path, "utf8"), bytes);
  }
  assert.deepEqual(fixture.environment, ambient, "probe must not mutate caller environment");
});
