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
      const fetcher = async () => {
        calls += 1;
        return new Response(body, { status, headers });
      };
      const message = `Protected central authority returned HTTP ${status}.`;
      const suffix = observations === null ? "" : ` Rate-limit observations: ${observations}.`;
      await assert.rejects(assertProtectedAuthorityRevision(fetcher, revision), {
        code: "DOCS_CONSUMER_AUTHORITY_UNAVAILABLE",
        message: message + suffix,
      });
      assert.equal(calls, 1);
      assert.equal(cancelled, true);
    }
  });
  registerAuthorityHttpRecoveryTests();
}

function registerAuthorityHttpRecoveryTests() {
  test("bounded read-only protected-main recovery requires explicit provider rate signals", async () => {
    const revision = "8".repeat(40);
    const good = () => new Response(JSON.stringify({ protected: true, commit: { sha: revision } }));
    for (const [name, status, headers] of [
      [
        "primary-reset",
        403,
        {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(Math.floor(Date.now() / 1000)),
        },
      ],
      [
        "primary-and-secondary-immediate",
        403,
        {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(Math.floor(Date.now() / 1000)),
          "retry-after": "0",
        },
      ],
      ["secondary-delay", 403, { "x-ratelimit-remaining": "47", "retry-after": "0" }],
      ["read-only-429", 429, { "retry-after": "0" }],
    ]) {
      let calls = 0;
      let cancelled = 0;
      const fetcher = async () => {
        calls++;
        return calls === 1
          ? new Response(
              new ReadableStream({
                cancel() {
                  cancelled++;
                },
              }),
              { status, headers },
            )
          : good();
      };
      await assert.doesNotReject(assertProtectedAuthorityRevision(fetcher, revision), name);
      assert.equal(calls, 2, name + ": only one read-only retry");
      assert.equal(cancelled, 1, name + ": refused body cancelled");
    }
  });

  test("read-only retry stays bounded, never masks stale protection or repeats a failed second read", async () => {
    const revision = "8".repeat(40);
    for (const [status, headers] of [
      [403, { "x-ratelimit-remaining": "0", "x-ratelimit-reset": "1000000000" }],
      [403, { "x-ratelimit-remaining": "0", "retry-after": "0" }],
      [
        403,
        {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(Math.floor(Date.now() / 1000) + 120),
          "retry-after": "0",
        },
      ],
      [
        403,
        {
          "x-ratelimit-remaining": "0",
          "x-ratelimit-reset": String(Math.floor(Date.now() / 1000)),
          "retry-after": "31",
        },
      ],
      [403, { "x-ratelimit-remaining": "47" }],
      [403, { "retry-after": "31" }],
      [403, { "retry-after": "not-trusted" }],
      [503, { "retry-after": "0", "x-ratelimit-remaining": "0" }],
    ]) {
      let calls = 0;
      const fetcher = async () => {
        calls++;
        return new Response(null, { status, headers });
      };
      await assert.rejects(assertProtectedAuthorityRevision(fetcher, revision), {
        code: "DOCS_CONSUMER_AUTHORITY_UNAVAILABLE",
      });
      assert.equal(calls, 1, "Unqualified retry signal must not cause another request");
    }
    for (const second of [
      new Response(null, { status: 403 }),
      new Response(JSON.stringify({ protected: false, commit: { sha: revision } })),
      new Response(JSON.stringify({ protected: true, commit: { sha: "9".repeat(40) } })),
    ]) {
      let calls = 0;
      const fetcher = async () =>
        ++calls === 1
          ? new Response(null, { status: 403, headers: { "retry-after": "0" } })
          : second;
      await assert.rejects(assertProtectedAuthorityRevision(fetcher, revision));
      assert.equal(calls, 2, "The retry cannot start a third read or accept stale authority");
    }
    const cause = new Error("Synthetic body cancellation failure");
    let calls = 0;
    const fetcher = async () => {
      calls++;
      return new Response(
        new ReadableStream({
          cancel() {
            throw cause;
          },
        }),
        { status: 403, headers: { "retry-after": "0" } },
      );
    };
    await assert.rejects(
      assertProtectedAuthorityRevision(fetcher, revision),
      (error) => error.code === "DOCS_CONSUMER_AUTHORITY_UNAVAILABLE" && error.cause === cause,
    );
    assert.equal(calls, 1, "A failed cancellation does not permit retry");
  });
}
