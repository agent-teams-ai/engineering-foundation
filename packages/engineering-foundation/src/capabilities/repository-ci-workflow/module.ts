import { resolve } from "node:path";
import { readContainedRegularFile } from "../../source-inventory/node.js";
import { loadStrictYamlFile } from "../../features/configuration-input/node.js";
import {
  capabilityFailureReport,
  capabilityReport,
  assertNotCancelled,
  type CapabilityDefinition,
  type CapabilityInvocation,
} from "../../features/validation-reporting/api.js";
import { parseCiWorkflowPolicy, renderCiWorkflow, validateCiWorkflowYaml } from "./api.js";

const CAPABILITY_ID = "repository.ci-workflow";
const RULE_ID = `${CAPABILITY_ID}.managed-field-drift`;
export const CI_WORKFLOW_RULES_BY_ID = new Map([
  [
    RULE_ID,
    {
      id: RULE_ID,
      severity: "error" as const,
      rationale: "Checked workflow fields must match the shared CI cadence declaration.",
      remediation: "Render the declared workflow and review the derived changes.",
      documentation: "docs/reference/ci-workflow.md",
      requiresArchitectureReview: false,
    },
  ],
]);
export interface CiWorkflowDependencies {
  readonly assertSchema: (
    schemaId: "repository-ci-workflow/v1",
    input: unknown,
    phase: string,
  ) => Promise<void>;
}
async function readPolicy(input: CapabilityInvocation, dependencies: CiWorkflowDependencies) {
  const value = await loadStrictYamlFile(
    input.consumerRoot,
    input.configPath,
    "ci-workflow-config",
    input.signal,
  );
  await dependencies.assertSchema("repository-ci-workflow/v1", value, "ci-workflow-config");
  return parseCiWorkflowPolicy(value);
}
async function readWorkflow(consumerRoot: string, path: string): Promise<string> {
  return (
    await readContainedRegularFile({
      root: consumerRoot,
      candidate: resolve(consumerRoot, path),
      maxBytes: 2_000_000,
    })
  ).toString("utf8");
}
export async function renderDeclaredCiWorkflow(
  input: CapabilityInvocation & { readonly workflowId: string },
  dependencies: CiWorkflowDependencies,
): Promise<string> {
  assertNotCancelled(input.signal);
  const policy = await readPolicy(input, dependencies);
  const workflow = policy.workflows.find(({ id }) => id === input.workflowId);
  if (workflow === undefined) {
    throw new Error(`Unknown declared CI workflow: ${input.workflowId}.`);
  }
  const source = await readWorkflow(input.consumerRoot, workflow.path);
  assertNotCancelled(input.signal);
  return renderCiWorkflow(workflow, source);
}
export function createCiWorkflowCapability(
  dependencies: CiWorkflowDependencies,
): CapabilityDefinition {
  return {
    id: CAPABILITY_ID,
    configSchemaVersion: 1,
    async run(input) {
      try {
        const policy = await readPolicy(input, dependencies);
        const diagnostics = [];
        for (const workflow of policy.workflows) {
          assertNotCancelled(input.signal);
          const violations = validateCiWorkflowYaml(
            workflow,
            await readWorkflow(input.consumerRoot, workflow.path),
          );
          diagnostics.push(
            ...violations.map((violation) => ({
              ruleId: RULE_ID,
              severity: "error" as const,
              subject: `${workflow.id}:${violation.path.join(".")}`,
              message: violation.message,
              location: { path: workflow.path },
              relatedLocations: [],
              evidence: [],
              remediation: CI_WORKFLOW_RULES_BY_ID.get(RULE_ID)!.remediation,
              requiresArchitectureReview: false,
            })),
          );
        }
        return capabilityReport({
          capabilityId: CAPABILITY_ID,
          capabilityConfigSchemaVersion: 1,
          diagnostics,
          outcome: diagnostics.length === 0 ? "passed" : "violations",
        });
      } catch (error) {
        return capabilityFailureReport({
          capabilityId: CAPABILITY_ID,
          capabilityConfigSchemaVersion: 1,
          error,
          phase: "ci-workflow-execution",
        });
      }
    },
  };
}
