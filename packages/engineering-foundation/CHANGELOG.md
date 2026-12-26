# @agent-teams/engineering-foundation

## 4.5.0

### Minor Changes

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

### Patch Changes

- Updated dependencies [[`9d39c3e`](https://github.com/agent-teams-ai/engineering-foundation/commit/9d39c3e407507dcd7c1a96a1662f87074dadbc02)]:
  - @agent-teams/document-authoring@0.3.11
  - @agent-teams/repository-mutation@0.5.3

## 4.4.0

### Minor Changes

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

## 4.3.3

### Patch Changes

- [#544](https://github.com/agent-teams-ai/engineering-foundation/pull/544) [`ff24f5d`](https://github.com/agent-teams-ai/engineering-foundation/commit/ff24f5dfc9f49e27117a4b3a6368a1c8e6fec972) Thanks [@777genius](https://github.com/777genius)! - Prevent repeated scaffolding operations from colliding with retained terminal journal evidence when a process ID is reused. Private evidence names now include a random UUID; published prefixes, completed-evidence paths, and recovery classification remain unchanged.

  Release Feature Module Standard alongside Foundation because its canonical packed development dependency records the new exact Foundation version. Its compatible peer window and runtime behavior remain unchanged.

## 4.3.2

### Patch Changes

- [#541](https://github.com/agent-teams-ai/engineering-foundation/pull/541) [`61e1dba`](https://github.com/agent-teams-ai/engineering-foundation/commit/61e1dba5fa9ac80f253cd59c6443c834e1b16baa) Thanks [@777genius](https://github.com/777genius)! - Recognize a single direct, package-contained `file:...tgz` development dependency
  as a declared external package in the strict source-dependency inventory.
  Preserve runtime, package-allow, workspace, alias and mixed-declaration guards.
  This declaration classification does not validate or execute an archive; its
  immutable installation and native qualification remain the artifact owner's work.

  Advance Feature Module Standard with the same release because its canonical
  packed manifest records the exact Foundation development dependency. Its
  implementation and optional peer compatibility window remain unchanged.

## 4.3.1

### Patch Changes

- [#538](https://github.com/agent-teams-ai/engineering-foundation/pull/538) [`0b4a046`](https://github.com/agent-teams-ai/engineering-foundation/commit/0b4a046cc7831172f24499ee463473c13580f4aa) Thanks [@777genius](https://github.com/777genius)! - Publish a new Foundation patch with unchanged public API and runtime behavior
  after the preceding publication lacked the required complete npm attestation
  witness. Preserve the existing immutable version and release verification guards.

  Release FMS with its exact packed development dependency on the new Foundation
  artifact, retaining the existing compatible optional peer range and public API.

## 4.3.0

### Minor Changes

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

## 4.2.5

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

## 4.2.4

### Patch Changes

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

## 4.2.3

### Patch Changes

- [#518](https://github.com/agent-teams-ai/engineering-foundation/pull/518) [`4555113`](https://github.com/agent-teams-ai/engineering-foundation/commit/45551135783cc73482540724f384c8355bef0fcf) Thanks [@777genius](https://github.com/777genius)! - Retain bounded Windows managed-command launch diagnostics as finite error codes and phases, without exposing raw process errors or paths.

- [#513](https://github.com/agent-teams-ai/engineering-foundation/pull/513) [`d7bfd51`](https://github.com/agent-teams-ai/engineering-foundation/commit/d7bfd512a4a70c65659a5b31008f58c91b96272b) Thanks [@777genius](https://github.com/777genius)! - Observe explicit HTML anchor names and IDs on supported anchor elements in the
  GitHub Markdown profile. Stable section links continue to resolve after heading
  renames, while code, comments and raw-text content do not create anchors. Keep
  ordinary generated heading slugs and the existing local resolution contract.

  Version Feature Module Standard with the Foundation release because its canonical
  packed manifest binds the exact Foundation development dependency.

- Updated dependencies [[`d7bfd51`](https://github.com/agent-teams-ai/engineering-foundation/commit/d7bfd512a4a70c65659a5b31008f58c91b96272b)]:
  - @agent-teams/document-authoring@0.3.10

## 4.2.2

### Patch Changes

- [#512](https://github.com/agent-teams-ai/engineering-foundation/pull/512) [`acb6c06`](https://github.com/agent-teams-ai/engineering-foundation/commit/acb6c06a1a072603c035a8e0972c8b2e0e07ebca) Thanks [@777genius](https://github.com/777genius)! - Drain already-started asset and native gate mapping reads before returning the first input failure. Preserve existing error precedence, parallel execution and mapping order so rejected batches finish before callers clean up their resources.

  Release Feature Module Standard with the updated exact Foundation development dependency in its canonical packed manifest.

  Keep private Git index snapshots alive until admitted read processes settle, and refuse new reads once their owner starts cleanup. Preserve callback results and errors, including the existing precedence of removal failures.

  Keep package-local path names when resolving contained regular files through Node's callback realpath API. Preserve all containment, symlink, descriptor stability, byte-limit and cleanup checks.

  Use a private promise bridge for callback realpath within the existing filesystem adapter boundary, preserving string and Buffer results and original filesystem errors.

  Reject awaited Windows process containment when its private control directory cannot be retired. Preserve bounded cleanup attempts, original startup failures and safe deferred cleanup; report the retirement phase and bounded filesystem code while retaining the original cause.

  Retire only the five files owned by the Windows control protocol, then remove its empty directory without recursive traversal. Refuse unexpected root kinds and retain unexpected entries, preserving bounded retries and operation-specific filesystem errors.

  Retire only the private Git index snapshot and its two recognized lock artifacts after admitted reads settle. Preserve unexpected entries, original cleanup failures and existing failure precedence without recursive traversal or additional retries.

## 4.2.1

### Patch Changes

- [#503](https://github.com/agent-teams-ai/engineering-foundation/pull/503) [`6ecec42`](https://github.com/agent-teams-ai/engineering-foundation/commit/6ecec422011bd2254d0d092a08617c2dfa6f2147) Thanks [@777genius](https://github.com/777genius)! - Keep Foundation's existing exact Node types provider in its required dependencies
  so its API model's optional peer resolves identically in isolated and consuming
  repositories. Preserve the consumer's own Node types selection. Refresh the FMS
  package for its changed exact development dependency on Foundation; its public API
  and compatible peer window are unchanged.

  Allow package self-checks to inspect required packages that contain only type
  declarations. Keep rejection of missing packages, missing declaration files, and
  broken JavaScript entries.

## 4.2.0

### Minor Changes

- [#491](https://github.com/agent-teams-ai/engineering-foundation/pull/491) [`2cb1f29`](https://github.com/agent-teams-ai/engineering-foundation/commit/2cb1f2905d68a71bcc198e362a3a204e36bf7a70) Thanks [@777genius](https://github.com/777genius)! - Expose a development-only generated SDK output observation entrypoint. Reuse existing contract evidence without changing the normal capability configuration or introducing a generator.

  Release Feature Module Standard with the updated exact Foundation development dependency in its packed manifest while retaining its compatible optional peer range.

## 4.1.0

### Minor Changes

- [#487](https://github.com/agent-teams-ai/engineering-foundation/pull/487) [`072ad02`](https://github.com/agent-teams-ai/engineering-foundation/commit/072ad02d76071e46e1232fc0b9ec354764413acb) Thanks [@777genius](https://github.com/777genius)! - Add opt-in local Markdown reference configuration v2 for exact historical artifact
  declarations. Bind the source path, raw SHA-256 and complete absolute-reference
  occurrence set; retain visible historical diagnostics and ordinary validation of
  the complete configured roots. Changed bytes, missing sources, stale declarations
  and undeclared occurrences reject. Preserve v1 schema bytes and behavior.

  Republish the exact Foundation development dependency in the Feature Module
  Standard packed manifest through the normal release plan; its runtime behavior
  does not change. Registry publication and explicit consumer adoption remain
  separate qualifications.

## 4.0.3

### Patch Changes

- [#481](https://github.com/agent-teams-ai/engineering-foundation/pull/481) [`8432a97`](https://github.com/agent-teams-ai/engineering-foundation/commit/8432a9737486384f894436bfd9242500e422fa5a) Thanks [@777genius](https://github.com/777genius)! - Serialize findings-baseline pruning through the repository mutation lease and
  reuse owned atomic replacement. Concurrent supported writers can no longer
  overwrite a completed prune with stale counts, and cleanup preserves foreign
  temporary files. Preserve failure evidence and report an uncertain result if
  replacement completes but resource finalization fails.

  Refresh the FMS package version because its canonical packed manifest retains
  the exact Foundation development dependency, whose bytes change with this patch.

## 4.0.2

### Patch Changes

- [#479](https://github.com/agent-teams-ai/engineering-foundation/pull/479) [`8db5a6b`](https://github.com/agent-teams-ai/engineering-foundation/commit/8db5a6b9e34a54edd5a6aa8fbda70823c7005191) Thanks [@777genius](https://github.com/777genius)! - Request fresh coordinated package versions after the previous Node 26 managed-upgrade release could not complete verification of npm's publish attestation. This forward publication recovery preserves public APIs and runtime behavior. The ordinary publisher must verify the exact package bytes, registry signatures, and both provenance and publish attestations before the delivery can be accepted.

- Updated dependencies [[`8db5a6b`](https://github.com/agent-teams-ai/engineering-foundation/commit/8db5a6b9e34a54edd5a6aa8fbda70823c7005191)]:
  - @agent-teams/repository-mutation@0.5.2
  - @agent-teams/document-authoring@0.3.9

## 4.0.1

### Patch Changes

- [#477](https://github.com/agent-teams-ai/engineering-foundation/pull/477) [`8312b5f`](https://github.com/agent-teams-ai/engineering-foundation/commit/8312b5fc347f655686e0939d8781dd947afaeee1) Thanks [@777genius](https://github.com/777genius)! - Support the retained generation2-to3 upgrade for a consumer whose Node 26 host pin
  already matches its target, preserving exact source and restoration evidence and
  rejecting committed pin drift before rollback effects.

  Publish a coherent current managed package family with fresh successful source-bound
  release evidence after the earlier partial family publication. The explicit FMS
  patch retains the changed packed Foundation development coordinate; the ordinary
  version planner derives downstream dependency versions.

- Updated dependencies [[`8312b5f`](https://github.com/agent-teams-ai/engineering-foundation/commit/8312b5fc347f655686e0939d8781dd947afaeee1)]:
  - @agent-teams/repository-mutation@0.5.1
  - @agent-teams/document-authoring@0.3.8

## 4.0.0

### Major Changes

- [#465](https://github.com/agent-teams-ai/engineering-foundation/pull/465) [`942b616`](https://github.com/agent-teams-ai/engineering-foundation/commit/942b616a4b79b9509a6a89d36205d7b1788d0928) Thanks [@777genius](https://github.com/777genius)! - Replace quality source-coverage profiles v1–v4 with v5's architecture-neutral
  topology and one captured invocation. Execution no longer rereads a profile to
  select different lint/project inputs; bounded consumer-file verification rejects
  persistent changes before success and preserves the admitted report version.

  Move FMS topology projection to the opt-in package's pure `./quality-topology`
  export, preserve historical schema artifacts and provide the v5 migration guide.
  Existing consumers may retain their previous pinned major until they migrate.

### Patch Changes

- [#466](https://github.com/agent-teams-ai/engineering-foundation/pull/466) [`e38d844`](https://github.com/agent-teams-ai/engineering-foundation/commit/e38d8444f74cceef37c366f4e28ed1918b214d4a) Thanks [@777genius](https://github.com/777genius)! - Preserve foreign installed entries, substituted local-state markers, and unowned
  temporary files during local-mode recovery. Require operation-scoped physical
  custody before marker replacement or cleanup, retain both operation and
  finalization failures, and keep the existing local-mode protocol and public ports.
  An orphan backup with an unproven or local installed entry now requires manual
  reconciliation; an absent destination remains automatically recoverable, and
  independently proven registry state still completes without deleting that entry.

  Parse command arguments once for both admission and failure output. Respect `--`
  when interpreting JSON output intent and move buffered command preparation and
  execution behind their existing application boundary. Preserve delegated command
  owners, cancellation lifetimes, lazy error observation, and public CLI envelopes.

- [#463](https://github.com/agent-teams-ai/engineering-foundation/pull/463) [`1fb1656`](https://github.com/agent-teams-ai/engineering-foundation/commit/1fb16560e6972909e68fb36b9b005bf16273cbea) Thanks [@777genius](https://github.com/777genius)! - Reobserve SDK growth workspace inputs before publishing a report, including ordered export conditions, and preserve the prior report when inputs change or become unavailable. Validate discovered source path identities, honor cancellation after asynchronous reads, and avoid repeated traversal of overlapping roots. Preserve the selected workspace declaration configuration version in success and failure reports.

  Republish Feature Module Standard with the corresponding exact Foundation development dependency in its canonical package manifest.

- Updated dependencies [[`942b616`](https://github.com/agent-teams-ai/engineering-foundation/commit/942b616a4b79b9509a6a89d36205d7b1788d0928)]:
  - @agent-teams/repository-mutation@0.5.0
  - @agent-teams/document-authoring@0.3.7

## 3.1.0

### Minor Changes

- [#457](https://github.com/agent-teams-ai/engineering-foundation/pull/457) [`4e98a9a`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e98a9a674f6dcdc1c4d9b4485a44f45b534d3ff) Thanks [@777genius](https://github.com/777genius)! - Add opt-in complete formatting input coverage with a new root configuration
  schema3 and format profile schema1. Preserve existing configuration/source
  profiles and native Stack formatting scopes. Full execution requires a
  consumer-owned physical Stack installation supporting public literal contract1
  and real admitted readonly authorities; older Stack packages fail admission.

  Republish Feature Module Standard with its updated exact Foundation development
  dependency in the canonical packed manifest; no FMS runtime API or peer window changes.

  Pin node-or-bun 0.2.5 for bounded capture allocation and a monotonic EOF grace
  period in process execution.

## 3.0.1

### Patch Changes

- [#455](https://github.com/agent-teams-ai/engineering-foundation/pull/455) [`3bee016`](https://github.com/agent-teams-ai/engineering-foundation/commit/3bee0168797580b931dd7e355d0fb8e0ed5691de) Thanks [@777genius](https://github.com/777genius)! - Use the public asynchronous native compiler SDK for signature proofs, preserving the existing syntax oracle while awaiting sequential comparisons and cleanup. Recheck cancellation before approval reads, baseline promotion and admission effects.

  Release FMS with its updated exact Foundation development dependency so each published version retains immutable packed bytes.

## 3.0.0

### Major Changes

- [#443](https://github.com/agent-teams-ai/engineering-foundation/pull/443) [`17520f7`](https://github.com/agent-teams-ai/engineering-foundation/commit/17520f7d84d364f5bb40195785c2b7a9269663a0) Thanks [@777genius](https://github.com/777genius)! - Move TypeScript and Oxlint presets to the universal Stack Toolchain package.
  Adopt its pinned installed tools and single project authority through the v4
  quality coverage profile; remove Foundation preset exports and package requirements.

### Patch Changes

- Updated dependencies [[`dae3f65`](https://github.com/agent-teams-ai/engineering-foundation/commit/dae3f6565698a0f9a1dff71c2aa8c3ff2e674a73)]:
  - @agent-teams/repository-mutation@0.4.2
  - @agent-teams/document-authoring@0.3.6

## 2.1.2

### Patch Changes

- [#431](https://github.com/agent-teams-ai/engineering-foundation/pull/431) [`7d9dd73`](https://github.com/agent-teams-ai/engineering-foundation/commit/7d9dd73b5f64dc7010232c2f4f050933ced00bd5) Thanks [@777genius](https://github.com/777genius)! - Support exact stable Bun 1 consumers for development-only and registry assertions.
  Inspect the active text lock and contained isolated installed package identity;
  keep local attach and detach limited to pnpm 11. Bun inspection is cooperative
  selection evidence, without an installed lock mirror or archive authentication.

  Repack Feature Module Standard with the matching exact Foundation development
  dependency while retaining its supported optional peer window.

- Updated dependencies [[`bf7dbd3`](https://github.com/agent-teams-ai/engineering-foundation/commit/bf7dbd30b07ea5916d869c29549790275f141e04)]:
  - @agent-teams/repository-mutation@0.4.1
  - @agent-teams/document-authoring@0.3.5

## 2.1.1

### Patch Changes

- [#428](https://github.com/agent-teams-ai/engineering-foundation/pull/428) [`cef8f6f`](https://github.com/agent-teams-ai/engineering-foundation/commit/cef8f6f840ef471df612c7a7c6e3b8fcfbcca644) Thanks [@777genius](https://github.com/777genius)! - Reuse portable path identities within source-policy validation, and index
  portable roots within each coverage and classification operation so file lookups
  visit their path ancestors instead of comparing every declared root. Preserve
  schema v1 specificity, raw-path validation, ownership, overlap, ambiguity and
  diagnostic ordering. Skip the nested assembly-surface scan for top-level FMS
  features, where the missing-parent-assembly rule cannot apply; nested checks and
  cycle semantics remain unchanged.

## 2.1.0

### Minor Changes

- [#426](https://github.com/agent-teams-ai/engineering-foundation/pull/426) [`5a01735`](https://github.com/agent-teams-ai/engineering-foundation/commit/5a0173568f051a4cf7273d621441499a038430b5) Thanks [@777genius](https://github.com/777genius)! - Add exact owned Protobuf and SQL migration asset validator mappings in quality coverage v3. Preserve ordinary semantic and suppression governance, and distinguish physically verified retired temporary duplicates from product sources without ignoring arbitrary retirement namespaces.

  Version Feature Module Standard for the changed exact Foundation dev dependency in its canonical published manifest, retaining the compatible optional peer window and immutable released package bytes.

### Patch Changes

- Updated dependencies [[`5a01735`](https://github.com/agent-teams-ai/engineering-foundation/commit/5a0173568f051a4cf7273d621441499a038430b5)]:
  - @agent-teams/repository-mutation@0.4.0
  - @agent-teams/document-authoring@0.3.4

## 2.0.1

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

## 2.0.0

### Major Changes

- [#386](https://github.com/agent-teams-ai/engineering-foundation/pull/386) [`d5cbfc7`](https://github.com/agent-teams-ai/engineering-foundation/commit/d5cbfc7bc9f9b735e2874de669814aa8c2435d44) Thanks [@777genius](https://github.com/777genius)! - Add `agent-workflow check-changed` with explicit v2 coverage policy and reports, preserving the existing `changed` command and v1 schema contract. Breaking: `schemas/repository-agent-workflow/v2.schema.json` changes its published bytes (the policy schema now admits both the legacy `changedChecks`/`fullScanPaths` shape and the explicit `scopes`/`checks`/`exclusions`/`escalationCheck` coverage shape, and its `repositoryPath` pattern rejects the same dot and empty path segments as the runtime path validator); the exact change fingerprint is approved under ADR-0063. No typed export changes. Limitation: the current mutable Host returns feedback-only results with unverified input binding and no qualified coverage facets, so `check-changed` observes and reports coverage but does not gate it yet.

  Qualify the built-in PowerShell `Add-Type` command to avoid slow command discovery in restricted Windows launch environments, retaining the existing deadlines and Job Object containment.

## 1.10.2

### Patch Changes

- [#418](https://github.com/agent-teams-ai/engineering-foundation/pull/418) [`be70ad0`](https://github.com/agent-teams-ai/engineering-foundation/commit/be70ad0b011644382df6c3f5f7c2cb082b841c4d) Thanks [@777genius](https://github.com/777genius)! - Coordinate ADR baseline promotion with the existing cooperative repository-root mutation lease. Use exclusively owned sibling temporary files, bind physical root and parent identities, preserve conflicting mutation evidence, and report failures without hiding write, close, cleanup or lease-release errors. Expose the existing evidence-retention helper and a narrow Node atomic replacement resource contract through Repository Mutation's Node adapter API. Physical root, parent and temporary identities stay with the existing mutation owner.

- [#418](https://github.com/agent-teams-ai/engineering-foundation/pull/418) [`be70ad0`](https://github.com/agent-teams-ai/engineering-foundation/commit/be70ad0b011644382df6c3f5f7c2cb082b841c4d) Thanks [@777genius](https://github.com/777genius)! - Correct source-dependency and source-graph classification of ordinary imports
  and export-from declarations containing only inline `type` specifiers. Their
  module request survives Node type stripping and TypeScript verbatim emit, so
  they now retain runtime mode. Runtime boundaries reject these references to
  development-only dependencies, and source-graph consumers see their load-cycle
  edges. Declaration-level `import type` and `export type` remain type-only.

- [#418](https://github.com/agent-teams-ai/engineering-foundation/pull/418) [`be70ad0`](https://github.com/agent-teams-ai/engineering-foundation/commit/be70ad0b011644382df6c3f5f7c2cb082b841c4d) Thanks [@777genius](https://github.com/777genius)! - Keep literal wildcard characters in exact package export targets and validate
  the original target before pattern substitution. Invalid selected URL paths and
  structural wildcard captures now reject without trying a later array fallback;
  invalid original package targets retain Node's array fallback behavior. Query
  and fragment annotations follow Node's import/require finalization rules. Export
  selection remains bounded and independent of file existence.

- [#418](https://github.com/agent-teams-ai/engineering-foundation/pull/418) [`be70ad0`](https://github.com/agent-teams-ai/engineering-foundation/commit/be70ad0b011644382df6c3f5f7c2cb082b841c4d) Thanks [@777genius](https://github.com/777genius)! - Keep changed-file Git inspection read-only by using an owned index snapshot that preserves racy-edit detection. Repository tooling separates source Git authority from ordinary child commands and keeps changed-file checks with the source checkout.

- [#418](https://github.com/agent-teams-ai/engineering-foundation/pull/418) [`be70ad0`](https://github.com/agent-teams-ai/engineering-foundation/commit/be70ad0b011644382df6c3f5f7c2cb082b841c4d) Thanks [@777genius](https://github.com/777genius)! - Validate workspace dependency configuration through the existing shared schema
  catalog, scoped to the capability's composition. Filesystem loaders receive a
  narrow assertion dependency and map only validated v1/v2 input. Preserve schema
  diagnostics, format annotations, manager dispatch and immutable settings while
  removing the duplicate Ajv constructor and validation-message formatter.
- Updated dependencies [[`be70ad0`](https://github.com/agent-teams-ai/engineering-foundation/commit/be70ad0b011644382df6c3f5f7c2cb082b841c4d)]:
  - @agent-teams/repository-mutation@0.3.0
  - @agent-teams/document-authoring@0.3.3

## 1.10.1

### Patch Changes

- [#414](https://github.com/agent-teams-ai/engineering-foundation/pull/414) [`7d317d4`](https://github.com/agent-teams-ai/engineering-foundation/commit/7d317d473d3daa3c1cc4773af66313bc072e7a09) Thanks [@777genius](https://github.com/777genius)! - Exclude the generated runtime-profile projection from public API extraction
  staging so a qualified workspace cannot duplicate the source tree or exhaust
  the staged repository entry budget during release versioning.

## 1.10.0

### Minor Changes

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

- [#408](https://github.com/agent-teams-ai/engineering-foundation/pull/408) [`93b6ec4`](https://github.com/agent-teams-ai/engineering-foundation/commit/93b6ec468c50cd6110e2a9284ae7c0de170b01af) Thanks [@777genius](https://github.com/777genius)! - Use exact TypeScript 7.0.2 for public API extraction, independently collected
  compiler diagnostics, and rich declaration-graph observation. Keep the existing
  Microsoft API model, public ports, schemas, comparison policies, and release-owned
  baseline guards. Remove the old API Extractor runtime and its embedded compiler.

  The new extractor identity is `typescript-native/7.0.2`. Existing baselines remain
  immutable and require an explicitly reviewed, release-owned tool migration before
  consumer adoption; identical declarations do not waive the identity mismatch.
  This changeset does not authorize baseline replacement or publication. See the
  native adapter migration section in `docs/architecture/public-api-compatibility.md`.

- [#408](https://github.com/agent-teams-ai/engineering-foundation/pull/408) [`93b6ec4`](https://github.com/agent-teams-ai/engineering-foundation/commit/93b6ec468c50cd6110e2a9284ae7c0de170b01af) Thanks [@777genius](https://github.com/777genius)! - Support the explicit API Extractor 7.58.12 to native TypeScript 7.0.2 baseline
  transition through the existing public-api-promote-release command. Consumers
  retain authenticated historical archives, original configurations, frozen
  resolution data and the complete reviewed tool difference. The command recomputes
  historical and candidate observations and preserves ordinary compatibility,
  version, accepted-decision and leased physical-preimage guards.

  Use --native-transition with a versioned content request. --qualification-only
  performs the same read-only observation without promoting baselines. Ordinary
  checks and promotion without this option retain their existing mismatch refusal.
  The request supplies content evidence and grants no release or publication
  authority. Foundation's fixed eight-package driver and a real Get Modular
  two-package consumer use the same owned mechanism.

## 1.9.0

### Minor Changes

- [#393](https://github.com/agent-teams-ai/engineering-foundation/pull/393) [`3699a9c`](https://github.com/agent-teams-ai/engineering-foundation/commit/3699a9c941b2fcd3d20b39e9b70f2651413e5233) Thanks [@777genius](https://github.com/777genius)! - Delegate managed process execution to the accepted process runtime while
  preserving Foundation result facts, error translation, POSIX process-group
  containment and Windows Job Object cleanup. Retain a bounded Windows diagnostic
  suffix and require the profile-composed explicit Node executable for the Windows
  bootstrap when Bun executes Foundation. This does not change the repository's
  current default runtime.

  Add the version 2 quality-gate runner schema for the explicit runtime profile.
  The additive exported schema requires a minor release; its artifact baseline is
  promoted by the ordinary Changesets release workflow.

## 1.8.0

### Minor Changes

- [#397](https://github.com/agent-teams-ai/engineering-foundation/pull/397) [`73c3814`](https://github.com/agent-teams-ai/engineering-foundation/commit/73c3814d1026750e92c9d2f2aa4e1c3a4d64706b) Thanks [@777genius](https://github.com/777genius)! - Add the architecture-neutral core mechanisms: a shrink-only findings baseline
  (`baseline check`, `init` and `prune` commands for Oxlint findings, and pure
  functions on `@agent-teams/engineering-foundation/ratchet`), growth budgets that
  only warn, and a public source graph with strongly connected components on
  `@agent-teams/engineering-foundation/source-graph`. `quality.source-coverage`
  also reads Feature Module Standard v1.1 production mappings; its topology and
  all existing diagnostics are unchanged.

- [#407](https://github.com/agent-teams-ai/engineering-foundation/pull/407) [`43dbe80`](https://github.com/agent-teams-ai/engineering-foundation/commit/43dbe80844ac639573019312a72393156549714d) Thanks [@777genius](https://github.com/777genius)! - Preserve reference kinds and unresolved computed loaders in the public source
  graph. Observe direct ESM runtime export names and kinds through the existing
  Oxc parser, with per-file coverage and explicit unsupported forms instead of
  fabricated complete counts. Keep unresolved, external and parse-failure lanes.

  Consumers retain ownership of syntax restrictions and CMS/FMS profile mappings.
  This additive source API changes no dependency-policy schema, architecture
  standard, consumer pin or release admission.

- [#400](https://github.com/agent-teams-ai/engineering-foundation/pull/400) [`dd99260`](https://github.com/agent-teams-ai/engineering-foundation/commit/dd99260b5f394d464357eecbd9c8e5d3e1dddbdb) Thanks [@777genius](https://github.com/777genius)! - Allow a declared peer contract together with the development dependency used to
  build and test it. Each declaration retains its version and placement checks;
  other duplicate dependency sections remain rejected. This supports the optional
  Foundation peer of the Feature Module Standard Node runner.

### Patch Changes

- [#406](https://github.com/agent-teams-ai/engineering-foundation/pull/406) [`dbecf5d`](https://github.com/agent-teams-ai/engineering-foundation/commit/dbecf5d8e9f9886a59d1f0ab289be2217a15b9b7) Thanks [@777genius](https://github.com/777genius)! - Give the git calls that read repository identity in `package.public-api-compatibility`
  a 60 second deadline instead of 10 seconds. A cold Windows runner could exceed ten
  seconds and fail with `UNEXPECTED_PROCESS_FAILURE`. On Windows the deadline also covers
  the Job Object wrapper (the PowerShell bootstrap with its `Add-Type` C# compilation and the
  Node process host), not only git.

## 1.7.4

### Patch Changes

- [#382](https://github.com/agent-teams-ai/engineering-foundation/pull/382) [`9bdca2f`](https://github.com/agent-teams-ai/engineering-foundation/commit/9bdca2f70d541ea943ce9bfe4e5b15d31311282d) Thanks [@777genius](https://github.com/777genius)! - Preserve private bounded process observations in safe v1 failure messages without exposing process output or changing outcome and exit classification.

- [#387](https://github.com/agent-teams-ai/engineering-foundation/pull/387) [`b9e1a67`](https://github.com/agent-teams-ai/engineering-foundation/commit/b9e1a670d5c93b54bf7455580842281ca91773ad) Thanks [@777genius](https://github.com/777genius)! - Correct SourceDeps v3 admission of explicitly allowed child-package development
  imports into exact declared repository development entrypoints. Root package
  ownership, both development classifications, boundary permission and the exact
  entrypoint must all be proven. Preserve cross-package rejection for missing
  facts and retain boundary diagnostics and cycle checks.

## 1.7.3

### Patch Changes

- [#385](https://github.com/agent-teams-ai/engineering-foundation/pull/385) [`ff3de5d`](https://github.com/agent-teams-ai/engineering-foundation/commit/ff3de5d2a56fa9ad98d3b2c30f0635f8ef1fb38f) Thanks [@777genius](https://github.com/777genius)! - Document installed public-root integration, independent FULL recovery and a bounded Foundation shadow pilot, with executable package conformance and exact upgrade guidance.

  Preserve real assertion details in mandatory Node test execution while retaining blocking execution outcomes.

## 1.7.2

### Patch Changes

- [#365](https://github.com/agent-teams-ai/engineering-foundation/pull/365) [`d2225de`](https://github.com/agent-teams-ai/engineering-foundation/commit/d2225de1ab47a894cfaeea1f073b9c32426b176b) Thanks [@777genius](https://github.com/777genius)! - Fix mandatory Node-test CLI startup when invoked by a Node test parent, preserving required completion and exact exception checks.

## 1.7.1

### Patch Changes

- [#357](https://github.com/agent-teams-ai/engineering-foundation/pull/357) [`5b3eccc`](https://github.com/agent-teams-ai/engineering-foundation/commit/5b3ecccde391e0bddfc33df841d5aef0a13cc8f0) Thanks [@777genius](https://github.com/777genius)! - Update the existing `brace-expansion` override from 5.0.9 to the admitted
  same-major 5.0.12 pattern-reader patch. Refresh the locked `js-yaml` CI readers
  from 3.15.1 to 3.15.2 for workspace YAML and from 4.3.1 to 4.3.2 for Changeset
  frontmatter.

- [#356](https://github.com/agent-teams-ai/engineering-foundation/pull/356) [`7b1f423`](https://github.com/agent-teams-ai/engineering-foundation/commit/7b1f4234b2a8f4e65b8786bf3eeb57a33b670b9d) Thanks [@777genius](https://github.com/777genius)! - Include explicitly declared production and runtime source beneath package-level
  generated-output directories in quality coverage. Preserve the broad repository
  census and exclusions for ordinary ungoverned build output and dependencies.

## 1.7.0

### Minor Changes

- [#353](https://github.com/agent-teams-ai/engineering-foundation/pull/353) [`243b99a`](https://github.com/agent-teams-ai/engineering-foundation/commit/243b99abbd89216fca55a1ffe4a1b83a1b7efc2e) Thanks [@777genius](https://github.com/777genius)! - Expose a tooling-only SDK growth authority v3 codec with strict wire validation and distinct protocol and wire digests.

### Patch Changes

- [#347](https://github.com/agent-teams-ai/engineering-foundation/pull/347) [`3fde2f4`](https://github.com/agent-teams-ai/engineering-foundation/commit/3fde2f456223f1f3a5751e61b59ed882ace14cc7) Thanks [@777genius](https://github.com/777genius)! - Allow strict-engine installation on Node 24 and Node 26 while retaining Node 24
  as the production/default lane. Qualify the portable Docs Protocol entrypoint
  and preserve historical schema bytes.

- [#352](https://github.com/agent-teams-ai/engineering-foundation/pull/352) [`6de39d4`](https://github.com/agent-teams-ai/engineering-foundation/commit/6de39d4358bda27ca28f7ca60e283e1cb8da670f) Thanks [@777genius](https://github.com/777genius)! - Retry transient Windows control-root removal failures within a fixed bound while
  preserving the existing behavior for persistent failures.
- Updated dependencies [[`3fde2f4`](https://github.com/agent-teams-ai/engineering-foundation/commit/3fde2f456223f1f3a5751e61b59ed882ace14cc7)]:
  - @agent-teams/repository-mutation@0.2.2
  - @agent-teams/document-authoring@0.3.2

## 1.6.1

### Patch Changes

- [#343](https://github.com/agent-teams-ai/engineering-foundation/pull/343) [`f8b8c85`](https://github.com/agent-teams-ai/engineering-foundation/commit/f8b8c85feb927d99155bba2d4ee8c62f3e49d583) Thanks [@777genius](https://github.com/777genius)! - Report governed SDK packages excluded from the observed pnpm workspace as incomplete growth evidence, while retaining the full governed candidate scope and publishing a full coverage report.

## 1.6.0

### Minor Changes

- [#333](https://github.com/agent-teams-ai/engineering-foundation/pull/333) [`28d610a`](https://github.com/agent-teams-ai/engineering-foundation/commit/28d610a71e575e4d033252068fdd08765773f0e5) Thanks [@777genius](https://github.com/777genius)! - Add an opt-in public Node test execution runner that validates exact required test identities against structured completion events.

- [#334](https://github.com/agent-teams-ai/engineering-foundation/pull/334) [`ff3488a`](https://github.com/agent-teams-ai/engineering-foundation/commit/ff3488a7d82b47fbad9a3c3d1289e6494f065fed) Thanks [@777genius](https://github.com/777genius)! - Add a default governed gate for explicit `unknown` assertion bridges in full quality coverage checks, with exact, source-bound admissions and rejecting evidence.

  Tighten Document Authoring contract snapshots and transaction envelope validation, Repository Mutation known-file envelope validation, and the managed Docs Protocol adapter's consumer profile and restoration validation.

### Patch Changes

- Updated dependencies [[`ff3488a`](https://github.com/agent-teams-ai/engineering-foundation/commit/ff3488a7d82b47fbad9a3c3d1289e6494f065fed)]:
  - @agent-teams/document-authoring@0.3.1
  - @agent-teams/repository-mutation@0.2.1

## 1.5.1

### Patch Changes

- [#326](https://github.com/agent-teams-ai/engineering-foundation/pull/326) [`9ce89f8`](https://github.com/agent-teams-ai/engineering-foundation/commit/9ce89f804bf237bcf7f9a6694e05616a5a60ce02) Thanks [@777genius](https://github.com/777genius)! - Keep API Extractor stable for Node declaration surfaces that expose `AbortSignal` while preserving forgotten-export errors.

## 1.5.0

### Minor Changes

- [#317](https://github.com/agent-teams-ai/engineering-foundation/pull/317) [`1674c4a`](https://github.com/agent-teams-ai/engineering-foundation/commit/1674c4a9459c286f52861dd9beacbb0421a2118b) Thanks [@777genius](https://github.com/777genius)! - Add the trusted SDK growth authority integration entrypoint with exact grant,
  completion, receipt, report, and promotion-plan bindings.

  Protocol v3 authenticates exact-source consumer-owned non-release metadata-root
  classification while retaining full topology and historical package obligations.
  Fence source identity after authority completion and bind package observations
  to their own archive and independent installed inventory.

### Patch Changes

- [#317](https://github.com/agent-teams-ai/engineering-foundation/pull/317) [`1674c4a`](https://github.com/agent-teams-ai/engineering-foundation/commit/1674c4a9459c286f52861dd9beacbb0421a2118b) Thanks [@777genius](https://github.com/777genius)! - Complete the SDK growth authority type exports, qualify the complete Foundation archive inventory, and retain observable breaking-change diagnostics when trusted release qualification is unavailable.

- [#317](https://github.com/agent-teams-ai/engineering-foundation/pull/317) [`1674c4a`](https://github.com/agent-teams-ai/engineering-foundation/commit/1674c4a9459c286f52861dd9beacbb0421a2118b) Thanks [@777genius](https://github.com/777genius)! - Export the installed inventory reader signature types and their required type
  dependencies from the SDK growth authority entrypoint.

## 1.4.2

### Patch Changes

- [#323](https://github.com/agent-teams-ai/engineering-foundation/pull/323) [`4dc29ed`](https://github.com/agent-teams-ai/engineering-foundation/commit/4dc29edfaa4de38665e5e663fe7cbf79c53c7039) Thanks [@777genius](https://github.com/777genius)! - Recognize unchanged trailing default generic arguments during public API compatibility comparison.

## 1.4.1

### Patch Changes

- [#321](https://github.com/agent-teams-ai/engineering-foundation/pull/321) [`583b164`](https://github.com/agent-teams-ai/engineering-foundation/commit/583b1647b3c453ec613a21c2a820f7cc6ce5d900) Thanks [@777genius](https://github.com/777genius)! - Fix quality tooling to pass the explicit TypeScript and JavaScript production census targets to Oxlint.

## 1.4.0

### Minor Changes

- [#313](https://github.com/agent-teams-ai/engineering-foundation/pull/313) [`8fd2dd6`](https://github.com/agent-teams-ai/engineering-foundation/commit/8fd2dd69494e1307a71842514f46cee13cf6e0f6) Thanks [@777genius](https://github.com/777genius)! - Add explicit public API compatibility v2 SDK growth execution while preserving
  the v1 parser and comparison semantics. Filesystem context remains unverified;
  the existing check route publishes incomplete evidence rather than trusted
  admission. Report publication uses preimage checks, exclusive writer fencing,
  exact replay and explicit uncertainty after publication.

- [#312](https://github.com/agent-teams-ai/engineering-foundation/pull/312) [`e4bce60`](https://github.com/agent-teams-ai/engineering-foundation/commit/e4bce607c8d8a75bcfe7aaaa754cc653618bb0e5) Thanks [@777genius](https://github.com/777genius)! - Add internal SDK growth admission with exact transition and owner evidence binding, preserving independent released compatibility checks.

- [#310](https://github.com/agent-teams-ai/engineering-foundation/pull/310) [`be9d49b`](https://github.com/agent-teams-ai/engineering-foundation/commit/be9d49bbad435b0fea9d69c018fce6c43609cf1c) Thanks [@777genius](https://github.com/777genius)! - Add the SDK growth observation contract with deterministic surface evidence and retained typed and artifact compatibility snapshots. Preserve existing public API compatibility and optional AbortSignal cancellation.

### Patch Changes

- [#314](https://github.com/agent-teams-ai/engineering-foundation/pull/314) [`36407bf`](https://github.com/agent-teams-ai/engineering-foundation/commit/36407bf1ffd1ced1ae9329f67895e4b128088626) Thanks [@777genius](https://github.com/777genius)! - Include owned `.d.mts` declarations in TypeScript quality coverage and require
  their exact Oxlint selection and compiler context.

- [#316](https://github.com/agent-teams-ai/engineering-foundation/pull/316) [`539ec09`](https://github.com/agent-teams-ai/engineering-foundation/commit/539ec097ecfcb5ab0076c7a44e9212c252d5d702) Thanks [@777genius](https://github.com/777genius)! - Requalify `quality.source-coverage` with Oxlint 1.83.0. Caught errors passed as
  an `AggregateError` cause remain preserved, while discarded caught errors still
  fail the protected `preserve-caught-error` rule.

## 1.3.3

### Patch Changes

- [#307](https://github.com/agent-teams-ai/engineering-foundation/pull/307) [`ae17a36`](https://github.com/agent-teams-ai/engineering-foundation/commit/ae17a36d51e26b6c1012ab9e5ffdc433e322742e) Thanks [@777genius](https://github.com/777genius)! - Deduplicate nested production source roots when a host application is also a production module.

## 1.3.2

### Patch Changes

- [#305](https://github.com/agent-teams-ai/engineering-foundation/pull/305) [`e6a9219`](https://github.com/agent-teams-ai/engineering-foundation/commit/e6a9219ef3be8cf9e733223e2dda21df37288ab8) Thanks [@777genius](https://github.com/777genius)! - Keep application package discovery separate from production source selection in nested Feature Module Standard profiles. Quality census and typed lint now cover exact application source roots without promoting application tests or scripts to production.

## 1.3.1

### Patch Changes

- [#302](https://github.com/agent-teams-ai/engineering-foundation/pull/302) [`3a2aac7`](https://github.com/agent-teams-ai/engineering-foundation/commit/3a2aac7646ec4842d62c22db1bbdb7bba4c6928d) Thanks [@777genius](https://github.com/777genius)! - Parse Oxlint and ESLint suppression explanations separately from rule IDs so exact waivers match comments with human reasons. Preserve rejection of unregistered, global, unscoped, protected-rule, and legacy suppressions.

## 1.3.0

### Minor Changes

- [#296](https://github.com/agent-teams-ai/engineering-foundation/pull/296) [`6828c5b`](https://github.com/agent-teams-ai/engineering-foundation/commit/6828c5bae2a38e4c286621b560ab117e0e49ab0c) Thanks [@777genius](https://github.com/777genius)! - Add the bounded `public-api-audit` CLI, public audit API, and request/report schema exports for read-only A/B/C evidence comparisons using the existing public API classification policy. Reports retain extraction and independent compiler diagnostics, explicit per-pair eligibility, and unsupported reference boundaries.

  Audits always report `releaseEligible:false` and never mutate release baselines. Historical B stored surfaces cannot recover discarded hidden nodes, reference targets, compiler closure, or original export visibility. Archive/build custody remains supplied, unverified evidence; the exported audit schemas do not claim JSON Schema family support. Synthetic qualification does not establish an actual Get Modular A/B/C audit or consumer release admission.

- [#297](https://github.com/agent-teams-ai/engineering-foundation/pull/297) [`506261d`](https://github.com/agent-teams-ai/engineering-foundation/commit/506261d68b6d6211011e73050e8fc16f1d48cbfb) Thanks [@777genius](https://github.com/777genius)! - Add explicit production quality coverage through the quality check CLI and
  quality.source-coverage profile. Foundation configuration v2 adds the declaration
  while retaining immutable v1 loading. No new JavaScript SDK is exported.

### Patch Changes

- [#299](https://github.com/agent-teams-ai/engineering-foundation/pull/299) [`ccd0454`](https://github.com/agent-teams-ai/engineering-foundation/commit/ccd0454df03e8313038b49943f125ba017905adc) Thanks [@777genius](https://github.com/777genius)! - Keep valid A-to-C public API findings when an individual historical baseline is missing or invalid. The audit still exits with incomplete evidence, and the affected historical comparisons remain unavailable.

  Bound report comparisons for the full A/B/C package inventory so aggregate historical exhaustion preserves every per-package comparison and valid A-to-C findings.

  Bound report errors at 4,099: all 4,096 historical B failures plus one failure each for A, C, and input revalidation, preserving comparisons and observations at the combined maximum.

## 1.2.0

### Minor Changes

- [#283](https://github.com/agent-teams-ai/engineering-foundation/pull/283) [`9daa344`](https://github.com/agent-teams-ai/engineering-foundation/commit/9daa34422bfb06afebb32dc3e7a798c14416c8cf) Thanks [@777genius](https://github.com/777genius)! - Add opt-in source-dependency schema v3 with bounded root-package source ownership and overlapping direct-package selection. Pure module-type scopes preserve enclosing dependency authority. Existing v1/v2 configurations remain supported; consumers adopt v3 explicitly.

## 1.1.1

### Patch Changes

- [#276](https://github.com/agent-teams-ai/engineering-foundation/pull/276) [`8823036`](https://github.com/agent-teams-ai/engineering-foundation/commit/8823036c0c4c8036f267b1173329e7dd4c51733e) Thanks [@777genius](https://github.com/777genius)! - Preserve recognized 0.9.0 legacy scaffold evidence by refusing mismatching readers
  before Foundation lock acquisition. Report incompatible regular locks as manual
  recovery without an executable route; retain existing barriers and under-lock
  admission checks. Refs [#260](https://github.com/agent-teams-ai/engineering-foundation/issues/260) and [#271](https://github.com/agent-teams-ai/engineering-foundation/issues/271).

- [#276](https://github.com/agent-teams-ai/engineering-foundation/pull/276) [`8823036`](https://github.com/agent-teams-ai/engineering-foundation/commit/8823036c0c4c8036f267b1173329e7dd4c51733e) Thanks [@777genius](https://github.com/777genius)! - Classify contained baseline replacements during promotion observations as write conflicts while preserving ordinary read and unsafe-target behavior.

## 1.1.0

### Minor Changes

- [#260](https://github.com/agent-teams-ai/engineering-foundation/pull/260) [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87) Thanks [@777genius](https://github.com/777genius)! - Compare concrete wildcard exports and exported JSON Schema bytes through the
  existing public API release policy. Prepare initial records from retained
  archives explicitly; ordinary checks never create a missing artifact baseline.
  Promotion validates typed and artifact surfaces before writing and rejects
  same-version mutation and stale artifact evidence.

- [#260](https://github.com/agent-teams-ai/engineering-foundation/pull/260) [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87) Thanks [@777genius](https://github.com/777genius)! - Add the testing-only scaffolding/qualification entrypoint with runScaffoldCrashQualification. It awaits eleven typed scaffold checkpoints using the production authority, journal and transaction dependencies, enabling disposable consumer crash tests to retain public recovery and exact byte/drift assertions. Production scaffolding APIs and persisted formats are unchanged.

### Patch Changes

- [#260](https://github.com/agent-teams-ai/engineering-foundation/pull/260) [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87) Thanks [@777genius](https://github.com/777genius)! - Read process environment and time through explicit Node boundaries. Use one
  observed instant for both restoration authority bindings, reject invalid clock
  observations, and retain the offline Corepack network restriction.

- [#260](https://github.com/agent-teams-ai/engineering-foundation/pull/260) [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87) Thanks [@777genius](https://github.com/777genius)! - Preserve document envelope v3/v4 and known-file envelope v5 as untrusted manual evidence in split Foundation. Matching claimed version and build strings never grant their local recovery leases; diagnostics direct operators to the claimed owner's exact external reader. Keep current wire6 known-file owner/kernel checks and scaffolding recovery, and bind the frozen historical Plan dependency used by envelope v2. This patch requires the coordinated owner schema cutover before publication.

- Updated dependencies [[`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87), [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87), [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87)]:
  - @agent-teams/document-authoring@0.3.0
  - @agent-teams/repository-mutation@0.2.0

## 1.0.2

### Patch Changes

- [#261](https://github.com/agent-teams-ai/engineering-foundation/pull/261) [`8841f9b`](https://github.com/agent-teams-ai/engineering-foundation/commit/8841f9b534413b68fe1edbba07023fc0367c2aed) Thanks [@777genius](https://github.com/777genius)! - Reject --json for the help and version commands with the standard invalid-input JSON envelope instead of silently ignoring the flag and writing plain text.

- [#263](https://github.com/agent-teams-ai/engineering-foundation/pull/263) [`cdfb13c`](https://github.com/agent-teams-ai/engineering-foundation/commit/cdfb13ca2c50c9ba7e941b9996dae8b4f5746e57) Thanks [@777genius](https://github.com/777genius)! - Document that the JSON Schema \`format\` keyword in these schema catalogs is a reader/tooling annotation, not a runtime-enforced constraint, since \`validateFormats\` is intentionally disabled. No behavior change.

- Updated dependencies [[`174bcf9`](https://github.com/agent-teams-ai/engineering-foundation/commit/174bcf991592715c0e5f205d6a707bc10ec198db), [`cdfb13c`](https://github.com/agent-teams-ai/engineering-foundation/commit/cdfb13ca2c50c9ba7e941b9996dae8b4f5746e57), [`976e596`](https://github.com/agent-teams-ai/engineering-foundation/commit/976e596206b02608ef91e39521a477a7dd3702e2)]:
  - @agent-teams/repository-mutation@0.1.2
  - @agent-teams/document-authoring@0.2.1

## 1.0.1

### Patch Changes

- [#251](https://github.com/agent-teams-ai/engineering-foundation/pull/251) [`24443cf`](https://github.com/agent-teams-ai/engineering-foundation/commit/24443cff28ecc9b2fb993541dbbbdcdec353b12e) Thanks [@777genius](https://github.com/777genius)! - Inspect governed source inside nested coverage and dist directories and explicitly selected generated-name roots while preserving ordinary package-root generated outputs and explicit source-dependency scope.

  Include explicit boundary source roots beneath broader governed roots when traversing coverage and dist routes, including source-file roots and diagnostic fallback discovery. Keep generated siblings excluded and retain v1 governed-only and v2 selected-package coverage.

- [#257](https://github.com/agent-teams-ai/engineering-foundation/pull/257) [`c99caa1`](https://github.com/agent-teams-ai/engineering-foundation/commit/c99caa1a785cfc7c876c79bf6934e228555e6afd) Thanks [@777genius](https://github.com/777genius)! - Publish a coordinated patch wave to obtain a new release provenance origin for managed Cohort qualification, preserving existing package behavior and exact internal dependency alignment.

- [#253](https://github.com/agent-teams-ai/engineering-foundation/pull/253) [`2196ccb`](https://github.com/agent-teams-ai/engineering-foundation/commit/2196ccb00e6161c9be94b22dfc09dee608e53942) Thanks [@777genius](https://github.com/777genius)! - Keep npm alias import slots, target identities, catalog provenance and effective versions distinct when checking dependency declarations and source imports. Apply development-only and reserved-scope restrictions to alias targets without relaxing exact-version or declaration requirements.

  Preserve Node self-reference precedence and valid registry range whitespace. Malformed aliases cannot grant dependency authority. Existing `allow.packages` permissions continue to name import slots.

- Updated dependencies [[`c99caa1`](https://github.com/agent-teams-ai/engineering-foundation/commit/c99caa1a785cfc7c876c79bf6934e228555e6afd), [`0c61b76`](https://github.com/agent-teams-ai/engineering-foundation/commit/0c61b7639029494e44582212f0d3e586887a4eac)]:
  - @agent-teams/repository-mutation@0.1.1
  - @agent-teams/document-authoring@0.2.0

## 1.0.0

### Major Changes

- [#232](https://github.com/agent-teams-ai/engineering-foundation/pull/232) [`e486355`](https://github.com/agent-teams-ai/engineering-foundation/commit/e4863550a0e44769987a98a9f98fa6ccc9b1d014) Thanks [@777genius](https://github.com/777genius)! - Extract portable document authoring into its own package, remove the obsolete
  Engineering Foundation authoring exports and CLI, and rewire Docs Protocol to
  the new-only dependency graph without a compatibility facade.

- [#224](https://github.com/agent-teams-ai/engineering-foundation/pull/224) [`4e22962`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e229623ff555b655e7df24f9d1502ec5b968911) Thanks [@777genius](https://github.com/777genius)! - Extract the zero-monorepo-dependency Repository Mutation leaf, cut generic
  callers over to its new-only API, and remove the obsolete Foundation mutation
  facade.

### Minor Changes

- [#224](https://github.com/agent-teams-ai/engineering-foundation/pull/224) [`4e22962`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e229623ff555b655e7df24f9d1502ec5b968911) Thanks [@777genius](https://github.com/777genius)! - Add source-dependencies v2 with an explicit `packageRoots` contract, closed
  package/source/boundary ownership, manifest-and-architecture workspace edges,
  public-export enforcement, and deterministic runtime/type-only cycle checks.
  Activate v2 in Foundation dogfood while keeping the released v1 schema loadable
  for external consumers.

### Patch Changes

- [#224](https://github.com/agent-teams-ai/engineering-foundation/pull/224) [`4e22962`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e229623ff555b655e7df24f9d1502ec5b968911) Thanks [@777genius](https://github.com/777genius)! - Add the durable post-publication checkpoint to the closed document-authoring qualification API.

- [#227](https://github.com/agent-teams-ai/engineering-foundation/pull/227) [`b0d116e`](https://github.com/agent-teams-ai/engineering-foundation/commit/b0d116ecaeb6e744b3c4ce91d7325502887f6399) Thanks [@777genius](https://github.com/777genius)! - Harden Windows process containment confirmation and emit bounded cleanup
  diagnostics without exposing child-process output. Compile the native helper
  from trusted source text so deep installed package paths never enter CodeDom.

- [#230](https://github.com/agent-teams-ai/engineering-foundation/pull/230) [`8c6a252`](https://github.com/agent-teams-ai/engineering-foundation/commit/8c6a252fe36d868bd3757a370b60775ecdafd185) Thanks [@777genius](https://github.com/777genius)! - Compose the document-authoring and scaffolding journal stores over one shared
  journal slot store in Repository Mutation's Node-only mechanism surface. Both owners
  keep their released on-disk names, byte formats, fault phases, crash residue,
  and error wording; only the duplicated candidate, quarantine, retirement, and
  reconciliation mechanics now live in one implementation. The retired
  pretty-printed scaffold journal writer is removed; reading the historical format
  is unchanged.

  Two deliberate hardenings come with the shared store. A journal file that
  disappears during a proof now reports the owner's "changed" diagnostic instead
  of a raw `ENOENT`. Document authoring now re-proves its candidate immediately
  before hard-linking it into the canonical slot and refuses to report a removal
  as complete when the canonical slot was recreated concurrently, matching what
  scaffolding already guaranteed. Both owners now validate the journal before
  probing slot occupancy, so an invalid journal aimed at an occupied slot reports
  the contract error first.

- Updated dependencies [[`14ff06f`](https://github.com/agent-teams-ai/engineering-foundation/commit/14ff06fd984c33106b5322d672bc1e0af2bbc9f8), [`e486355`](https://github.com/agent-teams-ai/engineering-foundation/commit/e4863550a0e44769987a98a9f98fa6ccc9b1d014), [`4e22962`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e229623ff555b655e7df24f9d1502ec5b968911), [`8c6a252`](https://github.com/agent-teams-ai/engineering-foundation/commit/8c6a252fe36d868bd3757a370b60775ecdafd185)]:
  - @agent-teams/document-authoring@0.1.0
  - @agent-teams/repository-mutation@0.1.0

## 0.21.0

### Minor Changes

- [#217](https://github.com/agent-teams-ai/engineering-foundation/pull/217) [`24c7b35`](https://github.com/agent-teams-ai/engineering-foundation/commit/24c7b355123cab25a8d143f29e48adb33874fbdf) Thanks [@777genius](https://github.com/777genius)! - Add the immutable four-field v1 scoped scaffolding recovery overload while
  preserving the existing one-argument API, CLI, journal protocol, and portable
  recovery. Scope paths follow the published v1 schema without host-specific
  narrowing.

### Patch Changes

- [#217](https://github.com/agent-teams-ai/engineering-foundation/pull/217) [`24c7b35`](https://github.com/agent-teams-ai/engineering-foundation/commit/24c7b355123cab25a8d143f29e48adb33874fbdf) Thanks [@777genius](https://github.com/777genius)! - Emit one canonical JSON error envelope when SIGINT or SIGTERM cancels quality-gate
  configuration or catalog loading, with exit codes 130 and 143 respectively.
  Retain an already observed successful task as passed with exit code 0 while the
  aggregate run is cancelled, and keep task or containment failures authoritative
  over cancellation.

## 0.20.0

### Minor Changes

- [#203](https://github.com/agent-teams-ai/engineering-foundation/pull/203) [`b6151f7`](https://github.com/agent-teams-ai/engineering-foundation/commit/b6151f7f7f8118817318ba8c060659e84c7e7a7f) Thanks [@777genius](https://github.com/777genius)! - Add the data-only Docs Protocol qualification v2 suite, complete authoring previews, fixed-index readiness, and reusable local owner sets while preserving v1 migration routes.

### Patch Changes

- [#201](https://github.com/agent-teams-ai/engineering-foundation/pull/201) [`58a3766`](https://github.com/agent-teams-ai/engineering-foundation/commit/58a37663e84f1225ca4866b71c61ae88a783c8a6) Thanks [@777genius](https://github.com/777genius)! - Fix the repository agent workflow changed-scope script to invoke the built Foundation CLI reliably from a source checkout.

## 0.19.0

### Minor Changes

- [#192](https://github.com/agent-teams-ai/engineering-foundation/pull/192) [`393c51e`](https://github.com/agent-teams-ai/engineering-foundation/commit/393c51ebaa823d9b107fae287416aa821ac53548) Thanks [@777genius](https://github.com/777genius)! - Guarantee fail-safe operation-lock release and preserve actionable known-file
  recovery status. Keep Docs Protocol JSON output machine-readable for bounded
  argument failures and enforce its internal source-layer boundaries.

### Patch Changes

- [#195](https://github.com/agent-teams-ai/engineering-foundation/pull/195) [`fa9bbf9`](https://github.com/agent-teams-ai/engineering-foundation/commit/fa9bbf93afb43fbf1a8d72cbefc90f5b2878f7b8) Thanks [@777genius](https://github.com/777genius)! - Preserve the primary known-file transaction or recovery failure when operation-lock
  release also fails, while retaining recovery evidence until lock release succeeds.

## 0.18.0

### Minor Changes

- [#188](https://github.com/agent-teams-ai/engineering-foundation/pull/188) [`b4b5f14`](https://github.com/agent-teams-ai/engineering-foundation/commit/b4b5f1466238e90c4e55db6a4faadd8ffb4c53ae) Thanks [@777genius](https://github.com/777genius)! - Add bounded unexpected-failure diagnostics without changing the v1 check-report contract, expose repository-mutation qualification seams through a dedicated subpath, and deprecate the retained concrete and low-level aliases.

### Patch Changes

- [#186](https://github.com/agent-teams-ai/engineering-foundation/pull/186) [`8469679`](https://github.com/agent-teams-ai/engineering-foundation/commit/8469679d25a60974f7059425283b0d065e4c7c98) Thanks [@777genius](https://github.com/777genius)! - Classify known-file recovery transitions at the application boundary without changing recovery behavior or wire contracts.

- [#190](https://github.com/agent-teams-ai/engineering-foundation/pull/190) [`bc50b70`](https://github.com/agent-teams-ai/engineering-foundation/commit/bc50b704aa4f3832d612b4a1c94738335be702c9) Thanks [@777genius](https://github.com/777genius)! - Decompose known-file apply observation, durable transitions, filesystem effects, and operation orchestration without changing its wire or fault contracts.

- [#189](https://github.com/agent-teams-ai/engineering-foundation/pull/189) [`d41f51c`](https://github.com/agent-teams-ai/engineering-foundation/commit/d41f51c641a6318b69ac33f29154baf7640c9bf0) Thanks [@777genius](https://github.com/777genius)! - Require ready-for-review coverage in explicitly filtered pull-request Dependency Review workflows.

## 0.17.0

### Minor Changes

- [#171](https://github.com/agent-teams-ai/engineering-foundation/pull/171) [`21184bf`](https://github.com/agent-teams-ai/engineering-foundation/commit/21184bfcd9b19e2a8bc23ab2d0c68d987c2e92cd) Thanks [@777genius](https://github.com/777genius)! - Add the opt-in `quality.gate-runner` capability and explicit `gate run` CLI for deterministic, bounded package-script DAG profiles with timeout, cancellation, and versioned result evidence.

- [#140](https://github.com/agent-teams-ai/engineering-foundation/pull/140) [`b228651`](https://github.com/agent-teams-ai/engineering-foundation/commit/b2286510150293e7355a7abe284432a9e3d3671d) Thanks [@777genius](https://github.com/777genius)! - Add recoverable exact-preimage known-file transactions to Foundation and a
  write-free, cohort-bound Docs Protocol consumer integration lifecycle with
  deterministic check, plan, apply, recovery, schemas, and offline sandbox E2E.

- [#113](https://github.com/agent-teams-ai/engineering-foundation/pull/113) [`9b1544b`](https://github.com/agent-teams-ai/engineering-foundation/commit/9b1544bcefed647fbe7d4bee5a05d12cd526d6d6) Thanks [@777genius](https://github.com/777genius)! - Add the versioned Foundation directory-materialization kernel used by the
  staged unified documentation protocol. Provide deterministic planning,
  publication, evidence, and recovery backed by consumer-owned data-only profiles
  and portable transactional filesystem guarantees.

### Patch Changes

- [#173](https://github.com/agent-teams-ai/engineering-foundation/pull/173) [`207a357`](https://github.com/agent-teams-ai/engineering-foundation/commit/207a3570370eeb23dd8c4ea39d8ed836a00e4916) Thanks [@777genius](https://github.com/777genius)! - Derive the private capability and rule registries from one typed module descriptor list.

- [#166](https://github.com/agent-teams-ai/engineering-foundation/pull/166) [`da4a859`](https://github.com/agent-teams-ai/engineering-foundation/commit/da4a859eb1bd86e9a51373751c5329d45a120fc5) Thanks [@777genius](https://github.com/777genius)! - Publish a fresh Foundation prerelease so the pending Docs Protocol rc11 and its
  exact dependency are produced by one protected-main provenance commit.

- [#156](https://github.com/agent-teams-ai/engineering-foundation/pull/156) [`89cd8d2`](https://github.com/agent-teams-ai/engineering-foundation/commit/89cd8d2226b0214b37eb2258b4dc078a20715fd4) Thanks [@777genius](https://github.com/777genius)! - Bundle the qualified rc7 Cohort's immutable managed assets so consumers can prove
  and execute upgrades to successor Cohorts without weakening conflict detection.

- [#160](https://github.com/agent-teams-ai/engineering-foundation/pull/160) [`c5f3718`](https://github.com/agent-teams-ai/engineering-foundation/commit/c5f3718f1c4829de00bacaf5f37b0ead133abdd2) Thanks [@777genius](https://github.com/777genius)! - Bundle the qualified rc9 Cohort as an immutable upgrade source and accept
  consumer-specific registry-bound transitive resolutions while preserving exact
  managed package versions, SRI, physical resolution, and dependency edges.

- [#146](https://github.com/agent-teams-ai/engineering-foundation/pull/146) [`06c6586`](https://github.com/agent-teams-ai/engineering-foundation/commit/06c6586b2426cfeb605be20d9089c70fb246a7cf) Thanks [@777genius](https://github.com/777genius)! - Refresh the Foundation release identity so the corrected Docs Protocol can
  publish as one provenance-owned ordered pair.

- [#153](https://github.com/agent-teams-ai/engineering-foundation/pull/153) [`ed0a09b`](https://github.com/agent-teams-ai/engineering-foundation/commit/ed0a09b2b2c807e8362c0afe5a84d1d2bff2e982) Thanks [@777genius](https://github.com/777genius)! - Publish a fresh Foundation prerelease from the same source commit as the pending Docs Protocol prerelease so the exact package pair preserves its ordered provenance invariant.

- [#149](https://github.com/agent-teams-ai/engineering-foundation/pull/149) [`9a68e79`](https://github.com/agent-teams-ai/engineering-foundation/commit/9a68e7975093e426efe1b970f273a86ad9f55f9d) Thanks [@777genius](https://github.com/777genius)! - Bundle the withdrawn rc1 Cohort's immutable documentation assets so corrected
  successor Cohorts can prove and execute their declared rollback edge.

- [#168](https://github.com/agent-teams-ai/engineering-foundation/pull/168) [`36d9053`](https://github.com/agent-teams-ai/engineering-foundation/commit/36d905362955255c3faed930b11a1e6f05a87ee9) Thanks [@777genius](https://github.com/777genius)! - Add a read-only repository agent workflow command that explains effective `AGENTS.md` precedence, shadowing, byte budgets, and digests for a selected file.

- [#179](https://github.com/agent-teams-ai/engineering-foundation/pull/179) [`dd3a17c`](https://github.com/agent-teams-ai/engineering-foundation/commit/dd3a17ca67a397d90340243e0566f3db94c34458) Thanks [@777genius](https://github.com/777genius)! - Mark the legacy Foundation docs CLI as a frozen compatibility surface, emit a
  stable human-mode deprecation diagnostic, and direct current usage to Docs
  Protocol without changing legacy JSON behavior.

- [#172](https://github.com/agent-teams-ai/engineering-foundation/pull/172) [`c099de7`](https://github.com/agent-teams-ai/engineering-foundation/commit/c099de7195c4c926bec0999a3936114435861b07) Thanks [@777genius](https://github.com/777genius)! - Report deterministic committed, staged, unstaged, and untracked changed-scope evidence with immutable Git identities, a stable digest, strict UTF-8 paths, and hardened read-only Git discovery.

- [#178](https://github.com/agent-teams-ai/engineering-foundation/pull/178) [`5724da1`](https://github.com/agent-teams-ai/engineering-foundation/commit/5724da1399182efbc424292101e599b1125cbb30) Thanks [@777genius](https://github.com/777genius)! - Harden effective-instruction target validation, exact CLI arity, byte-budget reads, stable metadata observation, Codex-compatible text admission, and deterministic digest evidence.

- [#141](https://github.com/agent-teams-ai/engineering-foundation/pull/141) [`055f86e`](https://github.com/agent-teams-ai/engineering-foundation/commit/055f86eab2413cca4f0ff269bdaff3d979dd0f70) Thanks [@777genius](https://github.com/777genius)! - Honor the exact Changesets initial version when promoting public API baselines within one numbered prerelease train.

- [#158](https://github.com/agent-teams-ai/engineering-foundation/pull/158) [`ca276ca`](https://github.com/agent-teams-ai/engineering-foundation/commit/ca276ca5a502ceba013106bf2270bc87b9b407a5) Thanks [@777genius](https://github.com/777genius)! - Keep ordered trusted publishing open for bounded three-minute npm provenance and idempotent GitHub reconciliation windows.

## 0.17.0-rc.8

### Patch Changes

- [#166](https://github.com/agent-teams-ai/engineering-foundation/pull/166) [`da4a859`](https://github.com/agent-teams-ai/engineering-foundation/commit/da4a859eb1bd86e9a51373751c5329d45a120fc5) Thanks [@777genius](https://github.com/777genius)! - Publish a fresh Foundation prerelease so the pending Docs Protocol rc11 and its
  exact dependency are produced by one protected-main provenance commit.

## 0.17.0-rc.7

### Patch Changes

- [#160](https://github.com/agent-teams-ai/engineering-foundation/pull/160) [`c5f3718`](https://github.com/agent-teams-ai/engineering-foundation/commit/c5f3718f1c4829de00bacaf5f37b0ead133abdd2) Thanks [@777genius](https://github.com/777genius)! - Bundle the qualified rc9 Cohort as an immutable upgrade source and accept
  consumer-specific registry-bound transitive resolutions while preserving exact
  managed package versions, SRI, physical resolution, and dependency edges.

## 0.17.0-rc.6

### Patch Changes

- [#158](https://github.com/agent-teams-ai/engineering-foundation/pull/158) [`ca276ca`](https://github.com/agent-teams-ai/engineering-foundation/commit/ca276ca5a502ceba013106bf2270bc87b9b407a5) Thanks [@777genius](https://github.com/777genius)! - Keep ordered trusted publishing open for bounded three-minute npm provenance and idempotent GitHub reconciliation windows.

## 0.17.0-rc.5

### Patch Changes

- [#156](https://github.com/agent-teams-ai/engineering-foundation/pull/156) [`89cd8d2`](https://github.com/agent-teams-ai/engineering-foundation/commit/89cd8d2226b0214b37eb2258b4dc078a20715fd4) Thanks [@777genius](https://github.com/777genius)! - Bundle the qualified rc7 Cohort's immutable managed assets so consumers can prove
  and execute upgrades to successor Cohorts without weakening conflict detection.

## 0.17.0-rc.4

### Patch Changes

- [#153](https://github.com/agent-teams-ai/engineering-foundation/pull/153) [`ed0a09b`](https://github.com/agent-teams-ai/engineering-foundation/commit/ed0a09b2b2c807e8362c0afe5a84d1d2bff2e982) Thanks [@777genius](https://github.com/777genius)! - Publish a fresh Foundation prerelease from the same source commit as the pending Docs Protocol prerelease so the exact package pair preserves its ordered provenance invariant.

## 0.17.0-rc.3

### Patch Changes

- [#149](https://github.com/agent-teams-ai/engineering-foundation/pull/149) [`9a68e79`](https://github.com/agent-teams-ai/engineering-foundation/commit/9a68e7975093e426efe1b970f273a86ad9f55f9d) Thanks [@777genius](https://github.com/777genius)! - Bundle the withdrawn rc1 Cohort's immutable documentation assets so corrected
  successor Cohorts can prove and execute their declared rollback edge.

## 0.17.0-rc.2

### Patch Changes

- [#146](https://github.com/agent-teams-ai/engineering-foundation/pull/146) [`06c6586`](https://github.com/agent-teams-ai/engineering-foundation/commit/06c6586b2426cfeb605be20d9089c70fb246a7cf) Thanks [@777genius](https://github.com/777genius)! - Refresh the Foundation release identity so the corrected Docs Protocol can
  publish as one provenance-owned ordered pair.

## 0.17.0-rc.1

### Minor Changes

- [#140](https://github.com/agent-teams-ai/engineering-foundation/pull/140) [`b228651`](https://github.com/agent-teams-ai/engineering-foundation/commit/b2286510150293e7355a7abe284432a9e3d3671d) Thanks [@777genius](https://github.com/777genius)! - Add recoverable exact-preimage known-file transactions to Foundation and a
  write-free, cohort-bound Docs Protocol consumer integration lifecycle with
  deterministic check, plan, apply, recovery, schemas, and offline sandbox E2E.

### Patch Changes

- [#141](https://github.com/agent-teams-ai/engineering-foundation/pull/141) [`055f86e`](https://github.com/agent-teams-ai/engineering-foundation/commit/055f86eab2413cca4f0ff269bdaff3d979dd0f70) Thanks [@777genius](https://github.com/777genius)! - Honor the exact Changesets initial version when promoting public API baselines within one numbered prerelease train.

## 0.17.0-rc.0

### Minor Changes

- [#113](https://github.com/agent-teams-ai/engineering-foundation/pull/113) [`9b1544b`](https://github.com/agent-teams-ai/engineering-foundation/commit/9b1544bcefed647fbe7d4bee5a05d12cd526d6d6) Thanks [@777genius](https://github.com/777genius)! - Add the versioned Foundation directory-materialization kernel used by the
  staged unified documentation protocol. Provide deterministic planning,
  publication, evidence, and recovery backed by consumer-owned data-only profiles
  and portable transactional filesystem guarantees.

## 0.16.1

### Patch Changes

- [#115](https://github.com/agent-teams-ai/engineering-foundation/pull/115) [`dbbcf71`](https://github.com/agent-teams-ai/engineering-foundation/commit/dbbcf7126d3438eb11991264b97265f0ccde0110) Thanks [@777genius](https://github.com/777genius)! - Allow repository security policy to declare exact reviewed workflow paths that use `pull_request_target`, while rejecting undeclared and stale privileged-trigger routes.

- [#111](https://github.com/agent-teams-ai/engineering-foundation/pull/111) [`6138b28`](https://github.com/agent-teams-ai/engineering-foundation/commit/6138b286738a0c60d21d49656e5a91a271fce07c) Thanks [@777genius](https://github.com/777genius)! - Fail fast when capability or diagnostic rule registries contain duplicate IDs,
  and keep configured capabilities aligned with the runtime registry.

## 0.16.1-rc.0

### Patch Changes

- [#115](https://github.com/agent-teams-ai/engineering-foundation/pull/115) [`dbbcf71`](https://github.com/agent-teams-ai/engineering-foundation/commit/dbbcf7126d3438eb11991264b97265f0ccde0110) Thanks [@777genius](https://github.com/777genius)! - Allow repository security policy to declare exact reviewed workflow paths that use `pull_request_target`, while rejecting undeclared and stale privileged-trigger routes.

- [#111](https://github.com/agent-teams-ai/engineering-foundation/pull/111) [`6138b28`](https://github.com/agent-teams-ai/engineering-foundation/commit/6138b286738a0c60d21d49656e5a91a271fce07c) Thanks [@777genius](https://github.com/777genius)! - Fail fast when capability or diagnostic rule registries contain duplicate IDs,
  and keep configured capabilities aligned with the runtime registry.

## 0.16.0

### Minor Changes

- [#99](https://github.com/agent-teams-ai/engineering-foundation/pull/99) [`a030267`](https://github.com/agent-teams-ai/engineering-foundation/commit/a0302673c0ba5d2dd2e38f9e32942f0aea80772f) Thanks [@777genius](https://github.com/777genius)! - Add the durable document-writer release candidate with exact Plan application,
  transaction recovery, receipt evidence, and the versioned envelope v3 schema.
  Expose versioned document transaction inspection for exact `docs-recover`
  routing while preserving the legacy local-mode status contract.
  Correct selected-capability coverage semantics and add a versioned JSON failure
  envelope for non-document CLI commands.

## 0.16.0-rc.0

### Minor Changes

- [#99](https://github.com/agent-teams-ai/engineering-foundation/pull/99) [`a030267`](https://github.com/agent-teams-ai/engineering-foundation/commit/a0302673c0ba5d2dd2e38f9e32942f0aea80772f) Thanks [@777genius](https://github.com/777genius)! - Add the durable document-writer release candidate with exact Plan application,
  transaction recovery, receipt evidence, and the versioned envelope v3 schema.
  Expose versioned document transaction inspection for exact `docs-recover`
  routing while preserving the legacy local-mode status contract.
  Correct selected-capability coverage semantics and add a versioned JSON failure
  envelope for non-document CLI commands.

## 0.15.0

### Minor Changes

- [#97](https://github.com/agent-teams-ai/engineering-foundation/pull/97) [`11d1fcb`](https://github.com/agent-teams-ai/engineering-foundation/commit/11d1fcb536e818f0444b8b317f043aba7aa1b928) Thanks [@777genius](https://github.com/777genius)! - Add deterministic read-only document planning from a governed Intent and consumer authorities.

### Patch Changes

- [#96](https://github.com/agent-teams-ai/engineering-foundation/pull/96) [`7d82fd6`](https://github.com/agent-teams-ai/engineering-foundation/commit/7d82fd672a232e4897add738596c5bf40ff2d97f) Thanks [@777genius](https://github.com/777genius)! - Harden published compatibility qualification with one fail-closed npm install timeout retry shared across the complete E2E.

## 0.14.0

### Minor Changes

- [#94](https://github.com/agent-teams-ai/engineering-foundation/pull/94) [`3f0d16e`](https://github.com/agent-teams-ai/engineering-foundation/commit/3f0d16e1172a387e0ed00606988b4e3fd89a669c) Thanks [@777genius](https://github.com/777genius)! - Correct the pre-adoption document-authoring v1 contracts with explicit path inputs, closed identity and placement semantics, domain-separated digests, canonical Markdown rendering, and shared portable path conformance vectors.

## 0.13.1

### Patch Changes

- [#93](https://github.com/agent-teams-ai/engineering-foundation/pull/93) [`e68e0d4`](https://github.com/agent-teams-ai/engineering-foundation/commit/e68e0d4dcde95deec2d0d851274c8cfdbec087ed) Thanks [@777genius](https://github.com/777genius)! - Make concurrent exact repository publications converge when hard-link cleanup briefly changes inode metadata.

- [#91](https://github.com/agent-teams-ai/engineering-foundation/pull/91) [`1c4843d`](https://github.com/agent-teams-ai/engineering-foundation/commit/1c4843d1cc75bf6b9578d94a3e01748d1791e3a1) Thanks [@777genius](https://github.com/777genius)! - Extract private repository-mutation primitives for shared transaction and filesystem safety without changing the public package API.

## 0.13.0

### Minor Changes

- [#89](https://github.com/agent-teams-ai/engineering-foundation/pull/89) [`70e6a2b`](https://github.com/agent-teams-ai/engineering-foundation/commit/70e6a2b889602878bd98959ea64bb9854c020085) Thanks [@777genius](https://github.com/777genius)! - Add the internal Foundation transaction coordinator, semantic legacy and v2
  envelope inspection, preserved package-artifact identity diagnostics, a
  crash-safe owner-token operation lock, local-mode crash-state admission, and
  persistent downgrade barriers shared by scaffolding and local package switching.

## 0.12.0

### Minor Changes

- [#85](https://github.com/agent-teams-ai/engineering-foundation/pull/85) [`57d1378`](https://github.com/agent-teams-ai/engineering-foundation/commit/57d137871e325649a8ae246b760e9298f7b8cddc) Thanks [@777genius](https://github.com/777genius)! - Add the deterministic read-only document catalog API and strict authority adapters.

- [#84](https://github.com/agent-teams-ai/engineering-foundation/pull/84) [`03f4201`](https://github.com/agent-teams-ai/engineering-foundation/commit/03f4201f46f45bedf1240a8018b919b50fc6859b) Thanks [@777genius](https://github.com/777genius)! - Publish the closed document authoring protocol schemas and transaction envelope
  contracts without enabling a runtime writer.

- [#86](https://github.com/agent-teams-ai/engineering-foundation/pull/86) [`4123de0`](https://github.com/agent-teams-ai/engineering-foundation/commit/4123de02d0e1e5fc808adf2c284530607dcd0276) Thanks [@777genius](https://github.com/777genius)! - Add deterministic read-only document search with structured filters, canonical
  JSON output, and the `docs find` CLI command.

## 0.11.0

### Minor Changes

- [#81](https://github.com/agent-teams-ai/engineering-foundation/pull/81) [`95685d3`](https://github.com/agent-teams-ai/engineering-foundation/commit/95685d3b60a1af4a3c11dd381f3284107ee33177) Thanks [@777genius](https://github.com/777genius)! - Allow empty and single-axis XState evidence profiles and clarify that axis identifiers are opaque, consumer-owned topology.

## 0.10.0

### Minor Changes

- [#73](https://github.com/agent-teams-ai/engineering-foundation/pull/73) [`7bf6e85`](https://github.com/agent-teams-ai/engineering-foundation/commit/7bf6e850e983fdf439417a1640f5d99ae5bbc040) Thanks [@777genius](https://github.com/777genius)! - Add the opt-in `quality.executable-specifications` capability for strict local
  JSON schemas and documents, generated type bindings, independent consumer gate
  bindings, and optional XState artifact connectivity without executing consumer
  scripts. Add explicit development-only source boundaries for truthful tooling
  imports and reject duplicate keys, comments, and trailing commas in governed
  JSON before schema validation. Fence runtime package-name imports from workspace
  packages containing development boundaries, and bound executable catalog
  topology, package discovery, artifact counts, and aggregate inspection bytes.

## 0.9.0

### Minor Changes

- [#67](https://github.com/agent-teams-ai/engineering-foundation/pull/67) [`60ba289`](https://github.com/agent-teams-ai/engineering-foundation/commit/60ba2897891a54f115cdf3c25b9b06496448b8ad) Thanks [@777genius](https://github.com/777genius)! - Collapse provisional Public API, Protobuf qualification and Scaffolding contract
  branches into one current Foundation-owned `v1` while preserving the hardened
  behavior. Remove parallel schemas and compatibility readers, document the
  pre-adoption coordinated-update policy, and add an executable regression gate.

## 0.8.0

### Minor Changes

- [#65](https://github.com/agent-teams-ai/engineering-foundation/pull/65) [`5b3150f`](https://github.com/agent-teams-ai/engineering-foundation/commit/5b3150f670baa171d587417ff4b862f5622080fb) Thanks [@777genius](https://github.com/777genius)! - Add the closed generic Node TypeScript library-boundary scaffolding recipe with
  composition-owned roles, verified owner metadata, varied deterministic fixtures,
  and packed CLI qualification.

- [#59](https://github.com/agent-teams-ai/engineering-foundation/pull/59) [`c922527`](https://github.com/agent-teams-ai/engineering-foundation/commit/c92252788afe9d853d257d678c1810107ef99160) Thanks [@777genius](https://github.com/777genius)! - Add reproducible pinned Buf `FILE` qualification with versioned evidence binding,
  strict normal-check validation, and a real compatibility E2E gate.

  This pre-1.0 minor intentionally requires capability configuration v2 and
  qualification evidence v2. Existing v1 schemas remain published as immutable
  history, but consumers must regenerate qualification evidence through the
  protected command before upgrading.

- [#52](https://github.com/agent-teams-ai/engineering-foundation/pull/52) [`b67b516`](https://github.com/agent-teams-ai/engineering-foundation/commit/b67b51691a74c6c5167b10c7ba836e7a26edbe47) Thanks [@777genius](https://github.com/777genius)! - Replace the provisional scaffolding surface with one canonical source-bound
  Plan, Receipt, and recovery-journal contract. Owner authority is referenced once
  by document ID and resolved deterministically from bounded consumer document
  roots.

## 0.7.0

### Minor Changes

- [#56](https://github.com/agent-teams-ai/engineering-foundation/pull/56) [`1dafac7`](https://github.com/agent-teams-ai/engineering-foundation/commit/1dafac73eb3b27976b88443ad3f595d102981013) Thanks [@777genius](https://github.com/777genius)! - Consolidate `architecture.source-dependencies` into its single `schemaVersion: 1`
  contract while preserving mandatory entrypoints, ambiguous-boundary rejection,
  cross-boundary import fencing, and runtime and type-only cycle checks.

  Consumers using the short-lived `0.6.0` source-dependency schema must change
  `schemaVersion: 2` to `schemaVersion: 1`; their entrypoints and policy remain the
  same.

## 0.6.0

### Minor Changes

- [#46](https://github.com/agent-teams-ai/engineering-foundation/pull/46) [`8abf24f`](https://github.com/agent-teams-ai/engineering-foundation/commit/8abf24f0d4664fd2e87e139caca8b861ca4816e5) Thanks [@777genius](https://github.com/777genius)! - Add deterministic source graph v2, documentation and ADR governance, Protobuf
  and JSON Schema release checks, property-test replay helpers, and hardened
  workflow security qualification.

  This pre-1.0 minor also hardens existing public API compatibility policies.
  Schema v1 consumers must move any custom released baseline to
  `architecture/public-api/<package-local-name>.json`. Breaking-change approvals
  must resolve through the immutable accepted-ADR baseline; raw ADR Markdown is no
  longer sufficient evidence. Follow the migration procedure in
  `docs/architecture/public-api-compatibility.md` before upgrading an affected
  consumer.

## 0.5.0

### Minor Changes

- [#38](https://github.com/agent-teams-ai/engineering-foundation/pull/38) [`a2203d2`](https://github.com/agent-teams-ai/engineering-foundation/commit/a2203d21dad85ea35399ae13842cd354705034dd) Thanks [@777genius](https://github.com/777genius)! - Add the closed deterministic scaffolding protocol, filesystem executor, recovery flow, public schemas, and first conformance-fixture vertical.

- [#40](https://github.com/agent-teams-ai/engineering-foundation/pull/40) [`f65fc4a`](https://github.com/agent-teams-ai/engineering-foundation/commit/f65fc4a1707936f25a9049c0bd1c212ce365d45e) Thanks [@777genius](https://github.com/777genius)! - Add the portable repository agent workflow capability and changed-file preflight runner.

- [#33](https://github.com/agent-teams-ai/engineering-foundation/pull/33) [`f8fd6b6`](https://github.com/agent-teams-ai/engineering-foundation/commit/f8fd6b6672c589cf4f0c209f3bb57048d1049e87) Thanks [@777genius](https://github.com/777genius)! - Publish opt-in production and test maintainability presets with documented,
  conformance-tested size, complexity, nesting, and parameter budgets.

### Patch Changes

- [#32](https://github.com/agent-teams-ai/engineering-foundation/pull/32) [`768a2f0`](https://github.com/agent-teams-ai/engineering-foundation/commit/768a2f04d8e2afb8a37d5cb1889212e3979f33a9) Thanks [@777genius](https://github.com/777genius)! - Accept pnpm catalog aliases only when their target is pinned to an exact semantic version.

## 0.4.1

### Patch Changes

- [#28](https://github.com/agent-teams-ai/engineering-foundation/pull/28) [`9e290d3`](https://github.com/agent-teams-ai/engineering-foundation/commit/9e290d32732d3494edb8300622d002310c145c54) Thanks [@777genius](https://github.com/777genius)! - Accept pnpm peer-context suffixes while preserving exact registry provenance checks.

## 0.4.0

### Minor Changes

- [#23](https://github.com/agent-teams-ai/engineering-foundation/pull/23) [`704ad29`](https://github.com/agent-teams-ai/engineering-foundation/commit/704ad29200b6dfd7765fc34ee91314f42aa6887c) Thanks [@777genius](https://github.com/777genius)! - Add accepted suppression governance, released TypeScript API compatibility, and publishing-repository security capabilities with deterministic fixtures, replay-safe release integration, and explicit consumer adoption gates.

## 0.3.0

### Minor Changes

- [#20](https://github.com/agent-teams-ai/engineering-foundation/pull/20) [`0772e8d`](https://github.com/agent-teams-ai/engineering-foundation/commit/0772e8d4042116a347b6184cf998fd611e312d05) Thanks [@777genius](https://github.com/777genius)! - Add the source dependency architecture capability, type-aware Oxlint preset,
  closed-world boundary conformance, and stronger package-consumer verification.
  Programmatic local-mode service construction now requires an explicit clock;
  the CLI supplies the system-clock adapter at its composition root.

## 0.2.1

### Patch Changes

- [#10](https://github.com/agent-teams-ai/engineering-foundation/pull/10) [`a98a948`](https://github.com/agent-teams-ai/engineering-foundation/commit/a98a948d884f05dba112d1146097f41008615d72) Thanks [@777genius](https://github.com/777genius)! - Reject malformed CLI invocations deterministically, classify an unavailable
  consumer root as invalid input, and map schema-validated configuration into
  capability-owned internal settings instead of maintaining mirror contract types.

## 0.2.0

### Minor Changes

- [#8](https://github.com/agent-teams-ai/engineering-foundation/pull/8) [`a8ccd83`](https://github.com/agent-teams-ai/engineering-foundation/commit/a8ccd83dd97d63ddb8ca8c3c41dfb6e4089403d2) Thanks [@777genius](https://github.com/777genius)! - Add the schema-first executable capability runtime, the
  `workspace.dependency-declarations` pnpm policy, deterministic aggregate reports,
  shared Oxlint and TypeScript presets, and strict YAML configuration. This removes
  the pre-0.2 executable `foundation.config.mjs` API.

## 0.1.1

### Patch Changes

- [#5](https://github.com/agent-teams-ai/engineering-foundation/pull/5) [`0522d33`](https://github.com/agent-teams-ai/engineering-foundation/commit/0522d33d0b96da05fb43f2f0afb8a65e17b11bcb) Thanks [@777genius](https://github.com/777genius)! - Accept the package-manager `--` argument separator in foundation CLI wrappers.
