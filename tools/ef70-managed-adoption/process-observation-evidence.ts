import type { Row } from "../ef70-managed-campaign/campaign-io.ts";
import { ProcessObserverBudget } from "../ef70-managed-campaign/process-observer-budget.ts";
import { errorObservation, type AdoptionEvidence } from "./evidence.ts";

interface FailureObservation {
  readonly observer: ReturnType<ProcessObserverBudget["snapshot"]>;
  readonly retainedHelperObserver: ReturnType<ProcessObserverBudget["snapshot"]> | null;
  readonly lastObservation: Row | null;
}
type RetentionOutcome =
  | { readonly retained: true }
  | { readonly retained: false; readonly error: unknown };

export function observerBudget(
  evidence: Pick<AdoptionEvidence, "record">,
  label: string,
  now: () => number,
): ProcessObserverBudget {
  return new ProcessObserverBudget(now, (sequence, attempt) => {
    evidence.record(label + "-cwd-attempt-" + sequence, attempt);
  });
}

export function absent(error: unknown): boolean {
  return (
    error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ESRCH")
  );
}

function retainFailure(
  evidence: Pick<AdoptionEvidence, "record">,
  label: string,
  observation: () => FailureObservation,
  error: unknown,
): RetentionOutcome {
  try {
    evidence.record(label + "-observer-failed", {
      ...observation(),
      error: errorObservation(error),
    });
    return { retained: true };
  } catch (retentionError) {
    return { retained: false, error: retentionError };
  }
}

export function observerFailure(
  evidence: Pick<AdoptionEvidence, "record">,
  label: string,
  observation: () => FailureObservation,
  error: unknown,
): never {
  // Retention is a separate IO result; it cannot replace the original failure.
  const outcome = retainFailure(evidence, label, observation, error);
  if (!outcome.retained) {
    throw new AggregateError(
      [error, outcome.error],
      "Process observation failed and its failure record could not be retained",
      { cause: error },
    );
  }
  throw error;
}
