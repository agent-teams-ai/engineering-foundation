# Consumer-defined document taxonomy and deterministic agent context

Status: **implemented; exact-head qualification and merge pending**  
Owner: Engineering Foundation / portable Docs Protocol, with organization conventions owned by `agent-teams-ai/.github`.  
Baseline: `73c6507ddde0f2f42ed40fd05a1bbcfea5b92618`.  
Requested outcome: standardize how agents identify and read architecture, decisions, implementation plans, research and qualification evidence, using the existing Docs Protocol without turning it into an organization-specific framework.

## 1. Outcome

Give agents one predictable, low-cost way to answer:

1. What is the current implementation plan for this assigned capability?
2. Which accepted decisions constrain it?
3. Which unresolved decisions or external dependencies remain?
4. What has actually been qualified, on which exact source and environment?
5. What should be implemented next, and what condition ends the work?

The protocol must distinguish **document structure**, **organization vocabulary**, and **live execution state**. The Docs Protocol library owns only generic deterministic mechanics. The organization standard recommends a vocabulary and reading order. Each consumer owns its paths, owners, templates, metadata schema, and actual decisions.

## 2. Source inspection and existing capability

The following mechanisms already exist in Engineering Foundation main:

- Document Authoring profile v3 accepts consumer-defined `artifactTypes`, each with an initial status, explicit identity grammar, placement, template, heading and reachability strategy.
- The consumer metadata JSON Schema validates type-specific metadata and can constrain the status vocabulary with conditional schemas.
- The catalog validates document identity, paths, metadata, owners, relations and complete/partial state.
- Docs Protocol `find` accepts exact `--type`, `--status`, `--owner`, `--id`, `--related` and `--blocked-by` filters. Results use deterministic ID/path ordering.
- `context` uses the same query and emits a bounded navigation projection with summaries, metadata and source links. It does **not** include authoritative document bodies.
- Profile v4 makes blocker target vocabulary consumer-configurable. `related` and `blocked_by` are document relations, not a general issue tracker or external dependency database.

Existing tests already prove a custom `task/todo/done` vocabulary through the real catalog, planner and writer. This plan extends that real-consumer evidence to a compact planning/evidence taxonomy and exact `find/context` selection. It does not assume a missing library capability.

## 3. Options considered

| Option | Change | Decision |
| --- | --- | --- |
| Hard-code ADR, plan, research and qualification types into Docs Protocol | Library code, public types, schemas and release qualification | Reject: violates consumer-owned vocabulary and makes a universal library organization-specific |
| Add a second documentation registry, planning database, status engine or context index | New authority and synchronization | Reject: duplicates the canonical Markdown/YAML catalog and GitHub execution state |
| Consumer-owned type/status profile + organization convention + one real CLI qualification | Data and documentation in consumers; focused existing-harness test | **Select**: deterministic, reversible, no new universal API or runtime authority |
| Infer document kind and currentness from prose or filenames with AI | Semantic heuristics | Reject: not deterministic and cannot establish acceptance or live execution state |

## 4. Recommended document vocabulary

This is the organization-recommended vocabulary, not a mandatory Docs Protocol enum. A consumer may adopt only the types it needs or map them to its existing terms.

| Type | Purpose | Recommended status values |
| --- | --- | --- |
| `architecture` | Stable system shape, boundaries and invariants | `proposed`, `accepted`, `superseded` |
| `adr` | A durable decision and its consequences | `proposed`, `accepted`, `superseded` |
| `open-decision` | A real unresolved owner decision | `open`, `resolved` |
| `implementation-plan` | Current bounded execution route for one capability/workstream | `draft`, `active`, `complete`, `superseded` |
| `research` | Evidence and alternatives informing a decision | `active`, `archived` |
| `qualification` | Executed evidence tied to exact source/environment | `active`, `qualified`, `failed`, `superseded` |
| `index` | Human navigation to canonical sources | `active` |

