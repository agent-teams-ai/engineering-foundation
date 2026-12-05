import { associateProcessFailureFacts } from "../../features/validation-reporting/application/process-failure-facts.js";
import { FoundationError } from "../../features/validation-reporting/foundation-error.js";

export class ProcessCancellationError extends FoundationError {
  constructor(message: string, options?: ErrorOptions) {
    super("PROCESS_FAILED", message, options);
    this.name = "ProcessCancellationError";
    associateProcessFailureFacts(this, { reason: "cancelled" });
  }
}

export class ProcessTimeoutError extends FoundationError {
  constructor(
    readonly timeoutMs: number,
    options?: ErrorOptions & { readonly requestDescription?: string },
  ) {
    super(
      "PROCESS_FAILED",
      `${options?.requestDescription ?? "Process"} timed out after ${String(timeoutMs)}ms.`,
      options,
    );
    this.name = "ProcessTimeoutError";
    associateProcessFailureFacts(this, { reason: "timeout", timeoutMs });
  }
}
