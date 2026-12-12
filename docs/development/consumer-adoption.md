# Consumer Adoption

Status: Active for the current foundation release.

## Registry baseline

Consumers pin `@agent-teams/engineering-foundation` as an exact
`devDependency`. Production code cannot import it. The normal state uses the
published npm package and a frozen lockfile.

Required scripts:

```json
{
  "foundation:check": "agent-teams-foundation check",
  "foundation:status": "agent-teams-foundation status",
  "foundation:attach": "agent-teams-foundation attach",
  "foundation:detach": "agent-teams-foundation detach",
  "foundation:assert-dev-only": "agent-teams-foundation assert-dev-only",
  "foundation:assert-registry": "agent-teams-foundation assert-registry"
}
```

For portable coding-agent feedback, explicitly adopt
`repository.agent-workflow`, keep `AGENTS.md` canonical, add import/pointer
adapters for supported agents, and expose `check:changed`, `check:fast`, and
`check`. The shared command implementation remains in Foundation; the consumer
keeps only its policy mapping and existing required CI call. See the
[agent workflow reference](../reference/repository-agent-workflow.md).

Local source work uses the guarded attach/status/detach lifecycle; manifests and
lockfiles keep the published exact version throughout.

## Required integration gate

**Adoption is incomplete until required CI blocks merging on the full configured
Foundation check and the applicable consumer checks.** Installing the package,
declaring scripts, or passing a local changed-file check does not establish this
gate. Each consumer must explicitly select its applicable capabilities.

Required CI must execute `foundation:check`, `foundation:assert-dev-only`, and
`foundation:assert-registry`, plus the consumer's applicable lint, typecheck,
test, and capability-qualification commands. `check:changed` and `check:fast`
provide feedback but cannot replace the complete required checks.
Static `foundation check` validates gate-runner and executable-specification
configuration; it does not execute those scripts or prove they succeeded.

Record each capability, its actual executed command, and its required status.
The required status must fail when a prerequisite fails, is cancelled, is
skipped, or is missing. `continue-on-error` and conditional job selection must
not turn absent evidence into a successful merge gate. Use the consumer's
existing required checks, rulesets, ownership review, and trusted validation to
protect changes to policy, exclusions, suppressions, and the CI gate itself.
A workflow file alone is not proof that repository protection requires it.

Qualify adoption in a disposable consumer with one permitted dependency and a
deliberately forbidden dependency that makes the installed check fail. Record
the source-dependency schema and the exact selected source universe. V1 governs
only `governedRoots`; a source outside those roots is not an unknown-source
failure. V2 closes ownership inside its explicitly selected package universe:
place unknown-source and unknown-package fixtures inside that universe. Moving
from v1 to v2 requires explicit consumer policy activation. Preserve valid
generated-output references and existing documented exceptions in both tests.

Retain results for the exact candidate source, lockfile, configuration, and
installed artifacts. Reuse equivalent existing fixtures; a new testing framework
is not required. Consumer runtime or mutation qualification must use explicitly
authorized test projects and must not execute against a real project by default.

## Configuration

Create `foundation.config.yaml`:

```yaml
schemaVersion: 1
project:
  id: consumer-id
capabilities:
  architecture.source-dependencies:
    configPath: architecture/foundation/source-dependencies.yaml
  workspace.dependency-declarations:
    configPath: architecture/foundation/dependency-declarations.yaml
```

Create the capability-owned configuration:

```yaml
schemaVersion: 1
packageManager:
  kind: pnpm
  workspaceManifest: pnpm-workspace.yaml
policies:
  externalDependencies: catalog
  catalogVersions: exact
  internalDependencies: workspace-protocol
  reservedScopes:
    - "@consumer-scope/"
  developmentOnlyPackages:
    - oxlint
    - typescript
  exactRegistryDevelopmentOnlyPackages:
    - "@agent-teams/engineering-foundation"
```

The v1 example remains pnpm-only. A Bun-managed consumer may explicitly select
`schemaVersion: 2` and `packageManager.kind: bun` with the same required policies
and `workspaceManifest: pnpm-workspace.yaml`. Its root manifest must pin an exact
Bun version. This configuration continues to use that YAML workspace/catalog
authority; it does not discover native Bun-only workspaces.