Consumers encode only the types they actually use and the statuses they need in their own metadata schema and authoring profile; no repository is required to adopt all seven types. Existing consumers and historical documents are not mass-migrated. New or materially touched documents adopt the convention when their owner opts into the profile. The recommended vocabulary does not create status transitions, task ownership, review approvals, or proof of completion. A metadata schema validates allowed values; it does not prove that a transition was authorized or that the underlying work happened. For qualifications, `active` means evidence is being prepared or executed, `qualified` means the named criteria passed on the bound subject, and `failed` records a failed observation. A status is a claim label backed by linked evidence, not a substitute for checking that evidence.

### Common metadata and relations

Retain the existing required fields: `id`, `type`, `status`, `owner`, `summary`. Use the existing `related` relation for soft navigation and `blocked_by` only for a real blocking document that exists in the complete catalog and is admitted by the consumer's blocker policy. Link external GitHub issues/PRs in the document body; they are not catalog document IDs. These relations are not a graph traversal API: `find --related ID` selects documents that refer to that ID; it does not fetch the outgoing links from the selected document.

Use existing type-specific fields only when the consumer's schema already defines them (for example `approved_by` and `accepted_at` for accepted ADRs, or `resolved_by` for resolved open decisions). Do not add a generic task-state, supersession, evidence-receipt or dependency model to the universal library.

## 5. Standard implementation-plan shape

A maintained implementation plan starts with a short **Current execution** section. Keep the live section concise (roughly 30–60 lines is a guideline, not a limit or gate); detailed rationale and immutable historical receipts remain below it or in linked records.

Required live section:

- **Outcome:** one observable result, not a list of aspirations.
- **Scope / non-goals:** what this owner changes and what remains external.
- **Current baseline:** main SHA, relevant PR/branch, accepted contract and exact source of truth.
- **Already delivered:** reusable code and evidence; do not repeat it.
- **Remaining increments:** ordered, independently useful work with one owner each.
- **Dependencies:** exact external owner and missing capability; no duplicate implementation.
- **Acceptance:** observable positive and negative outcomes, exact test command/environment, required review and merge/release gates.
- **Stop condition:** the finite set of guarantees after which fixture/plan expansion stops.

A durable qualification record is warranted only for a reusable acceptance result or cross-cutting guarantee, not every CI run. Prefer linking the exact PR/workflow evidence directly when that is sufficient. When a record is warranted, it should carry enough consumer-defined evidence to identify the claim: exact source SHA, relevant artifact/package digest where applicable, environment/runtime, command or workflow run, result and limitations. These fields remain consumer metadata, not a new library schema. Historical attempts, closed PRs, old CI states and superseded estimates are labeled historical. They remain useful evidence, but never remain imperative active instructions. Do not maintain a second task database or duplicate GitHub status in several plans.

## 6. Deterministic agent reading order

For an assigned task, agents use this order:

1. Read the nearest repository `AGENTS.md` and applicable organization policy.
2. Open the canonical documentation index and identify the owning capability.
3. Select the single canonical active implementation plan linked by the owning index or task scope. Maintain at most one active plan per capability/workstream; split only genuinely independent streams and link them explicitly. If discovery returns multiple plausible plans, stop and reconcile the index/owner rather than choosing by recency or fuzzy ranking.
4. Read only the accepted ADRs and open decisions linked by that plan or index.
5. Read the qualification record explicitly linked from the selected plan. Verify its exact source SHA, artifact identity, environment, test command and workflow run against live GitHub state; do not infer freshness from document order or timestamps.
6. Refresh live GitHub main/PR/check state and inspect the relevant source before editing. A document is not a live GitHub status API.
7. Keep source roles distinct: accepted ADRs and published contracts govern intended semantics; current source, PR and CI state establish what is actually implemented; the active plan sequences only the assigned work; qualification records establish only the observed result for their exact SHA/artifact/environment; indexes are navigation. If these disagree, stop the affected decision and reconcile with the owner. Do not silently let a newer plan override an accepted ADR or infer implementation from a document.

