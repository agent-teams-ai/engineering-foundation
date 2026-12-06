---
id: ADR-0080
status: accepted
supersedes: []
superseded_by: []
---

# ADR-0080: Patched Managed pnpm Policy

Date: 2026-12-03. Decision owner: Product owner. The authorized Docs Protocol
fleet recovery requires a bounded producer successor on exact physical pnpm
11.28.10. This amends only current runtime selection from ADR-0079; preserve its
accepted bytes and historical preparations. Source review, native qualification,
publication and consumer adoption remain separate requirements.

## Decision

Publish current policy 3.3.0 using the separate `/v3.3` current-policy schema.
Keep structural policy 3 / profile 4 / cohort 3 / state 3 / receipt 1, controller
Node 24.22.3, target Node 26.12.1 and Linux/x64. The current target selects exact
pnpm 11.28.10; the historical Node24 lane retains pnpm 11.20.0. The private
producer Node profile and publication builder also select physical 11.28.10;
Bun 1.4.3 remains the default. Preserve all previous current-policy schema bytes.
The current packed policy, Cohort3 and receipt schema literals and public types
change together through the ordinary adapter minor Changeset and release-owned
baseline promotion. This adds no JSON Schema family support claim.

The recovery coordinator selected 11.28.10 after its Central qualification.
Public npm was re-observed on 2026-12-03: newer eligible 11.29.0 exists. Retain the
reviewed 11.28.10 to keep producer and Central on the same qualified recovery
coordinate instead of introducing an unreviewed manager into this repair.
Its public archive SHA-256 is
`4cc170b9f8b28abc79e1473af97cbe9dc44854aa3fc192ec56239f66921609a2`;
the CI provisioner independently enforces both that digest and SHA-512 integrity.

Preserve canonical closure schema2, domain
`agent-teams.docs-runtime-closure/v2` and literal `pnpm@11.20.0` protocol label.
That label is independent of the physical managed executable. No representation
change is established by this patch; exact selected-lock/closure checks remain
mandatory with physical 11.28.10. Retained 3.2 preparations remain bound to their
original controller/kernel builds; a 3.3 cohort requires a fresh preparation.

When `COREPACK_ENABLE_PROJECT_SPEC=0`, run only the version-only default-manager
probe in an empty owned temporary directory. Always retire that directory,
including mismatch and child failure. Normal project-selected probes and all
install operations retain the explicit consumer cwd. Both pnpmfile-ignore
environment spellings override ambient false values. Offline observation keeps
Corepack network disabled. A wrong observed manager remains a typed refusal
before consumer publication. Original source preparation/restoration continue
to use their exact captured manager, frozen/offline installation and whole-file
restoration; no engine, hook or network fallback is added.

## Ownership and qualification

Reuse the existing Docs Protocol Agent Teams policy/projection and managed
upgrade/restore machinery. This shared tooling concern belongs in that producer
package; Central keeps authority/cohort orchestration and consumers keep product
policy. A new package would add packaging and dependency cost without a new
semantic owner. The handwritten production change is approximately 20 lines of
probe isolation plus existing literal selectors; generated policy/schema data is
separate. No module composition, capability contract, lifecycle owner or CMS
adoption profile changes; this is an existing tooling runtime policy successor.

Reject old/cross-mixed policy and physical manager tuples. Retain exact-lock,
closure, offline metadata, script/hook, cold resume and restoration controls.
Probe regression cases must cover matching/mismatching defaults, child failure,
normal cwd, both hook guards, offline network and owned temporary cleanup.
Require strict TypeScript >=7.0.2, complete inventories, independent final-source
review and final-head/current-base native CI. Do not infer Linux runtime,
publication or consumer E2E from host source tests or this decision. Use the
existing protected release/cohort/adoption sequence; no new gate or rollout
permission is introduced.
