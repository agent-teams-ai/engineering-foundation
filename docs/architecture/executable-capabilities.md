# Executable Capabilities

Status: Implemented and released for workspace declarations, source dependencies,
suppression governance, public API compatibility, and repository security.
The additional documentation and contract capabilities, hardened source graph,
portable repository agent workflow, and closed scaffolding protocol are also
implemented in the current published package.

Terminology follows the [Foundation glossary](../reference/glossary.md).
Capability qualification, artifact qualification, consumer activation, and
release are separate claims throughout this document.

ADR-0001 accepts this model. Version 0.2 replaces `foundation.config.mjs` with
strict `foundation.config.yaml` and implements the first capability. The source
dependency capability is implemented and dogfooded behind internal ports.
ADR-0002 accepts its Oxc adapter after cross-platform conformance evidence.
ADR-0003 through ADR-0009 accept the governance, source-graph,
documentation, contract-evolution, and workflow-security capabilities.
ADR-0016 supersedes ADR-0015 and hardens contract evolution with a reusable
pinned Buf `FILE` capability-qualification producer and versioned evidence
envelope.
Package installation never activates them: the consumer declares each applicable
capability and supplies its own policy and capability-qualification evidence.

## Capability lifecycle status

These terms describe different facts and must not be used interchangeably:

- **implemented** means executable code and conformance fixtures exist in this
  repository;
- **released** means the implementation is present in the current published npm
  package;
- **dogfooded** means this repository declares and executes the capability;
- **consumer-enabled** means a consuming repository declares the capability in
  its own `foundation.config.yaml` with consumer-owned policy and evidence.

| Capability                          | Implemented                          | Released          | Dogfooded here                       | Consumer activation                                                                 |
| ----------------------------------- | ------------------------------------ | ----------------- | ------------------------------------ | ----------------------------------------------------------------------------------- |
| `workspace.dependency-declarations` | Yes                                  | Yes               | Yes                                  | Only by explicit declaration                                                        |
| `architecture.source-dependencies`  | Yes                                  | Yes               | Yes                                  | Only by explicit declaration                                                        |
| `quality.suppression-governance`    | Yes                                  | Yes               | Yes                                  | Only by explicit declaration                                                        |
| `quality.findings-baseline`         | Yes, through the `baseline` commands | No                | No                                   | Only by explicit configuration file; not yet declarable in `foundation.config.yaml` |
| `quality.executable-specifications` | Yes                                  | Yes, since 0.10.0 | No donor catalog owned here          | Only by explicit declaration after consumer qualification                           |
| `package.public-api-compatibility`  | Yes                                  | Yes               | Yes                                  | Only by explicit declaration and release-owned baselines                            |
| `repository.security-baseline`      | Yes                                  | Yes               | Yes                                  | Only for an applicable publishing repository                                        |
| `documentation.local-references`    | Yes                                  | Yes               | Yes                                  | Only by explicit declaration                                                        |
| `governance.architecture-decisions` | Yes                                  | Yes               | Yes                                  | Only by explicit declaration and baseline promotion                                 |
| `contract.protobuf-evolution`       | Yes                                  | Yes               | No contract owned here               | Only by explicit declaration and capability-qualification evidence                  |
| `contract.json-schema-releases`     | Yes                                  | Yes               | Yes, `docs-protocol-profile` v3 only | Only by explicit declaration and consumer evidence                                  |
| `repository.agent-workflow`         | Yes                                  | Yes               | Yes                                  | Only by explicit declaration                                                        |
| `quality.gate-runner`               | Yes                                  | Yes, since 0.17.0 | Yes, after build                     | Only by explicit declaration                                                        |

Installing or upgrading the package changes none of the consumer activation
cells. Each consumer records its own activation status in its repository.

JSON Schema files exported by Foundation packages remain artifact-protected by
public-api sidecars. Family support is claimed only for
`docs-protocol-profile` public contract `3.0.0`. All other exported schema
families stay `artifact-protected; family support not claimed`. The repository
Docs Protocol current-policy schema is also artifact-protected and does not add
a second JSON Schema family support claim.

## Goals

- one versioned implementation of reusable engineering policy;
- consumer-owned architecture facts and exceptions;
- deterministic output for CI, tools, and coding agents;
- feature-owned capability slices with strict dependency direction;
- internal implementation freedom without accidental public plugin contracts;
- an extraction path that proves semantic parity before deleting donor code.

## Non-goals

