# @agent-teams/docs-protocol

## 0.7.4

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
  - @agent-teams/document-authoring@0.3.11
  - @agent-teams/repository-mutation@0.5.3

## 0.7.3

### Patch Changes

- [#532](https://github.com/agent-teams-ai/engineering-foundation/pull/532) [`4e3299c`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e3299cd726fe772dce3b1600403127f3867c51c) Thanks [@777genius](https://github.com/777genius)! - Release the updated consumer-defined document taxonomy guidance in the published README under a new immutable package version. The existing 0.7.2 archive retains its original identity; no runtime API or behavior changes.

## 0.7.2

### Patch Changes

- Updated dependencies [[`d7bfd51`](https://github.com/agent-teams-ai/engineering-foundation/commit/d7bfd512a4a70c65659a5b31008f58c91b96272b)]:
  - @agent-teams/document-authoring@0.3.10

## 0.7.1

### Patch Changes

- [#497](https://github.com/agent-teams-ai/engineering-foundation/pull/497) [`437b482`](https://github.com/agent-teams-ai/engineering-foundation/commit/437b4820bd0f27e3c2e110adf4dc80cc56f01f78) Thanks [@777genius](https://github.com/777genius)! - Preserve complete Markdown link destinations for caller-supplied document paths
  containing parentheses in the public `projectCommunityLlmsText` SDK helper.
  Encode parentheses within the existing path segments, preserve literal percent
  filenames and account for the encoded bytes before admitting a document to the
  context budget. The catalog path grammar and CLI selection remain unchanged.

## 0.7.0

### Minor Changes

- [#495](https://github.com/agent-teams-ai/engineering-foundation/pull/495) [`a529023`](https://github.com/agent-teams-ai/engineering-foundation/commit/a529023b50c7714e249056bb1b518c5143c788c1) Thanks [@777genius](https://github.com/777genius)! - Preserve catalog failures in default exact documentation search instead of
  returning successful partial or empty results. Keep the frozen V2 wire contract:
  an incomplete catalog produces `execution-failure`, exit 3 and an empty result
  with the original bounded diagnostics. V3 fuzzy and MCP domain projections keep
  their existing violation behavior. Include readable affected subjects in human
  diagnostics, escape their terminal controls and avoid inventing a match count
  when the search failed.

  The V2 public TypeScript return type now honestly includes its existing empty
  failure result. Callers must check outcome and narrow to `kind: "find"` before
  reading documents or matches; see the V2 query failure compatibility section in
  the package README. ADR-0077 records the exact public signature correction.
  No schema, profile or persisted-data migration is required.

  Clarify existing exact body search, fuzzy metadata suggestions, bounded context
  and structural code-anchor limits in the portable guidance. Registry publication
  and explicit consumer adoption remain separate from source qualification.

## 0.6.9

### Patch Changes

- [#479](https://github.com/agent-teams-ai/engineering-foundation/pull/479) [`8db5a6b`](https://github.com/agent-teams-ai/engineering-foundation/commit/8db5a6b9e34a54edd5a6aa8fbda70823c7005191) Thanks [@777genius](https://github.com/777genius)! - Request fresh coordinated package versions after the previous Node 26 managed-upgrade release could not complete verification of npm's publish attestation. This forward publication recovery preserves public APIs and runtime behavior. The ordinary publisher must verify the exact package bytes, registry signatures, and both provenance and publish attestations before the delivery can be accepted.

- Updated dependencies [[`8db5a6b`](https://github.com/agent-teams-ai/engineering-foundation/commit/8db5a6b9e34a54edd5a6aa8fbda70823c7005191)]:
  - @agent-teams/repository-mutation@0.5.2
  - @agent-teams/document-authoring@0.3.9

## 0.6.8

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

## 0.6.7

### Patch Changes

- [#463](https://github.com/agent-teams-ai/engineering-foundation/pull/463) [`1fb1656`](https://github.com/agent-teams-ai/engineering-foundation/commit/1fb16560e6972909e68fb36b9b005bf16273cbea) Thanks [@777genius](https://github.com/777genius)! - Bound documentation input reads by the bytes actually consumed and reject nonregular inputs without blocking on POSIX FIFOs. Recheck the final named file against the observed file identity and retain required, optional, containment, encoding, and single-link policies.

- Updated dependencies [[`942b616`](https://github.com/agent-teams-ai/engineering-foundation/commit/942b616a4b79b9509a6a89d36205d7b1788d0928)]:
  - @agent-teams/repository-mutation@0.5.0
  - @agent-teams/document-authoring@0.3.7

## 0.6.6

### Patch Changes

- [#444](https://github.com/agent-teams-ai/engineering-foundation/pull/444) [`dae3f65`](https://github.com/agent-teams-ai/engineering-foundation/commit/dae3f6565698a0f9a1dff71c2aa8c3ff2e674a73) Thanks [@777genius](https://github.com/777genius)! - Publish new companion patch versions for the reviewed source formatting and
  private-helper changes delivered with Foundation 3. Rebuild and qualify fresh
  archives for these versions; do not reuse the earlier release train's artifacts.
- Updated dependencies [[`dae3f65`](https://github.com/agent-teams-ai/engineering-foundation/commit/dae3f6565698a0f9a1dff71c2aa8c3ff2e674a73)]:
  - @agent-teams/repository-mutation@0.4.2
  - @agent-teams/document-authoring@0.3.6

## 0.6.5

### Patch Changes

- [#432](https://github.com/agent-teams-ai/engineering-foundation/pull/432) [`bf7dbd3`](https://github.com/agent-teams-ai/engineering-foundation/commit/bf7dbd30b07ea5916d869c29549790275f141e04) Thanks [@777genius](https://github.com/777genius)! - Publish new patch versions for the canonical packed manifest serialization.
  The repository-owned packing hook changes manifest key order, so these archives
  need new versions to preserve exact integrity checks for immutable releases.
- Updated dependencies [[`bf7dbd3`](https://github.com/agent-teams-ai/engineering-foundation/commit/bf7dbd30b07ea5916d869c29549790275f141e04)]:
  - @agent-teams/repository-mutation@0.4.1
  - @agent-teams/document-authoring@0.3.5

## 0.6.4

### Patch Changes

- Updated dependencies [[`5a01735`](https://github.com/agent-teams-ai/engineering-foundation/commit/5a0173568f051a4cf7273d621441499a038430b5)]:
  - @agent-teams/repository-mutation@0.4.0
  - @agent-teams/document-authoring@0.3.4

## 0.6.3

### Patch Changes

- Updated dependencies [[`be70ad0`](https://github.com/agent-teams-ai/engineering-foundation/commit/be70ad0b011644382df6c3f5f7c2cb082b841c4d)]:
  - @agent-teams/repository-mutation@0.3.0
  - @agent-teams/document-authoring@0.3.3

## 0.6.2

### Patch Changes

- [#347](https://github.com/agent-teams-ai/engineering-foundation/pull/347) [`3fde2f4`](https://github.com/agent-teams-ai/engineering-foundation/commit/3fde2f456223f1f3a5751e61b59ed882ace14cc7) Thanks [@777genius](https://github.com/777genius)! - Allow strict-engine installation on Node 24 and Node 26 while retaining Node 24
  as the production/default lane. Qualify the portable Docs Protocol entrypoint
  and preserve historical schema bytes.
- Updated dependencies [[`3fde2f4`](https://github.com/agent-teams-ai/engineering-foundation/commit/3fde2f456223f1f3a5751e61b59ed882ace14cc7)]:
  - @agent-teams/repository-mutation@0.2.2
  - @agent-teams/document-authoring@0.3.2

## 0.6.1

### Patch Changes

- Updated dependencies [[`ff3488a`](https://github.com/agent-teams-ai/engineering-foundation/commit/ff3488a7d82b47fbad9a3c3d1289e6494f065fed)]:
  - @agent-teams/document-authoring@0.3.1
  - @agent-teams/repository-mutation@0.2.1

## 0.6.0

### Minor Changes

- [#260](https://github.com/agent-teams-ai/engineering-foundation/pull/260) [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87) Thanks [@777genius](https://github.com/777genius)! - Add explicit profile v4 blocker vocabulary and reviewed docs-new apply with expectedPlanDigest. Preserve historical profile v3 and CLI envelope bytes, and separate documentation policy, bootstrap, command presentation and qualification into feature-owned boundaries with injected YAML and search adapters.

  Keep public request, JSON metadata and receipt types independent of private authoring observations; expose the closed DocsReceiptOutcome type and retain docsProfilePath as an explicit function export.

### Patch Changes

- [#260](https://github.com/agent-teams-ai/engineering-foundation/pull/260) [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87) Thanks [@777genius](https://github.com/777genius)! - Exclude existing installation and Git infrastructure from disposable qualification copies using the shared evidence policy, preserving consumer source and recovery authority.

- [#260](https://github.com/agent-teams-ai/engineering-foundation/pull/260) [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87) Thanks [@777genius](https://github.com/777genius)! - Capture the apply mode and expected Plan digest before asynchronous authoring work, so changes to the caller-owned request cannot disable preview approval or turn preview into apply.

- Updated dependencies [[`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87), [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87), [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87)]:
  - @agent-teams/document-authoring@0.3.0
  - @agent-teams/repository-mutation@0.2.0

## 0.5.2

### Patch Changes

- Updated dependencies [[`174bcf9`](https://github.com/agent-teams-ai/engineering-foundation/commit/174bcf991592715c0e5f205d6a707bc10ec198db), [`cdfb13c`](https://github.com/agent-teams-ai/engineering-foundation/commit/cdfb13ca2c50c9ba7e941b9996dae8b4f5746e57), [`976e596`](https://github.com/agent-teams-ai/engineering-foundation/commit/976e596206b02608ef91e39521a477a7dd3702e2)]:
  - @agent-teams/repository-mutation@0.1.2
  - @agent-teams/document-authoring@0.2.1

## 0.5.1

### Patch Changes

- [#257](https://github.com/agent-teams-ai/engineering-foundation/pull/257) [`c99caa1`](https://github.com/agent-teams-ai/engineering-foundation/commit/c99caa1a785cfc7c876c79bf6934e228555e6afd) Thanks [@777genius](https://github.com/777genius)! - Publish a coordinated patch wave to obtain a new release provenance origin for managed Cohort qualification, preserving existing package behavior and exact internal dependency alignment.

- Updated dependencies [[`c99caa1`](https://github.com/agent-teams-ai/engineering-foundation/commit/c99caa1a785cfc7c876c79bf6934e228555e6afd), [`0c61b76`](https://github.com/agent-teams-ai/engineering-foundation/commit/0c61b7639029494e44582212f0d3e586887a4eac)]:
  - @agent-teams/repository-mutation@0.1.1
  - @agent-teams/document-authoring@0.2.0

## 0.5.0

### Minor Changes

- [#224](https://github.com/agent-teams-ai/engineering-foundation/pull/224) [`4e22962`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e229623ff555b655e7df24f9d1502ec5b968911) Thanks [@777genius](https://github.com/777genius)! - Register the initial public API for the Agent Teams managed adapter and retain
  the portable Docs Protocol result type required by its current public API.

- [#232](https://github.com/agent-teams-ai/engineering-foundation/pull/232) [`e486355`](https://github.com/agent-teams-ai/engineering-foundation/commit/e4863550a0e44769987a98a9f98fa6ccc9b1d014) Thanks [@777genius](https://github.com/777genius)! - Extract portable document authoring into its own package, remove the obsolete
  Engineering Foundation authoring exports and CLI, and rewire Docs Protocol to
  the new-only dependency graph without a compatibility facade.

### Patch Changes

- [#246](https://github.com/agent-teams-ai/engineering-foundation/pull/246) [`588a50d`](https://github.com/agent-teams-ai/engineering-foundation/commit/588a50d99fcb02dce5389407ebd5eba9d901b6b3) Thanks [@777genius](https://github.com/777genius)! - Make the managed authoring Skill compatible with portable adoption and bounded context at custom profile paths. Preserve historical Skill bytes and script digests, qualify the installed adapter Skill through the portable CLI, and accept the exact AGENTS route with Windows CRLF lines.

- [#224](https://github.com/agent-teams-ai/engineering-foundation/pull/224) [`4e22962`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e229623ff555b655e7df24f9d1502ec5b968911) Thanks [@777genius](https://github.com/777genius)! - Extract the zero-monorepo-dependency Repository Mutation leaf, cut generic
  callers over to its new-only API, and remove the obsolete Foundation mutation
  facade.
- Updated dependencies [[`14ff06f`](https://github.com/agent-teams-ai/engineering-foundation/commit/14ff06fd984c33106b5322d672bc1e0af2bbc9f8), [`e486355`](https://github.com/agent-teams-ai/engineering-foundation/commit/e4863550a0e44769987a98a9f98fa6ccc9b1d014), [`4e22962`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e229623ff555b655e7df24f9d1502ec5b968911), [`8c6a252`](https://github.com/agent-teams-ai/engineering-foundation/commit/8c6a252fe36d868bd3757a370b60775ecdafd185)]:
  - @agent-teams/document-authoring@0.1.0
  - @agent-teams/repository-mutation@0.1.0

## 0.4.1

### Patch Changes

- Updated dependencies [[`24c7b35`](https://github.com/agent-teams-ai/engineering-foundation/commit/24c7b355123cab25a8d143f29e48adb33874fbdf), [`24c7b35`](https://github.com/agent-teams-ai/engineering-foundation/commit/24c7b355123cab25a8d143f29e48adb33874fbdf)]:
  - @agent-teams/engineering-foundation@0.21.0

## 0.4.0

### Minor Changes

- [#211](https://github.com/agent-teams-ai/engineering-foundation/pull/211) [`a0c4d37`](https://github.com/agent-teams-ai/engineering-foundation/commit/a0c4d373b291e3925f218f9233caa5d902b5a950) Thanks [@777genius](https://github.com/777genius)! - Add portable documentation adoption, bounded ranked agent context, automatic profile discovery, and a read-only MCP adapter for repositories using the open documentation protocol.

### Patch Changes

- [#213](https://github.com/agent-teams-ai/engineering-foundation/pull/213) [`6150e41`](https://github.com/agent-teams-ai/engineering-foundation/commit/6150e41a55886319d71bfc8db90c733e551ef1af) Thanks [@777genius](https://github.com/777genius)! - Qualify the exact public npm and pnpm installation workflow, package provenance,
  release evidence, and optional read-only MCP transport for open-source consumers.

## 0.3.2

### Patch Changes

- [#209](https://github.com/agent-teams-ai/engineering-foundation/pull/209) [`86f68e7`](https://github.com/agent-teams-ai/engineering-foundation/commit/86f68e7d8e0694db3dc1088e31cb627d88bdb107) Thanks [@777genius](https://github.com/777genius)! - Keep exact source and target Cohort packages temporarily exempt from pnpm release-age checks while the one-command upgrade regenerates the lockfile, then commit only the target exclusions.

## 0.3.1

### Patch Changes

- [#207](https://github.com/agent-teams-ai/engineering-foundation/pull/207) [`e3d4de2`](https://github.com/agent-teams-ai/engineering-foundation/commit/e3d4de2baca1f3fd2ff0aa7c26f759f167be7a7d) Thanks [@777genius](https://github.com/777genius)! - Bundle the current stable8 Cohort and its immutable managed assets as a direct migration origin so the one-command consumer upgrade can qualify and activate its stable9 successor.

## 0.3.0

### Minor Changes

- [#205](https://github.com/agent-teams-ai/engineering-foundation/pull/205) [`9a47f0d`](https://github.com/agent-teams-ai/engineering-foundation/commit/9a47f0d7d15e1b3829eb7260b54f59f267cd641d) Thanks [@777genius](https://github.com/777genius)! - Add a protected one-command Qualified Cohort upgrade that stages authority,
  exact package pins, pnpm lockfile generation, target CLI convergence, atomic
  publication, offline activation, and exact rollback.

## 0.2.0

### Minor Changes

- [#203](https://github.com/agent-teams-ai/engineering-foundation/pull/203) [`b6151f7`](https://github.com/agent-teams-ai/engineering-foundation/commit/b6151f7f7f8118817318ba8c060659e84c7e7a7f) Thanks [@777genius](https://github.com/777genius)! - Add the data-only Docs Protocol qualification v2 suite, complete authoring previews, fixed-index readiness, and reusable local owner sets while preserving v1 migration routes.

### Patch Changes

- Updated dependencies [[`b6151f7`](https://github.com/agent-teams-ai/engineering-foundation/commit/b6151f7f7f8118817318ba8c060659e84c7e7a7f), [`58a3766`](https://github.com/agent-teams-ai/engineering-foundation/commit/58a37663e84f1225ca4866b71c61ae88a783c8a6)]:
  - @agent-teams/engineering-foundation@0.20.0

## 0.1.4

### Patch Changes

- [#199](https://github.com/agent-teams-ai/engineering-foundation/pull/199) [`662e765`](https://github.com/agent-teams-ai/engineering-foundation/commit/662e765668b49d6cde0aadcb214922cabc03ab05) Thanks [@777genius](https://github.com/777genius)! - Bundle the qualified stable2 Cohort and its managed caller asset so current consumers can safely plan and recover a direct fix-forward upgrade.

## 0.1.3

### Patch Changes

- [#192](https://github.com/agent-teams-ai/engineering-foundation/pull/192) [`393c51e`](https://github.com/agent-teams-ai/engineering-foundation/commit/393c51ebaa823d9b107fae287416aa821ac53548) Thanks [@777genius](https://github.com/777genius)! - Guarantee fail-safe operation-lock release and preserve actionable known-file
  recovery status. Keep Docs Protocol JSON output machine-readable for bounded
  argument failures and enforce its internal source-layer boundaries.

- [#197](https://github.com/agent-teams-ai/engineering-foundation/pull/197) [`1941ce1`](https://github.com/agent-teams-ai/engineering-foundation/commit/1941ce172b5e655e7f63dc64df1e3119593509d6) Thanks [@777genius](https://github.com/777genius)! - Classify machine failures with a closed, stable cause kind while redacting raw
  errors, paths, repository bytes, and secrets. Propagate qualification
  cancellation through the disposable crash child and await it settling on spawn
  error or close as well as exit, preventing cleanup from hanging and ensuring
  its temporary inputs are removed.
- Updated dependencies [[`393c51e`](https://github.com/agent-teams-ai/engineering-foundation/commit/393c51ebaa823d9b107fae287416aa821ac53548), [`fa9bbf9`](https://github.com/agent-teams-ai/engineering-foundation/commit/fa9bbf93afb43fbf1a8d72cbefc90f5b2878f7b8)]:
  - @agent-teams/engineering-foundation@0.19.0

## 0.1.2

### Patch Changes

- [#191](https://github.com/agent-teams-ai/engineering-foundation/pull/191) [`a2dbe00`](https://github.com/agent-teams-ai/engineering-foundation/commit/a2dbe0046f8e4c8ec80ab9b7a9859ae1353fcf13) Thanks [@777genius](https://github.com/777genius)! - Bundle the disposable canary rc2 and recommended stable1 Docs Cohorts as source-owned migration targets for successor stable qualification.

- Updated dependencies [[`8469679`](https://github.com/agent-teams-ai/engineering-foundation/commit/8469679d25a60974f7059425283b0d065e4c7c98), [`bc50b70`](https://github.com/agent-teams-ai/engineering-foundation/commit/bc50b704aa4f3832d612b4a1c94738335be702c9), [`d41f51c`](https://github.com/agent-teams-ai/engineering-foundation/commit/d41f51c641a6318b69ac33f29154baf7640c9bf0), [`b4b5f14`](https://github.com/agent-teams-ai/engineering-foundation/commit/b4b5f1466238e90c4e55db6a4faadd8ffb4c53ae)]:
  - @agent-teams/engineering-foundation@0.18.0

## 0.1.1

### Patch Changes

- [#181](https://github.com/agent-teams-ai/engineering-foundation/pull/181) [`798f57e`](https://github.com/agent-teams-ai/engineering-foundation/commit/798f57e881dfaf1bb8283510a237fd289ede6284) Thanks [@777genius](https://github.com/777genius)! - Bundle the exact `docs-2026-08-18-rc3` managed assets so a separately qualified
  stable Cohort can safely recognize and migrate existing rc3 consumers.

## 0.1.0

### Minor Changes

- [#132](https://github.com/agent-teams-ai/engineering-foundation/pull/132) [`58ae887`](https://github.com/agent-teams-ai/engineering-foundation/commit/58ae8876c97779d0140bad6c3711788dfa117a24) Thanks [@777genius](https://github.com/777genius)! - Publish the first unified deterministic documentation authoring protocol release candidate.

- [#140](https://github.com/agent-teams-ai/engineering-foundation/pull/140) [`b228651`](https://github.com/agent-teams-ai/engineering-foundation/commit/b2286510150293e7355a7abe284432a9e3d3671d) Thanks [@777genius](https://github.com/777genius)! - Add recoverable exact-preimage known-file transactions to Foundation and a
  write-free, cohort-bound Docs Protocol consumer integration lifecycle with
  deterministic check, plan, apply, recovery, schemas, and offline sandbox E2E.

### Patch Changes

- [#177](https://github.com/agent-teams-ai/engineering-foundation/pull/177) [`6d0b88b`](https://github.com/agent-teams-ai/engineering-foundation/commit/6d0b88b18bc9676c03357748bc79571f4a13ce3a) Thanks [@777genius](https://github.com/777genius)! - Enforce the consumer-integration application, adapter, and composition boundaries without changing public commands or wire contracts.

- [#144](https://github.com/agent-teams-ai/engineering-foundation/pull/144) [`3e188cb`](https://github.com/agent-teams-ai/engineering-foundation/commit/3e188cb7988026cc78713511f72e718080899d4f) Thanks [@777genius](https://github.com/777genius)! - Grant the canonical reusable-workflow caller the OIDC permission required by the qualified documentation gate.

- [#138](https://github.com/agent-teams-ai/engineering-foundation/pull/138) [`3ac7f66`](https://github.com/agent-teams-ai/engineering-foundation/commit/3ac7f66d07275829f803e7e7d51c52b435bdf121) Thanks [@777genius](https://github.com/777genius)! - Accept a stable expected catalog postimage when an exact document is applied again, preserving deterministic idempotency without weakening authority race detection. Keep disposable qualification roots within the portable Windows path budget.

- [#162](https://github.com/agent-teams-ai/engineering-foundation/pull/162) [`ef5d635`](https://github.com/agent-teams-ai/engineering-foundation/commit/ef5d63503de47f25dd8e1e5f2d87b473238a07cc) Thanks [@777genius](https://github.com/777genius)! - Bundle the qualified rc10 Cohort as an immutable upgrade source so consumers
  can adopt a successor trusted workflow revision through the normal digest-bound
  plan and apply lifecycle.

- [#156](https://github.com/agent-teams-ai/engineering-foundation/pull/156) [`89cd8d2`](https://github.com/agent-teams-ai/engineering-foundation/commit/89cd8d2226b0214b37eb2258b4dc078a20715fd4) Thanks [@777genius](https://github.com/777genius)! - Bundle the qualified rc7 Cohort's immutable managed assets so consumers can prove
  and execute upgrades to successor Cohorts without weakening conflict detection.

- [#160](https://github.com/agent-teams-ai/engineering-foundation/pull/160) [`c5f3718`](https://github.com/agent-teams-ai/engineering-foundation/commit/c5f3718f1c4829de00bacaf5f37b0ead133abdd2) Thanks [@777genius](https://github.com/777genius)! - Bundle the qualified rc9 Cohort as an immutable upgrade source and accept
  consumer-specific registry-bound transitive resolutions while preserving exact
  managed package versions, SRI, physical resolution, and dependency edges.

- [#149](https://github.com/agent-teams-ai/engineering-foundation/pull/149) [`9a68e79`](https://github.com/agent-teams-ai/engineering-foundation/commit/9a68e7975093e426efe1b970f273a86ad9f55f9d) Thanks [@777genius](https://github.com/777genius)! - Bundle the withdrawn rc1 Cohort's immutable documentation assets so corrected
  successor Cohorts can prove and execute their declared rollback edge.

- [#151](https://github.com/agent-teams-ai/engineering-foundation/pull/151) [`08ee0bf`](https://github.com/agent-teams-ai/engineering-foundation/commit/08ee0bf8a6157981e3761c3c56c10c31b5693c27) Thanks [@777genius](https://github.com/777genius)! - Treat the optional `@types/node` peer context as type-only metadata when validating a pnpm runtime closure. Continue to verify the complete executable dependency graph, exact versions, registry integrity values, and every non-type peer context.

- [#158](https://github.com/agent-teams-ai/engineering-foundation/pull/158) [`ca276ca`](https://github.com/agent-teams-ai/engineering-foundation/commit/ca276ca5a502ceba013106bf2270bc87b9b407a5) Thanks [@777genius](https://github.com/777genius)! - Keep ordered trusted publishing open for bounded three-minute npm provenance and idempotent GitHub reconciliation windows.

- Updated dependencies [[`207a357`](https://github.com/agent-teams-ai/engineering-foundation/commit/207a3570370eeb23dd8c4ea39d8ed836a00e4916), [`da4a859`](https://github.com/agent-teams-ai/engineering-foundation/commit/da4a859eb1bd86e9a51373751c5329d45a120fc5), [`89cd8d2`](https://github.com/agent-teams-ai/engineering-foundation/commit/89cd8d2226b0214b37eb2258b4dc078a20715fd4), [`c5f3718`](https://github.com/agent-teams-ai/engineering-foundation/commit/c5f3718f1c4829de00bacaf5f37b0ead133abdd2), [`06c6586`](https://github.com/agent-teams-ai/engineering-foundation/commit/06c6586b2426cfeb605be20d9089c70fb246a7cf), [`ed0a09b`](https://github.com/agent-teams-ai/engineering-foundation/commit/ed0a09b2b2c807e8362c0afe5a84d1d2bff2e982), [`9a68e79`](https://github.com/agent-teams-ai/engineering-foundation/commit/9a68e7975093e426efe1b970f273a86ad9f55f9d), [`36d9053`](https://github.com/agent-teams-ai/engineering-foundation/commit/36d905362955255c3faed930b11a1e6f05a87ee9), [`21184bf`](https://github.com/agent-teams-ai/engineering-foundation/commit/21184bfcd9b19e2a8bc23ab2d0c68d987c2e92cd), [`dd3a17c`](https://github.com/agent-teams-ai/engineering-foundation/commit/dd3a17ca67a397d90340243e0566f3db94c34458), [`c099de7`](https://github.com/agent-teams-ai/engineering-foundation/commit/c099de7195c4c926bec0999a3936114435861b07), [`5724da1`](https://github.com/agent-teams-ai/engineering-foundation/commit/5724da1399182efbc424292101e599b1125cbb30), [`b228651`](https://github.com/agent-teams-ai/engineering-foundation/commit/b2286510150293e7355a7abe284432a9e3d3671d), [`055f86e`](https://github.com/agent-teams-ai/engineering-foundation/commit/055f86eab2413cca4f0ff269bdaff3d979dd0f70), [`ca276ca`](https://github.com/agent-teams-ai/engineering-foundation/commit/ca276ca5a502ceba013106bf2270bc87b9b407a5), [`9b1544b`](https://github.com/agent-teams-ai/engineering-foundation/commit/9b1544bcefed647fbe7d4bee5a05d12cd526d6d6)]:
  - @agent-teams/engineering-foundation@0.17.0

## 0.1.0-rc.12

### Patch Changes

- Updated dependencies [[`da4a859`](https://github.com/agent-teams-ai/engineering-foundation/commit/da4a859eb1bd86e9a51373751c5329d45a120fc5)]:
  - @agent-teams/engineering-foundation@0.17.0-rc.8

## 0.1.0-rc.11

### Patch Changes

- [#162](https://github.com/agent-teams-ai/engineering-foundation/pull/162) [`ef5d635`](https://github.com/agent-teams-ai/engineering-foundation/commit/ef5d63503de47f25dd8e1e5f2d87b473238a07cc) Thanks [@777genius](https://github.com/777genius)! - Bundle the qualified rc10 Cohort as an immutable upgrade source so consumers
  can adopt a successor trusted workflow revision through the normal digest-bound
  plan and apply lifecycle.

## 0.1.0-rc.10

### Patch Changes

- [#160](https://github.com/agent-teams-ai/engineering-foundation/pull/160) [`c5f3718`](https://github.com/agent-teams-ai/engineering-foundation/commit/c5f3718f1c4829de00bacaf5f37b0ead133abdd2) Thanks [@777genius](https://github.com/777genius)! - Bundle the qualified rc9 Cohort as an immutable upgrade source and accept
  consumer-specific registry-bound transitive resolutions while preserving exact
  managed package versions, SRI, physical resolution, and dependency edges.
- Updated dependencies [[`c5f3718`](https://github.com/agent-teams-ai/engineering-foundation/commit/c5f3718f1c4829de00bacaf5f37b0ead133abdd2)]:
  - @agent-teams/engineering-foundation@0.17.0-rc.7

## 0.1.0-rc.9

### Patch Changes

- [#158](https://github.com/agent-teams-ai/engineering-foundation/pull/158) [`ca276ca`](https://github.com/agent-teams-ai/engineering-foundation/commit/ca276ca5a502ceba013106bf2270bc87b9b407a5) Thanks [@777genius](https://github.com/777genius)! - Keep ordered trusted publishing open for bounded three-minute npm provenance and idempotent GitHub reconciliation windows.

- Updated dependencies [[`ca276ca`](https://github.com/agent-teams-ai/engineering-foundation/commit/ca276ca5a502ceba013106bf2270bc87b9b407a5)]:
  - @agent-teams/engineering-foundation@0.17.0-rc.6

## 0.1.0-rc.8

### Patch Changes

- [#156](https://github.com/agent-teams-ai/engineering-foundation/pull/156) [`89cd8d2`](https://github.com/agent-teams-ai/engineering-foundation/commit/89cd8d2226b0214b37eb2258b4dc078a20715fd4) Thanks [@777genius](https://github.com/777genius)! - Bundle the qualified rc7 Cohort's immutable managed assets so consumers can prove
  and execute upgrades to successor Cohorts without weakening conflict detection.
- Updated dependencies [[`89cd8d2`](https://github.com/agent-teams-ai/engineering-foundation/commit/89cd8d2226b0214b37eb2258b4dc078a20715fd4)]:
  - @agent-teams/engineering-foundation@0.17.0-rc.5

## 0.1.0-rc.7

### Patch Changes

- Updated dependencies [[`ed0a09b`](https://github.com/agent-teams-ai/engineering-foundation/commit/ed0a09b2b2c807e8362c0afe5a84d1d2bff2e982)]:
  - @agent-teams/engineering-foundation@0.17.0-rc.4

## 0.1.0-rc.6

### Patch Changes

- [#151](https://github.com/agent-teams-ai/engineering-foundation/pull/151) [`08ee0bf`](https://github.com/agent-teams-ai/engineering-foundation/commit/08ee0bf8a6157981e3761c3c56c10c31b5693c27) Thanks [@777genius](https://github.com/777genius)! - Treat the optional `@types/node` peer context as type-only metadata when validating a pnpm runtime closure. Continue to verify the complete executable dependency graph, exact versions, registry integrity values, and every non-type peer context.

## 0.1.0-rc.5

### Patch Changes

- [#149](https://github.com/agent-teams-ai/engineering-foundation/pull/149) [`9a68e79`](https://github.com/agent-teams-ai/engineering-foundation/commit/9a68e7975093e426efe1b970f273a86ad9f55f9d) Thanks [@777genius](https://github.com/777genius)! - Bundle the withdrawn rc1 Cohort's immutable documentation assets so corrected
  successor Cohorts can prove and execute their declared rollback edge.
- Updated dependencies [[`9a68e79`](https://github.com/agent-teams-ai/engineering-foundation/commit/9a68e7975093e426efe1b970f273a86ad9f55f9d)]:
  - @agent-teams/engineering-foundation@0.17.0-rc.3

## 0.1.0-rc.4

### Patch Changes

- Updated dependencies [[`06c6586`](https://github.com/agent-teams-ai/engineering-foundation/commit/06c6586b2426cfeb605be20d9089c70fb246a7cf)]:
  - @agent-teams/engineering-foundation@0.17.0-rc.2

## 0.1.0-rc.3

### Patch Changes

- [#144](https://github.com/agent-teams-ai/engineering-foundation/pull/144) [`3e188cb`](https://github.com/agent-teams-ai/engineering-foundation/commit/3e188cb7988026cc78713511f72e718080899d4f) Thanks [@777genius](https://github.com/777genius)! - Grant the canonical reusable-workflow caller the OIDC permission required by the qualified documentation gate.

## 0.1.0-rc.2

### Minor Changes

- [#140](https://github.com/agent-teams-ai/engineering-foundation/pull/140) [`b228651`](https://github.com/agent-teams-ai/engineering-foundation/commit/b2286510150293e7355a7abe284432a9e3d3671d) Thanks [@777genius](https://github.com/777genius)! - Add recoverable exact-preimage known-file transactions to Foundation and a
  write-free, cohort-bound Docs Protocol consumer integration lifecycle with
  deterministic check, plan, apply, recovery, schemas, and offline sandbox E2E.

### Patch Changes

- Updated dependencies [[`b228651`](https://github.com/agent-teams-ai/engineering-foundation/commit/b2286510150293e7355a7abe284432a9e3d3671d), [`055f86e`](https://github.com/agent-teams-ai/engineering-foundation/commit/055f86eab2413cca4f0ff269bdaff3d979dd0f70)]:
  - @agent-teams/engineering-foundation@0.17.0-rc.1

## 0.1.0-rc.1

### Patch Changes

- [#138](https://github.com/agent-teams-ai/engineering-foundation/pull/138) [`3ac7f66`](https://github.com/agent-teams-ai/engineering-foundation/commit/3ac7f66d07275829f803e7e7d51c52b435bdf121) Thanks [@777genius](https://github.com/777genius)! - Accept a stable expected catalog postimage when an exact document is applied again, preserving deterministic idempotency without weakening authority race detection. Keep disposable qualification roots within the portable Windows path budget.

## 0.1.0-rc.0

### Minor Changes

- [#132](https://github.com/agent-teams-ai/engineering-foundation/pull/132) [`58ae887`](https://github.com/agent-teams-ai/engineering-foundation/commit/58ae8876c97779d0140bad6c3711788dfa117a24) Thanks [@777genius](https://github.com/777genius)! - Publish the first unified deterministic documentation authoring protocol release candidate.

## 0.0.0

Bootstrap-only public artifact reserved for registry ownership and trusted
publisher enrollment. Do not adopt this version. Use a supported release
candidate when one becomes available. See ADR-0029.
