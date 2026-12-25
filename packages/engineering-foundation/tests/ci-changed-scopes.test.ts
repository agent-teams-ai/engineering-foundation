import assert from "node:assert/strict";
import test from "node:test";
import { posix } from "node:path";
import { selectCiChangedScopes } from "../dist/ci-workflow.js";

test("changed scope selection runs matching lanes and escalates incomplete or ambiguous input", () => {
  const scopes = [
    { id: "v1", patterns: ["src/runtime/**", "scripts/packaged*.ts"] },
    { id: "v2", patterns: ["src/dashboard/**", "scripts/packaged*.ts"] },
  ];
  assert.deepEqual(selectCiChangedScopes(scopes, ["src/runtime/host.ts"]), {
    selected: ["v1"],
    reason: "matched",
  });
  assert.deepEqual(selectCiChangedScopes(scopes, ["scripts/packaged-proof.ts"]), {
    selected: ["v1", "v2"],
    reason: "matched",
  });
  assert.deepEqual(selectCiChangedScopes(scopes, ["src/runtime/host.ts", "outside/file.ts"]), {
    selected: ["v1", "v2"],
    reason: "unmatched",
  });
  assert.deepEqual(selectCiChangedScopes(scopes, ["outside/file.ts"]), {
    selected: ["v1", "v2"],
    reason: "unmatched",
  });
  assert.deepEqual(selectCiChangedScopes(scopes, null), {
    selected: ["v1", "v2"],
    reason: "empty-or-unavailable",
  });
  assert.deepEqual(selectCiChangedScopes(scopes, []), {
    selected: ["v1", "v2"],
    reason: "empty-or-unavailable",
  });
  assert.deepEqual(selectCiChangedScopes(scopes, ["../escape"]), {
    selected: ["v1", "v2"],
    reason: "invalid-or-too-large",
  });
  assert.deepEqual(selectCiChangedScopes(scopes, Array.from<string>({ length: 1 })), {
    selected: ["v1", "v2"],
    reason: "invalid-or-too-large",
  });
  assert.deepEqual(selectCiChangedScopes(scopes, ["src/runtime/.hidden.ts"]), {
    selected: ["v1", "v2"],
    reason: "ambiguous-hidden-path",
  });
  const result = selectCiChangedScopes(scopes, ["src/runtime/host.ts"]);
  assert.equal(Object.isFrozen(result), true);
  assert.equal(Object.isFrozen(result.selected), true);
});

test("an entry that may contain scoped files selects every scope", () => {
  const scopes = [
    { id: "all-vendor", patterns: ["vendor/**"] },
    { id: "sdk", patterns: ["vendor/sdk/**"] },
    { id: "manifests", patterns: ["packages/*/package.json"] },
    { id: "docs", patterns: ["docs/**"] },
  ];
  const all = ["all-vendor", "sdk", "manifests", "docs"];
  for (const entry of ["vendor", "vendor/sdk", "packages/core", "docs"]) {
    assert.deepEqual(
      selectCiChangedScopes(scopes, [entry]),
      { selected: all, reason: "ambiguous-entry-path" },
      entry,
    );
  }
  assert.deepEqual(selectCiChangedScopes(scopes, ["vendor/sdk/index.ts"]), {
    selected: ["all-vendor", "sdk"],
    reason: "matched",
  });
  assert.throws(() => selectCiChangedScopes([{ id: "a", patterns: ["**/a.ts"] }], []), TypeError);
});

test("paths that are not NFC-normalized select every scope", () => {
  const scopes = [
    { id: "a", patterns: ["src/**"] },
    { id: "b", patterns: ["docs/**"] },
  ];
  assert.deepEqual(selectCiChangedScopes(scopes, ["src/cafe\u0301.ts"]), {
    selected: ["a", "b"],
    reason: "invalid-or-too-large",
  });
  assert.throws(
    () => selectCiChangedScopes([{ id: "a", patterns: ["src/cafe\u0301/**"] }], []),
    TypeError,
  );
});

test("changed scope policy rejects unsupported patterns and invalid declarations", () => {
  assert.throws(() => selectCiChangedScopes([], []), TypeError);
  assert.throws(
    () => selectCiChangedScopes(Array.from<{ id: string; patterns: string[] }>({ length: 1 }), []),
    TypeError,
  );
  assert.throws(
    () => selectCiChangedScopes([{ id: "a", patterns: ["!secret/**"] }], []),
    TypeError,
  );
  assert.throws(
    () => selectCiChangedScopes([{ id: "a", patterns: ["src/***/file"] }], []),
    TypeError,
  );
  assert.throws(
    () => selectCiChangedScopes([{ id: "a", patterns: ["src/*(one|two)"] }], []),
    TypeError,
  );
  assert.throws(
    () => selectCiChangedScopes([{ id: "a", patterns: Array.from<string>({ length: 1 }) }], []),
    TypeError,
  );
  assert.throws(
    () =>
      selectCiChangedScopes(
        [
          { id: "a", patterns: ["src"] },
          { id: "a", patterns: ["test"] },
        ],
        [],
      ),
    TypeError,
  );
});

test("a matcher failure selects every scope and identifies the failure", (t) => {
  t.mock.method(posix, "matchesGlob", () => {
    throw new Error("fixture failure");
  });
  assert.deepEqual(
    selectCiChangedScopes(
      [
        { id: "a", patterns: ["src/**"] },
        { id: "b", patterns: ["other/**"] },
      ],
      ["src/file.ts"],
    ),
    { selected: ["a", "b"], reason: "match-failure" },
  );
});
