import { fileURLToPath } from "node:url";
import test from "node:test";

import { qualifyMandatoryNodeCliIsolation } from "../scripts/mandatory-node-cli-isolation.ts";

test(
  "public mandatory CLI isolates unrelated Foundation capabilities",
  { timeout: 180_000 },
  async () => {
    await qualifyMandatoryNodeCliIsolation({
      packageRoot: fileURLToPath(new URL("../packages/engineering-foundation", import.meta.url)),
    });
  },
);
