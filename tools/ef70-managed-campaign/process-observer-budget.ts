import assert from "node:assert/strict";
import type { CwdReadResult } from "./hosted-cwd.ts";

interface Target {
  readonly pid: number;
  readonly start: string;
  readonly uid: number;
}
interface Attempt {
  readonly sequence: number;
  readonly target: Target;
  readonly result: CwdReadResult;
}
type RetainAttempt = (sequence: number, attempt: Attempt) => void;

/** Admission and settlement bounds; synchronous kernel waits cannot be preempted here. */
export class ProcessObserverBudget {
  readonly deadline: number;
  private readonly started: number;
  private last: number;
  private selections = 0;
  private readonly history: (Attempt & { readonly separatelyRetained: boolean })[] = [];
  private readonly uncertain: number[] = [];
  private violation: string | null = null;
  private retentionFailure: Readonly<{
    sequence: number;
    code: string | null;
    message: string;
  }> | null = null;
  private readonly now: () => number;
  private readonly retain: RetainAttempt | undefined;

  constructor(now: () => number = () => performance.now(), retain?: RetainAttempt) {
    this.now = now;
    this.retain = retain;
    this.started = now();
    assert(Number.isFinite(this.started), "Observer monotonic clock is unavailable");
    this.last = this.started;
    this.deadline = this.started + 10_000;
  }

  check(stage: string): void {
    const current = this.now();
    if (!Number.isFinite(current) || current < this.last || current >= this.deadline) {
      this.violation ??= "Observer reconciliation deadline or monotonic clock failed: " + stage;
    }
    this.last = current;
    assert.equal(this.violation, null, this.violation ?? "Observer reconciliation budget failed");
  }

  select(): void {
    this.check("before-hosted-read");
    if (this.selections >= 32) {
      this.violation = "Observer hosted read selection count exceeds 32";
      assert.fail(this.violation);
    }
    this.selections += 1;
  }

  observed(target: Target, result: CwdReadResult): CwdReadResult {
    const attempt = Object.freeze({ sequence: this.selections, target, result });
    if (result.attempted === true && result.custody !== "completed") {
      this.uncertain.push(attempt.sequence);
    }
    const summary = { ...result };
    delete summary.rawStreams;
    this.history.push(Object.freeze({ ...attempt, separatelyRetained: false }));
    try {
      this.retain?.(attempt.sequence, attempt);
    } catch (error) {
      const code = error instanceof Error && "code" in error ? error.code : undefined;
      this.retentionFailure = Object.freeze({
        sequence: attempt.sequence,
        code: typeof code === "string" ? code.slice(0, 48) : null,
        message: (error instanceof Error ? error.message : String(error)).slice(0, 1024),
      });
      this.violation = "Observer attempt evidence retention failed";
      // A writer's ENOENT is not a disappearing procfs target.
      throw new Error(this.violation, { cause: error });
    }
    if (this.retain !== undefined) {
      this.history[this.history.length - 1] = Object.freeze({
        ...attempt,
        result: summary,
        separatelyRetained: true,
      });
    }
    this.check("after-hosted-attempt-record");
    return summary;
  }

  snapshot() {
    return {
      budgetMs: 10_000,
      maximumHostedSelections: 32,
      hostedSelections: this.selections,
      elapsedMs: this.last - this.started,
      violation: this.violation,
      separateAttemptRecordsConfigured: this.retain !== undefined,
      retentionFailure: this.retentionFailure,
      attempts: [...this.history],
      unresolvedHelperAttempts: [...this.uncertain],
      scope:
        "Monotonic admission/settlement checks around synchronous IO; no physical timeout, descendant termination or complete-host guarantee.",
    };
  }

  assertSettled(): void {
    assert.equal(this.uncertain.length, 0, "Hosted cwd helper custody remains uncertain");
  }
}
