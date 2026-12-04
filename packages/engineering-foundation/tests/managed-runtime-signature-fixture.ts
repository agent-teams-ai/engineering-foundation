import assert from "node:assert/strict";

interface Approval {
  readonly fingerprint: string;
  readonly decisionId: string;
}
interface SignatureRow {
  readonly reference: string;
  readonly before: string;
  readonly after: string;
}
interface SignatureItem {
  readonly canonicalReference: string;
  readonly signature: string;
}

// ADR-0080 starts at the exact retained 3.2 forms; earlier evidence stays exact.
export const reviewedCurrentRuntimeApprovals: readonly Approval[] = [
  {
    fingerprint: "sha256:d217a3405a38a55a9ad5b5b81aaeb00d9187036352e1dc3261a8324337d2dd17",
    decisionId: "ADR-0080",
  },
  {
    fingerprint: "sha256:524452d8d0ebb80dac9e88e733a51e924e3ce323dfaa65f92f706ceb91c2d4a3",
    decisionId: "ADR-0080",
  },
];

export function currentRuntimeSignatures(rows: readonly SignatureRow[]): readonly SignatureRow[] {
  return rows.map((row) => ({
    reference: row.reference,
    before: row.after,
    after: row.after.replace('"3.2.0"', '"3.3.0"').replace('"11.24.0"', '"11.28.10"'),
  }));
}

export function reviewedCurrentRuntimeSignature(
  item: SignatureItem,
  approvals: readonly Approval[],
  rows: readonly SignatureRow[],
): string {
  const row = rows.find(({ reference }) => reference === item.canonicalReference);
  if (row === undefined) {
    return item.signature;
  }
  assert.deepEqual(
    approvals.filter(({ decisionId }) => decisionId === "ADR-0080"),
    reviewedCurrentRuntimeApprovals,
    "Current runtime signatures require the exact ADR-0080 compatibility approvals.",
  );
  assert.ok(
    item.signature === row.before || item.signature === row.after,
    "Current runtime signature must match the exact reviewed released or promoted form.",
  );
  return row.after;
}

export function assertCurrentRuntimeTransitions<Item extends SignatureItem>(input: {
  readonly previous: readonly { readonly before: Item; readonly after: Item }[];
  readonly approvals: readonly Approval[];
  readonly rows: readonly SignatureRow[];
  readonly normalizePrevious: (
    item: Item,
    approvals: readonly Approval[],
    currentPolicy: true,
  ) => Item;
}): readonly { readonly before: Item; readonly after: Item }[] {
  return input.rows.map((row) => {
    const previous = input.previous.find(
      (change) => change.after.canonicalReference === row.reference,
    );
    assert.ok(previous, "Current signature requires its exact retained predecessor.");
    const before = { ...previous.after };
    const after = { ...before, signature: row.after };
    assert.deepEqual(
      {
        ...before,
        signature: reviewedCurrentRuntimeSignature(before, input.approvals, input.rows),
      },
      after,
    );
    assert.deepEqual(
      input.normalizePrevious(after, input.approvals, true),
      before,
      "A promoted 3.3 baseline retains the same exact reviewed 3.2 predecessor.",
    );
    assert.throws(
      () =>
        reviewedCurrentRuntimeSignature(
          { ...after, signature: `${row.after}\n` },
          input.approvals,
          input.rows,
        ),
      /exact reviewed released or promoted form/u,
    );
    assert.throws(
      () =>
        reviewedCurrentRuntimeSignature(
          before,
          input.approvals.filter(({ decisionId }) => decisionId !== "ADR-0080"),
          input.rows,
        ),
      /exact ADR-0080 compatibility approvals/u,
    );
    return { before, after };
  });
}
