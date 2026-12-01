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
  registerAuthorityHttpDeadlineTests();
  registerAuthorityHttpStreamDeadlineTests();
  registerAuthorityHttpCancellationDeadlineTests();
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

function registerAuthorityHttpDeadlineTests() {
  test("protected-main recovery refuses a delay that exhausts the original read budget", async (t) => {
    const revision = "8".repeat(40);
    let now = 1_800_000_000_000;
    t.mock.method(Date, "now", () => now);
    let calls = 0;
    let cancelled = 0;
    const fetcher = async () => {
      calls++;
      now += 18_500;
      return new Response(
        new ReadableStream({
          cancel() {
            cancelled++;
            now += 500;
          },
        }),
        { status: 403, headers: { "retry-after": "1" } },
      );
    };
    await assert.rejects(assertProtectedAuthorityRevision(fetcher, revision), {
      code: "DOCS_CONSUMER_AUTHORITY_UNAVAILABLE",
    });
    assert.equal(calls, 1);
    assert.equal(cancelled, 1);
  });

  test("protected-main recovery interrupts the delay with the same read timeout signal", async (t) => {
    const controller = new AbortController();
    const timeout = t.mock.method(AbortSignal, "timeout", (milliseconds) => {
      assert.equal(milliseconds, 20_000);
      return controller.signal;
    });
    let calls = 0;
    const fetcher = async (_input, init) => {
      assert.equal(init.signal, controller.signal);
      calls++;
      return new Response(
        new ReadableStream({
          cancel() {
            setImmediate(() => controller.abort());
          },
        }),
        { status: 429, headers: { "retry-after": "1" } },
      );
    };
    await assert.rejects(assertProtectedAuthorityRevision(fetcher, "8".repeat(40)), {
      name: "AbortError",
    });
    assert.equal(calls, 1);
    assert.equal(timeout.mock.callCount(), 1);
  });

  test("protected-main initial read and recovery refuse a late successful response", async (t) => {
    const revision = "8".repeat(40);
    const start = 1_800_000_000_000;
    let now = start;
    t.mock.method(Date, "now", () => now);
    let controller = new AbortController();
    const timeout = t.mock.method(AbortSignal, "timeout", (milliseconds) => {
      assert.equal(milliseconds, 20_000);
      return controller.signal;
    });
    for (const [retry, elapsed] of [
      [false, 19_999],
      [false, 20_000],
      [true, 19_999],
      [true, 20_000],
    ]) {
      controller = new AbortController();
      now = start;
      let calls = 0;
      const fetcher = async (_input, init) => {
        assert.equal(init.signal, controller.signal);
        calls++;
        if (calls === 1 && retry) {
          now = start + 10_000;
          return new Response(null, { status: 403, headers: { "retry-after": "0" } });
        }
        now = start + elapsed;
        return new Response(JSON.stringify({ protected: true, commit: { sha: revision } }));
      };
      const outcome = assertProtectedAuthorityRevision(fetcher, revision);
      if (elapsed < 20_000) {
        await assert.doesNotReject(outcome);
      } else {
        await assert.rejects(outcome, { code: "DOCS_CONSUMER_AUTHORITY_UNAVAILABLE" });
      }
      assert.equal(calls, retry ? 2 : 1);
    }
    assert.equal(timeout.mock.callCount(), 4);
  });

  test("protected-main recovery aborts a pending second read without refreshing its signal", async (t) => {
    const controller = new AbortController();
    const reason = new DOMException("Synthetic shared deadline", "TimeoutError");
    const timeout = t.mock.method(AbortSignal, "timeout", (milliseconds) => {
      assert.equal(milliseconds, 20_000);
      return controller.signal;
    });
    let calls = 0;
    const fetcher = async (_input, init) => {
      assert.equal(init.signal, controller.signal);
      if (++calls === 1) {
        return new Response(null, { status: 403, headers: { "retry-after": "0" } });
      }
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener("abort", () => reject(init.signal.reason), { once: true });
        controller.abort(reason);
      });
    };
    await assert.rejects(
      assertProtectedAuthorityRevision(fetcher, "8".repeat(40)),
      (error) => error === reason,
    );
    assert.equal(calls, 2);
    assert.equal(timeout.mock.callCount(), 1);
  });
}

