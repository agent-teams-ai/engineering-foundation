# Changelog

## 0.12.0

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
  - @agent-teams/docs-protocol@0.7.4
  - @agent-teams/repository-mutation@0.5.3

## 0.11.2

### Patch Changes

- Updated dependencies [[`4e3299c`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e3299cd726fe772dce3b1600403127f3867c51c)]:
  - @agent-teams/docs-protocol@0.7.3

## 0.11.1

### Patch Changes

- Updated dependencies []:
  - @agent-teams/docs-protocol@0.7.2

## 0.11.0

### Minor Changes

- [#492](https://github.com/agent-teams-ai/engineering-foundation/pull/492) [`62b3061`](https://github.com/agent-teams-ai/engineering-foundation/commit/62b3061d5e19dfde5e29ed3c9d5815c2211eb090) Thanks [@777genius](https://github.com/777genius)! - Select exact physical pnpm 11.28.10 through current managed runtime policy 3.3.0.
  Keep historical policy schemas and the closure v2 pnpm protocol label unchanged;
  new cohorts and fresh preparations must bind the new policy and controller build.
  Preserve exact source-manager restoration, offline installation and both pnpmfile
  hook prohibitions. Isolate only a version probe with Corepack project selection
  disabled in an empty temporary directory, always cleaned after observation.

## 0.10.1

### Patch Changes

- [#507](https://github.com/agent-teams-ai/engineering-foundation/pull/507) [`95f314d`](https://github.com/agent-teams-ai/engineering-foundation/commit/95f314df65f58a318c770283191809b8cfffbc58) Thanks [@777genius](https://github.com/777genius)! - Retain bounded rate-limit observations for HTTP 403 and 429 authority refusals without retrying, logging arbitrary header values or weakening the existing protected revision check.

- [#507](https://github.com/agent-teams-ai/engineering-foundation/pull/507) [`95f314d`](https://github.com/agent-teams-ai/engineering-foundation/commit/95f314df65f58a318c770283191809b8cfffbc58) Thanks [@777genius](https://github.com/777genius)! - Bound recovery of the read-only protected Central authority branch read to one retry only after an explicit finite GitHub rate-limit signal, preserving fail-closed denial and exact protected revision checks.

## 0.10.0

### Minor Changes

- [#499](https://github.com/agent-teams-ai/engineering-foundation/pull/499) [`da9c98e`](https://github.com/agent-teams-ai/engineering-foundation/commit/da9c98e9852614c16534e81132eb1386ce2db562) Thanks [@777genius](https://github.com/777genius)! - Select the offline-capable pnpm 11.24.0 runtime through current managed policy
  3.2.0. Preserve the exact source manager for strict preparation and original
  restoration, the historical generation2 projection and closure-v2 protocol,
  and declared Node 24/26 consumer compatibility.

  The current policy and its Cohort3 qualification literals change intentionally.
  Consumers must adopt a newly qualified published cohort through a fresh retained
  preparation. Existing preparations require their original exact controller and
  kernel builds. See ADR-0079 and the managed adapter migration instructions;
  ordinary installation alone does not grant Central admission or prove offline
  or recovery qualification.

## 0.9.1

### Patch Changes

- Updated dependencies [[`437b482`](https://github.com/agent-teams-ai/engineering-foundation/commit/437b4820bd0f27e3c2e110adf4dc80cc56f01f78)]:
  - @agent-teams/docs-protocol@0.7.1

## 0.9.0

### Minor Changes

- [#496](https://github.com/agent-teams-ai/engineering-foundation/pull/496) [`d45d860`](https://github.com/agent-teams-ai/engineering-foundation/commit/d45d860e9faf854f7d611439807976da6b51f0a3) Thanks [@777genius](https://github.com/777genius)! - Preserve declared consumer Node compatibility during retained generation2-to3
  upgrades. Strict frozen source preparation now proves the original Node24
  installation before publication, and strict target installation validates the
  preserved declaration under the selected Node26 runtime. Incompatible declared
  ranges refuse before consumer mutation instead of being silently replaced.

### Patch Changes

- Updated dependencies [[`a529023`](https://github.com/agent-teams-ai/engineering-foundation/commit/a529023b50c7714e249056bb1b518c5143c788c1)]:
  - @agent-teams/docs-protocol@0.7.0

## 0.8.0

### Minor Changes

- [#484](https://github.com/agent-teams-ai/engineering-foundation/pull/484) [`e67bc07`](https://github.com/agent-teams-ai/engineering-foundation/commit/e67bc07f7c208a2537b3a7115388bbf646b6bd66) Thanks [@777genius](https://github.com/777genius)! - Publish current managed policy 3.1.0 for physical Node 24.22.3 retained controllers
  and Node 26.12.1 targets with pnpm 11.20.0. Preserve exact historical source pins
  and phase-appropriate mutation/read-guard ownership during cold recovery.

  Allow an explicitly selected, hash-bound target lock in retained generation 2
  to 3 preparation. Require the independently qualified managed closure, preserve
  all foreign lock graph and policy, and verify captured bytes through frozen
  installation and restoration preparation. Other transition pairs retain their
  existing restrictions. Adoption requires a separately qualified Central cohort.

## 0.7.1

### Patch Changes

- [#479](https://github.com/agent-teams-ai/engineering-foundation/pull/479) [`8db5a6b`](https://github.com/agent-teams-ai/engineering-foundation/commit/8db5a6b9e34a54edd5a6aa8fbda70823c7005191) Thanks [@777genius](https://github.com/777genius)! - Request fresh coordinated package versions after the previous Node 26 managed-upgrade release could not complete verification of npm's publish attestation. This forward publication recovery preserves public APIs and runtime behavior. The ordinary publisher must verify the exact package bytes, registry signatures, and both provenance and publish attestations before the delivery can be accepted.

- Updated dependencies [[`8db5a6b`](https://github.com/agent-teams-ai/engineering-foundation/commit/8db5a6b9e34a54edd5a6aa8fbda70823c7005191)]:
  - @agent-teams/repository-mutation@0.5.2
  - @agent-teams/docs-protocol@0.6.9

## 0.7.0

### Minor Changes

- [#477](https://github.com/agent-teams-ai/engineering-foundation/pull/477) [`8312b5f`](https://github.com/agent-teams-ai/engineering-foundation/commit/8312b5fc347f655686e0939d8781dd947afaeee1) Thanks [@777genius](https://github.com/777genius)! - Support the retained generation2-to3 upgrade for a consumer whose Node 26 host pin
  already matches its target, preserving exact source and restoration evidence and
  rejecting committed pin drift before rollback effects.

  Publish a coherent current managed package family with fresh successful source-bound
  release evidence after the earlier partial family publication. The explicit FMS
  patch retains the changed packed Foundation development coordinate; the ordinary
  version planner derives downstream dependency versions.

### Patch Changes

- Updated dependencies [[`8312b5f`](https://github.com/agent-teams-ai/engineering-foundation/commit/8312b5fc347f655686e0939d8781dd947afaeee1)]:
  - @agent-teams/repository-mutation@0.5.1
  - @agent-teams/docs-protocol@0.6.8

## 0.6.2

### Patch Changes

- [#463](https://github.com/agent-teams-ai/engineering-foundation/pull/463) [`1fb1656`](https://github.com/agent-teams-ai/engineering-foundation/commit/1fb16560e6972909e68fb36b9b005bf16273cbea) Thanks [@777genius](https://github.com/777genius)! - Bound documentation input reads by the bytes actually consumed and reject nonregular inputs without blocking on POSIX FIFOs. Recheck the final named file against the observed file identity and retain required, optional, containment, encoding, and single-link policies.

- [#470](https://github.com/agent-teams-ai/engineering-foundation/pull/470) [`9f7f091`](https://github.com/agent-teams-ai/engineering-foundation/commit/9f7f091121da4486301d1cb7444373d9fa67cfac) Thanks [@777genius](https://github.com/777genius)! - Preserve the exact bounded consumer JSON and prior-Cohort trust checks while
  splitting their complexity into explicit scalar, container, catalog and durable
  witness guards. Retire the two expired waiver directives without reducing
  input limits or accepting unauthenticated evidence.
- Updated dependencies [[`1fb1656`](https://github.com/agent-teams-ai/engineering-foundation/commit/1fb16560e6972909e68fb36b9b005bf16273cbea), [`942b616`](https://github.com/agent-teams-ai/engineering-foundation/commit/942b616a4b79b9509a6a89d36205d7b1788d0928)]:
  - @agent-teams/docs-protocol@0.6.7
  - @agent-teams/repository-mutation@0.5.0

## 0.6.1

### Patch Changes

- [#459](https://github.com/agent-teams-ai/engineering-foundation/pull/459) [`14ffe12`](https://github.com/agent-teams-ai/engineering-foundation/commit/14ffe120995cd4ec8daa2d349280262163f9f72a) Thanks [@777genius](https://github.com/777genius)! - Project the exact pnpm engine together with the managed generation package manager,
  so strict target installation accepts consumers migrating from an older pnpm pin.
  Preserve the selected Node runtime and all unrelated manifest bytes.

## 0.6.0

### Minor Changes

- [#452](https://github.com/agent-teams-ai/engineering-foundation/pull/452) [`9dd052a`](https://github.com/agent-teams-ai/engineering-foundation/commit/9dd052aa697095a57718cfd863b2efdee469d5d7) Thanks [@777genius](https://github.com/777genius)! - Add explicit managed Cohort2-to3 preparation with a retained external Node24 controller, exact runtime selection, cold finalization and proof-selected rollback. Include stable31 origin assets, the Cohort3 check/plan/apply route and rejecting transition tests. The public upgrade API now requires an explicit target generation. Activation still requires accepted governance, a verified published controller and real enrolled-consumer qualification.

## 0.5.5

### Patch Changes

- [#444](https://github.com/agent-teams-ai/engineering-foundation/pull/444) [`dae3f65`](https://github.com/agent-teams-ai/engineering-foundation/commit/dae3f6565698a0f9a1dff71c2aa8c3ff2e674a73) Thanks [@777genius](https://github.com/777genius)! - Publish new companion patch versions for the reviewed source formatting and
  private-helper changes delivered with Foundation 3. Rebuild and qualify fresh
  archives for these versions; do not reuse the earlier release train's artifacts.
- Updated dependencies [[`dae3f65`](https://github.com/agent-teams-ai/engineering-foundation/commit/dae3f6565698a0f9a1dff71c2aa8c3ff2e674a73)]:
  - @agent-teams/repository-mutation@0.4.2
  - @agent-teams/docs-protocol@0.6.6

## 0.5.4

### Patch Changes

- [#432](https://github.com/agent-teams-ai/engineering-foundation/pull/432) [`bf7dbd3`](https://github.com/agent-teams-ai/engineering-foundation/commit/bf7dbd30b07ea5916d869c29549790275f141e04) Thanks [@777genius](https://github.com/777genius)! - Publish new patch versions for the canonical packed manifest serialization.
  The repository-owned packing hook changes manifest key order, so these archives
  need new versions to preserve exact integrity checks for immutable releases.
- Updated dependencies [[`bf7dbd3`](https://github.com/agent-teams-ai/engineering-foundation/commit/bf7dbd30b07ea5916d869c29549790275f141e04)]:
  - @agent-teams/repository-mutation@0.4.1
  - @agent-teams/docs-protocol@0.6.5

## 0.5.3

### Patch Changes

- Updated dependencies [[`5a01735`](https://github.com/agent-teams-ai/engineering-foundation/commit/5a0173568f051a4cf7273d621441499a038430b5)]:
  - @agent-teams/repository-mutation@0.4.0
  - @agent-teams/docs-protocol@0.6.4

## 0.5.2

### Patch Changes

- [#418](https://github.com/agent-teams-ai/engineering-foundation/pull/418) [`be70ad0`](https://github.com/agent-teams-ai/engineering-foundation/commit/be70ad0b011644382df6c3f5f7c2cb082b841c4d) Thanks [@777genius](https://github.com/777genius)! - Use the existing strict JSON parser for SDK manifest and profile records. Preserve duplicate-key and object-root diagnostics, reject nested decoded-key duplicates consistently, and identify malformed syntax with the input's subject.

- Updated dependencies [[`be70ad0`](https://github.com/agent-teams-ai/engineering-foundation/commit/be70ad0b011644382df6c3f5f7c2cb082b841c4d)]:
  - @agent-teams/repository-mutation@0.3.0
  - @agent-teams/docs-protocol@0.6.3

## 0.5.1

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

## 0.5.0

### Minor Changes

- [#391](https://github.com/agent-teams-ai/engineering-foundation/pull/391) [`59f49ea`](https://github.com/agent-teams-ai/engineering-foundation/commit/59f49ea5574c0a7ecd8ca10cb36682de2cb4357f) Thanks [@777genius](https://github.com/777genius)! - Correct the current Docs Protocol runtime policy to policy 3.0.0 for the accepted
  Node 26.11.1 production default and Node 24 compatibility lane. Retain exact
  historical policy bytes and the unselected managed candidate; physical Node 26
  qualification remains pending. Add the read-only Cohort 3 qualification
  authority projector used by the public managed registry canary while retaining
  generation 1/2 consumer upgrade authority and the unselected Profile 4 binding.

### Patch Changes

- [#404](https://github.com/agent-teams-ai/engineering-foundation/pull/404) [`a7e18f7`](https://github.com/agent-teams-ai/engineering-foundation/commit/a7e18f7339eb4b10287e41b9a9e98aa32ab0c8ea) Thanks [@777genius](https://github.com/777genius)! - Report the tail of both output streams, labelled, when a consumer upgrade process
  fails. pnpm writes `ERR_PNPM_*` to stdout and configuration warnings to stderr, so
  a consumer with an unset variable in its user npmrc used to see only the warning.

## 0.4.0

### Minor Changes

- [#373](https://github.com/agent-teams-ai/engineering-foundation/pull/373) [`5f9ac44`](https://github.com/agent-teams-ai/engineering-foundation/commit/5f9ac44ee95bba0ea6a6f9975f24edd3d46fd6ec) Thanks [@777genius](https://github.com/777genius)! - Add the public `checkManagedRestorationLockV1` qualification API and its byte-bound request and result types. It reports whole managed restoration lock conformance and provenance from independently selected closure, source lock and archive bindings. Conformance evidence grants no Cohort admission or restoration authority.

### Patch Changes

- [#379](https://github.com/agent-teams-ai/engineering-foundation/pull/379) [`1acbd97`](https://github.com/agent-teams-ai/engineering-foundation/commit/1acbd97b6c14e59e06e50c52568393bc0e3ab581) Thanks [@777genius](https://github.com/777genius)! - Add internal managed runtime attempt and install filesystem custody.
  Track deterministic disposition and debt, and check offline prerequisites.
  Use a strict offline environment for managed pnpm installs.

## 0.3.2

### Patch Changes

- [#366](https://github.com/agent-teams-ai/engineering-foundation/pull/366) [`dc43bb9`](https://github.com/agent-teams-ai/engineering-foundation/commit/dc43bb99cffb76db8bed8e6698a46e822daa6000) Thanks [@777genius](https://github.com/777genius)! - Retain authentic stable24 and stable28 origin bundles so the managed adapter can recognize existing Orchestrator and Agent Runtime sources during same-generation upgrades.

## 0.3.1

### Patch Changes

- [#358](https://github.com/agent-teams-ai/engineering-foundation/pull/358) [`9843822`](https://github.com/agent-teams-ai/engineering-foundation/commit/9843822e6c10c4b805cf2bb95fc0f43e5211edeb) Thanks [@777genius](https://github.com/777genius)! - Add an unselected private Node/pnpm runtime observation scope with explicit provisioned identities, bounded cooperative child execution, and refusal/debt evidence. This does not activate the managed Node 26 lane.

## 0.3.0

### Minor Changes

- [#350](https://github.com/agent-teams-ai/engineering-foundation/pull/350) [`d63e4aa`](https://github.com/agent-teams-ai/engineering-foundation/commit/d63e4aa83cee6b97fcb4ce76ae8a73ee6e87c3f3) Thanks [@777genius](https://github.com/777genius)! - Add unselected Cohort v3 and loader, canonical current-policy v2, and generated
  managed Node 26 runtime projection. Profile v4 and State v3 follow in P1b.

- [#351](https://github.com/agent-teams-ai/engineering-foundation/pull/351) [`1a1096b`](https://github.com/agent-teams-ai/engineering-foundation/commit/1a1096bace7929705a3c19da629c9e5768891e82) Thanks [@777genius](https://github.com/777genius)! - Add unselected managed Profile v4 and State v3 contracts with a strict loader and deterministic state projector.

## 0.2.13

### Patch Changes

- [#347](https://github.com/agent-teams-ai/engineering-foundation/pull/347) [`3fde2f4`](https://github.com/agent-teams-ai/engineering-foundation/commit/3fde2f456223f1f3a5751e61b59ed882ace14cc7) Thanks [@777genius](https://github.com/777genius)! - Allow strict-engine installation on Node 24 and Node 26 while retaining Node 24
  as the production/default lane. Qualify the portable Docs Protocol entrypoint
  and preserve historical schema bytes.
- Updated dependencies [[`3fde2f4`](https://github.com/agent-teams-ai/engineering-foundation/commit/3fde2f456223f1f3a5751e61b59ed882ace14cc7)]:
  - @agent-teams/repository-mutation@0.2.2
  - @agent-teams/docs-protocol@0.6.2

## 0.2.12

### Patch Changes

- [#341](https://github.com/agent-teams-ai/engineering-foundation/pull/341) [`c4bd7ba`](https://github.com/agent-teams-ai/engineering-foundation/commit/c4bd7bacde9b40937260e012d93841fd92eeb4d9) Thanks [@777genius](https://github.com/777genius)! - Add the exact qualified stable25 Cohort as an immutable historical managed upgrade origin. This is pre-registration conformance evidence for a future separately qualified Cohort; it does not publish or activate that Cohort.

## 0.2.11

### Patch Changes

- [#337](https://github.com/agent-teams-ai/engineering-foundation/pull/337) [`7368516`](https://github.com/agent-teams-ai/engineering-foundation/commit/73685166404c9127cccfcf2f6677278f5adf7b20) Thanks [@777genius](https://github.com/777genius)! - Bundle the exact qualified stable26 history so managed Docs consumers can upgrade directly from the current recommended cohort.

## 0.2.10

### Patch Changes

- [#334](https://github.com/agent-teams-ai/engineering-foundation/pull/334) [`ff3488a`](https://github.com/agent-teams-ai/engineering-foundation/commit/ff3488a7d82b47fbad9a3c3d1289e6494f065fed) Thanks [@777genius](https://github.com/777genius)! - Add a default governed gate for explicit `unknown` assertion bridges in full quality coverage checks, with exact, source-bound admissions and rejecting evidence.

  Tighten Document Authoring contract snapshots and transaction envelope validation, Repository Mutation known-file envelope validation, and the managed Docs Protocol adapter's consumer profile and restoration validation.

- [#328](https://github.com/agent-teams-ai/engineering-foundation/pull/328) [`481909e`](https://github.com/agent-teams-ai/engineering-foundation/commit/481909e0540e557e427b22aec4f1eef5102c059e) Thanks [@777genius](https://github.com/777genius)! - Bundle the immutable stable23 cohort authority and historical assets.

- Updated dependencies [[`ff3488a`](https://github.com/agent-teams-ai/engineering-foundation/commit/ff3488a7d82b47fbad9a3c3d1289e6494f065fed)]:
  - @agent-teams/repository-mutation@0.2.1
  - @agent-teams/docs-protocol@0.6.1

## 0.2.9

### Patch Changes

- [#315](https://github.com/agent-teams-ai/engineering-foundation/pull/315) [`3771896`](https://github.com/agent-teams-ai/engineering-foundation/commit/37718962c391d276f474f040874ed6701291ab76) Thanks [@777genius](https://github.com/777genius)! - Retain the exact qualified stable21 transition origin so a future successor Cohort can authorize Token's upgrade without changing historical Cohort records or asset bytes.

## 0.2.8

### Patch Changes

- [#301](https://github.com/agent-teams-ai/engineering-foundation/pull/301) [`d4a734c`](https://github.com/agent-teams-ai/engineering-foundation/commit/d4a734c0c7f1cbae14935f5cb611fc458cff70b1) Thanks [@777genius](https://github.com/777genius)! - Retain the exact qualified stable20 transition origin so successor Cohorts can prove upgrades from stable20 without weakening historical asset or generation checks.

## 0.2.7

### Patch Changes

- [#292](https://github.com/agent-teams-ai/engineering-foundation/pull/292) [`fdc680c`](https://github.com/agent-teams-ai/engineering-foundation/commit/fdc680c6170549a225779aeedaa3fab508c405ff) Thanks [@777genius](https://github.com/777genius)! - Retain the exact qualified stable19 transition origin so successor Cohorts can prove upgrades from stable19 without weakening historical asset or generation checks.

## 0.2.6

### Patch Changes

- [#290](https://github.com/agent-teams-ai/engineering-foundation/pull/290) [`6568db2`](https://github.com/agent-teams-ai/engineering-foundation/commit/6568db2d8df52cc1d68b932a947dc851c152a573) Thanks [@777genius](https://github.com/777genius)! - Derive runtime closure optional markers from the qualified cohort roots so unrelated consumer dependencies can share exact packages without changing qualification evidence. Preserve version, integrity, peer-context and dependency-edge enforcement.

## 0.2.5

### Patch Changes

- [#288](https://github.com/agent-teams-ai/engineering-foundation/pull/288) [`1f265ef`](https://github.com/agent-teams-ai/engineering-foundation/commit/1f265ef41328d5e7b85d19d4f01791064c445271) Thanks [@777genius](https://github.com/777genius)! - Bundle the exact qualified stable18 projection and content-addressed Skill and caller assets so successor Cohorts can prove their upgrade origin and rollback evidence. Validate both historical generations while keeping generation2 history out of the legacy generation1 planner.

## 0.2.4

### Patch Changes

- [#286](https://github.com/agent-teams-ai/engineering-foundation/pull/286) [`03f5b16`](https://github.com/agent-teams-ai/engineering-foundation/commit/03f5b1602321789a00ddc166585f397dd839b1f4) Thanks [@777genius](https://github.com/777genius)! - Accept an explicit SHA256-selected external target lock for restorable 1-to-2 upgrade preparation. Validate strict target closure and historical lock scope before frozen staging, retain observed bytes, and reject lock changes before preparation capture.

## 0.2.3

### Patch Changes

- [#281](https://github.com/agent-teams-ai/engineering-foundation/pull/281) [`43436c2`](https://github.com/agent-teams-ai/engineering-foundation/commit/43436c2f502a83483c096b2a8278bf38500d5bce) Thanks [@777genius](https://github.com/777genius)! - Use isolated copy imports for consumer upgrades so pnpm store hardlinks do not fail installed CLI safety checks. Preserve the prior installation on an install failure and retain both errors and backup evidence if restoration fails.

## 0.2.2

### Patch Changes

- [#274](https://github.com/agent-teams-ai/engineering-foundation/pull/274) [`17f0fc5`](https://github.com/agent-teams-ai/engineering-foundation/commit/17f0fc5b34519616c95d7b2223ec8547016b18f1) Thanks [@777genius](https://github.com/777genius)! - Reject aliased consumer root paths during restoration and selected finalization before mutation by validating the original caller path against the retained consumer binding.

- [#274](https://github.com/agent-teams-ai/engineering-foundation/pull/274) [`17f0fc5`](https://github.com/agent-teams-ai/engineering-foundation/commit/17f0fc5b34519616c95d7b2223ec8547016b18f1) Thanks [@777genius](https://github.com/777genius)! - Validate managed consumer and restoration lockfiles without requiring their registry dependency closure to equal the isolated qualification graph. Preserve exact managed coordinates, integrity, root roles, internal edges and restoration ownership checks.

  Require every reachable tarball, including optional dependencies, to resolve from the npm registry before accepting a differing consumer graph.

- [#275](https://github.com/agent-teams-ai/engineering-foundation/pull/275) [`c8b9c18`](https://github.com/agent-teams-ai/engineering-foundation/commit/c8b9c1875b94d65f5e4aa59b569893eda2279f13) Thanks [@777genius](https://github.com/777genius)! - Remove restoration age gates that rejected otherwise authorized Cohorts with future eligibleAfter timestamps. Restorable prepare, finalize, and restore now follow the informational eligibility policy while preserving authority and support-expiry checks.

## 0.2.1

### Patch Changes

- [#272](https://github.com/agent-teams-ai/engineering-foundation/pull/272) [`49a95e8`](https://github.com/agent-teams-ai/engineering-foundation/commit/49a95e8075ec8e552e6a35c2955d36c5f0b6b930) Thanks [@777genius](https://github.com/777genius)! - Accept the central authority's optional closed publication reconciliation provenance while preserving original publication fields and full record digest validation.

## 0.2.0

### Minor Changes

- [#260](https://github.com/agent-teams-ai/engineering-foundation/pull/260) [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87) Thanks [@777genius](https://github.com/777genius)! - Add an explicit, data-only projection from portable profile v3 to v4 while preserving managed profile, Cohort, state and qualification generations. Validate command execution receipts through new owner-qualified schemas and the exported Mutation receipt schema, preserving historical schema bytes.

  Bound authority response streaming even when Content-Length is missing or incorrect. Preserve byte-proved source permissions when staging a disposable consumer upgrade, independently of Git archive settings and extraction umask.

  Separate managed use cases, inbound commands, qualification adapters and composition. Select the concrete Mutation implementation in composition and keep its observations behind the managed application port.

### Patch Changes

- [#260](https://github.com/agent-teams-ai/engineering-foundation/pull/260) [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87) Thanks [@777genius](https://github.com/777genius)! - Read process environment and time through explicit Node boundaries. Use one
  observed instant for both restoration authority bindings, reject invalid clock
  observations, and retain the offline Corepack network restriction.

- [#260](https://github.com/agent-teams-ai/engineering-foundation/pull/260) [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87) Thanks [@777genius](https://github.com/777genius)! - Preserve released schema export paths and their published bytes alongside the
  current owner-specific schemas. Historical Foundation qualification uses its
  separate exact schema generation, without replacing the public Mutation or
  Authoring schema surface with older Foundation definitions.
- Updated dependencies [[`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87), [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87), [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87), [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87), [`1637266`](https://github.com/agent-teams-ai/engineering-foundation/commit/1637266f6485d72492b1c7131d81100a6020ad87)]:
  - @agent-teams/docs-protocol@0.6.0
  - @agent-teams/repository-mutation@0.2.0

## 0.1.2

### Patch Changes

- [#267](https://github.com/agent-teams-ai/engineering-foundation/pull/267) [`ef8f60f`](https://github.com/agent-teams-ai/engineering-foundation/commit/ef8f60f8f077df761af463be6e88fa42fb26bbc6) Thanks [@777genius](https://github.com/777genius)! - Match the accepted Cohort V2 runtime closure digest contract, including its five
  coordinates, seven managed edges and complete raw peer and optional dependency
  graph. Preserve historical V1 serialization and Node type peer normalization.
- Updated dependencies [[`174bcf9`](https://github.com/agent-teams-ai/engineering-foundation/commit/174bcf991592715c0e5f205d6a707bc10ec198db), [`976e596`](https://github.com/agent-teams-ai/engineering-foundation/commit/976e596206b02608ef91e39521a477a7dd3702e2)]:
  - @agent-teams/repository-mutation@0.1.2
  - @agent-teams/docs-protocol@0.5.2

## 0.1.1

### Patch Changes

- [#257](https://github.com/agent-teams-ai/engineering-foundation/pull/257) [`c99caa1`](https://github.com/agent-teams-ai/engineering-foundation/commit/c99caa1a785cfc7c876c79bf6934e228555e6afd) Thanks [@777genius](https://github.com/777genius)! - Publish a coordinated patch wave to obtain a new release provenance origin for managed Cohort qualification, preserving existing package behavior and exact internal dependency alignment.

- [#259](https://github.com/agent-teams-ai/engineering-foundation/pull/259) [`0ef7151`](https://github.com/agent-teams-ai/engineering-foundation/commit/0ef71513c81ac45a889426fe62db074ba39194b1) Thanks [@777genius](https://github.com/777genius)! - Add explicit, bounded post-success restoration of a managed V2 consumer to its recorded V1 bytes, modes and historical installation. Retain successful migration proof, require fresh qualified rollback authority and exact controller/kernel identities, and use the existing CAS transaction and explicit historical activation recovery.

  Require independently selected preparation before publication, support explicit finalization retry after write failure or process death, and validate managed effects independently before restoration. Preserve optional local GitHub assertions and strict CLI result contracts.

- Updated dependencies [[`c99caa1`](https://github.com/agent-teams-ai/engineering-foundation/commit/c99caa1a785cfc7c876c79bf6934e228555e6afd)]:
  - @agent-teams/repository-mutation@0.1.1
  - @agent-teams/docs-protocol@0.5.1

## 0.1.0

### Minor Changes

- [#242](https://github.com/agent-teams-ai/engineering-foundation/pull/242) [`132a9c9`](https://github.com/agent-teams-ai/engineering-foundation/commit/132a9c9deaf4d360f92718e2f6bfb65cb34ca967) Thanks [@777genius](https://github.com/777genius)! - Add Qualified Cohort v2 with five exact package coordinates, consumer
  integration profile v3, managed state v2, and qualification receipt v3. Keep
  only three consumer root package pins while qualifying Repository Mutation and
  Document Authoring as exact transitive coordinates.

- [#224](https://github.com/agent-teams-ai/engineering-foundation/pull/224) [`4e22962`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e229623ff555b655e7df24f9d1502ec5b968911) Thanks [@777genius](https://github.com/777genius)! - Register the initial public API for the Agent Teams managed adapter and retain
  the portable Docs Protocol result type required by its current public API.

### Patch Changes

- [#243](https://github.com/agent-teams-ai/engineering-foundation/pull/243) [`fd8c4a1`](https://github.com/agent-teams-ai/engineering-foundation/commit/fd8c4a12fb4ca5ebddda4bc03afc9c84e40e4307) Thanks [@777genius](https://github.com/777genius)! - Accept the closed current Cohort v2 authority shape, fail closed on nested authority drift, and bundle stable10 as a supported immutable migration source.

- [#246](https://github.com/agent-teams-ai/engineering-foundation/pull/246) [`588a50d`](https://github.com/agent-teams-ai/engineering-foundation/commit/588a50d99fcb02dce5389407ebd5eba9d901b6b3) Thanks [@777genius](https://github.com/777genius)! - Make the managed authoring Skill compatible with portable adoption and bounded context at custom profile paths. Preserve historical Skill bytes and script digests, qualify the installed adapter Skill through the portable CLI, and accept the exact AGENTS route with Windows CRLF lines.

- [#232](https://github.com/agent-teams-ai/engineering-foundation/pull/232) [`e486355`](https://github.com/agent-teams-ai/engineering-foundation/commit/e4863550a0e44769987a98a9f98fa6ccc9b1d014) Thanks [@777genius](https://github.com/777genius)! - Extract portable document authoring into its own package, remove the obsolete
  Engineering Foundation authoring exports and CLI, and rewire Docs Protocol to
  the new-only dependency graph without a compatibility facade.

- [#243](https://github.com/agent-teams-ai/engineering-foundation/pull/243) [`fd8c4a1`](https://github.com/agent-teams-ai/engineering-foundation/commit/fd8c4a12fb4ca5ebddda4bc03afc9c84e40e4307) Thanks [@777genius](https://github.com/777genius)! - Accept validated historical consumer profile v2 bytes during direct migration to
  Cohort v2, preserving the existing schema normalization and new-only target.
  Verify failed-activation restoration through the explicitly recorded historical
  Docs CLI instead of requiring the new adapter in the restored dependency graph.
  Bundle the exact stable9.1 source assets and verify direct migration, failed
  activation restoration, and retry for all three active historical fleet cohorts.

- [#224](https://github.com/agent-teams-ai/engineering-foundation/pull/224) [`4e22962`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e229623ff555b655e7df24f9d1502ec5b968911) Thanks [@777genius](https://github.com/777genius)! - Extract the zero-monorepo-dependency Repository Mutation leaf, cut generic
  callers over to its new-only API, and remove the obsolete Foundation mutation
  facade.
- Updated dependencies [[`4e22962`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e229623ff555b655e7df24f9d1502ec5b968911), [`588a50d`](https://github.com/agent-teams-ai/engineering-foundation/commit/588a50d99fcb02dce5389407ebd5eba9d901b6b3), [`e486355`](https://github.com/agent-teams-ai/engineering-foundation/commit/e4863550a0e44769987a98a9f98fa6ccc9b1d014), [`4e22962`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e229623ff555b655e7df24f9d1502ec5b968911), [`8c6a252`](https://github.com/agent-teams-ai/engineering-foundation/commit/8c6a252fe36d868bd3757a370b60775ecdafd185)]:
  - @agent-teams/docs-protocol@0.5.0
  - @agent-teams/repository-mutation@0.1.0

## 0.0.0

- Establish the new-only Agent Teams managed adapter boundary.