The consumer owns scope and package identities. Foundation owns validation
semantics. Configuration is strict data: unknown keys, aliases, merge keys,
custom tags, duplicate keys, escaping paths, and executable interpolation are
not accepted.

Declare only capabilities that apply to the repository. Package installation or
upgrade does not enable a capability. Suppression governance requires a
consumer-owned waiver and protected-rule policy. A versioned TypeScript package
may add `package.public-api-compatibility` only after required PR CI protects
existing baselines as release-owned evidence. A publishing tooling repository
may add `repository.security-baseline` with consumer-owned paths, privileged
jobs, release evidence, and a separate real-tarball E2E gate. Non-publishing
repositories do not fabricate package evidence.

Adopt `quality.executable-specifications` only after a real donor specification
exists. The consumer catalog binds its own schemas, documents, ownership
evidence, and independent package scripts. Generated types and their generation
gate are declared together only when the consumer produces them. Required CI
executes the declared property, mutation, optional type-generation, and optional
state-model gates; Foundation only checks their static connectivity and must not
be used as evidence that those scripts succeeded. See the
[executable specification reference](../reference/executable-specifications.md).

Adopt `quality.gate-runner` separately from a package upgrade. Profiles may
reference only existing root package scripts and must define explicit bounded
concurrency and per-task deadlines where a hung gate is a real risk. Run them
with `agent-teams-foundation gate run <profile>` only after the consumer build
has made the installed CLI available. Static `foundation check` validates the
configuration but never runs the scripts. See the
[quality gate runner reference](../reference/quality-gate-runner.md).

### Published source-dependency v3 and consumer activation

Published Foundation `4.3.2` supports the additive source-dependency schema v3.
Its explicit `rootPackage: true` selects the root's real package identity only
for root-owned declared governed scopes; root-only policies use
`packageRoots: []`. Overlapping selectors such as `packages` and
`packages/contexts` retain direct-child selection and deduplicate observations.
They do not permit overlapping source ownership or recursive package selection.

Preserve the consumer's existing governed paths, boundaries, entrypoints and
allowed-edge witness when preparing that migration. Retain the full census of
the intended source universe: the root owner is explicit, every selected package
and root-owned source group remains classified, and ordinary workspace globs do
not replace `packageRoots`. Test excluded new packages, nested package fences,
unknown source and each root-owned source group through the installed public CLI.
Pure single-field module-type markers retain enclosing ownership; adding any
field creates package authority and must not bypass selection. Do not narrow the
policy to a passing fixture or omit a failing source group during activation.

The 11 December 2026 evidence is specific to its recorded artifacts and consumers:

