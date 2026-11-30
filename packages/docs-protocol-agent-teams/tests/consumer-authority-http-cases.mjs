import assert from "node:assert/strict";
import test from "node:test";
import { assertProtectedAuthorityRevision } from "../dist/consumer-integration/adapters/cohort-authority-fetch.js";

export function registerAuthorityHttpTests() {
  test("retains bounded authority HTTP observations without accepting a failed read", async () => {
    const revision = "8".repeat(40);
    for (const [status, headers, observations] of [
      [403, { "x-ratelimit-remaining": "0" }, "remaining=zero; retry-after=absent"],
      [
        403,
        { "x-ratelimit-remaining": "47", "retry-after": "60" },
        "remaining=nonzero; retry-after=present",
      ],
      [403, {}, "remaining=unknown; retry-after=absent"],
      [
        403,
        { "x-ratelimit-remaining": "untrusted-header", "retry-after": "untrusted-delay" },
        "remaining=unknown; retry-after=present",
      ],
      [429, {}, "remaining=unknown; retry-after=absent"],
      [503, { "x-ratelimit-remaining": "0" }, null],
    ]) {
      let calls = 0;
      let cancelled = false;
      const body = new ReadableStream({
        cancel() {
          cancelled = true;
        },
      });
      await assert.rejects(
        assertProtectedAuthorityRevision(async () => {
          calls += 1;
          return new Response(body, { status, headers });
        }, revision),
        (error) => {
          assert.equal(error.code, "DOCS_CONSUMER_AUTHORITY_UNAVAILABLE");
          const message = `Protected central authority returned HTTP ${status}.`;
          assert.equal(
            error.message,
            observations === null ? message : `${message} Rate-limit observations: ${observations}.`,
          );
          return true;
        },
      );
      assert.equal(calls, 1);
      assert.equal(cancelled, true);
    }
  });
}
