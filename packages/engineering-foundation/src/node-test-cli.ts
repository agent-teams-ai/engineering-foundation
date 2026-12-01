#!/usr/bin/env node

import { runProcessMandatoryNodeTests } from "./capabilities/quality-gate-runner/composition/node-test-command.js";

await runProcessMandatoryNodeTests();
