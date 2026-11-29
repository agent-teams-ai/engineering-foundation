# Ownership Boundary

The [Foundation glossary](../reference/glossary.md) defines authority, evidence,
cohort, journal, envelope, and the required qualification scopes used here.
Every authority in this document decides only the claim named beside it.

The foundation owns reusable engineering mechanisms:

- configuration contracts and generic validators;
- tool presets and capability runners;
- local versus registry lifecycle tooling;
- generic scaffolding primitives and conformance fixtures;
- publishable package and release mechanics.

A consumer owns business and repository facts:

- bounded contexts and feature topology;
- package identities and allowed dependency relationships;
- data classifications and threat scenarios;
- domain terminology, ADRs, and open decisions;
- project-specific capability configuration and fixtures.

The consumer supplies those facts through narrow data-only configuration. The
responsible portable package validates and executes them but cannot invent or
override them.

The accepted scaffolding boundary applies the same ownership rule to mutation.
Foundation owns the closed deterministic compiler and execution protocol. A
consumer owns approved compositions and resolves its catalog and architecture
facts through data-only adapters. Templates remain private implementation
details, while Nx is an optional workspace adapter. See
[Scaffolding compiler protocol](scaffolding-compiler-protocol.md).

Capabilities are feature-owned policy surfaces with granular identifiers. Broad
menu categories such as `architecture` or `documentation` are not capability
boundaries. The built-in registry is static and private; consumers provide data,
not executable plugins or rule functions.

Package-manager files, source parsers, and other external formats are outbound
adapter concerns. Their objects do not become capability policy models. The
first accepted split is:

- `workspace.dependency-declarations` for declared workspace dependency state;
- `architecture.source-dependencies` for observed source relationships.

The complete contract, compatibility, and migration rules are defined by
[Executable capabilities](executable-capabilities.md).

The foundation is not a production dependency and is not a shared business
kernel.

Runtime selection is a narrow outer-composition concern. Engineering Foundation
owns the minimal executable/profile selection policy and the closed Bun/pnpm
package-script adapters. `quality.gate-runner` owns profile-manager semantics;
`repository-agent-workflow` retains its existing policy-selected manager.
Application request contracts carry the selected manager but never import a
concrete package-manager adapter. The independently delivered process library
remains a separate mechanism boundary. Functional process delegation uses the
published exact `node-or-bun@0.2.1` coordinate and regenerated lock. Its registry
archive matches the qualified CI artifact; SRI, registry signature, signed
provenance source and fresh Node/Bun installed consumers were verified.
Foundation retains process-tree custody and product-specific error translation.
The exact closed static seam and its `not-adopted` Assembly classification are
recorded in [Runtime profile static seam](runtime-profile-static-seam.md).

The independently published `stack-toolchain` package owns exact tool versions,
its candidate technical presets (Foundation 2.x exports remain authoritative until consumer migration), executable resolution and the sequential checker fallback
policy. Its `toolchain-execution` feature keeps pure fallback policy separate
from filesystem, executable and process adapters; the public root and CLI are
exact outer assembly files. It depends on the published node-or-bun mechanism,
never on Foundation. Consumers keep their source scopes, TypeScript projects,
environment types, outputs and tests. Foundation retains quality scope,
qualification, process containment and its existing command DAG. The package
admission and closed development bootstrap are recorded in
[ADR-0064](../decisions/0064-independent-stack-toolchain-package-boundary.md).
Oxlint and its typed companion are required runtime dependencies of this bundle
only. The repository package-boundary gate rejects runtime, optional and peer
declarations in every other workspace; ordinary development use remains allowed.
Their exact versions come from the canonical catalog and package manifest.
Source admission does not establish publication or real-consumer qualification;
those remain release and consumer-adoption evidence. This static library adds
no Assembly Host scope, plugin lifecycle or independent scheduler.

Foundation owns the catalog-pinned `@types/node` provider used by its API model's
transitive optional peer. Keeping that provider in Foundation's required
dependencies makes the published runtime closure independent of a consuming
repository's Node types version. The package-boundary gate permits only this
canonical required declaration and rejects runtime aliases, optional or peer
placement, and bundling across the root, packages, and spikes. Other workspaces
retain development-only use. Consumers retain their own types and dependency
policy; a new release still requires fresh runtime-closure qualification.

Document authoring follows the same ownership boundary but remains a separate
top-level mutation protocol rather than an executable capability. Consumers own
document types, lifecycle, metadata, owner meaning, templates, placement
meaning, body rules, relationships, and prose or diagram tools. Profiles are
data-only and cannot load consumer code. See the
[Document authoring protocol](document-authoring-protocol.md).

