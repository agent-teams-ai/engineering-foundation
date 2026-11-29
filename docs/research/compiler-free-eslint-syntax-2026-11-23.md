# Compiler-free ESLint syntax rules

Date: 2026-11-23. Status: implemented in source; producer, packed-consumer and
release qualification in progress. Foundation base:
`e38d8444f74cceef37c366f4e28ed1918b214d4a`.
The new export is not published. The current source package version
`stack-toolchain@0.2.0` is not evidence that a registry artifact exposes it.

## Problem and owner

ReviewRouter's existing ESLint gate uses twenty recommended TypeScript syntax
rules. Their decisions do not use a TypeScript checker, but the upstream plugin
and utility barrels initialize a classic TypeScript implementation. The inspected
`@typescript-eslint/eslint-plugin` and `@typescript-eslint/utils` 8.73.0 package
contracts still require TypeScript `>=4.8.4 <6.1.0`. Pure utility subpaths do not
make that package graph supported with TypeScript 7. Executing an old compiler,
overriding its peer range, disabling checks or replacing lint findings with a
successful parser probe would not resolve the gate.

[ADR-0064](../decisions/0064-independent-stack-toolchain-package-boundary.md)
assigns shared executable pins and technical presets to Stack Toolchain. The
[extraction admission invariant](../architecture/executable-capabilities.md#extraction-admission-invariant)
requires a reusable mechanism, disposable consumers and a real consumer in the
same delivery. This work follows that owner from the start. ReviewRouter keeps
its source scope, globals, ignores, suppressions and rule policy.

The concrete guarantee is an ordinary ESLint 10 syntax gate with its existing
diagnostics, fixes, suggestions, directive behavior and complete file scope,
without initializing a TypeScript compiler. The guarantee is bounded to the
qualified parser, rules, host and platform profile. It does not establish general
parser equivalence or type-aware linting.

## Chosen shape and alternatives

Add the public typed ESM subpath `stack-toolchain/eslint-syntax`. It exports a
normal ESLint plugin, its qualified parser and a technical recommended flat
configuration. Consumers continue to use ESLint's CLI and can register the plugin
under their existing `@typescript-eslint` namespace. Plugin metadata identifies
Stack Toolchain; it does not impersonate the upstream npm package.

The root entry and existing Oxlint CLI route remain independent of this export.
No new CLI, file discovery, selector interpreter, suppression engine, tokenizer,
capability framework or top-level package is required. Source belongs to a
technical ESLint feature under `packages/stack-toolchain/src/features/`, reached
through a thin `src/eslint-syntax.ts` public entry. A technical adapter needs no
invented domain model.

| Route                                 | Evidence and decision                                                                                                                                          |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supported upstream syntax-only export | Preferred if published with a genuinely compiler-free package and type contract. The inspected 8.73.0 plugin/utils exports do not supply it.                   |
| Existing Oxlint route                 | Remains supported for its existing contract. Replacing the current ESLint CLI, rule IDs, directives and rule semantics would be a separate consumer migration. |
| Bounded owned extraction              | Selected for qualification: retain the twenty rules and minimal helper closure, use public pure AST/scope packages and the public generic ESLint contract.     |
| Copying utils or changing peer ranges | Rejected: retains an unsupported compiler package graph or creates a much larger second type/runtime abstraction.                                              |

The native parser is the published `eslint-parser-oxc@0.1.1`, with its own
`oxc-parser@0.148.0` dependency. This is a public parser integration, not a local
adapter that rewrites AST or substitutes modules. The qualified dependency set
uses one exact physical `@typescript-eslint/scope-manager`, `types` and
`visitor-keys` 8.73.0 closure. Equal version strings are insufficient because the
unused-variable collector uses `instanceof ImplicitLibVariable`.
The parser's own scope-manager and visitor-key declarations are `^8.69.0`, so
exact direct Stack pins do not promise that every future fresh installation
resolves this qualified closure. Ordinary npm/pnpm packed-consumer gates inspect
the actual parser-relative and scope-relative dependency versions and physical
scope identity, then repeat against unchanged generated locks. Consumers retain
that graph in a real frozen lockfile and requalify updates. A fresh incompatible
scope resolution fails the pre-initialization admission check; this is not a
broad semver compatibility claim or a published consumer-override policy.

The proposed host boundary is an optional exact ESLint 10.3.0 peer plus an exact
development host. Its packed declaration and npm/pnpm behavior must be proved
before finalizing that choice; no unsupported host range is implied. The parser
has its own mandatory ESLint peer, so optional Stack metadata alone does not
promise a host-free installation. Verify both an ordinary explicit-host consumer
and a no-host root-entry installation before describing optionality. Public
`@eslint/core@1.2.1` types describe rules without depending on the utils package.
Dependency declarations, both normal lockfiles and installed resolution must
agree. Parser/scope runtime dependencies use the owning exact catalog pins.

## Source reuse and licensing

The retained rule contract is typescript-eslint 8.59.1 at immutable commit
`52457932e5507b5ca01e720a541f3f8d01e09b9d`, not a claim to implement every later
upstream change. The source inventory records all twenty rule Git blobs, helper
imports and line counts. Keep a per-file modification ledger and original MIT
notices in the published tarball. Stack Toolchain's Apache-2.0 license does not
replace those notices.

The twenty rule files total 3,560 physical TypeScript lines. The unused-variable
collector adds 831 lines and the selected helper closure adds 222, for 4,613
retained lines before the ESLint core rule, typed contracts, assembly and tests.
The collector and `no-unused-vars` are the main semantic risk, not a trivial
import substitution.

| Retained rule                         | Independent rejecting and accepted boundary                                                              |
| ------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `ban-ts-comment`                      | Bare ignore versus permitted described expect-error; comment location and Unicode description length.    |
| `no-array-constructor`                | Multiple arguments versus the permitted one-argument case; exact fix.                                    |
| `no-duplicate-enum-values`            | Duplicate versus distinct literal members; report the duplicate member.                                  |
| `no-empty-object-type`                | Empty interface/object versus a member; existing option defaults and suggestions.                        |
| `no-explicit-any`                     | Explicit any versus unknown; rest-option behavior and exact suggestion output.                           |
| `no-extra-non-null-assertion`         | Duplicate versus single assertion; exact removal range.                                                  |
| `no-misused-new`                      | Interface constructor returning itself versus a distinct instance type.                                  |
| `no-namespace`                        | Ordinary namespace versus permitted external module; declaration-file and ambient options.               |
| `no-non-null-asserted-optional-chain` | Assertion after optional access versus ordinary optional access; suggestion range.                       |
| `no-require-imports`                  | Global require versus import or locally shadowed require; allow-list options.                            |
| `no-this-alias`                       | Direct alias versus permitted destructuring; allowed-name option.                                        |
| `no-unnecessary-type-constraint`      | Unknown/any constraint versus a meaningful bound; TSX/MTS/CTS generic-arrow comma.                       |
| `no-unsafe-declaration-merging`       | Class/interface same-name merge versus distinct names; both declaration locations.                       |
| `no-unsafe-function-type`             | Global Function versus explicit function or locally shadowed Function.                                   |
| `no-unused-expressions`               | Standalone identifier versus calls; TS wrappers, directives, optional calls, imports and JSX options.    |
| `no-unused-vars`                      | Unused versus used/exported declarations; declarations, scope, type references and options listed below. |
| `no-wrapper-object-types`             | Global wrapper type versus primitive or local shadow.                                                    |
| `prefer-as-const`                     | Repeated literal assertion/annotation versus as const; exact fixes and suggestions.                      |
| `prefer-namespace-keyword`            | Identifier module versus namespace/external string module; keyword range.                                |
| `triple-slash-reference`              | Forbidden path versus permitted lib/import directive; comments and default options.                      |

Copy only `collectUnusedVariables`, `getStringLength`, `getStaticStringValue`,
`isNullLiteral`, `escapeRegExp`, `isReferenceToGlobalFunction`, `isTypeImport`,
`referenceContainsTypePredicate`, `referenceContainsTypeQuery`, the small
`MakeRequired` type, and the required slices for definition-file detection and
global-directive name locations. Do not copy whole utils, misc or astUtils
barrels. Preserve the case-insensitive extended declaration suffix expression
`/\.d\.(ts|cts|mts|.*\.ts)$/`. Replace the one compiler import, used only for
`.cts`/`.mts`/`.tsx` extension constants, with those exact literals.

Evaluate ESLint's public `meta.defaultOptions` after option-merge qualification;
it is not assumed equivalent to the old factory. Upstream `applyDefault` clones
defaults and its deep merge preserves explicit nested undefined, while ESLint's
merge can restore a default. Array and mutation behavior also need independent
checks. Decide the smallest behavior-preserving implementation from those results,
without silently accepting drift or copying a broad utility framework. Small typed token,
function/loop and string scope-lookup helpers require explicit upstream provenance
and independent tests. No private runtime import is admitted.

The upstream `no-unused-expressions` wrapper reads a private ESLint core-rule
export. ESLint 10.3.0's public rules export is types-only. Following ESLint's
[custom-rule guidance](https://eslint.org/docs/latest/extend/custom-rules), retain
the necessary core behavior as an owned typed MIT extraction with exact source
and helper provenance. Keep the namespaced rule ID and qualify wrapper behavior;
do not assume the latest core and old wrapper are semantically interchangeable.

Expected incremental work is approximately 5,000–5,500 production/integration
lines and 1,000–2,000 test/fixture lines, with inventory, native packaging and
release work in addition. These are bounds for planning, not a line-count target.
Retained source is not newly invented language logic. Confidence in the selected
public boundary is 8/10, achievable reliability within the stated qualified
syntax contract 8/10 and maintenance complexity 6/10; these are engineering
judgments, not measured reliability or complete qualification.

## Completed admission evidence

Two separate temporary experiments ran on Node 26.11.1/Linux x64 before any
Foundation rule port. Neither changes a consumer configuration or certifies a
Foundation artifact.

| Evidence                               | Observed result                                                                                                                                        | SHA-256 of retained result JSON                                    |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------ |
| Public parser/host boundary            | 17/17 checks, including TSX, declaration modules, globals, directives, coordinates, ESM/CJS exports and pre-initialization guard controls.             | `360d47ce91e1e712effe3068f66c4a5cd6a5c72c5f28a7b44510a42bcb579886` |
| One real rule and public generic types | Strict native TypeScript 7.0.2 with noUncheckedIndexedAccess, exactOptionalPropertyTypes and declaration checking; 13/13 runtime and rejecting checks. | `edd523f3366d9af20e0b041a81fa44ef1458651225aaca73f6523ebe3a8ef929` |
| Upstream source inventory              | Twenty rule blobs and selected helper inventory; read-only evidence.                                                                                   | `b59d7ffe02429ec7f0f80cfb4216e57c51009bf7d1caf3805813911faad69ef8` |

The rule experiment retained actual `prefer-as-const` source blob
`eb0a1e12008e7dd4011426566e0915cbdd88f5c8`. It exercised real reports, fixes,
suggestions, tokens, scope, custom selector, public plugin/parser assignments and
shared physical ScopeManager/ImplicitLibVariable identity. Six rejecting compiler
fixtures independently checked an invalid message ID, missing report location,
invalid fix output, missing token/scope properties and a wrong listener node.
The deny-only Node load guard rejected both ESM and CJS controlled initializers
before they could write their markers, with no compiler substitution.

The first negative-type harness expected compiler exit 2; native 7.0.2 returned
exit 1 with all six intended diagnostics. Original failed logs were retained,
and the corrected harness still requires the exact diagnostic code, fixture path
and distinguishing text. The parser experiment first expected a quoted JSX
attribute token to be String; the upstream token contract specifies JSXText.
Its independent oracle was corrected with the original receipt retained.

These results do not qualify the other nineteen rules or the complete collector.
The public generic fixer accepts unknown syntax-element arguments by design;
the prototype proves typed node use and edit result types, not rejection of
every invalid fixer input. Custom selector relationships are explicit typed
contracts with runtime fixtures, not inferred by a new selector engine.

## Implementation and required qualification

1. Commit this plan and its navigation before the full port; record independent
   review of the design and source/license closure. Preserve the active
   Foundation #468 Oxlint preset and ReviewRouter #977/#980/#982 ownership.
2. Add the narrow public entry, exact dependencies and compiled declaration
   contract. Port rules in bounded commits, preserving semantics and recording
   each intentional difference. Extend SourceCode types only for real callers;
   reject blanket casts, any-based adapters and type-check suppressions.
3. Add independent accepted and rejecting fixtures for every rule, with exact
   message ID/count/span and fix/suggestion output. Verify omitted, partially
   supplied and explicit option values against retained defaults, including
   nested undefined, array replacement and repeated-run non-mutation. Malformed
   syntax remains a fatal parse diagnostic.
4. Exercise the collector with imports used only as types, type queries and
   predicates, namespaces, overloads, parameters, caught errors, destructuring,
   ignored names, ambient/exported declarations, global comments and library
   globals. The unused declaration `const unused: 1234; export {};` must report
   in `.d.ts`, `.d.mts` and `.d.cts` modules. Verify nested scope and shadowing.
5. Preserve the three upstream recommended configuration layers: parser and
   namespace, core-rule overrides for TS/TSX/MTS/CTS, and recommended rules.
   Check all seven existing JS/TS extensions and explicit module policy. The
   real consumer's TS/TSX explicit-any override stays distinct from MTS/CTS.
   Compare full discovery, directives, unused-disable reporting and JSON
   diagnostics; no new exclusions, ceilings or suppressions.
6. Run source/tests through the existing strict required projects and complete
   inventories. Update feature/dependency/public-API/topology authorities for
   the real new entry, not broad exceptions. Do not hand-edit release-owned API
   baselines. Run the documented scoped cleanup after building owned sources.
7. Qualify emitted and packed artifacts in disposable npm and pnpm consumers
   with the actual exact ESLint host. Confirm export targets, strict public
   declarations, same physical scope module, native binding availability,
   shipped licenses and compiler-free loading. Verify no-host root-entry and
   ordinary explicit-host dependency graphs without peer suppression. Keep the negative initializer
   controls and native-platform matrix; no source symlink proves tarball use.
8. Complete changed/fast/workflow-security gates, independent technical review
   and the requested full native CI matrix on the final head/base. Preserve
   first failures and exact source/run/attempt evidence.
9. Add the regular package Changeset and let the normal release-owned process
   publish. Verify exact registry version, integrity, provenance and supported
   source before changing the real consumer's dependency and lockfile.
10. Adopt the released export in ReviewRouter while preserving its ESLint CLI,
    namespace and policy. Run its complete lint corpus, full CI/E2E and required
    publication gates. A successful Foundation release alone does not complete
    that consumer goal.

## Current delivery ledger

| Step                                                                         | State                                                                                                                                                                 |
| ---------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Current Foundation rules, catalog, ownership and original source inspected   | Complete at the base above.                                                                                                                                           |
| Parser admission and one-rule strict prototype                               | Complete in the bounded Linux scope above.                                                                                                                            |
| Plan and public owner navigation                                             | Committed before implementation in the existing draft PR.                                                                                                             |
| All twenty retained rules, native parser admission and strict type boundary  | Implemented; exact-source Node 26.11.1 / TypeScript 7.0.2 source and test projects pass.                                                                              |
| Independent rule, semantic, parser, admission, load and declaration fixtures | 53/53 pass on Linux x64 with zero skipped tests; exact diagnostics, fixes, suggestions and rejecting controls included.                                               |
| Source budgets and scoped cleanup                                            | Existing syntax, typed-lint and maintainability presets report zero diagnostics; source-owned explicit-file cleanup completes.                                        |
| Dependencies, metadata and real manager lockfiles                            | Implemented; both locks generated with admitted managers and all tracked install inputs; frozen lock-only revalidation passes. Installation is a separate gate.       |
| Foundation changed/fast/workflow-security preflight and packed consumers     | Pending ordinary exact-runtime producer preparation; not replaced by the focused checks.                                                                              |
| Independent final-source review and complete native CI                       | Parser/scope admission, retained rules and final unused-variable modularization reviewed without an outstanding blocking finding; complete native CI remains pending. |
| Registry publication and ReviewRouter adoption                               | Pending qualification and release.                                                                                                                                    |

An independent technical plan review found no architectural blocker in the
initial design bytes (SHA-256
`2d474f70f1ec557e6c978aa842a20d50ec221430dcb90cb5a46765fcab644f64`).
Its two concrete findings are incorporated above: default merging requires
explicit equivalence evidence, and the parser's mandatory ESLint peer constrains
any optional-host claim. This is a plan review, not final-source approval.

The initial checkout had no installed Foundation dependencies or Bun executable.
The documented changed check requires the source-owned Bun 1.4.3 installation
and build, including when launched from Node. Its ordinary preparation remains
required before those gates can be claimed; the isolated Node diagnostic profile
is a separate documented route, not a renamed changed-check result.

The first durable implementation checkpoint was published on the existing draft
PR as `da209739faeffe7f64fcdabc61f7b6c622fe5e67`, with tree
`53eeb9ea7f32c072aaa46d045275e43a011c4106`. Its commit explicitly leaves final
modularization, metadata, lockfiles and producer qualification pending. Later
working-source results above must be repeated on the final published head before
merge; that checkpoint is not a completed release or E2E claim.

## Reconstructed source checkpoint

The implementation was reconstructed in an isolated checkout after the temporary
working tree was lost. The first native strict compilation exposed a declaration
boundary the one-rule prototype had not established: the published
`@typescript-eslint/types@8.73.0` declarations import the classic `SyntaxKind`
and `Program` APIs from the TypeScript root. Native TypeScript 7.0.2 does not
export those APIs. No old compiler, unchecked declaration bypass, ambient
compiler shim or dependency override is admitted.

The implementation retains the actual parser's ESTree type contract privately,
including the host's parent-node relationships. Its internal operator maps keep
the identical literal value unions without referencing compiler enum keys.
Compiler/parser-options declarations are outside this syntax-only contract.
Raw Oxc types were inspected but cannot represent the parser's normalized AST
without changing the retained rule contract.

The public parser and scope modules are loaded through their normal package
entrypoints. Narrow runtime boundary checks require the exact published versions,
expected methods and constructors, and one physical scope-manager instance shared
with the parser. The original Visitor, PatternVisitor and ImplicitLibVariable
constructors are retained. The parser's returned manager must also be an
instance of the admitted original public ScopeManager constructor. That nominal
result check preserves the earlier manifest, version and physical-resolution
admission before parser initialization. Public package declarations expose
ordinary ESLint types; legacy compiler declarations do not enter the source or
consumer graph.

At that first reconstructed checkpoint the complete Stack Toolchain source
project passed native TypeScript 7.0.2 with its unchanged strict, exact-optional,
indexed-access and declaration checks. Runtime semantics, complete inventories,
both real lockfiles, packed consumers, full CI and final-source review were still
pending. Subsequent focused results are recorded in the delivery ledger above.

The final source layout separates the retained unused-variable rule's option
normalization, selection, ambient handling, diagnostics and import fixes. The
collector keeps its original Visitor and per-program cache while reference
classification resides in a private helper. These partitions satisfy the existing
500-line file, 150-line function and complexity-20 budgets without exemptions.
The private AST declarations are split along actual node contracts. The shipped
`eslint-syntax-provenance.json` maps original immutable sources and artifact
integrities to every retained portion; both MIT notices remain in the tarball.

The repository intentionally installs `stack-toolchain@0.1.0` from the registry
as its own tool consumer. That installation must not be replaced with source just
because the source workspace has the same name. The parser, scope manager and
development ESLint host therefore also appear as exact-catalog root development
dependencies. The producer projection consumes their public package metadata at
its actual root-resolution step, checks their exact declarations and physical
metadata identity, and initializes no implementation. The type-only `@eslint/core`
package has no public runtime or metadata export; its source dependency stays
exact and the projection can resolve it through the admitted ESLint host's required
dependency after preserving the existing source and registry lookup order. The
resolved core must still satisfy the source's exact name/version and containment
checks before any link is written. No redundant root core declaration is needed.
Real Bun and pnpm locks are generated by their admitted managers; lock-only
resolution does not count as a frozen-install or packed-consumer result.

The first complete ordinary producer run passed its frozen Bun installation,
installed dependency inventory, full source build and formatting, then rejected
three missing braces in the packed helpers. The next run passed whole lint,
formatting, strict type checking and quality topology before rejecting the new
feature's layer root and three opaque runtime references. Those failures are
retained; neither run is counted as a complete producer pass.

The corrected feature uses its real `eslint-syntax/adapters` layer so the
existing feature-root derivation produces a sibling of toolchain-execution.
Its native boundary keeps the pre-initialization physical scope check and checks
the actual returned ScopeManager, avoiding a redundant second module load.
Admission tests use literal-entry isolated child programs, preserve all
initialization sentinels, and add an independent foreign-manager rejection.
These changes introduce no dependency-edge exception or policy relaxation.
Focused strict source and test projects and all 51 runtime fixtures pass on the
corrected working source; final producer and native CI gates remain required.

The first explicitly requested full matrix identified 74 typed-lint findings in
retained source after the complete PR feedback gate had passed. The correction
keeps the required rules: optional boolean/string/length truthiness is explicit,
partial syntax classifiers retain their ordered fallback, the core uses the
matching string-enum constants, and private visitor aliases bind their original
instance. All rule decisions, diagnostics and edits remain covered by the
independent fixtures. The focused typed preset was verified byte-for-byte against
the integrity-checked registry Stack 0.1.0 artifact before running native
Oxlint 1.83.0 with oxlint-tsgolint 7.0.2001.

Final contract review also removed nine deprecated aliases absent from the native
AST, retained actual enum/member/module compatibility fields, and admitted native
null for mapped readonly and absent expression directives. ESLint explicitly
assigns undefined inline-global-comment metadata, so the scope declaration admits
that state and the original guard remains. Literal parser-shape and configured-
global fixtures cover these boundaries. The first explicit directive check
incorrectly excluded undefined only; the runtime fixture rejected that null
regression, and the corrected string guard passes. Failed receipts are retained.
The corrected strict source/test projects, typed lint and 53 runtime cases pass
in the bounded Linux profile; these results do not replace the full native matrix.

The installed Linux npm and macOS pnpm producer paths reached the new public
runtime before rejecting the negative type fixture: ESLint's generic
`Linter.Config` admits open language options, so assigning its parser slot a
number was not a valid rejecting oracle. The fixture now imports the actual
published parser and assigns a number to `typeof parser`; the positive fixture
also requires assignment to `Linter.Parser`. The exact TS2322, source path,
nonzero exit and non-signal assertions remain. The existing helper passes against
the emitted source package; real packed/registry and native-platform runs remain
separate required evidence.

The subsequent Windows packed quality-coverage lane reached a distinct preload
portability failure: Node interprets an absolute drive path passed to `--import`
as an unsupported URL scheme. Both preload arguments now use Node's
`pathToFileURL(...).href`, preserving the same deny-only hooks and all negative
controls. An independent path containing a space and `#` reproduces the raw-path
rejection and accepts its file URL; the complete existing emitted-source public
helper passes under that parent path. Its strict native project also passes.
The ordinary Windows lane remains the required native witness.

The next complete Linux static lane passed whole typed lint and strict projects,
then found that the source optional ESLint peer declaration must use the
repository catalog. It now uses `catalog:` with the existing exact 10.3.0 entry.
The ordinary canonical publish-manifest function produces a byte-equivalent
JSON value to the earlier exact optional peer declaration. Bun 1.4.3 and pnpm
11.20.0 regenerate and frozen-revalidate both real lockfiles with all installation
inputs; both lockfiles remain byte-identical because the resolved peer is unchanged.
The published Foundation 3.1.0 selected dependency-declaration check passes; the
current source producer full gate remains a separate required CI result.

Actual frozen Bun installation then exposed a distinct installed-graph checker
gap: ordinary dependencies resolved workspace catalogs, but peer inspection sent
the raw catalog selector to SemVer. Both peer-inspection paths now use the
existing catalog resolver with the actual canonical workspace-origin flag.
Registry packages still cannot borrow workspace catalogs. Existing optional,
required, identity, version, canonical-root and engine checks remain intact.
A maintained regression first reproduced the failure, then the full seven-case
installed-guard group passed with zero skips, including default/named catalogs,
wrong versions, absent required peers, missing catalogs and registry-origin
rejection. Explicit-file cleanup and the inherited strict native tooling project
pass. Terminal native job logs were reconciled before requesting the next matrix;
no other distinct completed failure remained.

Full fast lint then exposed the installed-checker change crossing existing file
size and parameter budgets, and its new case crossing the older test file budget.
The checker now shares its existing read-only dependency context with peer
inspection; target inspection still overrides the actual physical workspace
origin. The new case moved alongside the existing catalog-admission tests, using
that suite's maintained fixture helpers. All assertions and both suite registrations
remain. The exact unchanged root lint policy now passes all 85 changed producer
JavaScript/TypeScript files, including size, arity and complexity checks. The
inherited strict tooling project and all 12 installed dependency/peer cases pass
with zero skips. These local policy gates precede the next complete native request.

The following full Linux static lane passed those gates and reached dead-code
analysis. It rejected four root bootstrap inputs that the manifest-driven resolver
did not expose as static ownership edges, nine module-local helper exports and
121 unconsumed type exports. The helpers and locally consumed types are now private;
eight unreferenced AST convenience aliases and their unused type imports are
omitted. All consumed node shapes, rule bodies and the public syntax entry remain
intact. The corrected source passes the unchanged root lint and typed policies,
strict source/test projects and all 53 runtime fixtures with zero skips.

The producer projection now consumes the three real public metadata resolutions
described above, and obtains the exact core type package from the admitted host
when the previous resolution paths do not supply it. Its original five fixtures
and ten new metadata-only cases pass, preserving source/registry precedence,
rejecting malformed ownership, versions, escaping or substituted metadata, and
proving validation finishes before any planned link is written. No dependency
implementation is initialized. Real Bun and pnpm regeneration plus frozen
lock-only validation remove only the redundant root core importer entries; all
package versions and the resolved dependency graph are unchanged. The ordinary
full native matrix and packed release remain independent acceptance gates.

Fresh PR feedback then completed its real frozen Bun installation but rejected a
bootstrap metadata identity. The synthetic metadata fixtures passed in both Node
and Bun. A controlled real-package probe isolated the installation boundary: the
original helper loaded before a cold frozen Bun install failed subsequent package
resolution, while a fresh process using the identical helper and unchanged graph
passed. That resolution exception and CI's returned-path inequality are recorded
as distinct symptoms, rather than treating a probe as the complete CI failure.

The Bun installation driver now starts the projection in a fresh instance of its
already admitted runtime after installation succeeds. It passes the explicit
absolute profile root and propagates the existing child error, signal and nonzero
exit handling before package initialization or inventory checks. Every metadata,
version, physical-identity and containment guard remains; a metadata inequality
now reports both compared paths. The existing helper's direct CLI rejects missing,
empty, relative and extra arguments. All 22 maintained cases pass in Node 26 and
Bun 1.4.3, including real child rejection, no partial links, idempotence and a root
containing a space and `#`. The cold/warm real frozen probe also passes the new CLI
and rejects a mismatched private producer declaration without changing its lock or
installed metadata. Strict native tooling and the unchanged root source policy
pass; the next ordinary installation and complete native matrix remain required.

## Selected security host successor, 2026-11-29

Status: source implementation and ordinary generated locks prepared. The
[original hosted preparation](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46209995561)
completed both lock generators, Bun frozen installations, source build and
explicit cleanup, then refused its dirty working tree. Final-source preflight
and complete native qualification remain required. Earlier 10.3.0 observations
remain historical. The selected successor uses the existing Stack owner and
public syntax entry.

ESLint 10.3.0 retains the affected minimatch 10.x dependency. The official
[ESLint correction](https://github.com/eslint/eslint/pull/21492) first shipped
in 10.15.0; select the newer eligible 10.16.0 host, whose `^11.0.5` minimatch
range excludes the advisory. Keep the extracted 10.3.0 rule implementation,
source/license ledger, parser 0.1.1 and shared scope 8.73.0 unchanged. The
[security record](../security/dependency-triage.md#selected-eslint-host-security-correction)
records the precise advisory, observed caller and remaining delivery boundary.

Change the exact canonical Bun and pnpm catalogs together and let ordinary
Bun 1.4.3 and the isolated pnpm 11.20.0 projection generate their real locks.
The existing publish projection resolves the source `catalog:` peer to
10.16.0; do not hand-edit a packed manifest, lock graph, version or changelog.
A minor Stack Changeset records the deliberately changed exact host contract.
Consumers upgrade Stack and their explicit ESLint host together.

Reuse all existing source rule and strict type fixtures, the ESM/CJS compiler
tripwires and their rejecting controls, and the four ordinary npm/pnpm
explicit-host/no-explicit-host packed installations. Preserve generated locks
through frozen reinstalls. The installed qualifier additionally observes the
parser-relative and actual runtime-consumer ESLint hosts and each host's own
patched minimatch package; an unrelated root package cannot stand in for either.
No language-rule implementation, generic advisory scanner, new public API or
additional package manager is part of this correction.

The incremental estimate is 0 production-library lines, 20-35 qualification
lines and small existing pin/expectation edits; generated locks, documentation,
native installation and release work are separate. Estimated effort is 0.5-1.5
engineer-days with the existing runtimes and registries available. Confidence in
fit is 9/10, expected reliability within this exact host profile 8/10 and
implementation/maintenance complexity 3/10. These are planning judgments, not
measured reliability or completed qualification.

Keep concurrent releases separate. The source preparation base is the accepted
release #493 at `9285758e4bfb0bec9e67d8577162a34c158ef3ca`. Before publication,
reconcile the actual accepted producer base and complete required changed, fast,
workflow-security and focused gates. Before merge, obtain independent review and the explicitly
requested complete native `full-ci` matrix on the final head/base. Ordinary
Changesets/OIDC release and actual registry/provenance verification follow.
The observed consumer advisory is resolved only after its separate exact
published-package adoption and required gates; preparing this source is not
consumer closure.

### Selected preparation host

The first local ordinary Bun lock generation completed, but its frozen install
was terminated by SIGKILL and the executor became unavailable. That attempt does
not qualify the source. The selected fallback is the existing Ubuntu 24.04
hosted-runner profile, restricted to pushes of `fix/stack-eslint-security`.
It retains the repository's exact Bun 1.4.3, Node 26.12.1 and pnpm 11.20.0,
including the existing historical Node test inputs. The small strict TypeScript
command delegates both lock generators to the existing `refreshVersionLocks`;
it does not implement a resolver or run Changesets versioning.

The preparation job has only read permissions. It records the actual source
commit, complete tracked working tree, native Git blob IDs, file SHA256 values
and full original Git diff after resolver and explicit owned-file cleanup.
Generated changes are reviewed and applied through the normal source owner.
Preflight refuses a changed working tree; after the exact generated files are
published, a fresh run performs the literal required changed, fast and workflow
security commands plus the existing focused syntax/type suites on that frozen
head. The changed route includes its complete Node repository check and all four
ordinary packed syntax installations. This is preparation before opening a PR;
it does not replace the separately requested final-head/base native full-CI
matrix, independent review, protected merge or trusted release. No workflow
token can publish source, open a PR or release packages.
