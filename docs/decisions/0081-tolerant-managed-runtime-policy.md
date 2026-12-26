---
id: ADR-0081
status: accepted
supersedes: []
superseded_by: []
---

# ADR-0081: Tolerant Managed Runtime Policy

Date: 2026-12-26. Decision owner: Product owner. Managed Docs consumers must run
the latest stable Node and pnpm. Until now every consumer had to pin the exact
qualification versions, so a security release forced either a new Cohort or a
vulnerable runtime. This amends current runtime selection from ADR-0080 and
keeps its accepted bytes and historical preparations.

## Decision

Publish current policy 3.4.0 with the separate `/v3.4` current-policy schema.
Qualification runs on Node 26.15.1 and pnpm 12.31.0 on Linux/x64. Structural
policy 3, profile 4, cohort 3, state 3 and receipt 1 are unchanged, and so is the
canonical closure v2 protocol label `pnpm@11.20.0`.

Qualification stays exact; consumers get a range:

- the running Node and `.node-version` may be the qualified release or any newer
  stable release of the same major;
- the root `packageManager` must be one exact stable version within
  `>=11.28.10 <13`;
- check and plan run on every supported operating system. Upgrade and
  restoration still require Linux/x64;
- the Node 24 controller accepts 24.22.3 or a newer Node 24 release;
- an upgrade never lowers a newer admitted Node or pnpm pin. It runs on the
  selected qualified Node, which may be older than a retained newer `.node-version`.

Pins must be exact releases. Ranges, prereleases, other majors and older
releases are refused. Package integrity, the five-package closure, the runtime
closure digest, asset digests, record digests and the event chain are unchanged.

`CURRENT_MANAGED_RUNTIME` is the only source copy of these coordinates. The
loader refuses a packed policy that differs from it. Published types and the
Cohort 3 and receipt schemas describe the shape of a version instead of one
literal, so the next runtime bump is not a breaking type change. The exact value
is still enforced against the packed policy.

## pnpm 12

pnpm 12 writes its own integrity into a separate first document of
`pnpm-lock.yaml`. Readers accept at most that one extra document and only when it
describes exactly the release selected by the root `packageManager`. Every artifact
in it must resolve by one sha512 integrity and nothing else, so tarball,
directory and git sources, foreign packages and configuration dependencies are
refused. pnpm 12 is a native program, so CI provisions the wrapper and the
Linux/x64 binary from two pinned archives. Corepack 0.34.5 or newer is needed to
start it. Local attach and detach remain pnpm 11 only.

## Compatibility

Consumers bound to an earlier Cohort keep using the package version of that
Cohort. A policy 3.4 Cohort needs a fresh qualification. Published engine ranges
of the five Cohort packages now admit pnpm 12.

## Verification

Focused tests cover the version boundaries, the package manager lock document
and its refusals, and retained newer pins. Strict install, offline metadata,
hook guard and restoration tests run on the new physical versions. Require the
complete native matrix and independent review before publication.
