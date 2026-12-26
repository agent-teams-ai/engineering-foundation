# Changelog

## 0.5.0

### Minor Changes

- [#551](https://github.com/agent-teams-ai/engineering-foundation/pull/551) [`98bc435`](https://github.com/agent-teams-ai/engineering-foundation/commit/98bc43524249fc408b646508e6713be53630efb1) Thanks [@777genius](https://github.com/777genius)! - Add the `agent-teams-feature-modules` command (`check`, `topology --check`,
  `topology --write`) and `readFeatureProfile` in `./node`, which own the consumer
  profile reader that projects previously copied. Flat profile quality topologies
  now list `applicationRoots` among `packageRoots`.

  The profile is now decoded strictly by both commands: `schemaVersion` 1, at least
  one module, no unknown fields and the digest of the installed standard.

  Migration:

  1. Move `publicApi`, `internalApi`, `compositionContract`, `compositionSurfaces`
     and `testing` under `surfaces` (`public`, `internalApi`, `compositionContract`,
     `compositionSurface`, `testing`).
  2. Remove `featureTests`. A module whose tests have feature owners declares
     `testFeaturesRoot`; then every file in its `testRoots` is checked. Without it
     the module tests are not checked, and nothing asks you to say so. Checking only
     a part of `testRoots` is no longer possible.
  3. Run `agent-teams-feature-modules check` where the local script ran. Keep every
     other check that script started, such as a Consumer Module Standard check, as
     its own command.
  4. Move other imports of the local reader to `readFeatureProfile` from `./node`.
     It returns `{ modules: [{ id, root, sourceRoot, testRoots, config }] }`, where
     `config.surfaces` and `config.moduleComposition` replace the former module
     fields.
  5. Run `agent-teams-feature-modules topology --write` and review the diff, then
     delete the local reader and topology scripts.

  The package now also admits pnpm 12.

### Patch Changes