function registerAuthorityHttpStreamDeadlineTests() {
  for (const retry of [false, true]) {
    test(`protected-main ${retry ? "retry" : "initial read"} cancels on timeout`, async (t) => {
      const revision = "8".repeat(40);
      const controller = new AbortController();
      const reason = new DOMException("Synthetic shared deadline", "TimeoutError");
      const timeout = t.mock.method(AbortSignal, "timeout", (milliseconds) => {
        assert.equal(milliseconds, 20_000);
        return controller.signal;
      });
      let calls = 0;
      let cancellations = 0;
      let cancellationReason;
      const fetcher = async (_input, init) => {
        assert.equal(init.signal, controller.signal);
        if (++calls === 1 && retry) {
          return new Response(null, { status: 429, headers: { "retry-after": "0" } });
        }
        return new Response(
          new ReadableStream({
            start(stream) {
              stream.enqueue(
                new TextEncoder().encode(
                  JSON.stringify({ protected: true, commit: { sha: revision } }),
                ),
              );
              // Model a delivered body whose transport ignores abort. Close on a later turn
              // only for the old implementation, so the regression cannot hang the suite.
              setImmediate(() => {
                controller.abort(reason);
                setImmediate(() => {
                  if (cancellations === 0) {
                    stream.close();
                  }
                });
              });
            },
            cancel(cause) {
              cancellations++;
              cancellationReason = cause;
            },
          }),
        );
      };
      await assert.rejects(
        assertProtectedAuthorityRevision(fetcher, revision),
        (error) => error === reason,
      );
      assert.equal(calls, retry ? 2 : 1);
      assert.equal(cancellations, 1);
      assert.equal(cancellationReason, reason);
      assert.equal(timeout.mock.callCount(), 1);
    });
  }
}

function registerAuthorityHttpCancellationDeadlineTests() {
  for (const scenario of [
    {
      name: "retryable first refusal",
      retry: false,
      response: { status: 429, headers: { "retry-after": "0" } },
      code: "DOCS_CONSUMER_AUTHORITY_UNAVAILABLE",
    },
    {
      name: "nonretryable first refusal",
      retry: false,
      response: { status: 403 },
      code: "DOCS_CONSUMER_AUTHORITY_UNAVAILABLE",
    },
    {
      name: "second refusal",
      retry: true,
      response: { status: 403 },
      code: "DOCS_CONSUMER_AUTHORITY_UNAVAILABLE",
    },
    {
      name: "oversized declared body",
      retry: false,
      response: { headers: { "content-length": String(8 * 1024 * 1024 + 1) } },
      code: "DOCS_CONSUMER_AUTHORITY_INVALID",
    },
  ]) {
    test(`protected-main ${scenario.name} cancellation shares the deadline`, async (t) => {
      const controller = new AbortController();
      const reason = new DOMException("Synthetic shared deadline", "TimeoutError");
      const timeout = t.mock.method(AbortSignal, "timeout", (milliseconds) => {
        assert.equal(milliseconds, 20_000);
        return controller.signal;
      });
      const started = Promise.withResolvers();
      const release = Promise.withResolvers();
      let calls = 0;
      let cancellations = 0;
      let outcome;
      const fetcher = async (_input, init) => {
        assert.equal(init.signal, controller.signal);
        if (++calls === 1 && scenario.retry) {
          return new Response(null, { status: 429, headers: { "retry-after": "0" } });
        }
        return new Response(
          new ReadableStream({
            cancel() {
              cancellations++;
              started.resolve();
              return release.promise;
            },
          }),
          scenario.response,
        );
      };
      const observed = assertProtectedAuthorityRevision(fetcher, "8".repeat(40)).then(
        () => {
          outcome = "accepted";
          return outcome;
        },
        (error) => {
          outcome = error;
          return outcome;
        },
      );
      try {
        await started.promise;
        controller.abort(reason);
        await new Promise((resolve) => {
          setImmediate(resolve);
        });
        assert.ok(outcome instanceof Error, "Refuse before cancellation settles");
        assert.equal(outcome.code, scenario.code);
        assert.equal(outcome.cause, reason);
        assert.equal(calls, scenario.retry ? 2 : 1);
        assert.equal(cancellations, 1);
        assert.equal(timeout.mock.callCount(), 1);
      } finally {
        // The old implementation also exits, rather than hanging the suite.
        release.resolve();
        await observed;
      }
      assert.equal(calls, scenario.retry ? 2 : 1, "Late cleanup cannot cause another read");
    });
  }
}
