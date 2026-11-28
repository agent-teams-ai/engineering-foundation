---
id: ADR-0077
status: accepted
supersedes: []
superseded_by: []
---

# ADR-0077: Truthful Portable Find Failure Results

Status: Accepted by the repository architecture coordinator within the Product
owner-authorized Docs query correction, after independent architecture review
ADR_ACCEPT_GO. Final native qualification and merge remain separate.

Decision owner: Product owner; the repository architecture coordinator records
the bounded decision after independent review.

Date: 2026-11-28

## Context and evidence

Default portable `docs.find` discarded catalog diagnostics and could report a
successful partial or empty selection when a neighboring document was invalid.
The reviewed source at `cf9bc692867eaa33760011057b06363a51a2899a` retains that
evidence and refuses the selection. Its frozen V2 wire contract already defines
`execution-failure`, exit code `3`, and an empty `result` for this failure.
The public return declarations must therefore include that empty alternative.

The released typed baseline is `@agent-teams/docs-protocol` 0.6.9, recorded with
`typescript-native/7.0.2`. The `linux-static` ordinary Foundation check, job
`141129513317`, rejects this candidate with
`package.public-api-compatibility.breaking-change-not-approved` and fingerprint:

`sha256:513d8555ac0a9268208c11b74b4ae19b99a8144d5b912513a3ba867085dfe1c5`.

A read-only reconstruction from the existing built declarations and released
baseline reproduces that exact fingerprint through the unchanged compatibility
classifier. It has two changed signatures and no added or removed items or
export paths:

| Export path | Public item | Return-type correction |
| --- | --- | --- |
| `.` | `docsFindV2` | Add `Readonly<{ kind?: never }>` alongside the existing readonly find result with `kind`, `matches`, and `documents`. |
| `./qualification` | `PortableQualificationProtocol.findV2` | Add `{ readonly kind?: never }` alongside the existing qualification result with `kind` and document IDs. |

The request types and successful result fields are unchanged. This observation
is a reconstruction from retained declarations, not a separately generated
native extraction report. The actual CI fingerprint binds the approved delta.

[ADR-0004](0004-released-public-api-baselines.md) requires an accepted exact
approval for this source compatibility change. A minor Changeset alone does
not satisfy that rule. [ADR-0049](0049-truthful-authoring-generic-returns.md)
provides the precedent for exposing real result alternatives instead of keeping
an unsound fulfilled-result declaration.

## Decision

1. Approve only the fingerprint above for `@agent-teams/docs-protocol` through
   `approvedBreakingChanges`, referencing ADR-0077. Any different later
   fingerprint requires its own reviewed decision evidence.
2. Retain the truthful empty-or-find result union and the existing frozen V2
   failure representation. Preserve the original catalog diagnostics and avoid
   presenting a failed search as a valid zero-match answer.
3. Retain the existing minor Docs Protocol Changeset under the pre-1.0 policy.
   Promote the typed baseline only through the ordinary release workflow.
4. Preserve historical accepted decisions, released API baseline bytes, public
   schemas, and the compatibility classifier and migration verifier. Record only
   this new decision through the canonical accepted-decision promotion command.

## Caller migration and scope

Callers of `docsFindV2` check `envelope.outcome` and narrow
`envelope.result.kind === "find"` before reading `documents` or `matches`.
An outcome check alone does not narrow these separately typed fields. Consumers
of `PortableQualificationProtocol.findV2` likewise narrow its result before
reading document IDs. Failure handling uses the returned diagnostics and must
not substitute an empty success result. The package README contains the
corresponding [migration guidance](../../packages/docs-protocol/README.md#v2-query-failure-compatibility).

Healthy exact queries retain their normalization, filters and ordering. V3
fuzzy queries and MCP keep their existing `violation` and exit-code `1` domain
projection. This decision changes no schema, profile, persisted data, recovery
contract, publication coordinate, or consumer installation. It authorizes no
new search engine, compatibility shim, or expansion of the reviewed query scope.

Independent architecture review approved this decision and exact fingerprint.
Complete final-head native CI, source coverage, package and installed CLI/MCP
qualification remain required. Acceptance does not claim those checks passed,
publish a package, or authorize a consumer cutover.
