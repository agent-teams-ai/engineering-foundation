# Modularity checks: Engineering Foundation integration

Status: planned; the proposed Get Modular CLI mode is not yet an available
command. This is the Engineering Foundation workstream. The
[Get Modular plan](https://github.com/agent-teams-ai/get-modular/blob/main/docs/plans/modular-adoption.md)
owns its CLI and conformance work; the
[architecture map](https://github.com/agent-teams-ai/.github/blob/main/docs/plans/modular-architecture.md)
links the owners. Extension Foundation is a separate product Host, not this
repository or an interchangeable meaning of “Foundation”.

## Current execution

**Outcome.** A Get Modular tool can consume Engineering Foundation's public
source facts and existing Feature Module Standard (FMS) checks without losing
coverage limitations, and synthetic consumers can demonstrate the claimed
checks and their rejection cases.

**Scope.** Engineering Foundation owns source parsing, source reference
resolution and FMS; Get Modular owns the optional adapter, CLI result and CMS
conformance; each consumer owns its roots, mappings, policy and enforcement.
Only purpose-built synthetic TEST projects, fixtures and independent authors
are in scope. Real consumer migration and production adoption are deferred;
TEST success is not product qualification. The ordinary adapter uses Promise;
consider the native Effect adapter for a Host requiring scoped acquisition,
interruption or structured concurrency, and test its actual execution model
under its existing lifetime owner. No second owner is introduced.

**Baseline.** The starting Engineering Foundation source is
[`0ff2e136560dedde2a86ec8da240be07bbf8fa86`](https://github.com/agent-teams-ai/engineering-foundation/tree/0ff2e136560dedde2a86ec8da240be07bbf8fa86).
The [source graph](https://github.com/agent-teams-ai/engineering-foundation/blob/0ff2e136560dedde2a86ec8da240be07bbf8fa86/packages/engineering-foundation/src/capabilities/source-dependencies/application/use-cases/observe-source-graph.ts)
and [FMS package](https://github.com/agent-teams-ai/engineering-foundation/blob/0ff2e136560dedde2a86ec8da240be07bbf8fa86/packages/feature-module-standard/README.md)
are existing inputs, not proof that a later installed archive exposes the same
API. Revalidate current source, package exports, exact installed artifacts and
lockfile before implementation. The
[Consumer Module Standard (CMS)](https://github.com/agent-teams-ai/get-modular/blob/main/docs/architecture/common-assembly.md#consumer-module-standard)
is the normative owner of its rules; this plan does not reproduce them.

**Sequence and priority.** F1 establishes evidence and ownership after the
CLI profile and the pinned cohort are defined. F2 connects existing mechanisms
and resolves or reports coverage gaps. F3 qualifies rejection, portability and
rollback. Complete the prerequisite for each numbered step before dependent
work; no priority permits a false success or a missing required gate.

**Dependencies.** Get Modular supplies the CLI, `checkModuleLayout`,
`checkWiring`, profile checking and result contract. Engineering Foundation
supplies source graph and FMS. If its public graph cannot resolve a required
internal reference, Engineering Foundation owns the narrow resolver change;
Get Modular must report incomplete coverage until a verified artifact is
available. Consumers own dependency policy, actual gate execution and any
product Host policy. Extension Foundation separately owns its Host admission,
Effect scopes, physical cleanup and recovery; a synthetic profile of the same
shape does not qualify that Host.

**Acceptance and stop.** On installed artifacts, the positive synthetic cases
and each applicable rejecting control below must produce the specified result,
including text/JSON agreement. Evidence records exact source and artifact
identities, lockfile, runtime, selected roots, commands and results. Integrate
new tests into the owners' existing fast and full gates and apply their review,
CI and release gates. Stop this increment when the supported scope has those
guarantees, or record each unsupported required claim as pending with its owner
and condition for closure. Real adoption remains separately pending.

## F1. Establish ownership and the baseline

### F1.1. Map rules to existing checks

After cohort selection, inspect the exact public source and installed artifacts.
Record existing commands, limitations and two synthetic inputs with independent
expected outcomes. Stop duplicating a rule already covered by its owner.

| Concern | Mechanism owner | Integration responsibility |
| --- | --- | --- |
| Source references, kinds, lines, parsing and direct runtime exports | Engineering Foundation source graph | Read public facts and retain incompleteness |
| FMS layers, visibility, public surfaces, subfeatures, declared use edges and cycles | `@agent-teams/feature-module-standard` | Run its existing runner with the consumer's profile |
| CMS declarations, groups, layout and use-case exports | `@get-modular/conformance` | Supply normalized, complete facts to `checkModuleLayout` |
| Providers, roots and ordered bindings | Get Modular `checkWiring` and the consumer's independent oracle | Run each root check; preserve independent expectations |
| CMS pin, classifications, exceptions and command chain | Get Modular profile check and consumer | Use the common mechanism and retain local decisions |
| Plugin admission, authorization, update and physical cleanup | Product Host | Keep product checks with their owner |

Review the full CMS delta between each affected synthetic profile's exact pin
and a reviewed full upstream SHA. Preserve complete document bytes, section and
full-document diffs, identities and digests; identical document bytes do not
prove matching package cohorts or acceptance. Update current guidance, affected
profiles and rejecting tests in the same delivery if shared behavior changes;
do not rewrite accepted ADR bytes. Record incomplete migration as pending.

### F1.2. Verify installed public APIs

After F1.1 and the trusted tool environment, type-check and exercise the
installed `@agent-teams/engineering-foundation/source-graph`
`observeSourceGraph`, `@agent-teams/feature-module-standard/node`
`readFeatureProfile` and `checkFeatureModuleOnDisk`, and Conformance
`checkModuleLayout`/`ModuleLayoutRecords`. Record actual identities, input and
result shapes and compatible exports. Foundation 4.4.0 and FMS 0.4.12 are
starting candidates, not proof of compatibility. If facts are unavailable,
name the gap and hand it to the owner; do not add a second analyzer to GM.

## F2. Connect the source graph through the optional adapter

### F2.1. Read from a trusted installation

After F1.2 and the synthetic module fixture, GM owns a small internal adapter
(roughly 250–450 lines excluding tests); dependencies point from optional
CLI tooling to Foundation, FMS and Conformance, never from production packages
back to tooling. Load only when the mode is selected. Resolve packages relative
to the trusted installed tool, verify real paths and lockfile integrity, and
never resolve them from the examined project. Missing, incompatible or
unverified packages or workspace links yield `2` with a safe explanation; no
automatic installation or network lookup during a check.

Treat project configuration as data. Validate explicit relative production
roots and resolved symlink targets inside the selected project before reading;
reject absolute paths, traversal and escapes with `2`. Do not import project
configuration, factories or scripts. A fake same-named package in the subject
must leave its sentinel untouched; removing the trusted package still returns
`2`. Pass the abort signal to the supported reader.

### F2.2. Preserve coverage while mapping facts

After F2.1, map production files to repository-relative paths; map `runtime`
edges to `value` and `type-only` to `type`, retaining original line and kind.
Map direct use-case runtime exports only when export status is complete.
Preserve parse failures, unresolved references and external references with
source and reason. Incomplete facts are not an empty graph. Do not execute a
source file to discover exports.

The initial CMS layout supports literal `features/<name>/` and `composition/`;
an unsupported layout yields `2` when required, without renaming physical
folders. FMS can independently check its own mapping. Determine roles from its
declared or inferred mapping, not incidental path words; missing required roles
are incomplete. Its file runner does not prove empty-directory rules. Preserve
that limit or use the consumer's existing tree check.

Resolve internal aliases, workspace/self imports, package imports/exports and
reexports through a supported Foundation mechanism, accounting for `tsconfig`
`extends`, `baseUrl` and `paths`; retain the configuration used. Relative,
alias, self-import and reexport references to the same file must share the same
canonical target and architecture verdict while preserving their original
spelling. Keep true external dependencies for consumer policy. If an internal
reference cannot be distinguished or resolved, return `2` in the mandatory
mode until Foundation supplies and tests the capability. No private resolver,
regex scanner or alternative FMS checker in GM.

### F2.3. Run the existing checks

After F2.2, validate the FMS profile's contained roots, use
`readFeatureProfile` and `checkFeatureModuleOnDisk`, and pass only complete
records to `checkModuleLayout`. Preserve FMS test roots separately from CMS
production ownership. Keep original diagnostic codes, paths and related paths;
a warning does not become an error merely because it crossed the adapter. Do
not replace supported duplicate source reads with an unproven cache.

Use the common result contract: `64` usage error, `2` incomplete required
analysis, `1` violation or drift, `0` success for the requested scope, in that
precedence. Preserve child exit and cause separately: FMS can use `1` for a
coverage error. Skip only checks dependent on missing input; retain findings from
independent checks, including a known violation alongside an overall `2`.
Text and JSON must agree. Bare check must not require or load Foundation.

## F3. Reject misuse and prove portability

### F3.1. Distinguish bare and required CMS checks

After the shared CMS handler and F2.2, test a synthetic OSS project without a
profile and a data-only synthetic supported profile. Bare check succeeds for a
valid install without claiming CMS adoption. A required missing profile returns
`1`; one of the two profile options alone returns `64`; unsupported format or
schema version returns `2`. A valid synthetic profile proves only checked common
fields. A wrong full digest, missing root or evidence path returns `1` with
identities or exact path. Use independent retained expected bytes. A profile
script containing a sentinel must not execute when CLI examines the project.
Static command inspection and actual trusted gate execution are separate proof.

### F3.2. Full mode and executable gate

After F3.1 and CLI integration, exercise the installed candidate on a canonical
positive fixture and isolated single-change mutants, restoring bytes each time:

| Mutation | Required outcome |
| --- | --- |
| Application imports its own contracts | FMS `layer-direction`, exit `1` |
| Neighbor imports a private feature file | FMS `deep-import`, exit `1` |
| Root directly imports a nested feature group | CMS `root-imports-sub-feature-group`, exit `1` |
| Module entry loses its declaration import | CMS `module-declaration`, exit `1` |
| Use case gains a second runtime export | CMS `use-case-export`, exit `1` |
| Application imports Assembly, including by alias | Existing source policy or lint rejects, exit `1` |
| Private deep import hidden by an alias | Same rejection when resolved; otherwise `2` with the exact coverage gap |
| Computed import or unsupported export in required scope | `2`, file and incompleteness identified |
| New production composition boundary absent from profile | `1`, unknown boundary |
| New private feature-local helper | Success without an extra graph node or exception |
| A module uses another module's route string without a contract edge | Existing dependency policy rejects if supported; otherwise record semantic gap and do not claim full coverage |

Also reject modified retained CMS bytes or mismatched commit/digest, missing
profile references, stale or wildcard exceptions, and a new replaceable or
cross-module boundary misclassified as a helper; if semantic detection is not
supported, explicitly leave that claim pending. Test missing trusted packages,
incompatible layouts, alias gaps and computed loads as `2`. Combine an alias gap
with a known `layer-direction` violation: the result remains `2` and contains
the violation.

The synthetic consumer's trusted driver must separately verify its command
contract and execute its gate. A script replaced by `true` or `echo ok`, a
missing required report, a report for different roots or code, or an unknown
boundary must be rejected. An arbitrary successful shell exit is not proof of
execution; unsupported command forms yield `2` rather than substring matching.
Then run the corrected gate against a broken fixture and observe its specific
rejection. Remove a duplicate check only after equivalence is proven; retain
independent wiring, native smoke and product checks.

### F3.3. Portable installation and reversible transition

After F3.2, install the same candidate artifacts in clean, separate trusted tool
directories using npm and pnpm with strict peers. A bare synthetic OSS project
works without Foundation; selecting Foundation without the trusted cohort yields
`2`. With a compatible cohort, run the positive fixture and deep-import mutant.
Use a second synthetic application with its own roots, profile, commands and
independent oracle. No workspace source aliases or suppressed peers. Compare
old and new checks by code, path and meaning before removing a duplicate.

Before activation retain the old lockfile, profile, executable scripts and
results. In TEST, revert the coherent integration change, run the previous gate
and restore its previous adoption status. Preserve failed evidence. Do not
claim complete adoption with an unresolved alias, role, command chain, unknown
boundary or product-specific profile requirement.

## Affected-check selection

A future optimization must combine source facts with explicit file-to-module-to-root
mapping and GM's selected wiring; these are different graphs. The consumer owns
roots and budgets. Record exact base and candidate SHAs, deletions and renames,
selected and excluded checks, and reasons. Port, descriptor, revision, binding
or group changes select transitive dependents, provider/client contract suites,
type probes and root smoke; lifetime changes select the actual owner's tests.
Unknown aliases, dynamic loads, string dependencies or incomplete mapping
expand to the full available scope and leave an uncovered required check
pending. An empty selection for changed production source is not proof.

Compare selected checks with the full suite on the same candidate, including
mutants for stale public members, conflicting descriptors, undeclared type
edges, lost mappings, unsupported loads, cleanup debt, swapped providers,
missing roots and no-op commands. Record false negatives and repair selection;
never hide them with exceptions. The full mandatory CI remains required.
Disable the optimization for a scope if it loses coverage, and restore the
previous command bindings and lockfile. The existing fast/full route remains
valid if no repeatable improvement is demonstrated.