Example exact discovery commands (only where the consumer has adopted these type IDs). Exact filters combine as AND; use the owning index or explicit ID to select the right capability when several plans are active:

```bash
docs-protocol find --type implementation-plan --status active
docs-protocol find --type adr --status accepted
docs-protocol find --type open-decision --status open
docs-protocol find --type qualification --status qualified
```

For a bounded navigation projection, use the same exact filters with `context`. Read the linked Markdown before acting: context contains summaries and links, not document bodies, and is rebuildable/non-authoritative. Fuzzy search is advisory discovery only. The v1 convention does not add automatic heading validation, semantic plan parsing, graph traversal, state-transition enforcement or AI classification. Use existing consumer checks and human review for those claims; add a narrow validator only after a repeated concrete failure demonstrates the need. If Docs Protocol is not installed, follow the existing index and links manually; no new dependency is required merely to comply with the reading order.

## 7. Scope and implementation

### Organization policy in `agent-teams-ai/.github`

1. Add one concise maintained standard describing the recommended vocabulary, metadata roles, plan template, reading order, source-of-truth precedence and rollout rule.
2. Add one concise reusable implementation-plan template with the live section above and a clearly separate historical evidence section. Consumers copy/adapt it into their local authoring profile; no remote template inheritance or central file dependency is introduced.
3. Link the standard from central `AGENTS.md` and `docs/README.md`. Do not duplicate the full standard into each repository.
4. Keep consumer-specific paths, schemas, owners, templates and exact statuses local. No organization-wide mass migration.

### Universal Docs Protocol in Engineering Foundation

1. Do not add organization-specific types, statuses, CLI flags, APIs, schemas or semantic interpretation to the universal packages.
2. Add a generic README section explaining how consumers define arbitrary document types/statuses with existing profile and metadata-schema mechanisms and query them with `find/context`. The package README is usage documentation, not a new package API or mandatory release trigger.
3. Extend the existing `portable-dx.test.mjs` real-consumer test coverage (or its existing task-vocabulary case) to prove a consumer-defined `implementation-plan` / `qualification` vocabulary end to end:
   - author and apply through the actual CLI and Document Authoring writer;
   - validate type-specific statuses through the consumer metadata schema;
   - select only exact type/status matches with `find` and `context`;
   - preserve deterministic ordering and bounded context;
   - reject an unsupported type/invalid status without publication;
   - run the real consumer catalog check.
4. Reuse the existing temporary consumer, package, writer, CLI and test harness. Do not add a second fixture repository or a new test framework.

## 8. Acceptance and E2E

The change is accepted when:

- the central standard and template are linked from central navigation;
- no organization-specific vocabulary has leaked into universal production code or public schemas;
- the existing generic `task/todo/done` test remains intact;
- the new consumer-profile test proves real `new --dry-run/apply`, exact `find`, bounded `context`, and `check`;
- invalid type/status produces a refusal and leaves the consumer tree unchanged;
- Docs Protocol package tests, focused typecheck, Docs Protocol quality checks, full repository CI, CodeQL and independent review pass on the exact final PR head/base;
- the source change is merged, then resulting-main checks are inspected. Publication of a new npm version is not required because no universal package behavior/API/schema changes. A consumer profile adoption or organization-wide rollout is a later owner-scoped action, not a condition for this increment.

## 9. Estimates and risk

| Area | Production LOC | Test LOC | Documentation LOC |
| --- | ---: | ---: | ---: |
| Universal library | 0 | — | 20–40 generic README |
| Existing real-consumer E2E | 0 | 100–180 | — |
| Organization standard/template/navigation | 0 | — | 180–260 |

Estimated total: **0 production LOC, 100–180 test LOC, 200–300 documentation LOC**. Complexity 3/10; expected reliability 9/10; confidence 8/10. These are estimates, not quotas. The selected approach is explicitly rejected if implementation requires a generic taxonomy API or another authority.

