import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import type { TestContext } from "node:test";
import type { ValidateFunction } from "ajv";
import type {
  capabilityFailureReport,
  foundationReport,
} from "../packages/engineering-foundation/dist/features/validation-reporting/api.js";

/** Keep the real Windows launch witness under the existing reporting test entrypoint. */
export function registerWindowsLaunchReportingCase(
  context: TestContext,
  validate: ValidateFunction,
): Promise<void> {
  return context.test(
    "Windows nested command launch retains only finite safe diagnostics",
    { skip: process.platform !== "win32", timeout: 15_000 },
    async () => {
      const runner = new URL(
        "../packages/engineering-foundation/dist/process-execution/node-process-runner.js",
        import.meta.url,
      ).href;
      const api = new URL(
        "../packages/engineering-foundation/dist/features/validation-reporting/api.js",
        import.meta.url,
      ).href;
      const facts = new URL(
        "../packages/engineering-foundation/dist/features/validation-reporting/process-failure-facts.js",
        import.meta.url,
      ).href;
      const child = spawnSync(
        process.execPath,
        [
          "--input-type=module",
          "-e",
          `
      import { NodeProcessRunner } from ${JSON.stringify(runner)};
      import { capabilityFailureReport, foundationReport } from ${JSON.stringify(api)};
      import { readProcessFailureFacts } from ${JSON.stringify(facts)};
      import assert from "node:assert/strict";
      import filesystem from "node:fs/promises";
      import { syncBuiltinESMExports } from "node:module";
      import { basename } from "node:path";
      const originalRead = filesystem.readFile;
      const markerFailure = Object.assign(new Error("PRIVATE_MARKER_READ_MESSAGE"), { code: "EIO" });
      let markerReads = 0;
      const results = [];
      for (const scenario of ["missing-command", "marker-read", "invalid-input"]) {
        if (scenario === "marker-read") {
          filesystem.readFile = async (...args) => {
            if (typeof args[0] === "string" && basename(args[0]) === "launched") {
              markerReads++;
              throw markerFailure;
            }
            return originalRead(...args);
          };
          syncBuiltinESMExports();
        }
        try {
          await new NodeProcessRunner().run({
            command: scenario === "missing-command" ? process.execPath + ".missing" : process.execPath,
            args: scenario === "missing-command" ? [] : scenario === "invalid-input" ? [String.fromCharCode(0)] : ["-e", ""],
            cwd: process.cwd(),
          });
          process.exitCode = 1;
        } catch (error) {
          if (scenario === "marker-read") {
            assert.equal(error.cause.cause, markerFailure);
          }
          const capability = capabilityFailureReport({
            capabilityId: "fixture.process",
            capabilityConfigSchemaVersion: 1,
            error,
            phase: "execution",
          });
          const aggregate = foundationReport({
            foundationVersion: "fixture",
            coverage: "full",
            capabilities: [capability],
          });
          results.push({ scenario, capability, aggregate, facts: readProcessFailureFacts(error) });
        } finally {
          filesystem.readFile = originalRead;
          syncBuiltinESMExports();
        }
      }
      assert.equal(markerReads, 1);
      process.stdout.write(JSON.stringify(results));
    `,
        ],
        { encoding: "utf8", timeout: 12_000 },
      );
      assert.equal(child.error, undefined, child.stderr);
      assert.equal(child.status, 0, child.stderr);
      const results = JSON.parse(child.stdout) as Array<{
        scenario: string;
        capability: ReturnType<typeof capabilityFailureReport>;
        aggregate: ReturnType<typeof foundationReport>;
        facts: { launchCode?: string; launchPhase?: string; launchStatus?: string };
      }>;
      assert.equal(results.length, 3);
      for (const [index, scenario, status] of [
        [0, "missing-command", "command-rejected"],
        [1, "marker-read", "marker-read-failed"],
        [2, "invalid-input", "invalid-input"],
      ] as const) {
        const result = results.at(index);
        assert.ok(result !== undefined);
        assert.equal(result.scenario, scenario);
        assert.equal(validate(result.aggregate), true, JSON.stringify(validate.errors));
        assert.equal(result.facts.launchCode, index === 0 ? "ENOENT" : undefined);
        assert.equal(result.facts.launchPhase, index === 0 ? "managed-command" : undefined);
        assert.equal(result.facts.launchStatus, status);
        assert.equal(
          result.capability.problem?.message,
          `The process could not be started. [windows-launch=${index === 0 ? "ENOENT" : "unknown"};wrapper-phase=${index === 0 ? "managed-command" : "unreported"};launch-status=${status}]`,
        );
        assert.equal(result.capability.problem.code, "UNEXPECTED_PROCESS_FAILURE");
        assert.equal(result.aggregate.outcome, "failed");
      }
      assert.doesNotMatch(JSON.stringify(results), /\.missing|PRIVATE_MARKER_READ_MESSAGE/u);
      assert.doesNotMatch(JSON.stringify(results), /Managed command could not be started/u);
    },
  );
}
