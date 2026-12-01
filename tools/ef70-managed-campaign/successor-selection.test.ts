import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { renderSuccessorCaller } from "./freeze-successor-caller.ts";
import {
  readPreparedSuccessorInputs,
  requireQualifiedSuccessorTarget,
} from "./successor-selection.ts";

const pending = () => {
  const inputs = readPreparedSuccessorInputs();
  return {
    ...inputs,
    frame: { ...inputs.frame, state: "PREPARED_UNQUALIFIED", acceptedTarget: null },
  };
};

test("successor retains every authenticated controller input and all seventeen Host paths", () => {
  const inputs = readPreparedSuccessorInputs();
  assert.equal(inputs.retainedInputCount, 15);
  assert.equal(inputs.hostPaths.length, 17);
  assert(inputs.hostPaths.includes(".github/workflows/ef70-published-campaign-qualification.yml"));
  assert(inputs.hostPaths.includes("tests/package-policy-characterization.test.mjs"));
  assert(!inputs.hostPaths.includes("package.json"));
  assert.equal(inputs.frame["controllerManagedFileCount"], 1977);
});

test("prepared package inputs cannot become accepted Central authority", () => {
  assert.throws(() => requireQualifiedSuccessorTarget(pending()), /EF70_SUCCESSOR_TARGET_PENDING/u);
});

test("caller rendering refuses a prepared target before producing executable workflow text", () => {
  assert.throws(
    () => renderSuccessorCaller("1".repeat(40), "1", pending()),
    /EF70_SUCCESSOR_TARGET_PENDING/u,
  );
});

test("an unfrozen bootstrap refuses before campaign root initialization", () => {
  const inputs = readPreparedSuccessorInputs();
  if (inputs.frame["state"] !== "PREPARED_UNQUALIFIED") {
    // The pure refusal tests remain active after a genuine successor is frozen.
    assert.equal(inputs.frame["state"], "FROZEN_QUALIFIED_TARGET");
    return;
  }
  const temporary = mkdtempSync(join(tmpdir(), "ef70-successor-refusal-"));
  const campaignRoot = join(temporary, "campaign");
  try {
    const result = spawnSync(
      process.execPath,
      [new URL("./bootstrap-io.ts", import.meta.url).pathname],
      {
        env: { ...process.env, EF70_CAMPAIGN_ROOT: campaignRoot },
        encoding: "utf8",
        timeout: 30_000,
      },
    );
    assert.equal(result.error, undefined);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /EF70_SUCCESSOR_TARGET_PENDING/u);
    assert.equal(existsSync(campaignRoot), false);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
});