Primary risks: stale current-plan sections, accidental interpretation of a recommendation as a universal enum, and treating bounded context as authoritative. Mitigations: exact consumer profile, live GitHub refresh, source links, explicit status semantics, no mass migration and no new core behavior.

## 10. Three plan-review rounds

Record each round against the exact plan revision. Accepted findings update the plan before implementation. A review round does not authorize unrelated work.

### Round 1 — architecture neutrality and selection determinism

Reviewed plan revision `2ac5bb152a307562bc2978a6e972a1fb372bcf52`.

Findings:
- Exact type/status filters alone could return multiple active plans for one capability. Added one canonical active plan per capability/workstream and an explicit stop/reconcile rule for ambiguous discovery.
- “Latest qualification” implied date ordering the current library does not provide. Changed this to the qualification explicitly linked by the selected plan and required live verification of its exact source SHA/run.
- Qualification metadata needed to bind evidence without inventing a universal schema. Added consumer-defined source SHA, artifact digest where relevant, environment/runtime, command/run, result and limitations.
- Clarified that status schema validation does not implement or prove status transitions.

Disposition: all findings accepted. No production library/API change justified.

### Round 2 — status semantics, authority and relation behavior

Reviewed plan revision `7b7a7503b58807c6b623639c31346e6bfeadbeaf`.

Findings:
- Status values could be mistaken for an enforced transition state machine. Clarified the meaning of qualification `active`, `qualified` and `failed`; metadata validation does not prove work or authorize transitions.
- `related`/`blocked_by` could be mistaken for graph traversal or external issue tracking. Clarified their direction, catalog-document-only scope and existing blocker policy.
- Source precedence needed to be explicit. Accepted ADRs/contracts govern intended semantics; source/PR/CI establish implementation reality; plans sequence assigned work; qualification proves only its exact observation; indexes navigate.
- Exact query filters are ANDed; an owning index/explicit ID selects the capability when multiple streams exist. No AI classification, automatic heading parser or new graph engine is justified.

Disposition: all findings accepted. No production library/API change justified.

### Round 3 — minimal rollout, test reuse and stop conditions

Reviewed plan revision `3b926934db01ec580ee2e18d5b68bed36a15e9b0`.

Findings:
- Requiring all seven types everywhere would create migration and profile churn. Clarified that consumers opt into only the types they use and existing documents are not mass-migrated.
- Creating a qualification document for every CI run would duplicate GitHub and create a second evidence ledger. Qualification records are reserved for reusable/cross-cutting results; direct PR/workflow links are sufficient for ordinary CI.
- A central template cannot be remotely inherited by the universal library. Consumers copy/adapt it into local data-only profiles; no remote include or new registry.
- The live-plan line count is guidance, not a quota or CI gate. No automatic heading parser is introduced.
- Confirmed the existing portable consumer harness can exercise the feature; no new fixture framework, package API, schema version or release is needed.

Disposition: all findings accepted. Scope remains zero production LOC and one existing-harness E2E increment.

### Final plan review verdict

Three review rounds completed against exact successive revisions. All findings were resolved in the plan. Selected design remains consumer-owned profile + organization convention + one real consumer qualification. No universal API/schema change, new package, new registry, mass migration, task database, semantic AI validator or additional test framework is justified. Implementation may proceed within the bounded acceptance above.

## 11. Execution record

