---
id: ADR-0077
status: accepted
supersedes: []
superseded_by: []
---

# ADR-0077: Preserve Declared Managed Consumer Node Compatibility

Date: 2026-11-28. Decision owner: Product owner. The owner renewed Runtime and
Token documentation E2E delivery after this bounded upstream correction was
proposed. The repository architecture coordinator records the decision after
three independent design-review rounds; implementation review, native and
artifact qualification, publication and consumer adoption remain separate.

## Scope and owner

Amend only the forward profile3/Cohort2 to profile4/Cohort3 manifest projection
and its strict installation preconditions from ADR-0070/0073. Preserve accepted
ADR-0070/0073/0075/0076 bytes and every other requirement. The existing Docs
Protocol Agent Teams consumer-integration feature owns the correction; Repository
Mutation remains the sole writer. Central retains cohort and enrollment
authority, and consumers retain their native compatibility policies.

The [implementation plan](../research/managed-consumer-node-compatibility-2026-11-28.md)
records the actual Runtime/Token declarations, alternatives, critique and gates.
Their root Node ranges already admit selected Node26.12.1 and required Node24
compatibility. Replacing those ranges with the managed execution range removes
a declared supported family without a consumer compatibility decision.

## Decision

1. In the supported forward2-to3 projection, preserve a declared nonempty string
   root engines.node without rewriting its JSON bytes. Reject an invalid engines
   object or declared node field. An absent node field retains the existing
   selected-runtime fallback. Root packageManager and an existing engines.pnpm
   still receive the exact selected pnpm coordinate from ADR-0073.
2. Keep consumer engine declarations separate from physical managed execution.
   Policy3.1.0, controller Node24.22.3, target Node26.12.1, pnpm11.20.0, Linux/x64
   and current profile/cohort/state/receipt shapes remain unchanged. A preserved
   dual-family range does not admit managed profile4 execution under Node24.
3. Force engine-strict in retained managed source preparation, target staging,
   target activation and source restoration, independently of permissive Host
   configuration. Preserve frozen/offline selection, ignored lifecycle scripts
   and pnpm hooks, store verification and process custody. Ordinary legacy
   installation and same-generation behavior remain unchanged.
4. Before target staging or real-consumer publication, strictly install the
   frozen original source in its authenticated disposable archive using the
   exact physical source-cohort runtime (controller Node24.22.3 for forward2-to3)
   and exact original pnpm, after selected target-lock validation. Require unchanged source-file
   inventory and re-prove the source snapshot. Never execute the old consumer
   Foundation CLI or compiler. A Node26-only declaration must refuse here rather
   than first fail a later Node24 compensation or restoration.
5. The real strict target installation must accept the preserved declaration.
   A Node24-only or otherwise incompatible declaration refuses before consumer
   CAS. This deliberately tightens the new controller's supported preconditions:
   a consumer owner must review any native compatibility change separately. Do
   not infer or normalize a range, silently remove a family, or retry permissively.
6. Scope preservation to forward2-to3; retain the prior generic reverse
   projection. Actual original/committed restoration continues to replay
   authenticated original whole-file bytes. The existing deterministic effect
   validator recomputes the same forward projector, and the existing whole-file
   CAS, controller/build binding, cold resume, authentic compensation and
   authority refresh continue to guard those bytes.

This adds no package, dependency, public API, CLI option, schema or policy family.
It grants no broader legacy reader, target-lock or recovery exception. Release
the intentional compatibility precondition through an ordinary adapter minor
Changeset; do not edit release-owned versions or baselines manually.

## Qualification and delivery

Prove actual strict source24/target26 installation, incompatible-source and
incompatible-target refusal before consumer publication, preserved dual-family
bytes, absent-field fallback and invalid-shape refusal. Retain the unchanged
physical runtime rejection controls and exact source inventory. Test permissive
configuration explicitly; pnpm warnings cannot qualify compatibility.

Run the existing forward, cold resume, receipt-owned compensation and original/
committed restoration suites with declared dual-family sources. Verify exact
original bytes on restoration and continued refusal of foreign manifest edits.
Keep all strict TypeScript projects, inventories and full native gates. Require
independent final-head review, ordinary protected source/release merges, actual
published archive/provenance verification and a fresh immutable target cohort.

These source and fixture results do not establish consumer E2E. Runtime and Token
must separately retain their real strict Node24 compatibility installation and
Node26 native gates, qualify the published controller/recovery path, and complete
normal consumer delivery and resulting-main checks. Existing Central source and
rollout coordination remains applicable.
