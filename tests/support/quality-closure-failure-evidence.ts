import { writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";

interface QualityClosureFailureEvidence {
  readonly fixtureRoot: string;
  readonly rejectionPresent: boolean;
  readonly rejection: unknown;
  readonly assertionFailure: unknown;
  readonly progress: {
    readonly hookEntered: boolean;
    readonly removalCompleted: boolean;
    readonly replacementWriteCompleted: boolean;
  };
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedField(value: Readonly<Record<string, unknown>>, key: string, limit: number) {
  const field = value[key];
  return typeof field === "string" ? field.slice(0, limit) : undefined;
}

function describeError(error: unknown) {
  const chain = [];
  let current = error;
  for (let index = 0; index < 3; index += 1) {
    try {
      const type = current === null ? "null" : typeof current;
      if (!isRecord(current)) {
        chain.push({
          type,
          message: typeof current === "string" ? current.slice(0, 512) : undefined,
          value:
            typeof current === "boolean" ||
            typeof current === "number" ||
            typeof current === "bigint"
              ? String(current).slice(0, 80)
              : undefined,
        });
        break;
      }
      const causePresent = Object.hasOwn(current, "cause");
      const cause = causePresent && index < 2 ? current["cause"] : undefined;
      chain.push({
        type,
        name: boundedField(current, "name", 80),
        code: boundedField(current, "code", 80),
        syscall: boundedField(current, "syscall", 80),
        path: boundedField(current, "path", 512),
        message: boundedField(current, "message", 512),
        causePresent,
        causeTruncated: causePresent && index === 2,
      });
      if (!causePresent) {
        break;
      }
      current = cause;
    } catch {
      chain.push({ type: "observation-unavailable" });
      break;
    }
  }
  return chain;
}

export function retainQualityClosureFailureEvidence(input: QualityClosureFailureEvidence): void {
  try {
    const fixture = basename(input.fixtureRoot);
    const evidence = {
      schemaVersion: 1,
      observation: "captured rejection from the owned manifest test; no filesystem snapshot",
      fixture: fixture.slice(0, 512),
      rejectionPresent: input.rejectionPresent,
      rejection: input.rejectionPresent ? describeError(input.rejection) : undefined,
      assertionFailure: describeError(input.assertionFailure),
      progress: {
        hookEntered: input.progress.hookEntered,
        removalCompleted: input.progress.removalCompleted,
        replacementWriteCompleted: input.progress.replacementWriteCompleted,
      },
    };
    writeFileSync(
      join(tmpdir(), `pack-quality-closure-${fixture}-manifest-replacement-failure.json`),
      `${JSON.stringify(evidence)}\n`,
      { encoding: "utf8", flag: "wx", mode: 0o600 },
    );
  } catch {
    // Retaining failure evidence must not replace the original assertion failure.
  }
}
