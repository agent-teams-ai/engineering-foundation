/** Consumer facts only. Expressions, commands, runners and matrices are not policy inputs. */
export interface CiWorkflowJob {
  readonly id: string;
  readonly role: "selective" | "aggregate" | "native";
  readonly name?: string | { readonly matrixKey: string; readonly prefix: string };
  readonly deferredPrefix?: string;
  readonly needs: readonly string[];
  readonly selection?: {
    readonly job: string;
    readonly output: string;
    readonly values: readonly string[];
    readonly includeNonPullRequest?: boolean;
  };
  readonly guard?: { readonly results: readonly string[] };
}

export interface CiWorkflowDeclaration {
  readonly id: string;
  readonly path: string;
  readonly mode: "deferred" | "unconditional";
  readonly runName?: string;
  readonly request?: { readonly job: string };
  readonly feedbackJobs?: readonly string[];
  readonly releaseBranches?: readonly { readonly head: string; readonly base?: string }[];
  readonly jobs: readonly CiWorkflowJob[];
}

export interface CiWorkflowPolicy {
  readonly schemaVersion: 1;
  readonly workflows: readonly CiWorkflowDeclaration[];
}

export interface CiWorkflowField {
  readonly path: readonly (string | number)[];
  /** undefined means that the managed property must be absent. */
  readonly value: unknown;
}

export interface CiWorkflowViolation {
  readonly path: readonly (string | number)[];
  readonly message: string;
}
