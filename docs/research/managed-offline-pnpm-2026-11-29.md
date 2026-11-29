# Managed pnpm offline-policy correction

Date: 2026-11-29. Status: scoped implementation and delivery plan for the
owner-renewed Runtime and Token E2E task. No published artifact, cohort,
native acceptance or completed rollout is asserted by this plan.

## Observed conflict and source authority

Foundation main `3b9567633362e31834536c43a430389151481e5b` retains the
ADR-0076/0078 policy 3.1.0 runtime tuple: physical controller Node 24.22.3,
managed target Node 26.12.1 and pnpm 11.20.0. Runtime and Token have completed
real retained public-controller preparation, apply, replay, original Host
restoration, strict source reinstall and fresh reapply on that published tuple.
Those results remain bound to their original artifacts and graphs.

Token's ordinary native qualification found a separate incompatibility:
[CI 46237611499/1](https://github.com/agent-teams-ai/agent-teams-token/actions/runs/46237611499/attempts/1)
and both focused lanes of
[compatibility 46237718005/1](https://github.com/agent-teams-ai/agent-teams-token/actions/runs/46237718005/attempts/1)
failed the existing owned metadata-cache test on exact candidate
`41af42ce281cab367c11fd4671ad7a5f36aea72b`. Both normal frozen strict
Node 24/26 installations passed. Pnpm 11.20 nevertheless attempted a registry
GET during explicit offline policy verification. The full product rollback
proof was not reached; dependent EVM and deployment jobs were skipped.

The [pnpm 11.20 implementation](https://github.com/pnpm/pnpm/blob/ebc48abdc5510fa9bf9c0d3bc3be93ae2580d13c/pnpm11/resolving/npm-resolver/src/fetchFullMetadataCached.ts)
does not carry an offline option into its cached metadata fetch and performs
a conditional registry request. The
[pnpm 11.24 fix](https://github.com/pnpm/pnpm/blob/cef4816dfbc9aa7ffbe67fa727c1eb9be5d5e1e7/.changeset/offline-lockfile-verification-cache.md)
describes using locally cached policy metadata and refusing unavailable metadata
with `ERR_PNPM_NO_OFFLINE_META`. Token already selected exact pnpm 11.24.0
before the managed transition. This correction restores that required behavior;
it does not choose an unrelated newest manager or relax offline assertions.

The generic pnpm range is not runtime-selection authority. A cohort-only edit
cannot override the packed policy, exact adapter qualification types and
projector, or Central's correlated policy/runtime guards. A configured offline
cache does not remove the old implementation's unconditional metadata request.

## Selected bounded successor

Publish semantic current policy 3.2.0 through a new pre-1.0 minor release of
`@agent-teams/docs-protocol-agent-teams`. Keep the physical Node versions,
Linux/x64 restriction, consumer Node-engine preservation and all strict
installation requirements. Change only the current generation3 target's
exact pnpm coordinate to 11.24.0. Keep the packed Node24 historical lane and
the independently qualified managed-runtime custody checkpoint on 11.20.0.

The current public policy receives a new `/v3.2` schema identity. Existing
`v3.schema.json`, `v3.1.schema.json`, accepted ADRs, published archives and
historical receipt/fixture bytes remain unchanged. Implementation does not edit
existing release-owned baselines; the normal release promoter owns successors.
Structural policy3/profile4/cohort3/state3/receipt1 continue unchanged; the
current artifact-protected literal types and schemas change only through the
new adapter release and its observed release-owned fingerprints.

The existing generation projector must receive the target-derived exact manager.
Forward2-to3 writes pnpm11.24 and preserves the declared consumer Node range;
generic reverse3-to2 retains its historical pnpm11.20 projection. Actual original
or committed restoration replays authentic complete original file images and
reads the source's captured exact manager. Source preflight still runs on
physical Node24.22.3 with that source manager, including original11.18 or11.24.
It must not substitute the target manager or use a permissive retry.

Old preparations remain executable only by their retained exact controller and
kernel builds. New source does not reinterpret policy3.1 receipts, rewrite
journals or bypass controller identity. A fresh3.2 preparation and its original,
cold and committed recovery must use its own authenticated build throughout.

Canonical closure construction retains domain
`agent-teams.docs-runtime-closure/v2`, schema2 and protocol label
`packageManager: pnpm@11.20.0`. That label is explicitly independent of the
supported consuming CLI. The existing canonical resolver remains11.20; actual
new target qualification must separately observe pnpm11.24 and frozen install
the same selected graph. No closurev3, general manager selector, plugin seam,
new mutation engine or runtime API in portable Docs/Repository Mutation is needed.

## Alternatives and review

Two delivery alternatives preserve the required guarantees. A cache workaround
or acceptance of an offline registry404 does not, and is not a viable option.
The estimates below are planning judgments for the remaining incremental
source/integration and meaningful tests, excluding generated schemas, package
publication, retained artifacts, CI runner time and operational rollout.

| Option | Incremental P / T LOC | Engineer-days | Fitness / reliability / complexity (1-10) | Main tradeoff |
| --- | --- | --- | --- | --- |
| One joint Runtime+Token successor on11.24 | P120-280 / T180-420 | 2-4 | 9 / 9 / 4 | Requalify both final graphs; preserve the existing same-target serial guard and two canaries. |
| Separate Runtime11.20 and Token11.24 successors | P220-450 / T280-600 | 3-6 | 7 / 9 / 7 | Also requires independent finite targets, serial-proof correlation changes and separate canary lifecycle semantics. |

Select the joint successor for this task. Confidence in the source scope is
high; LOC/time estimates are approximate. Reliability scores describe the
stated authenticated offline/recovery boundary, not measured availability.
The strongest counterexample is unexpected11.24 behavior on Runtime, which
is why its real native gates cannot be replaced by Token's earlier source pin.

Independent design review confirmed the target/source-manager separation,
historical Node24 custody scope, original manager restoration, exact-build
recovery and the closed Central selector. Implementation and final-head review
remain separate. The implementation reuses existing consumer-integration,
qualification and authority owners; it introduces no consumer-specific policy
into portable Docs or Repository Mutation.

## Implementation and qualification

1. Record the bounded successor ADR and preserve every previously accepted
   decision byte. Update the owning managed README and current policy references.
2. Change the current packed policy source/schema, its generated projection,
   current literal public contracts, generation projector and runtime/qualification
   checks coherently. Preserve historical generation2/custody/closure owners.
3. Extend existing strict TypeScript tests for exact selected manager projection,
   cross-tuple refusal, observed manager mismatch and original-manager recovery.
   Keep complete native test inventories and existing negative controls.
4. Run real pnpm11.24 cold-cache offline refusal and warm-cache offline fetch/
   install with release-age/trust policy, unchanged lock and no lifecycle effects.
   Qualify strict source24/target26 installation and same-build forward, cold,
   compensation and original/committed restoration. Preserve every real failure.
5. Run the documented changed/fast/workflow gates, independent exact-head review
   and complete requested final-head/current-base native CI. Use ordinary
   protected source/release merges and Changesets; verify published immutable
   archives, provenance, metadata and exact exported contracts before use.

New maintained code and tests use ordinary strict TypeScript7.0.2 or newer.
Small literal maintenance in existing JavaScript owners does not expand their
responsibility; their existing type-coverage gap remains explicit. Historical
syntax fixtures and serialized protocol evidence retain their original format.

## Central and consumer delivery order

Central main `14a30449f4dc9736fd680b62aa3ea86567cc10e5` accepts3.0/3.1 only.
Its append-only workflow validates cohort proposals using the actual protected
base and forbids mixing registry data with source/schema changes. Therefore:

1. Deliver a separate bounded Central source-support change for the exact3.2 /
   Node26.12.1 / pnpm11.24 tuple, preserving historical tuples and the canonical
   resolver. The existing typed owner supplies trusted Node and pnpm workflow
   outputs; downstream checks compare actual observations to that exact tuple.
2. Complete the ordinary A1/B qualification against that resulting protected
   base using real published adapter bytes and both existing canary identities.
3. Rebind PR486's finite joint target and its complete source/canary proof to
   the genuinely QUALIFIED new record/event. Do not freeze or publish stale
   14a/9fe/767 bindings. Keep one publisher and coordinate the separate EF/ORCH
   work; preserve actual GitHub authentication and branch protections.
4. Rebuild both disposable Host inputs, run the public retained lifecycle and
   exact original restoration/reapply, then compose final native changes without
   any unqualified post-managed dependency resolution.
5. Re-audit Token's complete final lock with the official source; run the full
   required native gates, including actual product rollback, EVM, Solana,
   deployment, Solidity and Slither. Retain genuine strict Node24/26 compatibility.
6. Finish the admitted ORCH then Runtime then Token rollout, actual consumer
   caller evidence, observed adoption and revocation. Native success alone
   does not grant Central authority or close E2E.

The previous healthy275-coordinate Token audit and successful retained cycles
remain evidence for their exact old inputs. They cannot qualify new package
bytes, a new graph or modified Core execution code.
