#!/usr/bin/env node
import { runCli } from "./features/consumer-profile/composition/run-cli.js";

process.exitCode = await runCli(process.argv.slice(2));
