# Managed transition preserving consumer Node compatibility

Date: 2026-11-28. Status: implementation plan approved after three independent
critique rounds; implementation and qualification in progress.
Producer base: 30857ab66d6b87a66210798f4ca4335c0f624e0a.

## Outcome and ownership

The owner renewed the Runtime and Token documentation E2E delivery after the
bounded upstream correction was proposed. Complete that correction, normal
qualification and publication, then the separate consumer transitions. The
existing Docs Protocol Agent Teams consumer-integration feature owns this work.
Repository Mutation remains the writer; Central owns cohort and enrollment
authority; each consumer owns its native toolchain and compatibility evidence.

The current projector replaces root engines.node with the selected managed
execution range. Runtime declares >=24.21.0 <25 || >=26.10.0 <27; Token declares
>=24.18.0 <25 || >=26.10.0 <27. Both admit the actual target Node26.12.1 and
their required Node24.21.0 compatibility installation. Replacing those ranges
with >=26.12.1 <27 removes the latter promised lane.

## Bounded design

1. In the explicitly supported profile3/Cohort2 to profile4/Cohort3 projection,
   preserve an existing nonempty string engines.node, including its original
   JSON spelling and formatting. Reject an invalid engines object or declared
   node field. When the node field is absent, retain the existing selected-range
   projection. Do not infer a wider range, add a semver parser, or add a CLI flag.
2. Keep the old projection for ordinary generation2 operations and generic
   reverse projections. The retained original/committed restoration already
   replays authenticated original whole-file bytes; it must not derive an
   inverse engine range.
3. Pass explicit --engine-strict to the existing install operation only for
   retained managed preparation, target activation and source restoration.
   Preserve all existing frozen/offline, ignored-script, store-integrity,
   process-ownership and prior-installation restoration behavior. The ordinary
   legacy install route remains unchanged.
4. During preparation, after validating the selected target lock, perform a
   strict frozen SOURCE installation under its exact physical cohort runtime
   (controller Node24.22.3 for forward2-to3) and the original exact source pnpm in
   the disposable source archive. Capture its inventory before installation and
   require unchanged source files afterward; recheck the admitted source
   manifest/lock/assets. Ignore lifecycle scripts and never execute the old
   Foundation CLI or compiler. This prepares source cache material and rejects
   a Node26-only source before any real-consumer publication, rather than first
   discovering that incompatibility during Node24 compensation/restoration.
5. The selected real pnpm target installation validates the preserved declaration.
   A declared Node24-only or otherwise incompatible range refuses in disposable
   target staging before real-consumer publication. This is an intentional
   tightening: an owner must separately review its native compatibility change;
   the managed controller must not silently remove a declared lane to proceed.
6. Preserve policy3.1.0, its schemas, controller Node24.22.3, target Node26.12.1,
   pnpm11.20.0, Linux/x64, profile4 and Cohort3. Exact physical runtime and pin
   admission remain independent from consumer engine declarations. There is no
   new public API, schema, package, dependency or migration family.
7. Record the scoped successor of ADR-0070/0073 in a new accepted decision after
   design review. Preserve every historical accepted ADR and release baseline.
   Include an ordinary adapter minor Changeset for the explicit compatibility
   precondition; Changesets remains version authority.

Whole-file source/preimage proof and deterministic target projection bind the
preserved declaration through preparation, CAS, cold resume and compensation.
The current effect validator recomputes the same projector from retained source
bytes. No synthetic write receipt, old compiler execution, permissive engine
environment, selected-lock exception or source identity exemption is introduced.

## Critique and corrections before implementation

Round1, independent architecture reviewer:

- Prefer preservation with explicit incompatible-range refusal over a new
  canonical union, semver parser, flag or semantic policy family. A canonical
  union could accidentally broaden the consumer's minimum Node24 version.
- The install helper currently does not explicitly force engine strictness.
  Add that enforcement to the retained managed route and prove it physically;
  a manifest-string assertion is insufficient.
- The projector is shared with reverse projections. Scope the new behavior to
  forward2-to3, and preserve authenticated original-byte restoration.
- Keep source admission, selected-lock custody and exact runtime checks intact.

Independent physical consumer probe confirmed that pnpm11.20.0 accepts an
incompatible Node24-only root with a warning when permissive configuration is
effective, whereas explicit --engine-strict rejects it. A compatible dual range
succeeds. This is a package-manager premise, not producer or consumer E2E proof.

Round2 requested one correction: strict original restoration would newly refuse
a declared Node26-only source after forward publication. The added disposable
strict frozen SOURCE installation makes that precondition executable before
consumer CAS. Review this amendment before production edits.

Round3 approved the amended design: authenticate the source archive, capture
inventory, strictly install its frozen original graph, require zero file delta
and re-prove the snapshot before target staging. This is design approval only;
source, artifact and consumer qualification still require their actual evidence.

## Required evidence

Use existing strictly checked TypeScript test suites and complete inventories.
Extend focused cases to prove preserved ranges and raw formatting, absent fields,
invalid shapes, unchanged legacy/reverse behavior and unchanged pnpm projection.
Exercise the actual installer with an empty offline fixture on real Node24 and
Node26: the dual range succeeds, incompatible source/target roots reject, the
frozen lock bytes remain stable, and a permissive inherited engine setting cannot
override the selected strict mode. Bind sandbox refusals to unchanged
real-consumer inventory and no returned mutation/preparation.

Reuse the existing retained forward, cold-process resume, authentic compensation,
original and committed restoration suites with dual-family source manifests.
Assert their preserved target engine strings and exact original restored bytes.
Run positive recovery under actual controller Node24.22.3; wrong-runtime early
returns and skipped tests are separate negative evidence.

Before PR handoff run the required changed, fast and workflow-security routes,
source build/cleanup and focused tests. Before source/release merges require
independent exact-head review and the complete final-head/current-base native
full-CI matrix, then actual merged-main evidence. Preserve any environmental
failure honestly; never replace a required gate with partial success.

## Delivery and estimates

Use one isolated producer Draft PR. Existing PR492 owns the independent Corepack
version-probe correction; PR495 owns portable query evidence. Do not duplicate
either. After normal source and release delivery, collect actual immutable
package versions, archive integrities and provenance for a fresh generation3
cohort. Central482's generation2 record is retained historical qualification and
does not grant this transition.

Central main changes must respect the active447 delivery/restoration window.
Before live consumer selection, deliver a finite source-specific b304 incident
route and legitimately resolve the existing Orchestrator pending rollout. Then
qualify disposable published-controller transitions, native Node24/26 installs,
consumer E2E, Token's full-lock advisory audit, normal merges and resulting main.

Reviewed implementation checkpoint: 104 added / 19 removed production LOC and
272 added / 8 removed test LOC, across 22 files including decisions, plan and
required inventories. No dependency or lock change. Complexity4/10, reliability
target9/10, design confidence8/10 before complete native qualification. Delivery
still includes the existing release and Central/consumer evidence sequence.
