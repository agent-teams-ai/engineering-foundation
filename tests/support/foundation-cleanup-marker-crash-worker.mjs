import { rename } from "node:fs/promises";
import { setTimeout as delay } from "node:timers/promises";

import { createNodeFoundationCleanupTransition } from "../../packages/engineering-foundation/dist/transaction-coordination/adapters/node/node-foundation-cleanup-transition.js";
import { syncFoundationStateDirectoryStrictly } from "../../packages/engineering-foundation/dist/transaction-coordination/adapters/node/node-foundation-state-directory.js";

const [consumerRoot, checkpoint, timeout] = process.argv.slice(2);
const checkpointTimeoutMs = Number(timeout);
if (
  consumerRoot === undefined ||
  checkpoint === undefined ||
  !Number.isSafeInteger(checkpointTimeoutMs) ||
  checkpointTimeoutMs <= 0 ||
  checkpointTimeoutMs > 2_147_483_647
) {
  throw new Error("Expected consumer root, cleanup marker checkpoint and bounded deadline.");
}

const token = "c".repeat(64);

async function reached(name) {
  await new Promise((resolve, reject) => {
    process.stdout.write(`CHECKPOINT:${name}\n`, (error) => {
      if (error === null || error === undefined) {
        resolve();
      } else {
        reject(error);
      }
    });
  });
  await delay(checkpointTimeoutMs, undefined, { ref: true });
  throw new Error(`Marker worker was not killed at ${name} within ${checkpointTimeoutMs} ms.`);
}

if (checkpoint === "after-marker-synced") {
  await createNodeFoundationCleanupTransition(consumerRoot, token).begin();
  await reached(checkpoint);
} else if (checkpoint === "after-marker-retirement-synced") {
  let retirementRenamed = false;
  let postRenameSyncs = 0;
  const active = await createNodeFoundationCleanupTransition(consumerRoot, token, {
    async rename(source, destination) {
      await rename(source, destination);
      retirementRenamed = true;
    },
    async syncStateDirectory(path) {
      await syncFoundationStateDirectoryStrictly(path);
      if (retirementRenamed) {
        postRenameSyncs += 1;
        if (postRenameSyncs === 2) {
          await reached(checkpoint);
        }
      }
    },
  }).begin();
  await active.complete();
} else {
  throw new Error(`Unknown cleanup marker checkpoint: ${checkpoint}`);
}
