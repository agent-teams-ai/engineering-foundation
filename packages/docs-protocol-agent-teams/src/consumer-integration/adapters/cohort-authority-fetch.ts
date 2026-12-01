import { setTimeout as delay } from "node:timers/promises";
import { ConsumerIntegrationNodeError } from "./consumer-integration-node-error.js";
import { consumerTimeMilliseconds } from "./node-consumer-clock.js";
import { parseJsonRecord } from "./strict-json-record.js";
export const AUTHORITY_REPOSITORY = "agent-teams-ai/.github";
export const AUTHORITY_PATH = "governance/docs-qualified-cohorts.json";
const AUTHORITY_API = `https://api.github.com/repos/${AUTHORITY_REPOSITORY}`;
const AUTHORITY_RAW = `https://raw.githubusercontent.com/${AUTHORITY_REPOSITORY}`;
export const GIT_SHA = /^(?!0{40}$)[0-9a-f]{40}$/u;
const MAXIMUM_AUTHORITY_BYTES = 8 * 1024 * 1024;
const AUTHORITY_READ_TIMEOUT_MS = 20_000;
export const V1_MANAGED_PACKAGES = [
  "@agent-teams/docs-protocol",
  "@agent-teams/engineering-foundation",
] as const;

export type AuthorityFetch = (
  input: string | URL | globalThis.Request,
  init?: RequestInit,
) => Promise<Response>;

export function record(value: unknown, subject: string): Record<string, unknown> {
  if (
    typeof value !== "object" ||
    value === null ||
    Array.isArray(value) ||
    Object.getPrototypeOf(value) !== Object.prototype
  ) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_AUTHORITY_INVALID",
      `${subject} must be one plain object.`,
    );
  }
  return value as Record<string, unknown>;
}

export function array(value: unknown, subject: string): readonly unknown[] {
  if (!Array.isArray(value) || value.length > 4096) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_AUTHORITY_INVALID",
      `${subject} must be one bounded array.`,
    );
  }
  return value;
}

export function string(value: unknown, subject: string): string {
  if (
    typeof value !== "string" ||
    value.length === 0 ||
    value.length > 4096 ||
    value.includes("\u0000")
  ) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_AUTHORITY_INVALID",
      `${subject} must be one bounded string.`,
    );
  }
  return value;
}

