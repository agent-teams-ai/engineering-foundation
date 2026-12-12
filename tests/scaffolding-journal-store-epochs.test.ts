import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

import { freshAuthorityScaffoldJournal } from "../packages/engineering-foundation/dist/scaffolding/adapters/node/filesystem-journal-state.js";
import { scaffoldTransactionArtifacts } from "../packages/engineering-foundation/dist/scaffolding/composition/node-scaffolding.js";
import { planScaffoldFromFile } from "../packages/engineering-foundation/dist/scaffolding/index.js";
import { assertSchema } from "../packages/engineering-foundation/dist/schema-catalog.js";

type JournalStoreModule =
  typeof import("../packages/engineering-foundation/dist/scaffolding/adapters/node/node-scaffold-journal-store.js");

async function freshStoreModule(epoch: string): Promise<JournalStoreModule> {
  const url = new URL(
    "../packages/engineering-foundation/dist/scaffolding/adapters/node/node-scaffold-journal-store.js",
    import.meta.url,
  );
  url.searchParams.set("journalEpoch", epoch);
  return import(url.href);
}

async function terminalEvidence(root: string): Promise<ReadonlyMap<string, Buffer>> {
  const files = new Map<string, Buffer>();
  for (const directory of await readdir(root, { withFileTypes: true })) {
    assert.ok(directory.isDirectory());
    for (const name of await readdir(join(root, directory.name))) {
      assert.equal(name, "evidence");
      const relativePath = join(directory.name, name);
      files.set(relativePath, await readFile(join(root, relativePath)));
    }
  }
  return files;
}

await test("fresh scaffold module epochs preserve terminal evidence when the process ID repeats", async () => {
  const root = await mkdtemp(join(tmpdir(), "scaffold-journal-epochs-"));
  const fixture = fileURLToPath(
    new URL("./fixtures/scaffolding-authority-consumer", import.meta.url),
  );
  const state = join(root, ".agent-teams-local");
  const canonical = join(state, "scaffolding-transaction.json");
  const terminalName = "scaffolding-transaction.json.completed-scaffold-evidence";
  const terminal = join(state, terminalName);
  const pid = process.pid;

  try {
    await cp(fixture, root, { recursive: true });
    await mkdir(state, { recursive: true });
    const plan = await planScaffoldFromFile({
      consumerRoot: root,
      intentPath: "intents/create-fixture.yaml",
    });
    const journal = freshAuthorityScaffoldJournal(plan);
    const firstEpoch = await freshStoreModule("first");
    const first = new firstEpoch.NodeScaffoldJournalStore(
      root,
      assertSchema,
      scaffoldTransactionArtifacts,
    );
    const initial = await first.create(journal);
    const initialBytes = await readFile(canonical);
    assert.deepEqual((await first.read())?.journal, journal);
    await first.remove(initial);
    assert.equal(await first.read(), undefined);

    const retainedNames = (await readdir(terminal)).toSorted();
    const retainedBytes = await terminalEvidence(terminal);
    assert.equal(retainedBytes.size, 2);
    for (const bytes of retainedBytes.values()) {
      assert.deepEqual(bytes, initialBytes);
    }
    assert.deepEqual(await readdir(state), [terminalName]);

    // Distinct ESM URLs reset module-local state while retaining the real PID.
    const secondEpoch = await freshStoreModule("second");
    assert.notEqual(firstEpoch.NodeScaffoldJournalStore, secondEpoch.NodeScaffoldJournalStore);
    assert.equal(process.pid, pid);
    const second = new secondEpoch.NodeScaffoldJournalStore(
      root,
      assertSchema,
      scaffoldTransactionArtifacts,
    );
    const nextJournal = {
      ...journal,
      operations: journal.operations.map((operation) => ({
        ...operation,
        state: "publishing" as const,
      })),
    };
    const next = await second.create(nextJournal);
    const nextBytes = await readFile(canonical);
    assert.notDeepEqual(nextBytes, initialBytes);
    assert.deepEqual((await second.read())?.journal, nextJournal);
    await second.remove(next);
    assert.equal(await second.read(), undefined);

    const completedNames = (await readdir(terminal)).toSorted();
    const completedBytes = await terminalEvidence(terminal);
    assert.equal(completedNames.length, retainedNames.length * 2);
    assert.equal(completedBytes.size, retainedBytes.size * 2);
    for (const name of retainedNames) {
      assert.ok(completedNames.includes(name));
    }
    for (const [path, bytes] of retainedBytes) {
      assert.deepEqual(completedBytes.get(path), bytes);
    }
    for (const [path, bytes] of completedBytes) {
      if (!retainedBytes.has(path)) {
        assert.deepEqual(bytes, nextBytes);
      }
    }
    assert.deepEqual(await readdir(state), [terminalName]);
  } finally {
    await rm(root, { force: true, recursive: true });
  }
});
