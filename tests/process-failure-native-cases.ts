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
      try {
        await new NodeProcessRunner().run({
          command: process.execPath + ".missing",
          args: [],
          cwd: process.cwd(),
        });
        process.exitCode = 1;
      } catch (error) {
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
        process.stdout.write(JSON.stringify({
          capability,
          aggregate,
          facts: readProcessFailureFacts(error),
        }));
      }
    `,
        ],
        { encoding: "utf8", timeout: 12_000 },
      );
      assert.equal(child.error, undefined, child.stderr);
      assert.equal(child.status, 0, child.stderr);
      const result = JSON.parse(child.stdout) as {
        capability: ReturnType<typeof capabilityFailureReport>;
        aggregate: ReturnType<typeof foundationReport>;
        facts: { launchCode?: string; launchPhase?: string };
      };
      assert.equal(validate(result.aggregate), true, JSON.stringify(validate.errors));
      assert.equal(result.facts.launchCode, "ENOENT");
      assert.equal(result.facts.launchPhase, "managed-command");
      assert.equal(
        result.capability.problem?.message,
        "The process could not be started. [windows-launch=ENOENT;wrapper-phase=managed-command]",
      );
      assert.equal(result.capability.problem.code, "UNEXPECTED_PROCESS_FAILURE");
      assert.equal(result.aggregate.outcome, "failed");
      assert.doesNotMatch(JSON.stringify(result), /\.missing/u);
      assert.doesNotMatch(JSON.stringify(result), /Managed command could not be started/u);
    },
  );
}