async function cancelAuthorityBody(
  body: Pick<ReadableStream<Uint8Array>, "cancel"> | null,
  error: ConsumerIntegrationNodeError,
  signal?: AbortSignal,
): Promise<void> {
  try {
    if (body === null) {
      return;
    }
    const cancellation = body.cancel(error);
    if (signal === undefined) {
      await cancellation;
      return;
    }
    // A transport may leave the cancellation promise pending after the deadline.
    const { promise: aborted, reject } = Promise.withResolvers<never>();
    const onAbort = () => {
      reject(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      if (signal.aborted) {
        onAbort();
      }
      await Promise.race([cancellation, aborted]);
      signal.throwIfAborted();
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  } catch (cause) {
    throw new ConsumerIntegrationNodeError(error.code, error.message, { cause });
  }
}

async function rejectAuthorityBody(
  body: Pick<ReadableStream<Uint8Array>, "cancel"> | null,
  error: ConsumerIntegrationNodeError,
  signal?: AbortSignal,
): Promise<never> {
  await cancelAuthorityBody(body, error, signal);
  throw error;
}

function authorityHttpFailure(response: Response, subject: string): string {
  const message = `${subject} returned HTTP ${response.status}.`;
  if (response.status !== 403 && response.status !== 429) {
    return message;
  }
  // Report observations only: an absent or nonzero limit does not establish permission.
  // Never include arbitrary header values, response bodies or credential material.
  const remaining = response.headers.get("x-ratelimit-remaining");
  const budget =
    remaining === "0"
      ? "zero"
      : /^[1-9][0-9]{0,15}$/u.test(remaining ?? "")
        ? "nonzero"
        : "unknown";
  const retryAfter = response.headers.has("retry-after") ? "present" : "absent";
  return `${message} Rate-limit observations: remaining=${budget}; retry-after=${retryAfter}.`;
}

async function responseBytes(
  response: Response,
  subject: string,
  signal?: AbortSignal,
): Promise<Uint8Array> {
  if (!response.ok) {
    return rejectAuthorityBody(
      response.body,
      new ConsumerIntegrationNodeError(
        "DOCS_CONSUMER_AUTHORITY_UNAVAILABLE",
        authorityHttpFailure(response, subject),
      ),
      signal,
    );
  }
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > MAXIMUM_AUTHORITY_BYTES) {
    return rejectAuthorityBody(
      response.body,
      new ConsumerIntegrationNodeError(
        "DOCS_CONSUMER_AUTHORITY_INVALID",
        `${subject} exceeds the authority size limit.`,
      ),
      signal,
    );
  }
  const invalidBytes = new ConsumerIntegrationNodeError(
    "DOCS_CONSUMER_AUTHORITY_INVALID",
    `${subject} has invalid or overlong bytes.`,
  );
  if (response.body === null) {
    throw invalidBytes;
  }
  const reader = response.body.getReader();
  // A delivered response stream may not inherit transport abort. Cancel its pending reads explicitly.
  const cancelOnAbort = () => {
    void reader.cancel(signal?.reason).catch(() => {
      // The abort remains terminal even if transport cancellation fails.
    });
  };
  signal?.addEventListener("abort", cancelOnAbort, { once: true });
  // Copy into bounded storage; tiny chunks must not create an unbounded object list.
  let bytes = new Uint8Array(64 * 1024);
  let byteLength = 0;
  try {
    if (signal?.aborted === true) {
      cancelOnAbort();
    }
    signal?.throwIfAborted();
    for (;;) {
      const { done, value } = await reader.read();
      signal?.throwIfAborted();
      if (done) {
        break;
      }
      const nextLength = byteLength + value.byteLength;
      if (nextLength > MAXIMUM_AUTHORITY_BYTES) {
        return await rejectAuthorityBody(reader, invalidBytes, signal);
      }
      if (nextLength > bytes.byteLength) {
        const capacity = Math.min(
          MAXIMUM_AUTHORITY_BYTES,
          Math.max(nextLength, bytes.byteLength * 2),
        );
        const expanded = new Uint8Array(capacity);
        expanded.set(bytes.subarray(0, byteLength));
        bytes = expanded;
      }
      bytes.set(value, byteLength);
      byteLength = nextLength;
    }
    if (byteLength === 0) {
      throw invalidBytes;
    }
    return bytes.subarray(0, byteLength);
  } finally {
    signal?.removeEventListener("abort", cancelOnAbort);
    reader.releaseLock();
  }
}

function timeoutSignal(): AbortSignal {
  return AbortSignal.timeout(AUTHORITY_READ_TIMEOUT_MS);
}

export async function resolveAuthorityRevision(fetcher: AuthorityFetch): Promise<string> {
  const bytes = await responseBytes(
    await fetcher(`${AUTHORITY_API}/commits/main`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "agent-teams-docs" },
      redirect: "error",
      signal: timeoutSignal(),
    }),
    "Central authority revision",
  );
  const response = parseJsonRecord(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  const revision = response["sha"];
  if (typeof revision !== "string" || !GIT_SHA.test(revision)) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_AUTHORITY_INVALID",
      "Central authority did not resolve one exact Git revision.",
    );
  }
  return revision;
}

export async function readAuthorityRegistry(
  fetcher: AuthorityFetch,
  revision: string,
): Promise<Record<string, unknown>> {
  const bytes = await responseBytes(
    await fetcher(`${AUTHORITY_RAW}/${revision}/${AUTHORITY_PATH}`, {
      headers: { Accept: "application/json", "User-Agent": "agent-teams-docs" },
      redirect: "error",
      signal: timeoutSignal(),
    }),
    "Central Cohort registry",
  );
  try {
    return parseJsonRecord(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  } catch (error) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_AUTHORITY_INVALID",
      "Central Cohort registry is not strict duplicate-free UTF-8 JSON.",
      { cause: error },
    );
  }
}

