---
id: ADR-0079
status: accepted
supersedes: []
superseded_by: []
---

# ADR-0079: Offline-capable Managed pnpm Policy

Date: 2026-11-29. Decision owner: Product owner. The owner renewed the existing
Runtime and Token E2E task, including necessary upstream corrections and normal
publication and delivery. The repository architecture coordinator records this
bounded successor after independent technical design review of the observed
failure, source/target runtime separation, recovery and delivery order.
Implementation review, native qualification, publication and adoption remain
separate requirements.

## Context and scope

Token's existing offline metadata-cache regression failed on physical Node24
and Node26 after the managed transition selected pnpm11.20. The actual resolver
attempted a registry request during explicit offline lockfile policy verification.
The required consumer no-network behavior cannot be preserved by accepting
the resulting404 or disabling release-age/trust policy. Published pnpm11.24,
already selected by the original Token Host, implements offline metadata
verification and refusal when its required local metadata is unavailable.

The [implementation and delivery plan](../research/managed-offline-pnpm-2026-11-29.md)
records exact source revisions, actual failed runs, alternatives, estimates,
independent critique and acceptance boundaries. This decision amends only the
current generation3 manager coordinate and its coherent selection from
ADR-0073/0076/0078. Preserve those accepted ADR bytes and all other requirements.
Docs Protocol Agent Teams retains consumer-integration and qualification
ownership; Repository Mutation remains the sole writer; Central owns cohort,
source and lifecycle authority; Runtime and Token own their native guarantees.

## Decision

1. Publish semantic current policy3.2.0 with the existing physical controller
   Node24.22.3 and target Node26.12.1 on Linux/x64. Select exact pnpm11.24.0 only
   for the current generation3 target. Preserve the Node24 policy lane at
   pnpm11.20 and the separately qualified historical managed-runtime custody
   checkpoint. Do not change the repository's private builder manager merely
   to make a target-runtime test pass.
2. Retain structural policy3/profile4/cohort3/state3/qualification-receipt1.
   Add `architecture/contracts/docs-protocol-current-policy/v3.2.schema.json`
   with `$id` `https://agent-teams.ai/schemas/docs-protocol-current-policy/v3.2`
   and structural `schemaVersion: 3`. Preserve exact historical `/v3` and
   `/v3.1` schemas. Update only the current policy projection, current
   artifact-protected Cohort3/receipt literals and matching public types
   through a new adapter minor release and exact observed fingerprints bound
   to this decision. This does not claim schema-family support or authorize
   changes to portable Docs or Repository Mutation contracts.
3. Derive projected root `packageManager` and an existing `engines.pnpm` from
   the validated target cohort. Forward2-to3 selects pnpm11.24 while retaining
   the declared consumer Node range under ADR-0078. Generic reverse3-to2 keeps
   its historical pnpm11.20 projection. Preserve unrelated manifest bytes,
   formatting and absent engine fields. Recomputed postimages enforce the
   same deterministic selection; no independent Host repair is admitted.
4. Keep source preparation and restoration distinct from target selection.
   Their physical Node24.22.3 execution reads the captured source's exact pnpm
   pin, including11.18 or11.24. Strict source and target installation, frozen
   and offline selection, ignored hooks/lifecycle scripts, foreign-graph
   preservation and original whole-file restoration remain mandatory.
   An invalid source declaration or observed manager mismatch refuses before
   consumer publication; never retry permissively or substitute the target pin.
5. Preserve exact controller/kernel build binding, original source identity,
   current authority refresh, phase-specific CAS, cold resume, authenticated
   compensation and original/committed restoration. Existing0.9/0.9.1
   preparations remain bound to their retained original builds and policy3.1
   receipts. New source does not reinterpret that durable evidence. Every
   policy3.2 operation begins with a fresh preparation under its own build.
6. Preserve canonical runtime closure schema2, domain
   `agent-teams.docs-runtime-closure/v2`, and its `pnpm@11.20.0` protocol label.
   The canonical resolver remains11.20; the label is independent of the
   consumer's supported CLI. Qualify the actual11.24 target separately against
   the same exact selected closure. No new closure generation, generic manager
   framework or runtime fallback is introduced.

## Qualification and delivery

Prove exact forward11.24 and generic reverse11.20 projection; retain declared
Node24/26 compatibility and original manager bytes. Reject old or cross-mixed
policy/runtime tuples, absent or wrong physical observations, source and target
drift, changed controller builds, selected-lock tampering and foreign edits.
Run actual11.24 cold-cache offline refusal and warm-cache fetch/install under
release-age/trust policy without registry fallback, lifecycle effects or lock
mutation. Strict TypeScript7.0.2 or newer, full source/test inventories and all
native coverage requirements remain in force.

Repeat the existing retained forward, replay, cold, compensation and original/
committed restoration routes on the selected new tuple, including source pins
that differ from the target. Fixtures, source review and a successful partial
test are not publication or final consumer E2E.

Use the ordinary adapter-only minor Changeset and release-owned promoter;
do not edit generated versions or release baselines. Require independent
final-head review, complete requested final-head/current-base native CI,
ordinary protected source/release merges, resulting-main checks and verification
of actual immutable registry archives and provenance.

Central first delivers closed support for the correlated3.2/26.12.1/11.24 tuple
through its finite source qualification procedure. Historical3.0/3.1 tuples
remain exact. Only then may ordinary append-only A1/B register and qualify a
new joint Runtime/Token cohort. Rebind finite adoption authority to the actual
new record/event and source proof; keep both canaries, one active authorization,
Runtime-before-Token ordering, authentic observed adoption and revocation.
The separate ORCH transition and shared publisher coordination remain required.

Both consumers repeat the public-controller cycle and final native gates on
their new graph. Token additionally needs a fresh complete final-lock audit and
the full product rollback, EVM, Solana, deployment, Solidity and Slither checks.
Previous results keep their original source identities and do not qualify new
bytes. This decision grants no rollout to an unrelated repository and no
relaxation of GitHub authentication or branch protection.
