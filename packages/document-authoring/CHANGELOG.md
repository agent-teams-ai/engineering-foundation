# Changelog

## 0.3.11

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

- Updated dependencies [[`9d39c3e`](https://github.com/agent-teams-ai/engineering-foundation/commit/9d39c3e407507dcd7c1a96a1662f87074dadbc02)]:
  - @agent-teams/repository-mutation@0.5.3

## 0.3.10

### Patch Changes

- [#513](https://github.com/agent-teams-ai/engineering-foundation/pull/513) [`d7bfd51`](https://github.com/agent-teams-ai/engineering-foundation/commit/d7bfd512a4a70c65659a5b31008f58c91b96272b) Thanks [@777genius](https://github.com/777genius)! - Observe explicit HTML anchor names and IDs on supported anchor elements in the
  GitHub Markdown profile. Stable section links continue to resolve after heading
  renames, while code, comments and raw-text content do not create anchors. Keep
  ordinary generated heading slugs and the existing local resolution contract.

  Version Feature Module Standard with the Foundation release because its canonical
  packed manifest binds the exact Foundation development dependency.

## 0.3.9

### Patch Changes

- [#479](https://github.com/agent-teams-ai/engineering-foundation/pull/479) [`8db5a6b`](https://github.com/agent-teams-ai/engineering-foundation/commit/8db5a6b9e34a54edd5a6aa8fbda70823c7005191) Thanks [@777genius](https://github.com/777genius)! - Request fresh coordinated package versions after the previous Node 26 managed-upgrade release could not complete verification of npm's publish attestation. This forward publication recovery preserves public APIs and runtime behavior. The ordinary publisher must verify the exact package bytes, registry signatures, and both provenance and publish attestations before the delivery can be accepted.

- Updated dependencies [[`8db5a6b`](https://github.com/agent-teams-ai/engineering-foundation/commit/8db5a6b9e34a54edd5a6aa8fbda70823c7005191)]:
  - @agent-teams/repository-mutation@0.5.2

## 0.3.8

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

## 0.3.7

### Patch Changes

- Updated dependencies [[`942b616`](https://github.com/agent-teams-ai/engineering-foundation/commit/942b616a4b79b9509a6a89d36205d7b1788d0928)]:
  - @agent-teams/repository-mutation@0.5.0

## 0.3.6

### Patch Changes

- [#444](https://github.com/agent-teams-ai/engineering-foundation/pull/444) [`dae3f65`](https://github.com/agent-teams-ai/engineering-foundation/commit/dae3f6565698a0f9a1dff71c2aa8c3ff2e674a73) Thanks [@777genius](https://github.com/777genius)! - Publish new companion patch versions for the reviewed source formatting and
  private-helper changes delivered with Foundation 3. Rebuild and qualify fresh
  archives for these versions; do not reuse the earlier release train's artifacts.
- Updated dependencies [[`dae3f65`](https://github.com/agent-teams-ai/engineering-foundation/commit/dae3f6565698a0f9a1dff71c2aa8c3ff2e674a73)]:
  - @agent-teams/repository-mutation@0.4.2

## 0.3.5

### Patch Changes

- [#432](https://github.com/agent-teams-ai/engineering-foundation/pull/432) [`bf7dbd3`](https://github.com/agent-teams-ai/engineering-foundation/commit/bf7dbd30b07ea5916d869c29549790275f141e04) Thanks [@777genius](https://github.com/777genius)! - Publish new patch versions for the canonical packed manifest serialization.
  The repository-owned packing hook changes manifest key order, so these archives
  need new versions to preserve exact integrity checks for immutable releases.
- Updated dependencies [[`bf7dbd3`](https://github.com/agent-teams-ai/engineering-foundation/commit/bf7dbd30b07ea5916d869c29549790275f141e04)]:
  - @agent-teams/repository-mutation@0.4.1

## 0.3.4

### Patch Changes

- Updated dependencies [[`5a01735`](https://github.com/agent-teams-ai/engineering-foundation/commit/5a0173568f051a4cf7273d621441499a038430b5)]:
  - @agent-teams/repository-mutation@0.4.0

## 0.3.3

### Patch Changes

- Updated dependencies [[`be70ad0`](https://github.com/agent-teams-ai/engineering-foundation/commit/be70ad0b011644382df6c3f5f7c2cb082b841c4d)]:
  - @agent-teams/repository-mutation@0.3.0

## 0.3.2

### Patch Changes

- [#347](https://github.com/agent-teams-ai/engineering-foundation/pull/347) [`3fde2f4`](https://github.com/agent-teams-ai/engineering-foundation/commit/3fde2f456223f1f3a5751e61b59ed882ace14cc7) Thanks [@777genius](https://github.com/777genius)! - Allow strict-engine installation on Node 24 and Node 26 while retaining Node 24
  as the production/default lane. Qualify the portable Docs Protocol entrypoint
  and preserve historical schema bytes.
- Updated dependencies [[`3fde2f4`](https://github.com/agent-teams-ai/engineering-foundation/commit/3fde2f456223f1f3a5751e61b59ed882ace14cc7)]:
  - @agent-teams/repository-mutation@0.2.2

## 0.3.1

### Patch Changes

- [#334](https://github.com/agent-teams-ai/engineering-foundation/pull/334) [`ff3488a`](https://github.com/agent-teams-ai/engineering-foundation/commit/ff3488a7d82b47fbad9a3c3d1289e6494f065fed) Thanks [@777genius](https://github.com/777genius)! - Add a default governed gate for explicit `unknown` assertion bridges in full quality coverage checks, with exact, source-bound admissions and rejecting evidence.

  Tighten Document Authoring contract snapshots and transaction envelope validation, Repository Mutation known-file envelope validation, and the managed Docs Protocol adapter's consumer profile and restoration validation.

- Updated dependencies [[`ff3488a`](https://github.com/agent-teams-ai/engineering-foundation/commit/ff3488a7d82b47fbad9a3c3d1289e6494f065fed)]:
  - @agent-teams/repository-mutation@0.2.1

## 0.3.0

### Minor Changes

- [#260](https://github.com/agent-teams-ai/engineering-foundation/pull/260) [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87) Thanks [@777genius](https://github.com/777genius)! - Correct the generic planning, apply, and recovery TypeScript contracts to describe
  the supported v1 and v2 document generations. Generic planning accepts the v2
  parent policy, and generic results expose discriminated Plan and Receipt unions.
  Callers must narrow `schemaVersion` before accessing generation-specific fields;
  `DocumentPlan` and `DocumentReceipt` remain the v1 aliases. The explicit V2
  entrypoints retain their documented behavior.

  Keep public functions explicitly declared across feature composition so consumers
  do not depend on private factory functions or coordination types. Runtime
  planning, publication, replay, and exact-artifact recovery behavior is unchanged
  by these declaration corrections.

### Patch Changes

- [#260](https://github.com/agent-teams-ai/engineering-foundation/pull/260) [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87) Thanks [@777genius](https://github.com/777genius)! - Preserve released schema export paths and their published bytes alongside the
  current owner-specific schemas. Historical Foundation qualification uses its
  separate exact schema generation, without replacing the public Mutation or
  Authoring schema surface with older Foundation definitions.
- Updated dependencies [[`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87), [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87)]:
  - @agent-teams/repository-mutation@0.2.0

## 0.2.1

### Patch Changes

- [#263](https://github.com/agent-teams-ai/engineering-foundation/pull/263) [`cdfb13c`](https://github.com/agent-teams-ai/engineering-foundation/commit/cdfb13ca2c50c9ba7e941b9996dae8b4f5746e57) Thanks [@777genius](https://github.com/777genius)! - Document that the JSON Schema \`format\` keyword in these schema catalogs is a reader/tooling annotation, not a runtime-enforced constraint, since \`validateFormats\` is intentionally disabled. No behavior change.

- Updated dependencies [[`174bcf9`](https://github.com/agent-teams-ai/engineering-foundation/commit/174bcf991592715c0e5f205d6a707bc10ec198db), [`976e596`](https://github.com/agent-teams-ai/engineering-foundation/commit/976e596206b02608ef91e39521a477a7dd3702e2)]:
  - @agent-teams/repository-mutation@0.1.2

## 0.2.0

### Minor Changes

- [#252](https://github.com/agent-teams-ai/engineering-foundation/pull/252) [`0c61b76`](https://github.com/agent-teams-ai/engineering-foundation/commit/0c61b7639029494e44582212f0d3e586887a4eac) Thanks [@777genius](https://github.com/777genius)! - Correct the pre-first-supported Authoring generic planner, apply, and recovery
  declarations to return the existing v1/v2 Plan and Receipt unions. Generic
  planning accepts the existing optional parentPolicy contract. Callers must narrow
  schemaVersion or protocolVersion before using generation-specific fields;
  DocumentPlan and DocumentReceipt remain v1 aliases, and explicit V2 APIs remain.
  This is a TypeScript source change, not a claim of source compatibility with the
  historical 0.0.0 namespace bootstrap. Runtime behavior, wire schemas, and
  exact-owner/build recovery support remain unchanged.

### Patch Changes

- [#257](https://github.com/agent-teams-ai/engineering-foundation/pull/257) [`c99caa1`](https://github.com/agent-teams-ai/engineering-foundation/commit/c99caa1a785cfc7c876c79bf6934e228555e6afd) Thanks [@777genius](https://github.com/777genius)! - Publish a coordinated patch wave to obtain a new release provenance origin for managed Cohort qualification, preserving existing package behavior and exact internal dependency alignment.

- Updated dependencies [[`c99caa1`](https://github.com/agent-teams-ai/engineering-foundation/commit/c99caa1a785cfc7c876c79bf6934e228555e6afd)]:
  - @agent-teams/repository-mutation@0.1.1

## 0.1.0

### Minor Changes

- [#232](https://github.com/agent-teams-ai/engineering-foundation/pull/232) [`e486355`](https://github.com/agent-teams-ai/engineering-foundation/commit/e4863550a0e44769987a98a9f98fa6ccc9b1d014) Thanks [@777genius](https://github.com/777genius)! - Extract portable document authoring into its own package, remove the obsolete
  Engineering Foundation authoring exports and CLI, and rewire Docs Protocol to
  the new-only dependency graph without a compatibility facade.

### Patch Changes

- [#245](https://github.com/agent-teams-ai/engineering-foundation/pull/245) [`14ff06f`](https://github.com/agent-teams-ai/engineering-foundation/commit/14ff06fd984c33106b5322d672bc1e0af2bbc9f8) Thanks [@777genius](https://github.com/777genius)! - Bundle the private Markdown parser adapter when preparing published packages, reducing installation dependencies without replacing the maintained parser or changing public types. Authenticate bundled code against original lockfile archives and retain upstream notices, a CycloneDX SBOM, and reproducible build evidence. Source dependencies remain explicit; clean pack, registry qualification, release, and package checks use the same disposable distribution projection.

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

- Updated dependencies [[`4e22962`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e229623ff555b655e7df24f9d1502ec5b968911), [`8c6a252`](https://github.com/agent-teams-ai/engineering-foundation/commit/8c6a252fe36d868bd3757a370b60775ecdafd185)]:
  - @agent-teams/repository-mutation@0.1.0

## 0.0.0

- Establish the new-only portable Document Authoring package boundary.