/** A single bounded retry is allowed only for the read-only protected-main observation.
 * Other authority stages and all managed operations never inherit this retry. */
function protectedReadDelay(response: Response): number | undefined {
  if (response.status !== 403 && response.status !== 429) {
    return undefined;
  }
  const retryAfter = response.headers.get("retry-after");
  let retryAfterMs: number | undefined;
  if (retryAfter !== null) {
    if (!/^(?:0|[1-9][0-9]{0,2})$/u.test(retryAfter)) {
      return undefined;
    }
    retryAfterMs = Number(retryAfter) * 1000;
    if (retryAfterMs > 30_000) {
      return undefined;
    }
  }
  // Primary exhaustion always owns the reset deadline, even when Retry-After is shorter.
  if (response.headers.get("x-ratelimit-remaining") === "0") {
    const reset = response.headers.get("x-ratelimit-reset");
    if (!/^[0-9]{10}$/u.test(reset ?? "")) {
      return undefined;
    }
    const untilReset = Number(reset) * 1000 - consumerTimeMilliseconds();
    if (untilReset < -2000 || untilReset > 30_000) {
      return undefined;
    }
    return Math.max(Math.max(0, untilReset), retryAfterMs ?? 0);
  }
  return retryAfterMs;
}

async function readProtectedBranch(fetcher: AuthorityFetch): Promise<Uint8Array> {
  const deadline = consumerTimeMilliseconds() + AUTHORITY_READ_TIMEOUT_MS;
  const signal = timeoutSignal();
  const request = () =>
    fetcher(`${AUTHORITY_API}/branches/main`, {
      headers: { Accept: "application/vnd.github+json", "User-Agent": "agent-teams-docs" },
      redirect: "error",
      signal,
    });
  const first = await request();
  const waitMs = protectedReadDelay(first);
  if (waitMs === undefined) {
    const bytes = await responseBytes(first, "Protected central authority", signal);
    if (signal.aborted || consumerTimeMilliseconds() >= deadline) {
      throw new ConsumerIntegrationNodeError(
        "DOCS_CONSUMER_AUTHORITY_UNAVAILABLE",
        "Protected central authority read exceeded its deadline.",
      );
    }
    return bytes;
  }
  const original = new ConsumerIntegrationNodeError(
    "DOCS_CONSUMER_AUTHORITY_UNAVAILABLE",
    authorityHttpFailure(first, "Protected central authority"),
  );
  // A read-only rate-limit response is not authority; never retain its body.
  await cancelAuthorityBody(first.body, original, signal);
  // Both reads, body cancellation and the wait share the original read deadline.
  const requireBudget = (reservedMs = 0) => {
    if (signal.aborted || reservedMs >= deadline - consumerTimeMilliseconds()) {
      throw original;
    }
  };
  requireBudget(waitMs);
  if (waitMs > 0) {
    await delay(waitMs, undefined, { signal });
  }
  requireBudget();
  const bytes = await responseBytes(await request(), "Protected central authority", signal);
  requireBudget();
  return bytes;
}

/** Generation3 effects require an independently observed current protected branch. */
export async function assertProtectedAuthorityRevision(
  fetcher: AuthorityFetch,
  revision: string,
): Promise<void> {
  const bytes = await readProtectedBranch(fetcher);
  const branch = parseJsonRecord(new TextDecoder("utf-8", { fatal: true }).decode(bytes));
  const commit = record(branch["commit"], "Protected authority commit");
  if (branch["protected"] !== true || commit["sha"] !== revision) {
    throw new ConsumerIntegrationNodeError(
      "DOCS_CONSUMER_AUTHORITY_REVISION_STALE",
      "Generation3 authority is not the current protected main revision.",
    );
  }
}