- Producer source
  [`28b149fd6bc763b2ca83407328e69075704ecefb`](https://github.com/agent-teams-ai/engineering-foundation/tree/28b149fd6bc763b2ca83407328e69075704ecefb)
  passed all **35 jobs** in
  [native CI run 48833165076](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/48833165076).
  [Release 48833164725, attempt 1](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/48833164725/attempts/1)
  verified the public Foundation `4.3.2` archive, registry visibility, signatures
  and provenance.
- Orchestrator source
  [`801f2646b137fac9467ac40a012b947d4cd90332`](https://github.com/agent-teams-ai/agent-teams-orchestrator/tree/801f2646b137fac9467ac40a012b947d4cd90332)
  retains an actual schema-v3 policy and passed its five-job
  [Architecture run 48850093577](https://github.com/agent-teams-ai/agent-teams-orchestrator/actions/runs/48850093577).
  That is evidence for this consumer and source, not adoption by every repository.

Each consumer still activates v3 deliberately with its own exact package,
registry lock, complete source census, full required gates and rejecting
mutations. A producer fixture or another consumer's result cannot qualify its
real graph. Keep the existing policy active until those checks pass; v1/v2
consumers need no mandatory migration. The
[maintained starter](../release.md#maintained-starter-and-documentation-consumers)
follows the same consumer route.

## Current contract version policy

Contract versions are governed per contract, not by a package-wide `v1` rule.
Source-dependencies configuration has explicit `v1` and `v2` contracts and the
published additive `v3` contract; consumers select a version
supported by their exact installed package deliberately. A configuration upgrade
does not authorize rewriting persisted Plans, Receipts, journals or Cohorts.

Persisted evidence retains its exact owner, generation and build identity.
Historical recovery uses the qualified implementation and artifact for that
generation, within its documented support window; installing a newer package
does not make an old journal compatible. See the
[transaction recovery decision](../decisions/0024-versioned-document-transaction-recovery.md)
and [qualified Cohort contract](../decisions/0045-five-coordinate-qualified-docs-cohort.md).

The Public API checker accepts an immutable single-entrypoint `v1` release
baseline and normalizes it to the current multi-entrypoint `v1` comparison
model. This preserves release evidence without creating another schema
identity. New baseline promotion always writes the current `v1` shape.

A new Foundation-owned contract generation requires an accepted ADR proving a real
non-atomic migration boundary, such as an independently deployed exact-version
consumer or persisted contract instance. The ADR must define migration evidence,
support duration and retirement. Published npm artifacts and accepted ADRs remain
immutable history and are never rewritten.

This policy does not rename versions owned by external tools or standards. Buf
config `version: v2`, SARIF 2.1.0, JSON Schema drafts, package SemVer and action
versions retain their upstream identities and must be labelled as external.

## Shared presets

Consumers migrating from Foundation before 3.x follow the
[coordinated preset and dependency migration](toolchain-adoption.md#consumer-migration-for-the-planned-foundation-3-release).
It applies to quality coverage profiles v1–v3 too; upgrading to v4 is optional.
That section records the breaking migration; select the current verified
Foundation/Stack pair and exact native lock through the registry baseline above.

Node TypeScript projects extend:

```json
{
  "extends": "stack-toolchain/presets/typescript/node.json"
}
```

Oxlint JSON configuration extends the installed package path and keeps local
ignore patterns or project-specific additions in the consumer:

```json
{
  "extends": ["./node_modules/stack-toolchain/presets/oxlint/node.json"]
}
```

Maintainability budgets are deliberately opt-in. A production source config
adds `presets/oxlint/maintainability.json`; test and fixture lint lanes use
`presets/oxlint/maintainability-tests.json`. The production budgets are 500
effective lines per file, 150 per function, complexity 20, nesting depth 4,
and 5 parameters. The test budgets are 800, 250, 30, 5, and 6 respectively.
Generated and vendored paths are excluded from these five budgets with a local
override; they may remain subject to the consumer's other lint rules. Installing
a new Foundation version never activates either preset automatically.

Presets define reusable language correctness only. Feature boundaries, source
roots, exceptions, browser rules, and business architecture remain local.
Use `type-aware.json` in the complete lint gate and keep TypeScript as a separate
typecheck. The source dependency capability configuration remains consumer-owned:
it declares opaque boundary IDs and allowed edges while package manifests remain
authoritative for package identities, dependencies, and exports.

Schema version 2 additionally requires explicit `packageRoots`. Each configured
path selects its own package manifest, when present, and the package manifests of
its direct child directories. Selection is independent of pnpm workspace globs.
All selected package source is closed-world, and one boundary cannot span two
package roots. Version 1 remains loadable for existing consumers; moving to
version 2 is a reviewed consumer-owned policy activation.

Version 2 development boundaries may reference relative generated `dist`
artifacts for built-output tests; generated output remains outside the observed
source graph. Runtime boundaries and all other unresolved imports still fail.
An exported workspace subpath in v2 remains subject to both the importing
manifest declaration and the boundary package allowlist even when the target
package also contains development-only source. Version 1 keeps the conservative
mixed-package rule described below.

Package permissions are package-granular in all three source policy generations.
`allow.packages: ["@customer/library"]` does not independently allow
`@customer/library/contracts` while denying an exported
`@customer/library/admin`. Export availability and dependency declarations remain
separate checks. For npm aliases, the allowlist names the import slot, not the
underlying registry target. Local relative imports between governed boundaries
still require their allowed boundary edges and public entrypoints.

The v2 exported-subpath ownership check above distinguishes runtime from
mixed development packages; it is not a general per-subpath permission policy.
If a consumer requires finer package permissions, record its concrete forbidden
and allowed imports before designing an explicit policy extension. Do not infer
that protection from a package allowlist or silently reorganize the consumer's
physical packages to compensate for this limitation.

Source boundaries default to `dependencyMode: runtime`. A boundary containing
only test, specification, generator, or other development tooling may declare
`dependencyMode: development`; this admits runtime imports from that package's
declared `devDependencies` without weakening the boundary package allowlist.
Never classify production runtime source as development to hide a dependency
placement violation.
Keep development boundaries in dedicated workspace packages when runtime source
imports the package by name. Source-dependencies v1 deliberately blocks runtime
and type-only imports into a mixed-mode package because it cannot prove which
boundary owns an exported subpath; development boundaries may still import it
when manifest declarations and allowlists permit the edge.

## Deterministic scaffolding

Scaffolding is opt-in through its own strict
`architecture/foundation/scaffolding.yaml`; it is not a `foundation.config.yaml`
capability and package upgrades never add a Composition automatically. The
consumer owns target identities, paths, roles, owner documents, bounded document
roots, approved Compositions, and project-specific parameter constraints. A
target catalog stores only the owner document ID. Foundation resolves its path
exactly once from the configured roots and binds that path and document digest
into the generated Plan.

Agents must save and review the generated Plan before Apply. Apply rechecks the
consumer authority read set, proves that the closed compiler reproduces the
exact Plan from its embedded normalized Intent and current consumer facts, takes
the repository Foundation operation lock, rejects overwrite and path ambiguity,
and records a recovery journal before the first file is published.
`scaffold-recover` is mandatory after an interrupted transaction. The current
consumer authority must remain available and reproduce the journal Plan exactly;
otherwise recovery leaves the journal and outputs unchanged. The testing Recipe
remains conformance-only. The generic Node TypeScript library Recipe may create a
package boundary only; it must not be treated as a product architecture or DDD
template. See the [recipe reference](../reference/node-typescript-library-boundary.md).
Scaffolding, future document authoring, attach, and detach share one physical
transaction barrier. Unknown, corrupt, temporary-only, or foreign transaction
evidence is never removed automatically. A verified journal created by another
exact Foundation version reports that version as the required recovery route
and blocks package switching until recovery is complete.

### Scaffolding transition from 0.5.0

Version `0.5.0` published the provisional rendering contract before any product
donor passed consumer qualification. A consumer must finish every pending `0.5.0`
`scaffold-recover` operation while its dependency and lockfile still pin exactly
`@agent-teams/engineering-foundation@0.5.0`, and verify that the local journal is
absent before upgrading. Saved old-format Plans and Receipts are historical
evidence only and cannot be applied by the canonical source-bound API.

If an upgrade discovers an old-format journal, it fails closed. Restore the
exact `0.5.0` package from the registry, recover or manually resolve that
transaction under its documented rules, remove no journal by hand, then retry
the reviewed upgrade. There is no in-place journal conversion. The immutable
`0.5.0` registry artifact remains the recovery implementation and schema source
for that transition; current packages intentionally expose only the canonical
contract.

## Upgrade procedure

1. The consumer repository's configured dependency updater opens an exact-version
   update pull request. Foundation does not prescribe a specific updater.
2. CI installs from the registry and runs all foundation and consumer checks.
3. Identify each configuration and persisted-evidence generation before updating.
   Adopt configuration changes explicitly, including source-dependencies `v2`.
   Preserve historical journal and receipt bytes and their qualified exact-build
   recovery route. New generations and retirement windows require the applicable
   accepted ADR; a coordinated update does not waive recovery compatibility.
   Unknown in-flight state blocks that consumer's cutover until it is resolved.
4. A local foundation checkout may be attached for development, but a PR is not
   mergeable until registry mode is restored and proven.
5. A package update never silently adds a capability declaration or opt-in
   preset; adoption is a separate reviewed change with positive and negative
   parity evidence.

Version 0.2 intentionally removes the executable `foundation.config.mjs`, broad
placeholder capabilities, `enabled: false`, and `projectKind`.

### Stack Toolchain dynamic tool inventory

The Oxlint, tsgolint and Oxfmt adapters resolve exact installed package metadata
and native executables dynamically. The repository Knip policy records only
these three dependencies at the `packages/stack-toolchain` boundary because
they are executed as tools rather than imported as JavaScript modules.