- a product runtime framework or dependency;
- a universal architecture DSL;
- a third-party plugin ecosystem;
- a replacement for package managers, compilers, Nx, or specialized linters;
- consumer business concepts, bounded-context catalogs, or authorization policy;
- affected-only checks as a substitute for complete CI coverage;
- a mandated consumer architecture or source layout (see
  [Architecture neutrality](#architecture-neutrality)).

## Architecture neutrality

Foundation serves repositories with different architectures. In this section,
core means every package of this repository except opt-in architecture
packages.

- Core capabilities are limited to architecture-neutral mechanisms. Current
  examples are dependency graphs and cycles, boundaries, and size and growth
  budgets; the shrink-only [findings baseline](findings-baseline.md) for existing
  violations of any rule belongs to the same class. They read every architecture fact (layers,
  features, roles, allowed edges) from consumer-owned data.
- A new or changed core capability never encodes the layout, vocabulary or
  visibility rules of one architecture, for example what a feature, a
  sub-feature, a layer or a contract surface is.
- `quality.source-coverage` v5 closes the former FMS exception: core consumes
  neutral technical topology, while the opt-in Feature Module Standard package
  owns its pure projection. Neither runtime nor type-only core imports depend
  on that package. This deliberately replaces the released v1–v4 runtime
  contracts in the next Foundation major; historical schema artifacts remain
  byte-identical. See [ADR-0074](../decisions/0074-neutral-quality-inputs.md) and
  the [consumer migration](../development/quality-v5-migration.md).
- Checks for a standard that defines one architecture's layout or vocabulary,
  such as the organization Feature Module Standard, ship only as a separate
  opt-in package named after that standard. The normative text stays with the
  standard's owner. A consumer that does not adopt the standard never loads the
  package. No core package or capability depends on it; the dependency points
  only from the standard's package to the neutral core.
- A standard that defines no architecture of its own, such as the Agent
  Architecture Standard, is not covered by the previous rule; its dependency
  direction is the one accepted in
  [ADR-0036](../decisions/0036-incubate-agent-architecture-standard.md).
- This repository's own [Feature Module Standard adoption](feature-module-standard.md)
  governs its own source layout as a consumer of that standard. It is not a
  requirement for other consumers.
- A proposal for a shared check states which part is the neutral mechanism and
  which part belongs to an opt-in architecture package.

## Extraction admission invariant

Foundation is designed for many consumers. When a reusable engineering-tooling
concern within Foundation's [ownership boundary](ownership.md) is expected to
serve more than one repository, it is implemented here as a shared library from
the start, instead of growing inside one consumer and being extracted later.
The number of consumers that exist today is not an admission gate: expected
reuse as the organization grows is the reason to build it here. The same
delivery validates the contract with disposable test projects and at least one
real consumer, which proves the contract rather than incubating it. This follows
the organization's
[library-first rule](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#library-first-design-and-deliberate-evolution)
and [ADR-0061](../decisions/0061-library-first-foundation-boundary-evolution.md).

Every admission still ships shared parity fixtures and a conformance test in
every adopting consumer. The adoption sequence deletes the superseded consumer
implementations; wrapping or copying them into Foundation does not satisfy DRY,
and an old and a new implementation do not stay side by side without an owner
and a removal step.

Similar syntax or a shared dependency alone does not prove shared semantics:
the shared contract generalizes only the semantics it defines, and product
policy stays in the consumer. The Agent Architecture Standard keeps its own
accepted admission rule ([ADR-0036](../decisions/0036-incubate-agent-architecture-standard.md)).

## Ownership and flow

```mermaid
flowchart LR
    Root["foundation.config.yaml"] --> Loader["Strict config loader"]
    Facts["Consumer-owned capability facts"] --> Adapter["Capability adapter"]
    Loader --> Registry["Private closed registry"]
    Registry --> UseCase["Capability use case"]
    Adapter --> IR["Normalized immutable input"]
    Scanner["Foundation-owned scanner"] --> IR
    IR --> Policy["Pure policies and specifications"]
    UseCase --> Policy
    Policy --> Report["Canonical deterministic report"]
    Report --> Text["Human renderer"]
    Report --> JSON["JSON renderer"]
```

Foundation owns loaders, scanners, normalized technical models, generic policy
evaluation, rule metadata, diagnostics, and rendering. A consumer owns package
identities, paths, roles, allowed edges, source roots, intentional exceptions,
and project-specific fixtures. Foundation must not contain names such as `Team`,
`Run`, a consumer's bounded-context roles, or a reserved organization scope.

## Capability boundaries

Capability identifiers describe one cohesive policy surface. They are not menu
categories.

### `workspace.dependency-declarations`

The first implementation validates declared workspace dependency state:

- workspace membership and unique package names;
- local package references through the package manager's workspace protocol;
- external dependency declarations through the accepted central version source;
- exact versions in the accepted catalog when consumer policy requires them;
- legal dependency sections and development-only tooling placement.

Configuration v1 retains its pnpm-only contract. Configuration v2 explicitly
selects `pnpm` or `bun`; the evaluator requires that selected kind and checks the
root's exact matching version. Both schemas retain the existing canonical
`pnpm-workspace.yaml` inventory and catalog adapter. This admits Bun-managed
repositories with that explicit authority, without claiming native Bun-only
workspace discovery or adding a generic package-manager interface.

Feature composition creates a scoped instance of the shared configuration
schema catalog. The filesystem loader reads bounded YAML, asserts the selected
v1/v2 schema through its narrow dependency, then maps and freezes settings.
Schema validators and reads are cached within that capability instance; there
is no additional Ajv constructor or module-assembly singleton in the adapter.
Formats remain annotations under the existing configuration-catalog contract.

### `architecture.source-dependencies`

The second implementation validates observed source relationships:

- package imports agree with declared and consumer-allowed edges;
- cross-package relative imports cannot bypass package boundaries;
- imported package subpaths are exported;
- unsupported or unresolvable governed imports fail closed.
- source-dependency schemas require declared target entrypoints for
  cross-boundary local imports;
- boundary and package cycles are checked separately for runtime and type-only
  edges over one normalized immutable observed graph.

This repository activates schema version 2 with `packageRoots: [packages]`.
Version 2 treats each configured path as either a package root or a collection
whose direct children are package roots; pnpm workspace globs do not select or
exclude packages. Every selected package must have a governed root, every
discovered JavaScript or TypeScript source file below it must belong to exactly
one boundary, and every boundary's roots and entrypoints must stay within one
npm package. Package roots and all governed paths use one NFC-normalized,
case-insensitive portable identity contract and reject traversal, Windows device
names and alternate-data-stream syntax. Discovery remains bounded,
cancellable, symlink-free and snapshot-revalidated before evidence is returned.
The released version 1 schema and loader remain available to external consumers;
adopting version 2 is still an explicit consumer policy change.

The additive schema v3 contract is recorded in the
[Foundation 1.2.0 changelog](../../packages/engineering-foundation/CHANGELOG.md).
Availability in a chosen registry artifact and consumer adoption still require
their own evidence; this repository continues to select v2.
It adds optional `rootPackage: true` to select the named root `package.json` as
dependency authority only for declared governed roots that it owns. Root-only
configuration uses `packageRoots: []`; empty selectors otherwise remain invalid.
An opt-in without any root-owned governed scope fails. Literal `.` is not a
selector, governed root, boundary root, or entrypoint.

V3 permits overlapping selection containers such as `packages` and
`packages/contexts`. Each still selects only its own package or immediate child
packages. Traversal and budgets count each observed path once; selecting a
manifest twice never creates another source owner. Every source has one nearest
selected package-authority manifest and one boundary. Root selection cannot
absorb loose source from an ordinary selection container, and a relative import
into root source outside the declared scopes remains unresolved.

In v3, nested package-authority manifests fence ownership even when excluded by
pnpm or unnamed. Only an object with exactly `type: module` or `type: commonjs`
is a pure module-type marker: it affects parser interpretation but retains the
enclosing package's dependency authority. Any additional field, including an
empty dependency map, makes it an authority fence. Both roles retain exact
byte and filesystem revalidation. Pure markers do not hide nested `dist` or
`coverage` source. Existing same-package development-output admission also
requires stable marker evidence and rejects nested package authority.

V3 admits a child package's development boundary reaching repository development
source through a relative import only when all of these facts hold:

- `rootPackage: true` selects the actual repository owner; normalized resolution
  identifies the target manifest as root `package.json` and the source as a child
  package;
- both source and target boundaries declare `dependencyMode: development`;
- the source's `allow.boundaries` explicitly includes the target boundary ID;
- the resolved exact target path appears in that target's `entrypoints`.

For example, a package test boundary may allow a repository qualification boundary
whose entrypoints list `tests/qualification/prepare.mts`. That admits the exact
declared development relationship, not other files beneath `tests`, private
package development source, runtime-to-development imports, or the reverse
repository-to-package direction. Boundary IDs and package names remain opaque;
path names alone do not authorize an edge. A missing fact retains cross-package
relative-import rejection. Admitted edges continue through ordinary boundary
diagnostics and the immutable graph's cycle checks; entrypoint admission does
not return an early successful capability result.

This correction is source-implemented with rejecting fixtures. Delivery target
1.7.4 remains pending independent exact-source review, real consumer use,
artifact qualification and required CI. It changes no schema bytes or CMS
composition contract. Consumers qualify the exact new package and update their
development-only pin, lockfile and tooling profile together; existing governed
roots and production prohibitions remain in force.

V1/v2 schema bytes and behavior remain unchanged by this opt-in contract;
Foundation's own policy remains v2. Root configuration and report versions stay
independent of the capability schema. Combined producer checks and a separately
qualified immutable package must precede consumer activation. Consumer catalogs,
original source/edge preservation, runtime/development classification and
installed-CLI qualification remain consumer-owned.

Package-level generated `dist` output is excluded unless explicitly reopened by
governed roots. Nested `dist` and `coverage` beneath source or pure type markers
remain source evidence. After ordinary governed resolution fails, a version 2
or 3 development boundary may admit a structured,
same-package relative `dist` output candidate. Its literal form, package owner,
containment, and every existing ancestor are checked; symlinks and traversal
fail closed. Missing output remains lexical build-output evidence rather than a
claim that an artifact exists. Runtime boundaries and version 1 reject it.

Version 2 boundaries may declare exact `packageExports` subpaths. These
consumer-owned claims classify public package subpaths to source boundaries;
they do not describe compiler or bundler provenance. Claims must name an exact
available manifest export, have one package and boundary owner, and agree with
any directly observed source target. Wildcards, stale or duplicate claims fail
closed. Exact dotted subpaths such as `./qualification.js` and `./package.json`
remain valid under the same portable path rules. Manifest wildcard selection
uses Node's longest-prefix, then longest-key priority and rejects empty captures.
Exact export keys preserve literal `*` characters in target paths; only pattern
keys substitute captures. Original invalid package targets can fall through an
array, while a selected URL with an invalid pathname cannot. ESM checks encoded
separators in the pathname; Node's CommonJS exports bridge checks the entire
selected URL. Query/fragment annotations stay out of the filesystem target.
Structural traversal or reserved segments formed by
substitution remain rejected by the inspected-source model, before URL
normalization can erase them. Target selection does not check whether a file
exists and never falls back merely because a selected file is missing.
Runtime and type-only imports of a package containing development source
require an exact claim owned by a runtime boundary. Version 1 retains its
conservative mixed-package rejection.

Each boundary may explicitly set `dependencyMode: development` when the entire
boundary is consumer-owned tooling or test/specification source. Omitted or
`runtime` mode preserves the fail-closed default. A development boundary may
runtime-import an allowlisted package declared in the importing workspace
package's `devDependencies`; undeclared and non-allowlisted packages remain
violations, while allowlisted production dependencies remain valid.
In v2/v3, one direct manifest `devDependencies` declaration may identify an
external package with a literal `file:fixtures/tool.tgz` or
`file:./fixtures/tool.tgz`. Its raw and effective specifiers must agree and the
portable path must remain lexically inside the declaring package: parent
segments, absolute paths, encoded characters, query strings and fragments are
not admitted. The suffix is exactly lowercase `.tgz`. Catalog indirection,
aliases, mixed dependency sections, local directories, links and workspace
targets retain their existing rejection. This classifies a declared development
edge only; Foundation does not read, unpack or execute the archive, or prove its
existence, integrity, installed contents or release admission. Frozen installation
and the artifact's owning qualification retain those responsibilities.
Runtime boundaries may never import a development boundary, even through an
otherwise allowed edge. This prevents a runtime boundary from reaching
development dependencies through a wrapper or a longer boundary chain.
Package-name imports are fenced conservatively: when any observed source in a
target workspace package belongs to a development boundary, runtime boundaries
cannot import that package, including through type-only imports. The v1 graph
does not claim exact export-to-boundary ownership, so mixed runtime/development
packages must split development source into a separate package or keep imports
inside development boundaries.

The source scanner, resolver, source-tree reader, and workspace inventory sit
behind separate internal ports. Exact Oxc 0.142.0 is the accepted outbound parser
adapter after the retained historical comparison with a TypeScript 6 oracle.
The current independent oracle uses TypeScript 7 and retains the same corpus and
explicit source-phase import divergence. Parser-native types never cross into
application policy or public contracts.

Documentation ownership, LikeC4, security classification, reliability catalogs,
and scaffolding are separate capabilities or remain local consumer checks. DDD
feature layout belongs to an opt-in architecture package or a local consumer
check (see [Architecture neutrality](#architecture-neutrality)). None of them
can be added to either dependency capability.

### Governance capabilities

- `quality.suppression-governance` owns exact temporary inline waivers;
- `package.public-api-compatibility` owns released TypeScript API evidence,
  Changeset classification, and breaking-change approval;
- `repository.security-baseline` owns workflow least privilege, immutable action
  references, dependency/SBOM gates, and static publishable-package metadata for
  repositories that publish packages. Real tarball artifact qualification is a
  separate
  consumer publication gate.

Each remains an independent feature slice with its own model, ports, policies,
adapters, schema, rules, and fixtures.

The repository also has one generic public-package authority gate. It discovers
public workspace manifests and compares that set with the existing public API,
publishable-package and registry artifact-qualification authorities. It derives all
three projections from their owners, so it neither duplicates a package list
nor creates another release graph.

### Deterministic quality gate runner

`quality.gate-runner` validates and explicitly executes consumer-owned profiles
made only from existing root package script IDs. Static capability execution
never starts scripts. The separate `gate run` command owns deterministic DAG
scheduling, `needs` pass dependencies, `after` settlement dependencies, bounded
concurrency, task deadlines, cancellation, concise failure tails, and versioned
result evidence. It accepts no command strings, arbitrary arguments, plugins, or
shell configuration. It is not an agent orchestrator or CI replacement. See the
[quality gate runner reference](../reference/quality-gate-runner.md).

### Executable specifications

`quality.executable-specifications` validates a consumer-owned JSON catalog that
connects domain schemas and documents, optional generated types, owner
documents, ADRs, and distinct property and mutation gate bindings. A
type-generation gate is required exactly when generated types are declared. The
optional v1 state-model evidence profile is deliberately XState-shaped: it
requires an explicit, possibly empty list of unique consumer-declared axis
identifiers plus model, adapter, trace, diagram, and a distinct spec-model gate.
Axis identifiers are opaque connectivity data; Foundation does not infer
independence, meaning, or model parity from them. It reuses the contract JSON
Schema capability's strict Draft 2020-12 local-only Ajv inspection.

All catalog and selected workspace-manifest paths use the capability's
conservative portable ASCII segment contract and one cross-role identity map.
Aliases and platform-invalid paths fail before consumer artifact reads.

Foundation performs no process execution, imports no consumer model, has no
XState dependency, and owns no XState runtime or domain semantics. It makes no
claim that a bound gate passed. Domain facts, evaluators, properties, mutation
setup, state models, and execution evidence remain consumer-owned. Supporting a
different state-model formalism requires a versioned contract extension with
its own capability-qualification evidence profile; v1 does not pretend that its
XState-shaped
profile is generic. See the
[reference contract](../reference/executable-specifications.md).

### Documentation governance

- `documentation.local-references` validates CommonMark/GFM links, images,
  definitions, directory indexes, GitHub anchors, containment, and symlink
  safety;
- `governance.architecture-decisions` validates ADR identity, lifecycle,
  supersession, index membership, and immutable accepted-decision baselines.

The Markdown AST and slugger live only in an outbound adapter. Product-specific
headings, terminology, code anchors, catalogs, and diagrams remain in the
consumer repository. A documentation website or visual search surface is not a
foundation concern and requires explicit product-owner approval.

### Documentation.local-references

The additive [v2 historical-artifact contract](../reference/documentation-local-references.md)
binds an explicit source path, raw SHA-256 and complete absolute-reference
occurrence set. Full roots and all ordinary reference checks remain active.
Only fully matched historical occurrences become visible information; stale
declarations and changed bytes reject. The v1 schema remains unchanged.

### Contract evolution

- `contract.protobuf-evolution` validates deterministic Buf release evidence;
- `contract.json-schema-releases` validates strict draft 2020-12 schemas,
  local-only references, positive and negative fixtures, immutable release
  digests, and supported-consumer evidence.

Normal checks never start Buf, a shell, or a network request.
Capability-qualification tools
run in explicit pinned CI boundaries and produce evidence consumed by the pure
capability. The capability proves evidence consistency, while the consumer's
protected capability-qualification workflow owns evidence provenance. Breaking Protobuf
evidence must bind its exact fingerprint to an ADR in the immutable accepted
decision baseline.

The single Foundation-owned Protobuf configuration schema `v1` declares the
module, exact Buf configuration,
released descriptor and evidence locations. The explicit
`protobuf-qualify-breaking` command verifies the pinned Buf version, enforces the
exact `FILE` policy, builds the candidate descriptor and runs compatibility
against the released descriptor. Its versioned envelope binds all input digests,
canonical invocation semantics and normalized findings. Check mode reruns the
producer and rejects any byte-level evidence drift; normal capability execution
only validates the committed envelope and never starts a process.

## Internal package shape

Capabilities remain feature-owned inside the existing public package:

```text
src/
  composition/
    capability-modules.ts
    capability-registry.ts
    rule-registry.ts
  capabilities/
    workspace-dependency-declarations/
      contract/
      application/
        model/
        policies/
        ports/
      adapters/
        inbound/cli/
        outbound/config/
        outbound/pnpm-workspace/
      testing/
      module.ts
    source-dependencies/
      contract/
      application/
        model/
        policies/
        ports/
        use-cases/
      adapters/outbound/
      module.ts
  workspace-inventory/
    application/
    adapters/outbound/
```

Do not create a large shared `capability-runtime` hierarchy before a second
capability proves what is genuinely common. Minimal report and invocation types
may live in a small internal module. A capability becomes a separate workspace
package only when independent dependencies, consumers, or release cadence prove
the need.

## Configuration contract

The target root is `foundation.config.yaml`:

```yaml
schemaVersion: 1
project:
  id: consumer-repository
capabilities:
  workspace.dependency-declarations:
    configPath: architecture/foundation/dependency-declarations.yaml
```

Configuration rules:

- capability presence means enabled; disabled placeholders are prohibited;
- root and capability schemas are versioned independently;
- JSON Schema Draft 2020-12 is canonical and every object closes unknown
  properties;
- duplicate YAML keys, aliases, merge keys, custom tags, and environment
  interpolation are prohibited;
- config paths use repository-relative POSIX syntax and cannot be absolute,
  contain `..` or backslashes, or escape through a symlink;
- capability configuration is data, never executable consumer code;
- configuration loaders resolve paths from an explicit consumer root, never an
  ambient or hosting-wide working directory.

The exact dependency-declaration schema is an implementation deliverable. It
must separate package-manager input from consumer policy rather than expose pnpm
objects as domain models.

Schemas are the single source for public data shape. Loaders validate unknown
input against the schema before explicitly mapping it into a capability-owned
normalized internal model. Internal models are not hand-maintained mirrors of the
wire shape. The package ships immutable versioned files, conceptually:

```text
schemas/
  foundation-config/v1.schema.json
  foundation-check-report/v1.schema.json
  workspace-dependency-declarations/v1.schema.json
  workspace-dependency-declarations/v2.schema.json
```

Explicit package exports and `agent-teams-foundation schema <schema-id>` expose
the same files. Any future public TypeScript contract types must be generated or
mechanically proven against those schemas; independently maintained duplicate
wire types are not allowed. A convenient unversioned alias may exist for humans,
but committed consumer configuration references a versioned schema.

## Public report contract

JSON is the canonical result. Text output renders the same report and cannot
invent separate state. The command always returns one aggregate report, even
when the caller selects only one capability. This avoids a future output-shape
change when repositories enable multiple capabilities.

```text
FoundationCheckReport
  reportSchemaVersion
  foundationVersion
  coverage: full | selected
  outcome: passed | violations | invalid-input | failed | cancelled
  summary
  capabilities[]
  problem?

CapabilityReport
  capabilityId
  capabilityConfigSchemaVersion
  outcome: passed | violations | invalid-input | failed | cancelled
  summary
  diagnostics[]
  problem?
```

Summary objects contain explicit counts by outcome and severity. An execution
problem contains a stable code, bounded safe message, phase, and retryable flag;
it never substitutes for a policy diagnostic.

Each diagnostic contains:

```text
ruleId
severity
subject
message
location: repository-relative POSIX path and optional 1-based range
relatedLocations[]
evidence
remediation
requiresArchitectureReview
```

`ruleId` is stable and semantic, for example
`workspace.dependency-declarations.external-version-not-cataloged`. An ID is
retired rather than reused with different meaning. `subject` identifies the
violated semantic object without depending on an absolute line number, enabling
stable parity comparison and future versioned fingerprints. Human wording may
improve without changing rule identity.

Capability reports sort by capability ID and diagnostics sort by rule ID,
semantic subject, path, and range. Configuration declaration order and I/O
scheduling cannot change output. Reports contain no timestamps, absolute paths,
stack traces, credentials, raw environment values, or unbounded source excerpts.
JSON mode writes one aggregate report to stdout; incidental logging cannot
corrupt the stream.

`coverage: full` means every capability declared by the consumer was selected.
An explicit capability argument reports `coverage: selected`, including when
selection fails before capability execution. Consumers must never treat a
`selected` report as complete repository evidence.

Every CLI invocation that requests JSON writes exactly one JSON value to stdout,
including argument parsing and command-launch failures. Non-document commands
use the versioned `foundation-command-error/v1` envelope; document commands keep
their command-specific versioned envelopes.

Process failure messages may include private producer observations: launch, child
exit, timeout, cancellation, output limit, invalid UTF-8, stream or cleanup failure.
These immutable identity-associated facts carry only integer exit codes from 0
through 4,294,967,295, timeouts from 1 through 2,147,483,647 milliseconds, and an
owned finite signal vocabulary. A signal exit's synthetic runner exit code is
not reported as an observed child exit code. Unknown or invalid facts retain the
fixed generic message. Reporting never parses process messages, output or causes.
Windows launch observations also distinguish invalid input, native acquisition,
command rejection, invalid or unreadable launch markers, an unconfirmed wrapper
exit, and an expired confirmation deadline. The existing launch owner records
each finite status at its failing branch; marker read failures retain their
original error identity. These observations do not change launch deadlines,
interruption precedence, cleanup, or the requirement for semantic completion.
The facts remain internal to Foundation; consumers own fixture orchestration and
artifact retention. The existing v1 problem shape, codes, outcomes and diagnostic
counts stay unchanged. Human message wording is not a parseable API contract.
This diagnostic repair does not establish the cause of Get Modular's Windows
failure or prove that failure resolved.

Awaited Windows managed-process cleanup also includes retirement of its owned control
directory after native containment and wrapper exit. Removal retains the existing
four-attempt bound and three 50 ms intervals for transient filesystem errors;
permanent or exhausted failures reject cleanup with the native cause retained.
The native custody qualification preserves an initiating failure together with a
separate retirement failure and observes only fixed owned control paths.

Each rule's ID and metadata are declared once in its owning capability. The same
registry powers diagnostics, generated reference material, and:

```text
agent-teams-foundation explain <rule-id> --format text|json
```

Rule metadata includes rationale, default severity, remediation guidance, and
the authoritative documentation location. Consumer configuration cannot silently
downgrade a blocking rule.

The private composition root binds each capability definition to its owned rule
metadata in one typed immutable module descriptor. Capability execution and
`explain` registries are projections of that ordered descriptor list, so adding
a capability does not require a second synchronized rule-registration list.
Command-only modules, such as the [findings baseline](findings-baseline.md), are
not capabilities of the `check` registry: their rules are added to the
`explain` registry through one separate command-module list, and the
capability registry stays equal to the keys of the root configuration schema.
Composition rejects metadata/key drift and rule IDs outside the owning
capability's `<capability-id>.` namespace before either registry can be used.
The public root configuration schema remains the immutable wire contract and a
closed-world test proves exact schema, runtime, and explanation coverage. These
descriptors are static internal composition data, not runtime discovery, an
extension API, or executable consumer configuration.

## Invocation and failure semantics

```text
agent-teams-foundation check
agent-teams-foundation check workspace.dependency-declarations
```

Exit codes are stable:

- `0`: all selected capabilities passed;
- `1`: policy violations were found;
- `2`: invocation, configuration, or governed input is invalid;
- `3`: environment or internal execution failed;
- `130`: execution was cancelled.

Aggregate precedence is cancellation, internal failure, invalid input, policy
violation, then success. Cancellation returns `130`; otherwise any internal
failure returns `3`, any invalid input returns `2`, and any violation returns `1`.
The aggregate outcome follows the same precedence.

Invalid or unreadable governed input never becomes a partial success. The root
configuration is validated before capability execution. Policy evaluation
collects all bounded diagnostics instead of failing on the first violation.
After valid root configuration, independent declared capabilities continue when
one capability reports violations or capability-local invalid input. Capabilities
cannot consume another capability's report or rely on incidental execution order.
A shared read-only snapshot may be extracted internally only after repeated
parsing cost or drift is measured.

Normal capability checks are read-only and use no network or shell. The public
API adapter uses the pinned native TypeScript 7 compiler subprocess through its
SDK, with a closed, bounded declaration/configuration filesystem and session
cleanup. This compiler exception does not authorize subprocesses in the source,
security, envelope, specification, or normal Buf scanners.
Explicit baseline-promotion commands are separate write paths; they perform
atomic adapter-local replacement only after complete evidence passes.
Their Git ownership differs by semantic owner: accepted-decision baselines are
promoted in the reviewed architecture change that accepts the ADR, while
released contract and public-API baselines remain writable only by the trusted
release workflow. Historical ADR digests still prohibit mutation or deletion.
Checks accept `AbortSignal`, bound input, reject path ambiguity, and sort results
independently of scheduling. Linux and Windows behavior must match.

## Exceptions and suppressions

Inline suppression governance is active. Its exact waiver contract and
non-waivable rule classes are defined in
[Suppression governance](suppression-governance.md). Capability diagnostics have
no inline suppression mechanism.

## Compatibility and release policy

These versions are independent:

- npm package version;
- root configuration schema version;
- capability configuration schema version;
- report schema version;
- versioned diagnostic fingerprint algorithm, when introduced.

Exact consumer dependency pins make upgrades explicit. Patches preserve schema
and rule meaning. New capabilities or rules require an upgrade note and
conformance evidence. A breaking schema publishes a new schema version and a
migration guide; existing immutable schemas remain available for the supported
migration window. Claimed JSON Schema families retain this invariant.

[ADR-0063](../decisions/0063-explicit-changed-check-coverage-policy-schema.md)
records one narrow exception for the artifact-protected, unclaimed
`repository-agent-workflow/v2` family: its exact approved artifact fingerprint
adds coverage while retaining the legacy v2 policy shape, with a major package
release. It grants no general permission to mutate versioned schemas, other
artifacts or claimed families. A different artifact change requires its own
approval; release-owned baselines and historical ADR bytes stay protected.

Before version 1.0, an intentional public breaking change increments the minor
version. After version 1.0 it increments the major version. Stable rule IDs are
not changed merely to fit package SemVer.

## Extraction and conformance

The first capability follows this sequence:

1. define strict schemas, report fixtures, rule metadata, and adversarial
   positive and negative repositories;
2. implement pure policies and capability-specific adapters;
3. run the foundation validator and donor validator in advisory dual-run mode;
4. compare normalized `ruleId + subject + location`, never rendered strings;
5. prove parity on materialized fixtures and a real consumer;
6. make the foundation capability blocking while retaining the donor oracle for
   a short observation window;
7. delete only the superseded donor rules, leaving consumer-specific topology
   validation local;
8. pass package tarball, public registry, local attach/detach, Windows, Linux, and
   consumer conformance checks;
9. publish version 0.2 only after registry installation reproduces the same
   result.

A green run against the current orchestrator alone is insufficient because its
package catalog is largely reserved and does not yet materialize the future
product graph.

## Deferred work

- affected execution, persistent cache, and watch mode;
- SARIF conversion and versioned partial fingerprints;
- autofix;
- product scaffolding recipes, structured-update operations, and the optional Nx
  adapter. The closed kernel, schemas, commands, memory/filesystem adapters, and
  testing-only conformance vertical accepted in
  [ADR-0006](../decisions/0006-closed-deterministic-scaffolding-compiler.md) are
  implemented;
- public programmatic evaluation API;
- dynamic or third-party capabilities;
- generated production registries.

The JSON report keeps future SARIF conversion possible: SARIF requires stable
rule identifiers and recommends versioned partial fingerprints that avoid
absolute line numbers. The native foundation report remains smaller and
agent-oriented until a real SARIF consumer exists.

### Proposed lifecycle and recovery conformance

The [owner-routed research](https://github.com/agent-teams-ai/engineering-research/blob/e2a5f6c47e008f93094dc88ed39ea9618722f28d/docs/lessons/preimplementation-decisions.md#priorities-before-the-affected-implementation)
identifies reusable development-time test laws for future plugin and fleet
profiles. This is an extraction candidate, not an implemented capability,
consumer activation, production dependency or additional release gate.

Use the existing extraction invariant and executable-specification mechanism
when named consumers demonstrate the same semantics. Keep deterministic
fixtures and report adapters shared from the start; owners supply their real
ports, policy, durable stores and expected observations. Do not extract similar
syntax with different authority, custody or recovery guarantees.

Candidate cases include stale receiver authority, a committed effect with lost
acknowledgement, expiry while work remains physically alive, duplicate delivery,
late old-generation cleanup, incompatible state and rollback with fresh
authority. A shared last-allowance race applies only when the selected quota
scope spans independently admitted partitions. Observe physical release and
useful successor work separately from logical completion or readiness.

Reuse existing consumer cases before adding uncovered traces. Each adopted
fixture records the selected profile, original identity, fault point, actual
receiver observation and retained obligation; a fake store alone cannot qualify
a production-store or provider guarantee. Architecture-specific laws remain
opt-in. Product lifecycle, placement, policy and custody decisions stay with
their existing owners; Foundation does not implement a runtime scheduler,
update engine or recovery coordinator.

## External standards

- [JSON Schema Draft 2020-12](https://json-schema.org/draft/2020-12)
- [SARIF 2.1.0](https://docs.oasis-open.org/sarif/sarif/v2.1.0/sarif-v2.1.0.html)
- [pnpm catalogs](https://pnpm.io/catalogs)
- [pnpm workspace protocol](https://pnpm.io/workspaces#workspace-protocol-workspace)

### ADR baseline replacement boundary

Accepted-decision baseline promotion uses Repository Mutation's existing
cooperative repository-root lease around its final preimage check and same-directory
atomic replacement. A held lease can reject another writer immediately; callers
re-read repository state before retrying. Common mutation evidence blocks
promotion and retains its recovery barrier. Root, parent and temporary identities
are checked before replacement; the adapter does not claim conditional filesystem
compare-and-swap against nonparticipating writers or power-loss durability.

Temporary bytes are exclusively created as a sibling of the baseline. A normal
failure retires only identity-matching owned temporary evidence through the
existing cleanup mechanism. Its `.foundation-retired-evidence-` directory and
the root lease's terminal retirement records are intentional retained evidence.
Foreign substituted temporaries are preserved and reported. An abruptly killed
process can leave a sibling temporary whose ownership a later invocation cannot
prove; a fresh promotion recovers the existing root lease but does not delete
that unproven evidence.

A thrown error after rename, parent-directory synchronization or lease release
can accompany committed replacement bytes. Inspect the actual baseline and obtain
a fresh expected revision before deciding whether another promotion is needed.
Write, sync, close, cleanup and lease-release failures are retained together;
cleanup or release does not replace an earlier failure.