- Organization guidance and the reusable plan template are delivered directly
  in [agent-teams-ai/.github main commit `e262b472`](https://github.com/agent-teams-ai/.github/commit/e262b472cac181a8ca76640d56e0b4c0cebe85a5).
  The central `AGENTS.md`, Engineering Quality Standard and navigation indexes
  route agents to the document model.
- The universal Docs Protocol package changes only its generic README and
  tests. No production library/API/schema/CLI/dependency/version/release change.
- The consumer E2E is isolated in
  `packages/docs-protocol/tests/consumer-taxonomy.test.mjs` and reuses the
  existing `portableRepository`, `snapshot`, CLI and support helpers. The
  original `task/todo/done` vocabulary test was moved unchanged into the same
  focused suite so the broader portable DX file remains under the lint limit. It
  exercises consumer-defined `implementation-plan` and `qualification`
  types, real dry-run/apply, exact status/type filters, deterministic order
  across two active plans, one-document bounded context without body leakage,
  invalid type/status refusal with no writes, and the real catalog check.
- The first implementation attempt exposed two lint failures (existing
  portable-dx file line limit and helper parameter count). The test was moved
  into a separate test file while retaining the same existing harness, and the
  helper now accepts one options object. The existing task-vocabulary test was
  moved unchanged alongside it to keep the original file below the limit. Lint
  was not weakened.
- Exact-head PR Feedback then caught the new E2E callback's 150-line function
  limit. The scenario is now decomposed into small file-local setup, negative
  input, creation and query helpers without changing the existing harness or
  assertions. No lint rule is disabled; full CI and PR Feedback must qualify
  the corrected head.
- Final integration review confirmed both repository test manifests are
  authoritative: the consumer-taxonomy E2E is assigned to canonical shard 8
  and Windows lane a beside portable-dx, without historical timings; exact-head
  Linux/Windows CI must qualify its actual runtime.
- Exact-head E2E proved the consumer-taxonomy scenario itself passes. Integration
  regressions found and corrected the explicit Docs Protocol coverage inventory,
  the portable README walkthrough boundary, and the Changesets external-dev-pin
  false positive. The Changesets fixture reproduces a pinned external dev
  dependency whose name also exists in the workspace, while workspace-protocol
  links remain eligible for normal release-plan updates.
- Full CI's formatter gate also identified the new test file and Windows lane
  manifest. The test uses canonical CLI argument vectors and the Windows
  strategy records the unmeasured placement concisely; exact-head format:check
  remains the acceptance evidence.
- Earlier PR Feedback on `fe83eaa` and the implementation source
  `0224b1282d3591ce5882843bf6e3f3e705e50655` are historical checkpoints, not
  the final qualification reference. The current exact source and check results
  are tracked by PR #526.
- Exact-head Full CI on `ac2c421f4d51031c403e91ab7304f6231326624c`
  confirmed the consumer-taxonomy E2E on Linux shard 8 and Windows lane A, and
  coverage evidence passed. It exposed only the remaining formatter and
  packed-package graph mismatches below; no Docs Protocol behavior regression
  was observed.
- Linux shard 5–6 executed the temporary Oxfmt diagnostic and captured the
  canonical output. The pack-qualification script needs only its runtime
  invocation collapsed to Oxfmt's one-line form. The diagnostic test is
  removed entirely from `tests/changeset-coverage.test.mjs`, along with its
  now-unused `dirname` import; no diagnostic-only test or output remains.
- The exact-head Linux and macOS package lanes both resolved
  `minimatch@11.0.10` through ordinary manager resolution, while the
  temporary assertion expected `11.0.11`. The assertion is restored to the
  observed `11.0.10`; no overrides, lock bypass or dependency suppression
  are introduced.
- PR Feedback also identified the existing JavaScript `runCommand` boundary
  in the touched pack-qualification script as `any`. The runtime stdout is now
  narrowed from `unknown` before assertion; no lint rule or gate was weakened.
- No consumer profile was migrated and no historical document was rewritten.
- Exact-head CI, review and merge evidence is maintained on PR #526 rather than
  duplicated as a volatile status dashboard in this plan.

## 12. Stop condition

Stop when the central standard is clear, the existing Docs Protocol profile model is proven through one bounded real consumer E2E, exact type/status retrieval is deterministic, invalid input is refused without effects, and the owning repository's checks/review/merge pass. Do not migrate all repositories, add a universal taxonomy engine, infer semantics with AI, or create more examples merely to increase coverage.
