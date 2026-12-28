# Feature Module Standard

Opt-in checks for the organization
[Feature Module Standard](https://github.com/agent-teams-ai/.github/blob/main/docs/architecture/feature-module-standard/v1.1.md)
(`agent-teams.feature-module-standard`). The package is named after the standard
on purpose: the standard defines one architecture's layout and vocabulary, so
its checks never enter the architecture-neutral Foundation core. A repository
that does not adopt the standard never loads this package, and no core package
depends on it; the only dependency direction is from this package to the neutral
core (see [Architecture neutrality](../../docs/architecture/executable-capabilities.md#architecture-neutrality)).

Development and CI use only. Do not import it from product runtime code.

## What it checks

The kernel validates the declared structure of one production module. It has no
runtime dependencies, reads no files, runs no parser and widens no policy: every
fact (feature roots, role directories, curated surfaces, republications, declared
use edges) is input, and the consumer repository keeps its profile and decisions.

```ts
import { checkFeatureModule } from '@agent-teams/feature-module-standard';

const report = checkFeatureModule({
  // The profile's declared structure: every feature root and the directories or files mapped to roles.
  featureRoots: ['src/features/orders', 'src/features/billing'],
  roleRoots: [{ root: 'src/features/orders/domain', role: 'domain' }, { root: 'src/features/orders/api.ts', role: 'application' }],
  files, // production files, repository-relative, `/` separators
  surfaces: { public: [...], compositionContract: [...], compositionSurface: [...] },
  imports, // resolved edges: { from, to, mode: 'runtime' | 'type-only', line, reexport? }
});
// report.ok, report.diagnostics, report.features, report.metrics
```

The rules implement Feature Module Standard v1 and the v1.1 additions for
sub-features and composition contracts. `STANDARD` exports `{ id, version: 'v1.1', digest }` of the
implemented text (blob `bd949a9a670862fea851a7791fce772fdef3b4fc`,
[pinned organization blob](https://api.github.com/repos/agent-teams-ai/.github/git/blobs/bd949a9a670862fea851a7791fce772fdef3b4fc)),
so a profile can compare it with the digest it pins. Applicability follows declaration: a
sub-feature exists only where `featureRoots` declares it, so in any other module
a `features` directory inside a feature keeps its v1 meaning.

| Rules                                                                                                                                                                                                   | Diagnostic codes                                                                                                                            |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| Tree: feature roots at `<features root>/<name>` and `<parent>/features/<name>`, one container name, only role directories, the container and mapped files below a feature root                          | `feature-root-placement`, `feature-duplicate`, `feature-undeclared`, `container-file`, `container-empty`, `entry-unmapped`                  |
| Test ownership: a test belongs to the deepest feature, sub-feature tests live in the mirrored test root, and a test uses another visible feature only through public, internal API and testing surfaces | `test-unowned`, `test-misplaced` (warnings: the standard says SHOULD), `not-visible`, `deep-import`                                         |
| Visibility and curated surfaces: a sub-feature is visible to its parent and the parent's descendants; no deep imports                                                                                   | `not-visible`, `deep-import`, `surface-unowned`                                                                                             |
| Layer direction (v1): domain and application never import contracts; adapters reach siblings through the application core                                                                               | `layer-direction`                                                                                                                           |
| Composition contracts (module-level composition is named by `moduleComposition`): they are composition code, only composition code depends on them, visible features only                               | `composition-contract-misplaced`, `composition-contract-layer`, `not-visible`                                                               |
| Assembly: only a parent's composition wires its direct sub-feature, and it wires every one that exposes a composition surface                                                                           | `assembly-misplaced`, `assembly-missing`                                                                                                    |
| Republication: declared, from a direct sub-feature, one level at a time                                                                                                                                 | `republication-undeclared`, `republication-skips-level`, `republication-invalid`, `republication-mismatch`, `republication-not-sub-feature` |
| Declared use edges, when the consumer has a profile                                                                                                                                                     | `use-undeclared`, `use-edge-invalid`                                                                                                        |
| Cycles: downward and lateral use edges, runtime and type-only alike; load-time cycles between files of different features                                                                               | `feature-cycle`, `load-cycle`                                                                                                               |
| Growth: depth warning and per-feature metrics (files, tests, sub-features, consumer file groups)                                                                                                        | `depth-warning`                                                                                                                             |

Every code is in `ERROR_CODES` or `WARNING_CODES`; a MUST of the standard is an error and a SHOULD a warning
that does not fail the module. Diagnostics are sorted and stable. `invalid-path` reports any input path that is
not a repository-relative path with `/` separators.

For a tree that follows the default layout (`<features root>/<feature>/<role directory>`), `inferDirectoryLayout`
builds `featureRoots`, `featuresRoots` and `roleRoots` from the file list and a role-directory map.

Smaller pieces for repository-owned checkers: `layerDirectionAllowed`,
`findCycles`, `findOverlappingRoots`, `analyzeFeatureTree`.

## Fixtures

`@agent-teams/feature-module-standard/fixtures` exports `exampleSources`, the example tree as real source
files (`import`, `export * from`, `import type {}` statements) that a runner materializes and reads back, and
`conformanceCases`: the
informative examples of the standard, the nested-feature cycle cases and the
composition-contract cases as complete module descriptions with their expected
diagnostic codes. The kernel tests, and every adopting checker as its
conformance test, run the same data.

## Consumer profile and command

A repository keeps its mapping in `architecture/feature-module-standard.json`
and runs the installed command from its root:

```sh
agent-teams-feature-modules check
agent-teams-feature-modules topology --check
agent-teams-feature-modules topology --write
```

`check` needs the optional Engineering Foundation peer. It reads the profile,
runs the on-disk check for every module with available roots and prints its report.
`topology` projects the profile into
`architecture/foundation/quality-source-topology.json` and records the hashes of
the profile and of `architecture/foundation/quality-source-coverage.yaml`. The
paths are fixed. Exit 1 reports a finding or a stale topology; exit 2 reports
incomplete coverage, invalid input or tooling failure.

The profile's `standard` must name the installed `STANDARD` id, version and
digest. Each entry of `modules` accepts only:

- `id`, `role`, `root`, `sourceRoot`, `generatedRoots`
- `features` (`id`, `root`, `layers` of `root` and `role`) and `featuresRoots`
- `surfaces`: `public`, `compositionSurface` and optionally `internalApi`,
  `compositionContract`, `testing`
- `moduleComposition`, `useEdges` (required, may be empty) and optionally
  `mappedFiles`, `republications`
- `testRoots` and optionally `testFeaturesRoot`. Test roots join the check only
  when `testFeaturesRoot`, which must lie inside one of them, is set.

`readFeatureProfile(root)` from the `./node` entry point returns the same
decoding as `{ modules: { id, root, sourceRoot, testRoots, config }[] }`, where
`config` is the `NodeCheckConfig` of the runner, for repository-owned checks.

When a module uses `sourceSelection`, its `sourceRoot` is the inventory anchor.
Set `checkedRoots` to each direct child that FMS checks. To select feature
tests individually, set `testSelection` and list the checked children of
`testFeaturesRoot` in `testRoots`. Each selection declares `delegatedRoots`
as an array of `{ path, owner }` records. Every remaining entry at the anchor
requires classification. Paths are consumer-relative.

A module whose dependency rules are owned by a Foundation policy can declare
`useEdges: { delegated: { policyPath, capability: "architecture.source-dependencies" } }`.
The FMS structural check still runs on safe declared roots and reports its
findings. Delegation remains incomplete in the FMS check.
`checkConsumerFeatureProfile(root)` reports that state alongside the scoped
structural findings. `readFeatureProfile(root)` accepts the legacy profile
shape and rejects the coverage-aware shape. The FMS command exits 2 for incomplete
coverage. Qualification of the owning policy uses its existing gate.
Quality topology v1 refuses profiles with selected roots or delegated policies.

### Migrate from 0.5

Keep `architecture/feature-module-standard.json` and the current standard
pin. Existing profiles with an explicit `useEdges` array need no edits.
Consumers that opt into selections or delegation should upgrade their checker
before updating the profile. A 0.5 checker cannot read the new profile shape;
the current `readFeatureProfile` also rejects it before returning a config.

For a coverage-aware profile, replace the composition of
`readFeatureProfile` and `checkFeatureModuleOnDisk` with
`checkConsumerFeatureProfile(root)`. Report each module's structural findings
and each coverage issue. A structural report can be clean while overall
coverage is incomplete. When any module reports `coverage.status ===
"incomplete"`, the built-in command exits 2. Callers using the API should
preserve the same blocking result.

Before classifying a root or dependency policy as delegated, identify its
existing owner and keep that owner's check in the repository's gate. Record
which exact source revision and policy the owner checked. The FMS status stays
incomplete in its own report. Repository workflows that use quality topology
v1 should keep their supported topology profile while qualifying any
coverage-aware authoring path.

## Quality topology projection

The pure `@agent-teams/feature-module-standard/quality-topology` entrypoint exports
`projectQualitySourceTopology(profile, sourcePolicyPath)` and the
`QualitySourceTopology` type. It projects supported flat or nested FMS v1/v1.1
profile facts into Foundation's neutral `quality-source-topology/v1` wire format:
explicit census, package, production source, test and excluded roots, plus exact
generator paths. It performs no filesystem access and requires no Foundation
installation.

```ts
import { projectQualitySourceTopology } from "@agent-teams/feature-module-standard/quality-topology";

const topology = projectQualitySourceTopology(fmsProfile, "architecture/source.yaml");
// Write this value as the topologyPath input of a quality-source-coverage/v5 profile.
```

Pending FMS adoption still contributes its declared production sources. Flat profile
application roots are also package roots. Nested
application roots contribute their mapped production sources; their surrounding
tests and scripts are not automatically promoted to production. Flat profile
source-policy linkage and nested module/layout linkage are validated before
projection. Generator provenance contributes exact tooling files and does not
remove production protection from a generator inside a source root.

The returned object and arrays are frozen, sorted and deduplicated. Consumers
that do not adopt FMS can write the neutral topology directly. A repository-owned
generator can add the neutral format's optional `derivedFrom` hashes; this pure
mapper does not read or hash consumer files. The new projection entrypoint and
v5 integration are prepared for the companion release.

## Runner

`@agent-teams/feature-module-standard/node` checks a module on disk. It reads the declared roots through
`@agent-teams/engineering-foundation/source-graph`, runs the kernel and compares the per-feature metrics with
growth budgets from `@agent-teams/engineering-foundation/ratchet` (warnings only). Engineering Foundation `^1.8.0 || ^2.0.0 || ^3.0.0 || ^4.0.0` is an
optional peer dependency: users of `.`, `./fixtures` and `./quality-topology` do not need it.
The Foundation 4 window is prepared for the quality v5 companion release and requires final installed candidate qualification. The Foundation 3 runner migration remains documented in the
[migration and qualification record](../../docs/development/feature-module-standard-foundation-3-migration.md)
for the unchanged runner contracts and the required final installed-artifact gate.

```ts
import {
  checkFeatureModuleOnDisk,
  formatNodeReport,
} from "@agent-teams/feature-module-standard/node";

const report = await checkFeatureModuleOnDisk({
  consumerRoot: process.cwd(),
  sourceRoots: ["src"],
  testRoots: ["tests/features"],
  testFeaturesRoot: "tests/features",
  structure: {
    featuresRoot: "src/features",
    roleDirectories: { domain: "domain", application: "application" },
  },
  surfaces: { public: ["src/features/orders/contracts/public.ts"] },
  budgets: [{ metric: "sourceFiles", max: 40 }],
});
process.stdout.write(formatNodeReport(report));
```

The configuration is data. `structure` is either the default layout (`featuresRoot`, `roleDirectories`, declared
`subFeatureRoots`) or the profile's own mapping (`featureRoots`, `roleRoots`). Metrics available to budgets are `depth`,
`subFeatures`, `sourceFiles`, `testFiles` and every name of `fileGroups` (regular expression sources). A file the parser
cannot read fails the run, because its imports would be missing from the check. A bare specifier is not an edge: the
file graph reports packages and aliases as external, so a tsconfig alias that points into a feature is not seen.
`moduleComposition` names the module-level files permitted to use composition contracts or wire feature surfaces;
omitting it or supplying an empty list declares no module-level composition. Runtime and type-only export-from
references retain their republication provenance when passed to the kernel.
Unresolved literal targets and computed runtime references remain in `unresolved` and
`unresolvedRuntimeReferences`; either makes `ok` false. `formatNodeReport` prints these source-coverage errors
separately from the kernel's architecture diagnostics. Bare external package imports remain outside the internal
feature graph and need the consumer's dependency policy.

`testRoots` selects entire directories whose files are treated as tests, not production. A selected test file must
be inside a declared or inferred feature root (a colocated test directory), or below the explicit `testFeaturesRoot`
that mirrors feature ownership. The runner rejects files outside both mappings instead of silently skipping their
ownership, metrics and import checks. `mappedFiles` names files directly below a feature root; it does not map an
external test tree to feature owners. Use dedicated colocated test directories rather than mixed production
directories. Module-level packaged-artifact and black-box tests outside feature ownership need their own consumer
checks and are not selected by this example.

The runner observes files, not empty directories, so it cannot by itself qualify empty-role or empty-container
rules. It supplies resolved references marked `runtime` as the kernel's load graph; that conservative graph is
not proof of when a dynamic import or CommonJS load executes. Consumers retain their selected syntax profile
and complementary source checks instead of treating `ok` as complete language or standard conformance.

## Stability

Version 0.x. A break of the API or of a diagnostic code ships as a minor release
with a changelog entry and a migration note.
