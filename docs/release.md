# Release Procedure

## Repository runtime and rollback

Bun 1.4.3 is the frozen default for this repository's install, ordinary scripts
and emitted Foundation CLI invocation. `bun tools/dev.mts install` performs a
frozen dependency-script-disabled install and the connected installed-graph
guard. Node qualification, raw V8/c8 coverage, npm/pnpm consumers, signing and
release publication remain explicit Node lanes.

Installed-graph admission checks each dependency's package identity and effective
version range against the workspace catalog, declared workspace path, explicit
npm alias and supported global overrides. Tags require an unambiguous exact
coordinate from the retained pnpm lock v9; unsupported formats fail closed.
A matching version cannot substitute a different package or a workspace shadow.

The supported rollback is a separate clean profile projection:
`node tools/dev.mts --profile node install` projects the private root
`packageManager` field to pnpm 11.28.10 and the workflow v2 manager to pnpm,
records both original and derived file digests, and installs the retained pnpm lock. Bun
and Node profiles never share `node_modules`; switching is an operator action,
not an automatic fallback.

On Windows, repository and packed qualifications that execute the native
compiler request pnpm's `--package-import-method=copy` during installation.
The Node producer projection and packed consumers that later use `pnpm run`
or `pnpm exec` also retain that policy in their own workspace configuration,
so pnpm's dependency check can reinstall without changing the import method.
CI Input Proof likewise retains its existing private store there. The producer's
workspace projection is compared byte-for-byte with the permitted source
transformation before its source-digest normalization; the evidence schema is unchanged.
[TypeScript 7.0.2 resolves its executable path before locating adjacent libraries](https://github.com/microsoft/typescript-go/blob/2bd066d87f5bafd315be9f40889d0a60b9e58e0b/internal/bundled/noembed.go#L22-L40);
private installed files keep that lookup out of the shared content store.
The compiler and dependency pins stay fixed. Generic pnpm execution retains
each caller's import policy, including the staged-build custody fixture's real
hardlinks. Standalone child workspaces keep their own configuration; no shared
environment override forces copy on optional or pure consumers.

Windows engine/peer install qualification in `tests/registry-install-policy.test.mjs`
creates a private fixture under the physically resolved user profile and requires
the existing manifest's volume to report NTFS before invoking Bun.
[Native qualification](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46810681143/job/143219924148)
observed `ENOTSUP` while publishing a lockfile through `NtSetInformationFile`;
[Bun 1.4.3's pinned rename path](https://github.com/oven-sh/bun/blob/c6da4a4d3010e5553438c60f6bd76d981976867c/src/sys/windows/mod.rs#L1777-L1885)
uses extended rename flags without an `ENOTSUP` fallback. This filesystem
prerequisite is scoped to the fixture. It still generates real Bun lockfiles,
performs frozen installs and verifies the connected engine/peer guard; Linux keeps
its ordinary temporary directory.

All ordinary releases of packages in the reviewed public-package catalog use
npm Trusted Publishing from the protected `main` workflow with GitHub OIDC and
automatic provenance. Manual workstation publication and persistent npm secrets
are not supported.
The sole exception is the reviewed one-time namespace bootstrap in ADR-0044,
with the bounded existing-artifact recovery in
[ADR-0066](decisions/0066-qualified-existing-npm-bootstrap-recovery.md); neither
can publish a supported release.
The exact Release Checks original publication uses the bounded successor scope
in [ADR-0069](decisions/0069-release-checks-existing-bootstrap-recovery.md).

Changesets maintains versions and release notes. The release workflow publishes
only from protected `main`. It keeps Changesets versioning in the tracked Bun
source worktree and uses the clean Node/pnpm projection for package, registry,
and publication qualification. `tools/release-profile.mts` is the closed private
route between those two roles; it never changes the tracked root
`packageManager`.

Release agents derive every exact current version from the reviewed manifests,
Changesets state, and registry evidence; this runbook intentionally carries no
mutable "current version" copy. Normal package changes enter the ordinary
Changesets flow described below; the completed namespace bootstrap and D'/RC
rollout are not prerequisites to rerun.

## Maintained starter and documentation consumers

The maintained TypeScript starter is a consumer of Foundation, FMS, Stack,
Docs Protocol and the other selected shared tools. Foundation continues to own
the reusable mechanisms; the starter owns its package identities, composition,
example behavior and consumer qualification. The organization seed remains
language-neutral.

The [Central repository](https://github.com/agent-teams-ai/.github) owns the
cross-repository maintenance guide at
`docs/development/maintained-typescript-starter.md`. At the 11 December 2026
checkpoint that guide and `agent-teams-ai/typescript-foundation-template` are
prepared; guide publication, template repository creation, template settings and
final published-package qualification remain pending. A prepared source example
does not establish any of those states.

For a release or accepted contract change that affects a maintained consumer:

1. The producing capability owner records the impact on the starter, scaffolding
   recipes and active documentation examples in the existing release or change
   record. Check public exports, configuration, runtime and compiler requirements,
   process execution, CI calls and adopted standards. Record either a bounded
   consumer update or why the change has no effect; link the owning follow-up.
2. The starter maintainer updates the actual manifest, catalog and native lock
   together after the exact published artifacts and provenance are verified.
   Qualify a clean frozen install, physical peer resolution, native payloads and
   embedded compiler closure. Every executed TypeScript compiler or parser must
   satisfy the adopted version floor. Source-built candidates keep their own
   identities and still need the published-artifact recheck.
3. Reuse the starter's required checks, independent packed consumers and renamed
   copy journey. Its contract-only, portable-feature and optional Host profiles
   retain their separate claims. Copying the starter does not qualify a product,
   deployment target or required branch protection.
4. The release owner refreshes active install commands and embedded manifests
   after the actual release is verified. Update their existing documentation-origin
   E2E inputs in the same change and record the new run. The
   [Universal SDK example](reference/universal-sdk.md) and
   [portable Docs quickstart](reference/open-source-docs-protocol.md) already have
   that route; do not copy their commands into another checker. Preserve dated
   introduction notes and all historical recovery bytes.

Apply the same impact review when Foundation adopts a changed Get Modular,
node-or-bun, CI or organization-standard contract. The Central guide coordinates
those owners; this release record does not create another version catalog,
update engine or automated review authority. Do not invent the version of a
pending Foundation patch. Once Changesets and the ordinary release establish its
actual public identity, update the starter and active examples through the route
above, with links to their new consumer evidence.

## First CI Input Proof RC artifact

`ci-input-proof-rc.yml` prepares the first `@agent-teams/ci-input-proof`
`0.1.0-rc.0` archive from a reviewed exact `main` commit. It never publishes to
npm, changes tags, provisions a token or consumes the repository's changesets.
The existing bootstrap and ordinary publication policies remain enforced.

The artifact contains the archive, its SHA-512/source receipt and a Sigstore
SLSA bundle from the pinned standard `actions/attest` action. The subject is
the exact npm PURL. Changesets 2.31.1 derives the RC and release notes in a
fresh isolated projection containing only this package and its minor changeset;
the pinned compiler builds fresh distribution there. Existing output is rejected.
All tracked source bytes must remain unchanged, including other package manifests
and changesets. The actual generation/pack/public-import boundary is exercised
by `tests/ci-input-proof-rc.test.mts` on the workflow's Linux platform.

Only the derived archive omits `publishConfig.provenance`: npm makes automatic
generation and a supplied signed bundle mutually exclusive. Publication of this
artifact must require `--provenance-file` and verified exact bundle/archive/source
identity. The canonical manifest retains `provenance: true` for ordinary CI
publication; no signature-verification exception is introduced.

This is artifact qualification, not publication authority. The authorized test
publication produced the immutable `0.1.0-rc.0` registry version; do not rerun it
or execute the old granular-token bootstrap as a substitute. Registry bytes,
signature/provenance and clean public installation remain release evidence, and
ordinary successors use only the narrow policy below.

## Completed bootstrap history

The D' rollout first published Foundation `0.17.0-rc.0`, then promoted Docs
Protocol from its exact public `0.0.0` namespace baseline into the bounded
catalog and passed the packed pair through artifact qualification in the RC
waves. The subsequent
stable Foundation and Docs Protocol releases are recorded by their package
changelogs, immutable registry versions, Git tags, and GitHub releases. This
paragraph records completed history; it is not an executable release checklist.

The one-time ADR-0029 namespace bootstrap is likewise completed historical
evidence. Do not rerun its retired workflow. ADR-0044 now owns the single generic
closed-catalog mechanism for an explicitly approved future namespace and keeps it
separate from ordinary OIDC release authority. Never edit package versions or
`.changeset/pre.json` by hand.

The ADR-0044 batch completed on 2026-09-04. Exact `0.0.0` namespace baselines for
`@agent-teams/repository-mutation`, `@agent-teams/document-authoring`, and
`@agent-teams/docs-protocol-agent-teams` were provenance-verified and deprecated
as bootstrap-only artifacts by runs `33820083046`, `33825555921`, and
`33839138339`. Their catalog entries are historical, but ordinary releases still
verify each immutable baseline. The bootstrap repository variable is disabled,
the short-lived GitHub secret was removed, and no persistent npm credential is
part of the release path.

CI Input Proof's `historical` bootstrap entry revokes an unused `0.0.0` writer
approval; it does not record a published `0.0.0`. Its original tree/SRI remain
retained evidence, while that obsolete writer no longer constrains source edits.
Registry evidence on 2026-10-08 lists `0.0.0-stage` and `0.1.0-rc.0`, with
`latest`/`rc` on the RC; future releases must re-read actual registry state.
Ordinary releases still require baseline verification and fail on missing `0.0.0`
or unsupported stage evidence. The ordinary pre-version `check-release` step
must first build the minimum Foundation verifier, using
`bun run --filter @agent-teams/engineering-foundation build` in the source workflow:
placeholder archive qualification loads compiled Foundation code. This prerequisite
also applies outside existing-artifact recovery. Before Changesets mutates manifests, the release
guard reads the official Changesets release plan and applies bootstrap policy to
the planned package versions; it never estimates versions or edits Changesets
state. The narrow CI Input Proof successor policy is the only missing-baseline
exception: an
ordinary stable version accepted by the existing release rules as strictly later
than `0.1.0-rc.0` must first prove the exact
`@agent-teams/ci-input-proof@0.1.0-rc.0` predecessor name/version, archive SRI
`sha512-aiOC4nvGRfG6CkLKRG2utkqFAOJNtPojZZYLqmmG5OzhZYKqQCh6T2OOMNqA5vlbccWWEXxismMXE6QDl0vo7w==`,
and signed source commit `598c248b56d134a9fd1dcd86417a2c93538ef65d`.
The registry archive SRI and signed provenance subject digest must agree, and the
workflow/ref/repository identity must match the retained successor authority.
An absent npm `gitHead` is valid because the signed provenance independently
binds the source commit; a present `gitHead` must match that commit and a
contradictory value is rejected. The old `0.0.0` baseline and its ADR approval
bytes remain immutable historical evidence; versions at or below the predecessor
continue to require the missing `0.0.0` baseline. The exact historical
`0.0.0-stage` version is admitted only in CI Input Proof's observed registry
inventory and never becomes a supported release or baseline. This exception
never applies to another package, never accepts a missing or changed predecessor,
and does not authorize publication by itself.

## One-time namespace bootstrap

### Candidate approval and Stack Toolchain state

Stack Toolchain's exact `0.0.0` archive was accepted by npm in run
`39774275653`, attempt `1`, at source
`67ccfb359fa2112e7a3554576391d4369477f937`. That run's post-publish observation
failed; later unchanged install, audit and source binding passed. Canonical
existing-artifact recovery `39920935122`, attempt `1`, completed on operating
main `495210654a4197befa73744607b6d465880df8d1`: it verified the original archive,
qualified the provider placeholder history, set bootstrap deprecation and
reconciled `stack-toolchain@0.0.0` to the original source commit on GitHub.
No archive was repacked or republished. The temporary single-package token was
revoked, its GitHub secret and local credentials removed, and bootstrap activation
disabled. Do not rerun publication or call `0.0.0` a supported release.

The Trusted Publisher relationship for `stack-toolchain` now identifies this
repository's `release.yml` without a GitHub environment, with direct publishing
allowed. Its initial validation still requires a successful ordinary OIDC
publication; configuration alone is not release evidence.

Future candidate profiles require retained Ubuntu `linux-bootstrap-evidence`
from requested full PR CI, including exact package tree, archive SRI and source
receipt. Review the archive, manifest and tar listings before catalog approval;
never invent SRI or substitute a local pack. Exact mandatory and separately
admitted optional dependency maps remain enforced. Approve the same package tree
on the same PR, rerun final-head full CI including approved-writer reproduction,
then require fresh protected-main CI after merge before creating a token.
An unapproved candidate blocks ordinary Changesets before versioning; do not
merge a candidate merely to collect evidence.
The first supported Stack Toolchain `0.1.0` remains the minor Changesets release,
after canonical bootstrap recovery, terminal credential cleanup and separate
Trusted Publisher setup.

`architecture/foundation/npm-package-bootstrap.json` is the only package-specific
authority. The selected profile must be `approved` with reviewed package-tree and SRI
evidence before the protected `npm-package-bootstrap` environment can run. The
SRI must come from the retained Ubuntu writer artifact with the repository-pinned
Node and pnpm versions, never from a local `npm pack` or `pnpm pack`: gzip bytes
are platform-specific even when the underlying tar payload is identical. The
environment reviewer verifies the granular token is scoped for the one bootstrap,
was created at the dispatch timestamp, expires within 24 hours, and has at least
15 minutes remaining. Only then may the manual workflow run on the exact reviewed
protected-main commit.

Dispatch the workflow only after the `ci.yml` push run for that exact commit has
completed green with all five proof contexts (`check`, `windows-check`,
`macos-qualification`, `full-ci` and `linux-package`). The workflow no longer runs
the test suite; its first step after the authority check proves that run through
the Actions API and never waits, so an early dispatch fails at once with
`CI_PROOF_PENDING` (or `CI_PROOF_NO_RUN`) and wastes the token window. The token
is created at dispatch time. Create the token and dispatch only after that push run
is green.

The workflow performs one publish attempt only after the complete local and npm
preflight. Public npm may expose only the requested `bootstrap` tag or may also
create `latest` for a namespace's first version. The workflow never creates,
removes, or moves either tag explicitly. Normal publish or reuse requires
`bootstrap -> 0.0.0`, allows only an optional `latest -> 0.0.0`, and re-proves
exact SRI, signature, publish attestation, and source-bound SLSA
provenance before deprecation. If publication is uncertain and provenance cannot
be proved, rerun only the reviewed `quarantine` operation: it may deprecate the
exact reviewed bytes but cannot publish, move tags, reconcile a GitHub release,
or satisfy the ordinary release gate. Retain the evidence, revoke the token,
disable the workflow, and require a successor ADR plus newly reviewed version
path if provenance never converges. After each exact normal postcondition and
GitHub prerelease is retained as evidence, configure npm Trusted Publisher for
that package, revoke its one-package token immediately, and remove the GitHub
environment secret. Bootstrap dependent packages strictly in catalog dependency
order with a fresh token for each package. Disable the bootstrap repository
variable after the approved batch and confirm cleanup before merging the release
PR.

### Existing-artifact recovery after npm processing

[ADR-0066](decisions/0066-qualified-existing-npm-bootstrap-recovery.md) adds a
closed Stack recovery path; its completed execution is recorded above.
[ADR-0069](decisions/0069-release-checks-existing-bootstrap-recovery.md) admits
only the original `@agent-teams/release-checks@0.0.0` publication from
`dae3f6565698a0f9a1dff71c2aa8c3ff2e674a73`, run `40079845789`, attempt `1`.
Its unchanged later signature audit passed after the original processing E404.
Existing-artifact recovery `40086846587`, attempt `1`, completed on operating
main `6577d27c72486e6ab9b20cce665078e3aa473092`: canonical provenance,
deprecation and GitHub prerelease reconciliation passed without republishing.
The temporary token was revoked, its environment secret removed and bootstrap
activation disabled. The npm Trusted Publisher now identifies this repository's
`release.yml` without an environment, with direct publishing allowed. Its first
ordinary OIDC publication remains required to validate that connection; the
deprecated `0.0.0` is not a supported release.
The catalog pins its original approved tree/SRI and the exact scoped provider
placeholder SRI; the same existing-only flow below applies with its own original
source/invocation and scoped package tag. No new operator mode is introduced.
Its catalog `providerPlaceholder` pins version/SRI; `recovery` pins original
`sourceCommit`, `runId` and `runAttempt`, alongside the existing approved artifact.
Full record plus bounded two-file archive
qualification precedes history classification in bootstrap and ordinary release;
`stub: true` or the `0.0.0-stage` spelling alone grants no exception. Only this
catalog-pinned placeholder may use the format adapter: authenticate original SRI,
bound gunzip to 16 KiB and 512-byte alignment, then append two zero tar end blocks
solely to an inspection copy for the unchanged strict codec. Every complete
extent must fit the original 2,560 bytes and the maximum end must equal its
length; the view is never persisted, published or substituted for original bytes.
This is not generic missing-end-block tolerance. The existing CI Input Proof
predecessor policy remains separate and unchanged.

Dispatch the existing `bootstrap` operation only after fresh green required CI,
current-main proof and protected token-window/environment review. Catalog-selected
`prepare` output derives `existing-artifact-only`; there is no operator recovery
switch or missing-version publication fallback. Keep the signed
artifact source on original `67ccfb359fa2112e7a3554576391d4369477f937` and require
its exact signed invocation, run `39774275653`, attempt `1`. Recovery retains
Node projection installation and only
`pnpm --filter @agent-teams/engineering-foundation build` for its verifier codec;
it cannot pack, publish or fall back to publication if `0.0.0` is absent.
Observe availability for at most 180 seconds,
with five-second polling and bounded requests/bodies, before the bounded
install/signature audit with 120-second subprocess limits.

After exact SRI/archive/signature/SLSA source and invocation checks, apply only the
existing guarded deprecation and re-prove postconditions. Reconcile
`stack-toolchain@0.0.0` and its GitHub prerelease at the original source commit;
current-main execution separately authorizes the GitHub write. Unknown history,
changed bytes, a tag targeting the placeholder or unverifiable provenance stops
without publish retry, version deletion or tag movement. Preserve failed-run and
read-only reconciliation evidence rather than relabeling it as workflow success.
At every attempt's terminal state, including failure, immediately revoke the
fresh token, delete the secret and disable activation before investigation or
Trusted Publisher setup. Only after complete canonical proof may the separate
interactive Trusted Publisher setup proceed; ordinary Changesets/OIDC then owns
supported `0.1.0` publication.

The bootstrap workflow installs and runs package operations exclusively in the
clean Node/pnpm projection. Its package commands inherit explicit
`GIT_DIR`/`GIT_WORK_TREE` bindings to the checked-out source repository, so the
projection cannot acquire Git authority by ascent and the recorded package tree
continues to identify the original tracked source tree.

Ordinary `published-compatibility:e2e`, including CI and `pnpm verify`, checks
bootstrap baselines, pinned old Foundation transaction barriers, published
document authoring, and scaffolding compatibility at their unchanged public
operation boundaries. These historical observations do not claim old CLI
startup or rendered process-output compatibility; see the
[exact qualification scope](development/quality-gates.md#historical-published-operations).
It explicitly defers current
public Docs completion: npm publication may precede the Git tags and GitHub
releases that the ordered publisher must reconcile. To require current public
completion explicitly, run `pnpm published-compatibility:e2e --require-public-docs`.
That opt-in fails closed for unavailable coordinates or any failed public gate.
`release:publish` retains the required `public-docs-release:e2e` after the ordered
publisher and GitHub reconciliation.

Its readonly baseline pass keeps unchanged source manifests at their historical
bootstrap version on the existing skip path. When a generated release manifest
contains a supported CI Input Proof successor, that same pass must use the exact
`0.1.0-rc.0` predecessor authority above before `pnpm verify` can pass; it does
not turn compatibility evidence into publication authority or weaken any
unrelated package baseline check.

The ordered release command does not complete after npm publication alone. Its
final required phase resolves the canonical public Docs Protocol coordinates and
installs docs-only plus docs-and-MCP profiles through both npm and pnpm in fresh
disposable repositories. It also requires each canonical coordinate to own its
exact `latest` tag and SHA-512 integrity, verifies both npm signature and SLSA
provenance statements in one disposable npm audit, and binds the stable Git tag
and read-only GitHub release observation to the shared provenance commit.
Missing coordinates or any failed supply-chain, installed CLI, or MCP flow
leaves the release run failed and blocks completion evidence.

## Current stable procedure

### Native public API baseline transition

The TypeScript 7 adapter uses the closed, reviewed transition in
[`scripts/native-public-api-migration/intent.json`](../scripts/native-public-api-migration/intent.json).
Its exact B-to-A comparison and archive origins are documented in
[public API compatibility](architecture/public-api-compatibility.md#release-qualification-remains-required).
Feature PRs retain the original release-owned baseline bytes. They qualify the
transition separately while preserving the entire ordinary tool-mismatch
report and its exit code.
Explicit report destinations require an existing parent directory; the driver
creates each report exclusively at its checked canonical path outside the source checkout.

The declaration-data realization was replaced after full-CI run
[`39181417326`, attempt 1](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/39181417326)
on `f6b84384cd36611c3732b8f9803e2fd88a9a9571` rejected the newly added research
lock's unused legacy `sprintf-js` runtime dependency under
[GHSA-hp3w-g68c-fv3c](https://github.com/advisories/GHSA-hp3w-g68c-fv3c).
The successor lock installs the eight required external declaration packages
with lifecycle scripts and optional native bindings omitted. It does not install
the legacy extractor runtime. A separate fresh public npm `11.19.0` signature
audit authenticates exactly the seven published archive subjects, their reviewed
SHA-512 integrities and publication commits; their original manifests remain
unchanged. This signature-subject namespace is not a complete historical runtime
installation. The eighth archive retains its exact protected-main qualified RC
origin. All old inputs remain in Git history. The actual native observation
rechecks every archive, original configuration, baseline and declaration input;
all 26 released entrypoints and the complete 256-change extractor comparison
remain unchanged. The dependency-review policy is unchanged.

After the reviewed source and intent reach `main`, the existing Release workflow
runs Changesets version preparation and the private `apply-version` command.
That fixed owner driver delegates to the same
[public native transition operation](reference/public-api-native-transition.md)
used by consumers; its private callback preserves the immediate protected-run
and source fence. The content request grants no authority.
The pinned Changesets action resets `changeset-release/main` to the processed
main SHA before this command. The driver checks the actual current run attempt,
repository, workflow, event and fresh main ref, then requires that exact checkout
HEAD, unchanged index and only admitted Changesets metadata. The existing
release file/content policies remain in force. Every committed old baseline
must match the reviewed B bytes. Version, API and artifact checks finish before
any baseline is written, and the run/main/source snapshot is rechecked at the
write boundary.

The named transition replaces all eight typed anchors, including unchanged
same-version surfaces that the ordinary promoter normally skips. Its writer
keeps exact physical preimages and accepts only the reviewed B or exact native
postimages during typed replay. Preexisting ordinary artifact-baseline dirt is
not admitted by the private driver. After an interruption that reached artifact
writes, rerun the existing Changesets workflow from its clean main reset; do not
manually continue from that dirty checkout. Existing generated release-PR
metadata checks, fresh-parent binding and full CI remain mandatory.

Once the committed baseline set has migrated, the version command uses the
ordinary typed/artifact promoter with its existing guards. Neither a local
qualification report, environment variables nor the input record authorizes
workstation writes. GitHub Free does not provide required-workflow source
attestation; live run and main observations retain the repository's existing
main trust boundary and do not supply cryptographic proof of hosted execution.

### Private Markdown distribution

Document Authoring keeps its maintained parser dependencies in the source
manifest. The shared `scripts/markdown-publication.mjs` projection bundles only
its private Markdown adapter in disposable post-build packages. Clean pack,
registry qualification, protected publication, publint, and native package type
qualification use that same projection; ordinary builds never rewrite the
source package.

Before hermetic staging, acquisition uses npm with lifecycle scripts disabled
and empty authentication configs. Original pnpm-lock v9 identities authenticate
each archive by SHA-512. Cached archives are reverified; the build has no network
fallback. Resolution uses a private archive-derived dependency snapshot rather
than installed package metadata. Each clean stage rebuilds independently.

The projection rejects surviving parser imports and public declaration references
before removing runtime dependency entries and unreachable private declaration
maps. All first-party packages, AJV, and YAML stay external. Archives retain full
upstream notices, a CycloneDX 1.6 SBOM, and a source-lock/input/output digest proof.
The packaged lock digest covers only the canonical Markdown snapshot closure;
the complete source-lock digest is retained in a sibling build receipt outside
the packed payload. Unrelated monorepo lock edits must not change an unchanged
published version's archive.
Embedded components still require upstream vulnerability review and lock upgrades;
fewer installed packages does not mean fewer third-party components.

When updating the parser or bundler, use the normal source catalog/lock workflow
and rerun package qualification. Unsupported lock references, platform-conditional
archives, missing licenses, and changed archive bytes fail closed. Do not fix
these failures by editing generated notices, weakening integrity checks, or
removing dependencies from the source manifest.

### Public managed registry canary

After the pre-registration registry E2E has proved all five packages and the
candidate is explicitly registered in the central Cohort registry, dispatch
`Public managed registry canary` from the exact protected-main integration
commit. Supply that commit as `expected_commit`, the Cohort ID as `cohort_id`,
and the exact current protected-main revision of `agent-teams-ai/.github` as
`authority_revision`. Trusted code reads and schema-validates the registry at
that immutable revision, selects the registered generation 2 or 3, and projects
the single canary-eligible record. Generation 3 requires a `QUALIFIED` or `CANARY`
record whose canary repository set includes the workflow's actual GitHub
repository ID. Consumer-specific Cohorts use their own repository qualification
route and evidence. The workflow has read-only repository permission, receives
no secrets or OIDC authority, and never publishes, deprecates, unpublishes, or
moves a dist-tag.

The private builder profile is installed and built separately with admitted Node
26.12.1 and pnpm 11.28.10. The read-only public canary uses Node 24.21.0 for a
historical generation 2 cohort, or Node 26.12.1 for a generation 3 cohort under
policy 3.3.0. The workflow selects that runtime from the registered record and
rejects other generation 3 policy versions. A historical cohort is never checked
through Bun, and the builder Node is never substituted for the selected public
runtime.

The canary installs exactly Foundation, Docs Protocol, and the managed adapter as
three roots in fresh npm and pnpm projects; Repository Mutation and Document
Authoring must resolve only as their exact transitives. It cryptographically
verifies npm signatures, records each package's SLSA provenance commit and its
ancestor relationship to the integration commit, and re-observes `latest` and
SRI. On the disposable pnpm lockfile, qualification v3 first observes the actual
runtime closure digest and then admits the same trusted Cohort generation.
The generation 2 path produces managed-state v2; generation 3 produces
managed-state v3 and binds its receipt to the observed Node 26.12.1, pnpm 11.28.10,
and Linux x64 tuple. Both validate the state against the installed schema without
running a real consumer or mutation flow. Cohort authority remains exactly these
five packages and continues to reject MCP in its npm and pnpm closures.

The documentation release claim covers the five Cohort packages and one separate supporting precondition:
`@agent-teams/docs-protocol-mcp@0.2.2`. The canary selects its exact version from the release-owned package projection. A fresh npm consumer pins that package
beside the Cohort's exact Docs Protocol coordinate. The gate requires the MCP
version to own `latest`, captures and validates its registry lock and SHA-512
SRI, verifies its npm signature and SLSA provenance, proves the provenance
commit is an ancestor of the integration commit, and checks the downloaded
tarball inventory. Only after those checks does it start the installed stdio
server, validate the three read-only tools, execute them against a disposable
fixture, prove the fixture tree is unchanged, and require a clean shutdown.

A separate portable-only install proves that core does not resolve the managed
adapter. Tarball path/alias checks and bounded hostile policy cases fail closed.
The retained JSON artifact is the sole canary receipt; it represents the five
Cohort packages and the separate supporting MCP precondition, and its canonical
SHA-256 digest covers every field except the digest itself. A successful canary
is release evidence, not permission to modify a real consumer.

Release-candidate waves use committed Changesets prerelease state with the exact
`rc` tag. Changesets remains the sole version and changelog authority, but the
publish step is deliberately ordered rather than delegated to concurrent
workspace publication. It packs every reviewed artifact and derives the
publication order by topologically sorting the exact internal dependencies from
the reviewed workspace manifests. The projection must equal the closed
package DAG owned solely by `scripts/publishable-packages.mjs`.
[ADR-0043](decisions/0043-new-only-portable-documentation-package-boundary.md)
retains the documentation package boundaries; CI Input Proof is an independent
source package outside that documentation Cohort. Its `0.1.0-rc.0` registry
adoption is complete, and the narrow predecessor policy above governs ordinary
successors as recorded in
[CI Input Proof source admission](development/ci-input-proof-admission.md).
The opt-in Feature Module Standard package is a second independent source
package outside that Cohort, admitted by
[ADR-0062](decisions/0062-feature-module-standard-package-admission.md); it has
only the deprecated bootstrap `0.0.0` registry version. Its reviewed bootstrap
integrity and package tree remain in the historical catalog; the runner and its
first supported `0.1.0` release pass the normal release gates.
The dependency-free `@agent-teams/release-checks` is an independent source
package outside that Cohort, admitted by
[ADR-0068](decisions/0068-release-checks-package-admission.md). Its source
manifest is `0.0.0` with minor Changesets intent; the
[admission record](development/release-checks-admission.md) distinguishes its
current source, installed qualification and pending publication. Its exact
Ubuntu writer tree/SRI received retained content review on 2026-10-23 and is
approved in the bootstrap profile. Adding it to the closed catalog blocks
**every ordinary Foundation publication** until the existing protected
namespace bootstrap has reviewed approval and the immutable deprecated
`0.0.0` baseline. Required interactive npm readiness was blocked at preflight,
and source admission subsequently merged through PR421. That merge does not
prove interactive readiness or authorize bootstrap. The latest reviewed writer
identity is recorded in the admission note. Final-head/current-base full CI must reproduce that approved archive
under the current writer inputs before merge; the retained earlier run does not
qualify the integrated source. Require fresh protected-main CI after merge before creating its timed
credential. Provision no short-lived token or bootstrap enablement early.
An internal package is declared once, as `workspace:*`. The one exception is an
optional peer caret range (`peerDependencies` `workspace:^`, or an explicit stable
minimum such as `workspace:^1.8.0`, or explicit stable caret branches such as
`workspace:^1.8.0 || ^2.0.0`) together with the workspace
link that builds and tests it (`devDependencies` `workspace:*`); the pair counts as
one edge for the closed DAG. The symbolic caret publishes as `^<workspace version>`;
explicit stable caret branches retain their declared range and require the actual
workspace version to satisfy at least one branch. Floating, partial and prerelease
branches reject. FMS supports Foundation `^1.8.0 || ^2.0.0`: packed Node
qualification runs against both the current qualified Foundation archive and the
exact published `1.8.0` with strict peers, using the same public source and budget
checks. Pure FMS entries are also checked without Foundation. The current exact
development dependency still changes packed bytes and requires an FMS release.
The pinned Changesets configuration preserves an explicitly selected dependent
release when the peer update stays within that range. An out-of-range update
still triggers the planner's compatibility bump and requires review of release
intent; the existing Changeset coverage tests exercise both cases through the
installed planner. This keeps the initial Foundation 1.8.0 and FMS 0.1.0 train
from becoming an unintended FMS 1.0.0 release. The Foundation 2.0.0 workflow
schema artifact change leaves the public source graph and ratchet contracts used
by FMS unchanged; its explicit compatible-window Changeset selects FMS 0.2.0.
No second hand-maintained package list or release order is authoritative.
Publication uses the resulting order under the final `rc` or `latest` tag with
npm Trusted Publishing and the npm version
bundled by the pinned Node runtime. No npm token is stored. Immediately before
each npm write, the live protected
`refs/heads/main` must still equal the run's exact `GITHUB_SHA`; an older run may
inspect and reconcile an already-published exact pair but cannot publish a
missing version after `main` advances. A current exact-main run may publish a
missing Docs Protocol patch against an already-published Foundation version only
after proving the local Foundation tarball, complete manifest, final tag,
cryptographically verified provenance, and protected-main ancestry. Only after
npm exposes the exact SRI, tarball manifest,
trusted provenance, source repository, workflow and commit does it run npm's
cryptographic signature and attestation audit. Release authority is derived
only from the exact SLSA statement inside that npm-verified Sigstore bundle,
including package subject, tarball SRI, repository, workflow, ref and commit.
Separately fetched registry attestation data is only supplementary and must
agree with the verified statement. Only a clean exact-package signature result
permits the next package in topological order to publish under the same final
tag. Every package must pass the same audit before Git tags or GitHub releases
are reconciled. For every dependency edge, the publisher requires the upstream
package's `published_at` to be no later than the downstream package's timestamp.
After all signature checks it re-reads every exact tarball, final tag, SRI and provenance before
creating any GitHub release. The short interval where only Foundation's final
tag has moved is non-authoritative: consumer admission starts only after the
exact package graph receives its external artifact qualification.

A repository gate discovers every non-private direct package under `packages/`
and requires the same package names in the existing public API compatibility,
publishable-package, and registry artifact-qualification authorities. The gate reads
those owners directly; it is a completeness contract, not another package list
or release dependency graph.

The ordered publisher also owns idempotent Git tag and GitHub release
reconciliation. The Changesets action's built-in GitHub release creation is
disabled because concurrent workspace publication is not retry-safe. Existing refs and
releases are reused only when their commit, prerelease flag, title and exact
Changesets changelog body match. A partial boundary is completed on retry.
Later `main` commits accept only package provenance from a verified protected-main
ancestor and require intact final tags. An already-published exact graph performs
no npm writes and emits no `New tag:` lines. A current exact-main patch may reuse
already-proven dependencies and publish only the missing dependency-closed set in
reviewed topological order. It emits one parser-compatible line for every package
completed by the current provenance commit after all npm and GitHub postconditions
have converged.

A partial retry never uses `npm dist-tag`, overwrites or unpublishes an
immutable npm version. It may skip an existing version only when its SRI,
complete packed manifest and trusted source provenance exactly match the local
reviewed artifact. A later exact protected-main run may publish a partial
release's missing dependency-closed set only after every existing dependency
passes the reusable-artifact proof. Before the first publication, every exact
package state is inspected; a graph with a published package whose required
upstream dependency is missing is quarantined without filling that upstream
hole. A timeout, 5xx,
unknown publish result or temporarily missing version is retried only as a
read-only registry observation. Persistent uncertainty fails closed. Any
identity mismatch requires quarantine/deprecation and an explicitly reviewed
new version; no further publication or GitHub release reconciliation occurs.
Contradictory, mixed or unknown prerelease state still fails before npm
publication, and an RC cannot move `latest`. Returning to stable publication
requires a separately reviewed Changesets prerelease-exit change.

Registry visibility after one npm publication invocation has a separate
15-minute monotonic elapsed deadline. Metadata, tarball and attestation requests
and their response bodies share the remaining observation budget; each request
also retains its 10-second bound. A reply returned at or after the deadline is
rejected, including a late `present` reply. The wait only observes: it never
issues another publish. A zero npm exit is reported as acknowledgement, followed
by separate visibility, cryptographic verification and reconciliation records;
constructed records include the coordinate, stage, status and elapsed time,
without raw npm/provider output or configuration.

This budget addresses observed late convergence, not an npm availability
guarantee. [Release run `39451813115`](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/39451813115)
first exhausted its visibility wait for
Document Authoring `0.3.3`, then for Foundation `1.10.2`; in both cases the
qualified immutable artifact became visible after the attempt had failed. The
npm signature audit retains its independent six-minute deadline and requests
fresh metadata with `--prefer-online`. It retries the exact package attestation
E404 or a successful audit whose `invalid`, `missing` and `verified` arrays are
all empty. Every other result must pass the complete cryptographic checks
immediately. The audit keeps the 120-second subprocess bound and forced termination. The Release job remains bounded to 60 minutes overall;
ten worst-case visibility waits need not fit in one run. A failed partial
train still requires fresh state review and exact immutable reuse before an
owner-controlled continuation; availability alone does not complete the
GitHub reconciliation or required public consumer qualification.

### FMS 0.4.0 forward recovery

Release run [`45279346093`, attempt 1](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/45279346093)
published FMS `0.4.0` from protected commit
`5d1d6417e830e9773f55bea32062583176368759`, then refused it before the next
publication because its registry attestation contained only the npm publish
statement. The version metadata advertised SLSA, but both the literal advertised
endpoint and the publisher's encoded endpoint lacked that statement. The pinned
npm `11.19.0` audit verified the publish bundle; the unchanged source-provenance
admission rejected the missing SLSA bundle. This is missing proof, not evidence
of a different source identity or a confirmed transient registry incident.
The [retained refusal evidence](research/evidence/fms-0.4.0-publication-refusal-2026-11-23.json)
preserves the failed run, immutable artifact identity and observed proof.

The forward recovery Changeset selects a new FMS patch with the same public API
and runtime behavior. It does not overwrite, unpublish or deprecate `0.4.0`, and
it does not change release guards. Official version planning and the protected
source and generated release PRs must prove the exact version impact. Previously
qualified packages from `5d1d6417` may be reused only after the ordinary complete
artifact and cryptographic checks prove their protected-main ancestry. The
FMS-only recovery left the unpublished `stack-toolchain@0.3.0` unchanged.
Subsequent fresh packed pnpm qualification found that the parser's ranged
visitor-keys dependency could resolve outside the qualified `8.73.0` scope
cohort. A separate normal Stack patch Changeset adds the artifact-owned exact
visitor-keys pin; official versioning must select its new patch and qualify the
complete resulting graph. Neither recovery intent nor a merged version PR proves
publication: both new artifacts still require normal OIDC publication,
source-bound SLSA, final tags and consumer qualification.

### Foundation 4.3.0 forward recovery

Release run [`48479323666`, attempt 1](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/48479323666)
published Foundation `4.3.0` from protected commit
`f8ad507ab96e580c441dac9821374864431bc3f4`. Its public archive matched the
qualified candidate, but the unchanged signature gate refused the incomplete
attestation witness before FMS `0.4.13` publication or GitHub reconciliation.

The [original npm diagnostic](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/48483386804)
used the same Node `26.12.1` and npm `11.19.0`. The audit returned exit zero,
empty `invalid` and `missing` arrays, and one exact Foundation entry containing
one verified SLSA bundle and no npm publish bundle. A
[separate raw endpoint observation](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/48485570611)
received identical SLSA-only bodies from the literal advertised and encoded
publisher URLs. This observation did not perform new cryptographic verification.
The [retained refusal evidence](research/evidence/ef-4.3.0-publication-refusal-2026-12-10.json)
preserves the immutable artifact identity, exact verified target bundle,
original audit hash and both diagnostic artifact identities. Missing proof
establishes neither a confirmed transient registry incident nor artifact tampering.

The normal recovery Changeset requests a new Foundation patch and an explicit
FMS patch with the same public APIs and runtime behavior. FMS needs its own
version because its exact packed Foundation development dependency changes;
the existing compatible optional peer range remains unchanged. The official
installed Changesets planner determines the actual new versions and must prove
that unrelated packages are unchanged. This recovery does not overwrite,
unpublish or deprecate Foundation `4.3.0`, or change any release guard.
The new Foundation artifact must pass the complete ordinary proof before FMS
publication; final tags and external consumer qualification are still required.

Every pull request that changes a published package must include a normal
Changeset. CI enforces this with the official `changeset status` command against
the pull request's exact base commit. Repository-only tests, CI configuration,
and internal documentation remain release-neutral unless they change a
published contract or package artifact.

The release owner is `@777genius` (the repository's CODEOWNERS identity).
Generated release commits must have both raw Git author and committer exactly
`iliya <iliyazelenkog@gmail.com>`. The Release job configures and verifies local
Git identity, supplies those four identity variables only to Changesets, and
sets `setupGitUser: false`; the pinned action retains its default `git-cli` mode.
This changes neither the publishing credential nor external human authorship.

A Changesets PR created by `github-actions[bot]` is an **automation staging PR**,
not an external human contribution and never a merge candidate. The freshness
guard rejects it even when its source commit has the owner identity. Binding
fails and the dependent attester cannot publish successful required statuses.
The organization disables `GITHUB_TOKEN` pull-request creation and approval.
Changesets pushes `changeset-release/main` before attempting to create a PR, so
the expected creation-denied run may leave a generated branch with **no PR**.
Inspect the complete generated diff, raw author/committer identity and exact
head through `gh`. Open a fresh owner PR on that branch, with a reviewed body
file that explicitly says release metadata is awaiting the current-input rerun:

```bash
repo=agent-teams-ai/engineering-foundation
release_run=<failed-release-run-id>
generated_head=$(gh api "repos/$repo/git/ref/heads/changeset-release/main" --jq '.object.sha')
gh api "repos/$repo/compare/main...$generated_head" > release-generated-diff.json
# Inspect every changed file and the complete diff; API patches can be truncated.
gh api "repos/$repo/commits/$generated_head" --jq '{sha, author: .commit.author, committer: .commit.committer}'
test "$(gh api "repos/$repo/git/ref/heads/changeset-release/main" --jq '.object.sha')" = "$generated_head"
gh pr create --repo "$repo" --base main --head changeset-release/main \
  --title 'chore: version packages' --body-file release-body.md
# Each read must succeed; an API error must not compare as two empty strings.
current_main=$(gh api "repos/$repo/git/ref/heads/main" --jq '.object.sha') &&
processed_head=$(gh run view "$release_run" --repo "$repo" --json headSha --jq '.headSha') &&
printf '%s\n%s\n' "$current_main" "$processed_head" | \
  awk 'length($0) != 40 || $0 !~ /^[0-9a-f]+$/ { exit 1 } END { if (NR != 2) exit 1 }' &&
test "$current_main" = "$processed_head" &&
gh run rerun "$release_run" --repo "$repo" --failed
```

The pinned Changesets action selects and updates an existing owner PR rather
than creating another. Binding and attestation must use its current number and
head. If `main` advanced, do not rerun stale generation; use the next
push-triggered Release run. If the generated branch is absent, fix generation
before opening any PR. A denied creation is not publication success.

If an older Bot staging PR exists, close it and retain its branch. Owner adoption
uses the same generated branch and bytes:

```bash
repo=agent-teams-ai/engineering-foundation
staging_pr=<staging-number>
release_run=<failed-release-run-id>
gh api "repos/$repo/pulls/$staging_pr" > release-staging.json
jq '{number, user, title, body, base, head}' release-staging.json
gh pr diff "$staging_pr" --repo "$repo"
jq -er '.base.ref == "main" and .head.ref == "changeset-release/main"' release-staging.json
jq -r '.body' release-staging.json > release-body.md
test "$(gh api "repos/$repo/pulls/$staging_pr" --jq '.head.sha')" = "$(jq -r '.head.sha' release-staging.json)"
# After reviewing body, base, exact head and complete generated diff as the owner:
gh pr close "$staging_pr" --repo "$repo" # retain the generated branch
gh pr create --repo "$repo" --base main --head changeset-release/main \
  --title "$(jq -r '.title' release-staging.json)" --body-file release-body.md
# Rerun only while the processed run still matches main. Otherwise use the
# next push-triggered Release run to regenerate and bind current inputs.
# Each read must succeed; an API error must not compare as two empty strings.
current_main=$(gh api "repos/$repo/git/ref/heads/main" --jq '.object.sha') &&
processed_head=$(gh run view "$release_run" --repo "$repo" --json headSha --jq '.headSha') &&
printf '%s\n%s\n' "$current_main" "$processed_head" | \
  awk 'length($0) != 40 || $0 !~ /^[0-9a-f]+$/ { exit 1 } END { if (NR != 2) exit 1 }' &&
test "$current_main" = "$processed_head" &&
gh run rerun "$release_run" --repo "$repo" --failed
```

Use the owner's authenticated `gh` session, never a PAT or App secret in the
workflow to impersonate the owner. Do not hand-edit versions or changelogs.
Rerunning failed jobs repeats the release phase; Changesets must select the
open owner replacement, and binding must revalidate its current generated head.
If regeneration updates that head, review its new diff and wait for fresh checks.
An attester rerun carrying the old staging PR number cannot adopt a replacement.
Leave external contributor PRs untouched. Already published release #355 and
its artifacts are immutable; this procedure applies to future releases.

The separate trusted premerge policy requires `commit-author-identity` on the
observed PR head from GitHub Actions (integration `15368`). It must reject Bot
PR authors, inspect the complete current-head commit list through read-only APIs,
reject bot/GitHub commit authors and incorrect owner identity, preserve external
human authors, and re-read the head before success without executing PR code.
Its central reusable workflow and pinned consumer callers require separate
qualification and activation; this release guard does not establish that gate.
Native metadata restrictions failed an actual TEST rebase merge and are only
supplementary, unproven posture, never proof of identity enforcement.

The generated release pull request is accepted only when its single release
commit is based directly on the exact `main` revision processed by the Release
workflow. Every package Changeset present at that revision must be consumed, its
summary must appear in the generated changelog, and the `# Releases` section of
the pull request body must exactly match that changelog entry. The attester
checks this evidence both before dispatching exact-head CI and immediately
before publishing successful required statuses. A newer push to `main` or a
release-head update therefore fails the old attestation until the next queued
Release run regenerates the pull request. Protected `main` also requires the
pull request branch to remain current, closing the final merge race after
attestation.

The attestation job provisions the repository's pinned Bun and Node versions,
then installs the actual tracked Bun source worktree with dependency lifecycle
scripts disabled before running its local evidence validators. A dependency bootstrap failure is
therefore an attestation failure and retains the same fail-closed status path.
After Changesets creates or updates the release pull request, the release job
polls for a bounded period until the owner PR, remote release branch, PR number,
base, head, current `main`, generated-file allowlist, and freshness proof agree.
It rechecks that tuple before exposing it to the attestation job. The attester
then binds both its initial and final checks to that exact number, base, and head.

Publication packages accepted implementations; it does not activate a capability
inside any consumer. Consumers retain exact pins and adopt a capability in a
separate reviewed change after its consumer-owned gates pass.

`node tools/release-profile.mts version` runs `release:version` through the
Bun-installed tracked source worktree. Versioning, declaration builds and native
baseline promotion finish before `bun.lock` refresh and creation of the isolated
Node projection for `pnpm-lock.yaml`. This ordering keeps a disposable repository
copy out of native extraction's bounded repository inputs. Both locks refresh
before the Changesets action commits the resulting Git tree. The route preserves the root
`packageManager`, source Git authority, and complete version/changelog output.
The release-file guard admits a modified `bun.lock` only when its exact Git blob
bytes equal the base lock with the validated public workspace versions replaced
in the pinned Bun serializer's canonical entries. Every other lock byte remains
unchanged. A source package consumed independently through an exact root registry
development pin must retain that unique canonical registry selection and SHA-512
integrity, without a workspace entry; its source release permits no registry edits.
Adding or removing a lock, format changes, dependency graph or integrity changes
fail closed. Version-only releases must preserve `pnpm-lock.yaml` unchanged.
The guard reads regular mode-100644 Git blobs and needs no dependency install.
`release:version` rebuilds declarations and invokes `public-api-promote-release`.
Promotion requires a newer sufficient package
version and accepted evidence for every breaking fingerprint. Existing API
baselines are mutable only in `changeset-release/main`; first-time baseline
creation is allowed during capability adoption only for a declared package at
exact version `0.0.0` with a minor or major Changeset. That bootstrap extracts
the real declarations and uses create-no-replace publication; missing baselines
for any later version fail closed. Multi-package promotion is validation-first
and replay-safe after a partial process failure: an unchanged already-promoted
package is skipped, while same-version API drift fails closed.

The Changesets publish route prepares a fresh Node/pnpm projection from the
current source tree, performs its frozen install and build, then executes the
existing ordered `release:publish` gate there with explicit source Git authority.
Both Changesets routes bind pnpm to the qualified setup step's physical executable.
The pinned Changesets action revision,
`setupGitUser: false`, owner identity, npm 11.19.0, Node 26.12.1, OIDC,
environment, ordered publication, artifact, and consumer gates remain unchanged.

The organization and Foundation disable GitHub Actions pull-request creation
and approval. Changesets may push the generated branch and update an existing
owner PR. When no PR exists, the owner follows the inspected-branch procedure
above; do not enable Bot PR creation or add an impersonating credential.
All workflows still receive read-only permissions by default, and the foundation
release workflow requests only the permissions it needs. Pull requests created
with `GITHUB_TOKEN` are not guaranteed to emit another workflow event. The
attester therefore waits briefly for one unique attempt-1 `pull_request` CI run
bound to the exact repository, PR number, base, head, branch, workflow path, and
Actions URL. It reuses that run when present instead of launching a duplicate
full suite; otherwise it explicitly dispatches read-only CI against the generated
release branch. Pull request and dispatched CI use event-separated concurrency
groups, so the fallback cannot cancel required PR CheckRuns.

GitHub does not attach manually dispatched checks to the pull request's
required-check rollup. The attester verifies the selected run again while waiting
and immediately before publishing its real conclusions as `check`,
`windows-check`, and `macos-qualification` commit statuses. The other canonical
required contexts remain the CodeQL-owned `CodeQL` and `analyze` checks. The
release attester fails closed on ambiguous
selection, a rerun attempt, a terminal approval-blocked run, changed provenance,
an unexpected PR, forbidden diff, missing result, timeout, head change, or failed
conclusion.
Independent review is recorded in the pull request and is not
self-attested into a repository status. The obsolete `ReviewGate` workflow and
required context were retired when repository governance decoupled hosted review
from ReviewRouter OAuth. The stable required contexts remain `CodeQL`, `analyze`,
`check`, `windows-check`, and `macos-qualification`; each applies to the exact
pull-request head. The Changesets action does not receive status or Actions write
permission, and no release-branch code runs with write credentials. If automatic
pull request creation is unavailable but the generated branch exists, the owner
opens the replacement on `changeset-release/main` using the same review procedure.
If generation failed, restore that release phase before creating a replacement.
Never weaken branch protection or publish from a workstation to work around the
policy.

Before every publication:

- verify that the repository still satisfies the independent merge-authority
  prerequisite in the security baseline; the one-writer bootstrap profile is
  not valid after another writer or merge automation is enabled;
- build from a clean checkout;
- run lint, typecheck, tests, publint, and the native archive package type gate;
- pack the real tarball;
- install it into an isolated consumer;
- verify public exports, CLI startup, and package self-check;
- verify that local tarball overrides are rejected as registry provenance;
- verify development-only dependency placement;
- reject unexpected or sensitive package contents;
- pass the hermetic npm-compatible registry publish/install artifact qualification;
- rerun the hardened qualifier with the exact pinned Buf `FILE` policy;
- retain the CI-generated SPDX JSON SBOM and npm Trusted Publishing provenance
  as separate supply-chain evidence.

The exact generated release PR must pass the protected cross-platform repository
checks before merge. A fresh publish runner builds the reviewed sources once to
materialize package artifacts. `release:publish` does not repeat the full
repository suite on the same reviewed artifact tree; it then runs the
release-only pinned Buf capability qualification, hermetic registry artifact qualification,
published-version compatibility checks, and ordered publication.
The registry artifact qualification starts an isolated
npm-compatible registry with no uplinks, publishes the packed package and its
runtime dependency closure, installs by exact version, and verifies registry
metadata, lockfile integrity, CLI startup, and public imports.

The test suite also exercises the production operation lock across real child
processes, including live-owner rejection, dual-reclaimer serialization, and
ownership-fenced recovery after a same-host owner is killed. Published-version
compatibility qualification installs the pinned npm 0.11 package and proves that a current v2
transaction barrier blocks its recover, attach, and detach mutations without
changing consumer evidence. Mutation-boundary recovery remains covered by
deterministic state fixtures. Windows does not claim POSIX-equivalent hard
power-loss durability because Node cannot portably fsync directories there.

### Concrete artifact inventory preparation

`package.public-api-compatibility` also inventories concrete wildcard members and
exported JSON Schemas. Package selection comes from the existing public API
configuration. Records use the stable
`architecture/public-api/<package-local-name>.artifacts.json` anchor, alongside
the unchanged typed API baseline. MCP has no wildcard exports and needs no
artifact sidecar; its typed API baseline remains required.

Initial fixation is an explicit release preparation operation:
`node scripts/prepare-public-api-artifact-baselines.mjs <request.json>` emits
proposals without writing admitted baselines. The request supplies `consumerRoot`,
`temporaryRoot`, and `archives`: exact package name/version, archive path, SHA-256,
SHA-512 integrity, source commit, supported status, and retained
`verifiedProvenance` receipt. This offline operation verifies receipt bindings;
the release owner's existing trusted signature/provenance verifier owns receipt
issuance. It never downloads artifacts or executes their code. Review proposals
before invoking the same command with `--create`, which permits exact replay but
never replaces conflicting evidence. Bootstrap 0.0.0 is not supported history.

Prepare historical generations separately: Foundation 0.21.0 and Docs Protocol
0.4.1 at 16e19, then the five wildcard packages from cd14. Preserve both archive
identities and bytes, including their differing persisted schema identities.
These records are evidence proposals, not approval of a schema migration or
recovery support window. Current main c1ef metadata releases require observation
of final source and exact archives before release admission; older pins do not
qualify that final artifact set. Never copy an old initial-unreleased sidecar
into supported history.

The inspector reuses the JSON Schema release inspector for closed local refs,
unique IDs and schema compilation. Byte or ID changes and member removals are
breaking; additions are additive. This is a bounded drift check, not proof of
general schema equivalence. Breaking changes require their exact fingerprint,
accepted decision and sufficient version through the existing release policy.
`public-api-promote-release` preflights typed and artifact changes together,
preserves same-version replay, and rejects same-version mutation. Normal checks
fail closed when a required artifact baseline has not been admitted. The release
owner must review and protect new sidecars under the release-owned-file gate
before admitting them; this slice does not modify that separately owned guard.

The compiler configuration accepts valid Draft 2020-12 open prefix tuples
(`strictTuples: false`). This proposed integration correction is needed by the
already released scaffold receipt's `appliedOperations` schema. AJV's other
strict checks, IDs, local refs, formats, and prefix/tail instance validation remain
in force. It changes no historical schema bytes or wire identities.

### Initial npm publication failures

The ordered publisher records a sanitized initial failure before reconciliation
and retains it in any reconciliation failure. Diagnostics retain allowlisted npm
or process error codes, numeric exit status and known signals; raw stdout,
stderr and exception messages are omitted because they may contain credentials.
Local npm refusals (`ENEEDAUTH`, `EUSAGE`, `EPRIVATE`), failure to spawn npm
(`ENOENT` or `EACCES` with no child PID), and failed archive/live-main checks
before invocation stop immediately. These prerequisite failures retain their known
archive-verification or protected-main diagnostic; arbitrary provider exception
text remains omitted. Authorization, permission and provenance
configuration should be investigated using that initial diagnostic.
Other failures, including HTTP errors, conflicts, timeouts, signals and unknown
errors, use the separate 15-minute elapsed registry visibility deadline with
five-second intervals between observations. They never cause a second publish
attempt. The npm signature audit retains its independent six-minute policy of
73 observations with five-second intervals. Exact integrity, manifest, final tag,
provenance and signature checks remain required before release reconciliation.
An absent registry version alone does not identify the original npm failure.