- [#549](https://github.com/agent-teams-ai/engineering-foundation/pull/549) [`9d39c3e`](https://github.com/agent-teams-ai/engineering-foundation/commit/9d39c3e407507dcd7c1a96a1662f87074dadbc02) Thanks [@777genius](https://github.com/777genius)! - Support Node 26.15.1 and pnpm 12.

  Managed runtime policy 3.4.0 qualifies on Node 26.15.1 and pnpm 12.31.0.
  Consumers may now pin any newer stable Node 26 release and any exact pnpm
  within `>=11.28.10 <13`, so a patch release no longer needs a new Cohort. Check
  and plan also run on macOS and Windows.

  The registry and development-only checks accept pnpm 12 and its separate
  package manager document in `pnpm-lock.yaml`. Local attach and detach still
  need pnpm 11.

  Migration: a managed consumer needs a Cohort qualified with policy 3.4. Move to
  that Cohort, then set `.node-version` to 26.15.1 or newer and choose the pnpm
  version. pnpm 12 needs Corepack 0.34.5 or newer. Published policy and runtime types are now `string` instead of one
  literal version. Code that relied on the literal should compare with the packed
  runtime policy.

## 0.4.17

### Patch Changes

- [#546](https://github.com/agent-teams-ai/engineering-foundation/pull/546) [`a5da4ba`](https://github.com/agent-teams-ai/engineering-foundation/commit/a5da4baa122ae1a6e2c462505d5c03602fdf2d4c) Thanks [@777genius](https://github.com/777genius)! - Add opt-in declarative GitHub CI workflows with one shared cadence generator,
  managed-field drift validation and reviewed YAML rendering. Preserve consumer
  selectors, native payloads, platforms, required names and release ownership.
  Expose the pure `ci-workflow` API and root configuration v4 without changing
  historical schema bytes. Ordinary Draft reopen events cannot displace queued
  explicit qualification; changed head/base work still follows cancellation rules.

  Consumer impact: GM and LMU adoption is tracked in this delivery, using exact
  published pins after artifact qualification. Existing consumers, including the
  maintained starter, do not enable this capability on upgrade. The starter has no
  implicit migration: it retains its current CI until an explicit declaration and
  consumer qualification are reviewed. No change to CMS, product runtime or the
  existing Quality Gate Runner execution contract.

  Refresh FMS's exact development dependency on Foundation in its published
  manifest; the compatible optional peer range and FMS contract stay unchanged.

## 0.4.16

### Patch Changes

- [#544](https://github.com/agent-teams-ai/engineering-foundation/pull/544) [`ff24f5d`](https://github.com/agent-teams-ai/engineering-foundation/commit/ff24f5dfc9f49e27117a4b3a6368a1c8e6fec972) Thanks [@777genius](https://github.com/777genius)! - Prevent repeated scaffolding operations from colliding with retained terminal journal evidence when a process ID is reused. Private evidence names now include a random UUID; published prefixes, completed-evidence paths, and recovery classification remain unchanged.

  Release Feature Module Standard alongside Foundation because its canonical packed development dependency records the new exact Foundation version. Its compatible peer window and runtime behavior remain unchanged.

## 0.4.15

### Patch Changes

- [#541](https://github.com/agent-teams-ai/engineering-foundation/pull/541) [`61e1dba`](https://github.com/agent-teams-ai/engineering-foundation/commit/61e1dba5fa9ac80f253cd59c6443c834e1b16baa) Thanks [@777genius](https://github.com/777genius)! - Recognize a single direct, package-contained `file:...tgz` development dependency
  as a declared external package in the strict source-dependency inventory.
  Preserve runtime, package-allow, workspace, alias and mixed-declaration guards.
  This declaration classification does not validate or execute an archive; its
  immutable installation and native qualification remain the artifact owner's work.

  Advance Feature Module Standard with the same release because its canonical
  packed manifest records the exact Foundation development dependency. Its
  implementation and optional peer compatibility window remain unchanged.

## 0.4.14

### Patch Changes

- [#538](https://github.com/agent-teams-ai/engineering-foundation/pull/538) [`0b4a046`](https://github.com/agent-teams-ai/engineering-foundation/commit/0b4a046cc7831172f24499ee463473c13580f4aa) Thanks [@777genius](https://github.com/777genius)! - Publish a new Foundation patch with unchanged public API and runtime behavior
  after the preceding publication lacked the required complete npm attestation
  witness. Preserve the existing immutable version and release verification guards.

  Release FMS with its exact packed development dependency on the new Foundation
  artifact, retaining the existing compatible optional peer range and public API.

## 0.4.13

### Patch Changes

- [#536](https://github.com/agent-teams-ai/engineering-foundation/pull/536) [`c4641fb`](https://github.com/agent-teams-ai/engineering-foundation/commit/c4641fb3a304e42bba7c4e8ad29f9c32fbe06cb6) Thanks [@777genius](https://github.com/777genius)! - Add Rust `.rs` files to native source coverage, including files outside
  TypeScript roots and under development-owned boundaries. Files inside production
  roots can now satisfy native coverage instead of reporting an unsupported
  language. Newly observed files outside TypeScript roots require the existing
  semantic ownership, suppression coverage and reachable native gate mapping;
  missing obligations now produce diagnostics.
  Rust remains outside TypeScript and Oxlint selection; this does not execute Cargo
  or admit a pure-Rust repository profile.

  FMS retains an exact Foundation development dependency in its packed manifest.
  Release FMS alongside the Foundation minor so the changed manifest bytes receive
  a new immutable package version.

## 0.4.12

### Patch Changes

- [#534](https://github.com/agent-teams-ai/engineering-foundation/pull/534) [`3e322c8`](https://github.com/agent-teams-ai/engineering-foundation/commit/3e322c8473a69262101824bf8aba35e4b0bf8f5c) Thanks [@777genius](https://github.com/777genius)! - Distinguish Windows launch confirmation failures with private finite producer
  observations. Failure messages can identify invalid input, native acquisition,
  command rejection, invalid or unreadable markers, an unconfirmed wrapper exit,
  and an expired confirmation deadline alongside the existing bounded launch code
  and wrapper phase.

  Preserve the original marker read error, public failure codes and outcomes,
  launch deadlines, interruption precedence, and cleanup. No process-start failure
  is accepted as successful semantic completion. This diagnostic increment does
  not attribute or resolve an earlier consumer failure without reproduction.

  Release Feature Module Standard with the updated exact Foundation development
  dependency in its canonical packed manifest. Its API and optional peer range
  remain unchanged.

## 0.4.11

### Patch Changes

- [#523](https://github.com/agent-teams-ai/engineering-foundation/pull/523) [`07b8c14`](https://github.com/agent-teams-ai/engineering-foundation/commit/07b8c1427c7cdd099df289d298224b72289d1466) Thanks [@777genius](https://github.com/777genius)! - Index feature and role roots for exact-segment ownership lookup and resolve composition surface owners once during nested assembly validation, preserving diagnostics, role precedence and public contracts.

- [#510](https://github.com/agent-teams-ai/engineering-foundation/pull/510) [`7f8d190`](https://github.com/agent-teams-ai/engineering-foundation/commit/7f8d19035e325d840686dc617771dfb8b15335bb) Thanks [@777genius](https://github.com/777genius)! - Start the mandatory Node-test CLI through its existing curated execution and
  process-input adapters without initializing unrelated Foundation capabilities.
  Preserve nested Node test context isolation, selected test behavior, and user
  preloads. Package dependency declarations and consumer adoption remain unchanged.

  Await Windows managed-process control-directory retirement before accepting
  cleanup. Preserve the existing bounded retries and report persistent native
  removal failures with their original cause. Keep initiating and retirement
  failures together in the native custody qualification.

  Drain admitted Git-index reads before retiring their private snapshot, reject
  late reads, and remove only its known flat index/lock inventory on Windows.

  Inspect declaration-only dependencies through their installed package identity,
  preserving hardlinked declaration files and contained symbolic links.

  Release a Feature Module Standard patch because its canonical packed manifest
  records the updated exact Foundation development dependency. Its public API and
  compatible optional peer range remain unchanged.

## 0.4.10

### Patch Changes

- [#520](https://github.com/agent-teams-ai/engineering-foundation/pull/520) [`5b2bb45`](https://github.com/agent-teams-ai/engineering-foundation/commit/5b2bb4506a884a2f1e760964a09d5b495aa0246b) Thanks [@777genius](https://github.com/777genius)! - Index nested feature-directory entries once per source-layout validation, preserving existing diagnostics and public FMS contracts.

## 0.4.9

### Patch Changes

- [#513](https://github.com/agent-teams-ai/engineering-foundation/pull/513) [`d7bfd51`](https://github.com/agent-teams-ai/engineering-foundation/commit/d7bfd512a4a70c65659a5b31008f58c91b96272b) Thanks [@777genius](https://github.com/777genius)! - Observe explicit HTML anchor names and IDs on supported anchor elements in the
  GitHub Markdown profile. Stable section links continue to resolve after heading
  renames, while code, comments and raw-text content do not create anchors. Keep
  ordinary generated heading slugs and the existing local resolution contract.

  Version Feature Module Standard with the Foundation release because its canonical
  packed manifest binds the exact Foundation development dependency.

## 0.4.8

### Patch Changes

- [#512](https://github.com/agent-teams-ai/engineering-foundation/pull/512) [`acb6c06`](https://github.com/agent-teams-ai/engineering-foundation/commit/acb6c06a1a072603c035a8e0972c8b2e0e07ebca) Thanks [@777genius](https://github.com/777genius)! - Drain already-started asset and native gate mapping reads before returning the first input failure. Preserve existing error precedence, parallel execution and mapping order so rejected batches finish before callers clean up their resources.

  Release Feature Module Standard with the updated exact Foundation development dependency in its canonical packed manifest.

  Keep private Git index snapshots alive until admitted read processes settle, and refuse new reads once their owner starts cleanup. Preserve callback results and errors, including the existing precedence of removal failures.

  Keep package-local path names when resolving contained regular files through Node's callback realpath API. Preserve all containment, symlink, descriptor stability, byte-limit and cleanup checks.

  Use a private promise bridge for callback realpath within the existing filesystem adapter boundary, preserving string and Buffer results and original filesystem errors.

  Reject awaited Windows process containment when its private control directory cannot be retired. Preserve bounded cleanup attempts, original startup failures and safe deferred cleanup; report the retirement phase and bounded filesystem code while retaining the original cause.

  Retire only the five files owned by the Windows control protocol, then remove its empty directory without recursive traversal. Refuse unexpected root kinds and retain unexpected entries, preserving bounded retries and operation-specific filesystem errors.

  Retire only the private Git index snapshot and its two recognized lock artifacts after admitted reads settle. Preserve unexpected entries, original cleanup failures and existing failure precedence without recursive traversal or additional retries.

## 0.4.7

### Patch Changes

- [#503](https://github.com/agent-teams-ai/engineering-foundation/pull/503) [`6ecec42`](https://github.com/agent-teams-ai/engineering-foundation/commit/6ecec422011bd2254d0d092a08617c2dfa6f2147) Thanks [@777genius](https://github.com/777genius)! - Keep Foundation's existing exact Node types provider in its required dependencies
  so its API model's optional peer resolves identically in isolated and consuming
  repositories. Preserve the consumer's own Node types selection. Refresh the FMS
  package for its changed exact development dependency on Foundation; its public API
  and compatible peer window are unchanged.

  Allow package self-checks to inspect required packages that contain only type
  declarations. Keep rejection of missing packages, missing declaration files, and
  broken JavaScript entries.

## 0.4.6

### Patch Changes

- [#491](https://github.com/agent-teams-ai/engineering-foundation/pull/491) [`2cb1f29`](https://github.com/agent-teams-ai/engineering-foundation/commit/2cb1f2905d68a71bcc198e362a3a204e36bf7a70) Thanks [@777genius](https://github.com/777genius)! - Expose a development-only generated SDK output observation entrypoint. Reuse existing contract evidence without changing the normal capability configuration or introducing a generator.

  Release Feature Module Standard with the updated exact Foundation development dependency in its packed manifest while retaining its compatible optional peer range.

## 0.4.5

### Patch Changes

- [#487](https://github.com/agent-teams-ai/engineering-foundation/pull/487) [`072ad02`](https://github.com/agent-teams-ai/engineering-foundation/commit/072ad02d76071e46e1232fc0b9ec354764413acb) Thanks [@777genius](https://github.com/777genius)! - Add opt-in local Markdown reference configuration v2 for exact historical artifact
  declarations. Bind the source path, raw SHA-256 and complete absolute-reference
  occurrence set; retain visible historical diagnostics and ordinary validation of
  the complete configured roots. Changed bytes, missing sources, stale declarations
  and undeclared occurrences reject. Preserve v1 schema bytes and behavior.

  Republish the exact Foundation development dependency in the Feature Module
  Standard packed manifest through the normal release plan; its runtime behavior
  does not change. Registry publication and explicit consumer adoption remain
  separate qualifications.

## 0.4.4

### Patch Changes

- [#481](https://github.com/agent-teams-ai/engineering-foundation/pull/481) [`8432a97`](https://github.com/agent-teams-ai/engineering-foundation/commit/8432a9737486384f894436bfd9242500e422fa5a) Thanks [@777genius](https://github.com/777genius)! - Serialize findings-baseline pruning through the repository mutation lease and
  reuse owned atomic replacement. Concurrent supported writers can no longer
  overwrite a completed prune with stale counts, and cleanup preserves foreign
  temporary files. Preserve failure evidence and report an uncertain result if
  replacement completes but resource finalization fails.

  Refresh the FMS package version because its canonical packed manifest retains
  the exact Foundation development dependency, whose bytes change with this patch.

## 0.4.3

### Patch Changes

- [#479](https://github.com/agent-teams-ai/engineering-foundation/pull/479) [`8db5a6b`](https://github.com/agent-teams-ai/engineering-foundation/commit/8db5a6b9e34a54edd5a6aa8fbda70823c7005191) Thanks [@777genius](https://github.com/777genius)! - Request fresh coordinated package versions after the previous Node 26 managed-upgrade release could not complete verification of npm's publish attestation. This forward publication recovery preserves public APIs and runtime behavior. The ordinary publisher must verify the exact package bytes, registry signatures, and both provenance and publish attestations before the delivery can be accepted.

## 0.4.2

### Patch Changes

- [#477](https://github.com/agent-teams-ai/engineering-foundation/pull/477) [`8312b5f`](https://github.com/agent-teams-ai/engineering-foundation/commit/8312b5fc347f655686e0939d8781dd947afaeee1) Thanks [@777genius](https://github.com/777genius)! - Support the retained generation2-to3 upgrade for a consumer whose Node 26 host pin
  already matches its target, preserving exact source and restoration evidence and
  rejecting committed pin drift before rollback effects.

  Publish a coherent current managed package family with fresh successful source-bound
  release evidence after the earlier partial family publication. The explicit FMS
  patch retains the changed packed Foundation development coordinate; the ordinary
  version planner derives downstream dependency versions.

## 0.4.1

### Patch Changes

- [#471](https://github.com/agent-teams-ai/engineering-foundation/pull/471) [`3e85941`](https://github.com/agent-teams-ai/engineering-foundation/commit/3e859413fcdcbf8a159fd4bad89a8b35b1ce83d5) Thanks [@777genius](https://github.com/777genius)! - Issue a new patch artifact for source provenance qualification after the 0.4.0
  registry attestation exposed the npm publish statement without the required SLSA
  statement. The public API and runtime behavior are unchanged. The earlier
  immutable version remains unqualified; the new artifact must pass the ordinary
  protected release and cryptographic provenance checks before admission.

## 0.4.0

### Minor Changes

- [#465](https://github.com/agent-teams-ai/engineering-foundation/pull/465) [`942b616`](https://github.com/agent-teams-ai/engineering-foundation/commit/942b616a4b79b9509a6a89d36205d7b1788d0928) Thanks [@777genius](https://github.com/777genius)! - Replace quality source-coverage profiles v1–v4 with v5's architecture-neutral
  topology and one captured invocation. Execution no longer rereads a profile to
  select different lint/project inputs; bounded consumer-file verification rejects
  persistent changes before success and preserves the admitted report version.

  Move FMS topology projection to the opt-in package's pure `./quality-topology`
  export, preserve historical schema artifacts and provide the v5 migration guide.
  Existing consumers may retain their previous pinned major until they migrate.

### Patch Changes

- [#463](https://github.com/agent-teams-ai/engineering-foundation/pull/463) [`1fb1656`](https://github.com/agent-teams-ai/engineering-foundation/commit/1fb16560e6972909e68fb36b9b005bf16273cbea) Thanks [@777genius](https://github.com/777genius)! - Reobserve SDK growth workspace inputs before publishing a report, including ordered export conditions, and preserve the prior report when inputs change or become unavailable. Validate discovered source path identities, honor cancellation after asynchronous reads, and avoid repeated traversal of overlapping roots. Preserve the selected workspace declaration configuration version in success and failure reports.

  Republish Feature Module Standard with the corresponding exact Foundation development dependency in its canonical package manifest.

## 0.3.2

### Patch Changes

- [#457](https://github.com/agent-teams-ai/engineering-foundation/pull/457) [`4e98a9a`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e98a9a674f6dcdc1c4d9b4485a44f45b534d3ff) Thanks [@777genius](https://github.com/777genius)! - Add opt-in complete formatting input coverage with a new root configuration
  schema3 and format profile schema1. Preserve existing configuration/source
  profiles and native Stack formatting scopes. Full execution requires a
  consumer-owned physical Stack installation supporting public literal contract1
  and real admitted readonly authorities; older Stack packages fail admission.

  Republish Feature Module Standard with its updated exact Foundation development
  dependency in the canonical packed manifest; no FMS runtime API or peer window changes.

  Pin node-or-bun 0.2.5 for bounded capture allocation and a monotonic EOF grace
  period in process execution.

## 0.3.1

### Patch Changes

- [#455](https://github.com/agent-teams-ai/engineering-foundation/pull/455) [`3bee016`](https://github.com/agent-teams-ai/engineering-foundation/commit/3bee0168797580b931dd7e355d0fb8e0ed5691de) Thanks [@777genius](https://github.com/777genius)! - Use the public asynchronous native compiler SDK for signature proofs, preserving the existing syntax oracle while awaiting sequential comparisons and cleanup. Recheck cancellation before approval reads, baseline promotion and admission effects.

  Release FMS with its updated exact Foundation development dependency so each published version retains immutable packed bytes.

## 0.3.0

### Minor Changes

- [#443](https://github.com/agent-teams-ai/engineering-foundation/pull/443) [`17520f7`](https://github.com/agent-teams-ai/engineering-foundation/commit/17520f7d84d364f5bb40195785c2b7a9269663a0) Thanks [@777genius](https://github.com/777genius)! - Admit Foundation `^3.0.0` for the optional Node runner peer while preserving
  the `^1.8.0` minimum and `^2.0.0` window. Foundation 3 relocates technical
  presets and evolves quality coverage; the runner continues to use only the
  public source-graph observation and ratchet budget contracts. Keep the pure
  entries dependency-free and retain the exact current-workspace development link.

  Ship this compatible peer expansion as a new 0.x minor before migrating a
  consumer to Foundation 3. Follow the companion migration and final packed
  installed-consumer qualification in
  `docs/development/feature-module-standard-foundation-3-migration.md`.

## 0.2.4

### Patch Changes

- [#431](https://github.com/agent-teams-ai/engineering-foundation/pull/431) [`7d9dd73`](https://github.com/agent-teams-ai/engineering-foundation/commit/7d9dd73b5f64dc7010232c2f4f050933ced00bd5) Thanks [@777genius](https://github.com/777genius)! - Support exact stable Bun 1 consumers for development-only and registry assertions.
  Inspect the active text lock and contained isolated installed package identity;
  keep local attach and detach limited to pnpm 11. Bun inspection is cooperative
  selection evidence, without an installed lock mirror or archive authentication.

  Repack Feature Module Standard with the matching exact Foundation development
  dependency while retaining its supported optional peer window.

## 0.2.3

### Patch Changes

- [#428](https://github.com/agent-teams-ai/engineering-foundation/pull/428) [`cef8f6f`](https://github.com/agent-teams-ai/engineering-foundation/commit/cef8f6f840ef471df612c7a7c6e3b8fcfbcca644) Thanks [@777genius](https://github.com/777genius)! - Reuse portable path identities within source-policy validation, and index
  portable roots within each coverage and classification operation so file lookups
  visit their path ancestors instead of comparing every declared root. Preserve
  schema v1 specificity, raw-path validation, ownership, overlap, ambiguity and
  diagnostic ordering. Skip the nested assembly-surface scan for top-level FMS
  features, where the missing-parent-assembly rule cannot apply; nested checks and
  cycle semantics remain unchanged.

## 0.2.2

### Patch Changes

- [#426](https://github.com/agent-teams-ai/engineering-foundation/pull/426) [`5a01735`](https://github.com/agent-teams-ai/engineering-foundation/commit/5a0173568f051a4cf7273d621441499a038430b5) Thanks [@777genius](https://github.com/777genius)! - Add exact owned Protobuf and SQL migration asset validator mappings in quality coverage v3. Preserve ordinary semantic and suppression governance, and distinguish physically verified retired temporary duplicates from product sources without ignoring arbitrary retirement namespaces.

  Version Feature Module Standard for the changed exact Foundation dev dependency in its canonical published manifest, retaining the compatible optional peer window and immutable released package bytes.

## 0.2.1

### Patch Changes

- [#424](https://github.com/agent-teams-ai/engineering-foundation/pull/424) [`39d283d`](https://github.com/agent-teams-ai/engineering-foundation/commit/39d283dba54d9e1cb38ae01b457e53b1eba30048) Thanks [@777genius](https://github.com/777genius)! - Accept static Host tool dispatchers with the exact Foundation workflow command
  arguments during repository agent workflow conformance. Reject unsafe paths,
  shell syntax and mismatched command modes while preserving runtime identity and
  coverage qualification requirements.

  Publish the Feature Module Standard with its updated exact Foundation development
  dependency so the existing package coordinate retains immutable archive bytes.

  Share the private static Host declaration lexer with quality coverage. Admit
  bounded package command bodies separately from profile paths, and follow closed
  Host script/tool routes while retaining failure, cycle and mode rejection.
  Static declarations and readable native dispatchers remain separate from actual
  execution and qualification evidence.

## 0.2.0

### Minor Changes

- [#386](https://github.com/agent-teams-ai/engineering-foundation/pull/386) [`d5cbfc7`](https://github.com/agent-teams-ai/engineering-foundation/commit/d5cbfc7bc9f9b735e2874de669814aa8c2435d44) Thanks [@777genius](https://github.com/777genius)! - Admit Foundation `^1.8.0 || ^2.0.0` for the optional Node runner peer while retaining the published 1.8.0 minimum and current-workspace development link. Foundation 2 changes the workflow policy schema artifact; the source-graph and ratchet contracts used by this runner remain unchanged. This compatible peer-window expansion keeps Feature Module Standard on its 0.x release line.

## 0.1.3

### Patch Changes

- [#418](https://github.com/agent-teams-ai/engineering-foundation/pull/418) [`be70ad0`](https://github.com/agent-teams-ai/engineering-foundation/commit/be70ad0b011644382df6c3f5f7c2cb082b841c4d) Thanks [@777genius](https://github.com/777genius)! - Release FMS with the pending Foundation patch so its canonical packed manifest
  records the updated exact Foundation development dependency under a new immutable
  package version. Preserve the optional Foundation peer minimum at `^1.8.0`.

## 0.1.2

### Patch Changes

- [#415](https://github.com/agent-teams-ai/engineering-foundation/pull/415) [`00be3dc`](https://github.com/agent-teams-ai/engineering-foundation/commit/00be3dc6e809d8627c12ad06355ef9d54776521d) Thanks [@777genius](https://github.com/777genius)! - Retain the runner's supported Foundation `^1.8.0` optional peer minimum while
  building against the current workspace through `workspace:*`. Qualify the same
  packed public Node entrypoints, source failures and budget warnings with both
  the current Foundation archive and the exact published minimum. New packed
  manifest bytes still receive a normal Changesets release.

## 0.1.1

### Patch Changes

- [#410](https://github.com/agent-teams-ai/engineering-foundation/pull/410) [`0ab3744`](https://github.com/agent-teams-ai/engineering-foundation/commit/0ab37446fe3716eba25eebde73af32393a756fc5) Thanks [@777genius](https://github.com/777genius)! - Add the Bun default repository runtime profile, closed Bun package-script
  adapter, deterministic workspace projection and explicit clean Node/pnpm
  rollback while preserving supported public Node 24/26 and Node-owned test,
  coverage, package-manager and release lanes.

  Publish repository-agent-workflow policy schema v2 with an explicit Bun or pnpm
  manager. Version 1 remains pnpm-only. The repository adopts v2; its clean Node
  projection records and verifies the corresponding pnpm policy bytes.

  Republish Feature Module Standard with the updated Foundation peer range and
  exact development dependency produced by its workspace manifest projection.

  Publish workspace-dependency-declarations policy schema v2 with an explicit Bun
  or pnpm manager and the existing pnpm-workspace.yaml catalog authority. Version 1
  remains pnpm-only. The Node projection records and verifies both dependency
  policy digests alongside its root manifest and workflow policy evidence.

  Observe the pinned pnpm version without triggering installation when the
  read-only qualification observer runs from a Bun-managed workspace.

  Resolve built-in source imports through the runtime's `node:module.isBuiltin`
  contract, including prefix-only `node:test` under Bun. Bare `test` retains normal
  package declaration checks, and unknown `node:` imports remain unsupported.

## 0.1.0

### Minor Changes

- [#398](https://github.com/agent-teams-ai/engineering-foundation/pull/398) [`5805cbc`](https://github.com/agent-teams-ai/engineering-foundation/commit/5805cbc31ce0fc63f39d3cf3e18a9c6b6c98cde6) Thanks [@777genius](https://github.com/777genius)! - Add the opt-in Feature Module Standard package: a pure kernel that checks the
  declared structure of one production module (feature tree and sub-features,
  visibility, edge classes, composition contracts, republication, layer direction,
  cycles, test ownership and growth metrics) and the shared conformance fixtures
  that every adopting checker runs. A `./node` runner reads the declared roots
  through the Foundation source graph and reports growth budget warnings; Foundation
  `^1.8.0` is an optional peer dependency. Repository policy stays input; the kernel
  reads no files and widens no rule.

  The runner retains unresolved literal and computed references and rejects an
  incomplete source graph instead of reporting a successful architecture check.

Release version and notes are generated by Changesets; the source manifest uses
`0.0.0` until the first publication.