[ADR-0043](../decisions/0043-new-only-portable-documentation-package-boundary.md),
with the independent-node amendments of
[ADR-0062](../decisions/0062-feature-module-standard-package-admission.md) and
[ADR-0068](../decisions/0068-release-checks-package-admission.md),
defines the implemented new-only package ownership boundary and is the sole
authority for the package dependency DAG:

- `@agent-teams/release-checks` owns pure release-candidate relations and shared
  conformance data, with no package dependency; repository Hosts retain input
  observation, official version engines, authentication and effects. Its
  Foundation source-built adoption and installed qualification remain separate
  from the pending namespace bootstrap, supported release and external adoption;
- `@agent-teams/ci-input-proof` owns pure CI leaf comparison; consumer Hosts retain
  completeness, classification, source admission and execution/merge authority;
- `@agent-teams/feature-module-standard` owns the opt-in Feature Module Standard
  checks (pure kernel and shared conformance fixtures); no other package depends
  on it, and [ADR-0062](../decisions/0062-feature-module-standard-package-admission.md)
  adds its node to the ADR-0043 graph. Implementation status: the pure kernel
  and fixtures have no package dependency; the `./node` runner implements its
  accepted optional peer edge to the public Foundation source graph and budgets.
  The compatible `^1.8.0 || ^2.0.0` peer window preserves those contracts and the
  1.8.0 minimum; Foundation's workflow schema change does not change FMS ownership;
- `@agent-teams/repository-mutation` owns portable operation barriers,
  exact-preimage known-file transactions, journals, and exact-build recovery;
- `@agent-teams/document-authoring` owns portable authoring contracts,
  deterministic compilation, catalog semantics, and protected materialization;
- `@agent-teams/engineering-foundation` owns reusable engineering policy and
  capability tooling, composed over those portable mechanisms;
- `@agent-teams/docs-protocol` owns the portable documentation application,
  commands, query behavior, projections, and agent workflow;
- `@agent-teams/docs-protocol-agent-teams` owns all Agent Teams managed
  implementation, assets, and Qualified Cohort integration; and
- `@agent-teams/docs-protocol-mcp` owns only the optional read-only transport.

`agent-teams-docs-managed` retains its consumer-owned managed policy and
evidence. Organization governance retains Qualified Cohort and enrollment
authority. Neither portable Docs Protocol nor MCP can load the Agent Teams
adapter, including by optional or dynamic import. The cutover adds no old-root
exports, aliases, forwarding facade, or runtime autodetection; current consumers
must be inventoried and have explicit reviewed migration changes prepared before
publication. Those changes adopt exact published pins only after protected
registry and provenance proof, then prove fleet closure in the approved rollout.
Portable Docs Protocol depends directly on Document Authoring and Repository
Mutation; it does not reach either through Engineering Foundation. All managed
behavior is confined to Docs Protocol Agent Teams.

ADR-0030's exact-preimage mutation and ADR-0037's disposable package-manager
staging remain behavioral requirements under the owners above. Engineering
Foundation exposes no document-authoring API or documentation CLI. Retiring
those user-facing surfaces does not retire a journal, transaction reader, or
exact-build recovery handler during its support window. Incompatible or
ambiguous persisted evidence continues to fail closed, and no new package
provides a compatibility bridge.

The corrected authoring v1 semantics remain unchanged through the split. The
portable authoring owner retains Intent normalization, closed ID/placement
operators, filename slug derivation, canonical frontmatter, and domain-separated
protocol digests. A complete rebuilt catalog is required before planning.
Consumer metadata remains bounded opaque data: generic mapping keys are
binary-sorted, array order is preserved, and no shared package assigns meaning
or priority to consumer field names. The consumer metadata schema remains the
final authority for shape and meaning.

Portable mutation protocols share one closed transaction-coordination boundary.
Its ports model only cooperative lock ownership and persisted-slot observation;
Node adapters provide filesystem inspection and composition. Scaffolding and
document authoring retain distinct Plans, Receipts, errors, and recovery
handlers, and no consumer-programmable mutation kernel is exported.

Executable specification connectivity follows the same boundary. Foundation
owns strict catalogs, contained artifact inspection, local JSON Schema
validation, and deterministic diagnostics. Consumers own domain schemas and
documents, generated types, evaluators, properties, mutation setup, package
scripts, XState models and adapters, traces, diagrams, and the CI that executes
their gates. The optional v1 state-model evidence profile is XState-shaped, but
Foundation owns no XState runtime or domain semantics and proves wiring, never
consumer gate success. Axis identifiers are opaque to Foundation; consumers own
their meaning, independence, and parity evidence. Other state-model formalisms
require a separately versioned and qualified contract extension rather than
reinterpretation of v1.
