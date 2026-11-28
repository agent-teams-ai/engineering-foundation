import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import {
  verifyRegistryDocsProtocolCli,
  verifyRegistryDocsProtocolMcp,
} from "../scripts/registry-docs-protocol-mcp-e2e.mjs";
import { requireDocsQueryQualification } from "../scripts/registry-docs-query-qualification.ts";

void test("installed query qualification rejects omitted or unknown modes before fixture I/O", async () => {
  const root = await mkdtemp(join(tmpdir(), "docs-query-selection-"));
  try {
    for (const queryQualification of [undefined, null, "", true, "current", "0.6.2"]) {
      for (const verify of [verifyRegistryDocsProtocolCli, verifyRegistryDocsProtocolMcp]) {
        await assert.rejects(
          verify({
            consumerRoot: join(root, "consumer"),
            installedDocsRoot: join(root, "not-installed"),
            installedMcpRoot: join(root, "not-installed-mcp"),
            mcpVersion: "0.0.0",
            ...(queryQualification === undefined ? {} : { queryQualification }),
          }),
          /must explicitly select current-candidate or published-baseline/u,
        );
      }
    }
    assert.deepEqual(await readdir(root), []);
    assert.equal(requireDocsQueryQualification("current-candidate"), "current-candidate");
    assert.equal(requireDocsQueryQualification("published-baseline"), "published-baseline");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

void test("source registry and published owners explicitly retain their distinct evidence targets", async () => {
  for (const [file, mode, entrypoints] of [
    [
      "registry-install-e2e.mjs",
      "current-candidate",
      ["verifyRegistryDocsProtocolCli", "verifyRegistryDocsProtocolMcp"],
    ],
    [
      "public-docs-install-e2e.mjs",
      "published-baseline",
      ["verifyRegistryDocsProtocolCli", "verifyRegistryDocsProtocolMcp"],
    ],
    [
      "public-managed-registry-canary-mcp.mjs",
      "published-baseline",
      ["verifyRegistryDocsProtocolMcp"],
    ],
  ] as const) {
    const source = await readFile(new URL(`../scripts/${file}`, import.meta.url), "utf8");
    const calls = [
      ...source.matchAll(/await (verifyRegistryDocsProtocol(?:Cli|Mcp))\(\{([\s\S]*?)\}\);/gu),
    ];
    assert.deepEqual(
      calls.map((call) => call[1]),
      entrypoints,
      file,
    );
    for (const call of calls) {
      assert.match(call[2]!, new RegExp(`queryQualification: "${mode}"`, "u"), file);
    }
  }
});
