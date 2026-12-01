#!/usr/bin/env node

import { runProcessMandatoryNodeTests } from "./capabilities/quality-gate-runner/adapters/inbound/node-test-execution/command.js";
import { isolateNodeTestCliContext } from "./features/command-host/adapters/inbound/cli/node-process-inputs.js";

isolateNodeTestCliContext();
await runProcessMandatoryNodeTests();
