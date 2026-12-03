# Docs query correctness and adoption clarity

Status: implementation, installed qualification and independent review completed
in merged [PR #495](https://github.com/agent-teams-ai/engineering-foundation/pull/495).
Its generated release is tracked in [PR #493](https://github.com/agent-teams-ai/engineering-foundation/pull/493);
publication and the bounded SDK follow-up are tracked by
[the delivery plan](docs-context-link-correctness-plan.md). Source baseline:
`30857ab66d6b87a66210798f4ca4335c0f624e0a`.

## Outcome and authority

An ordinary repository must be able to choose the right development package,
find an existing document, understand a failed query, and follow the existing
safe authoring workflow. A successful empty search must never hide a malformed
catalog. Deliver the smallest complete correction through CLI, public Node API,
optional MCP and installed-package qualification.

The owner requested a detailed phased plan, repeated independent criticism,
implementation, end-to-end tests, review/fixes and merge. This plan applies that
authorization to confirmed issues from the preceding assessment; it does not
turn every suggested feature into a requirement. Repository `AGENTS.md`, the
organization Engineering Quality Standard and accepted ADRs remain authoritative.
ADR-0043 owns package boundaries; ADR-0039 owns portable search/context behavior.
No accepted ADR, published schema or release baseline is rewritten.

## Revalidated findings and disposition

| Earlier concern | Current evidence and decision |
| --- | --- |
| No full-text search | Incorrect as a general claim. Document Authoring's `FindDocumentsV2` already searches ID, title, summary, headings and Markdown body. Preserve it and prove a body-only query end to end. Fuzzy ranking searches descriptor metadata. Explain that difference rather than adding a second index. |
| Search correctness | Confirmed source defect: `projectLegacyFind` reads the descriptor-only `find` port and always reports success; `DocsProtocol.findV2` hardcodes success again. Both lose partial-catalog evidence. Correct the default CLI/public V2 path using the existing evidence-bearing port. |
| Errors are hard to act on | Human Docs output prints rule/message but drops `diagnostic.subject`, where catalog failures identify the affected path. It also interpolates control characters without escaping. Render bounded diagnostic fields safely using a small private helper; preserve JSON bytes and scope the guarantee to diagnostic lines. |
| Context is less useful than expected | Current `llms.txt` output is a bounded navigation projection, not document-body retrieval. Document how to use exact body search, inspect the referenced source, and use fuzzy metadata suggestions. Preserve its explicit selection, limits and truncation. |
| Difficult onboarding | Correct the owning quickstart and generated agent guidance to lead with exact search, explain optional fuzzy/MCP, manual index reachability and concrete recovery/error actions. Add a short package-selection route, not another tutorial framework. |
| Foundation documentation drift | The package README still attributes technical presets to Foundation and describes source-dependencies v3 / quality v5 as pending despite their recorded releases. Reconcile maintained descriptions against current source and changelog; distinguish consumer activation and registry availability. |
| Code anchors do not prove semantic correctness | Deliberate boundary. Explain that matching contained file paths is a structural check. Prose meaning, behavior and consumer validators remain with the consumer; no automatic stale-prose detector or AI acceptance gate. |
| Managed migration complexity | Preserve the transaction, cohort, provenance and restoration safeguards. Route managed users to the existing adapter and migration instructions. Do not redesign migrations in this change. |
| Windows writes/recovery unsupported | Preserve the explicit qualified read-only Windows profile and POSIX mutation contract. A new durable Windows writer needs separate design/qualification and is excluded. |
| Missing examples and measured benefit | Extend the existing disposable ordinary-repository and installed-package scenarios. Compare the failing and corrected observable result on the same fixture. No invented productivity scores, LLM token benchmark, general performance claim or new benchmark service. |

The previous numerical assessments were opinions, not executed benchmarks.
Historical audits and GitHub release entries do not independently prove current
installed-package or consumer qualification.

## Scope and ownership

### Included

1. Portable Docs query application and human CLI rendering.
2. Focused strictly typed regression tests and minimal integration in existing
   test inventories and installed qualification paths.
3. Owning README/workflow/agent guidance corrections, a link from the documentation
   index, this plan and normal changeset accounting for changed package behavior.
4. Existing complete final native CI, independent code review and protected merge.

Document Authoring remains the sole parser/catalog/search-corpus owner. Docs
Protocol selects and projects its evidence. MCP remains a read-only transport
and gets parity tests, not a second implementation. Engineering Foundation code
is changed only if a reproduced defect is necessary to this outcome; the known
Foundation corrections are maintained documentation.

### Excluded

- New packages, plugins, ports, feature APIs, schemas, search engines, embeddings,
  persistent caches, body snippets, portals or hosted services.
- Semantic doc/code drift inference, automatic prose editing, new mandatory
  consumer gates or external validators.
- Repository Mutation redesign, transaction weakening, automatic index edits,
  recovery shortcuts, new Windows mutation support or managed generation rollout.
- Consumer repository upgrades, lockfile/toolchain refreshes, compiler changes,
  package publication and unrelated refactors or format sweeps.
- Existing PRs #492 (managed pnpm probe), #493 (release), #483 (Effect browser),
  #469 (CI/complexity), #468 (optional lint) and #458 (dependency design).

V2's public TypeScript result may need a truthful empty-failure union already
admitted by its wire schema. This narrow compatibility correction is included;
update callers to narrow properly and use normal release accounting rather than
an assertion that pretends an empty result contains documents. Query whitespace,
Unicode length and normalization differences between existing versions are
separate input semantics and remain unchanged in this correction.

If execution reveals a prerequisite outside this boundary, document the exact
failure and owning work. Do not solve it by disabling a gate or quietly adding a
new feature to this PR.

## Implementation steps

### Phase 0 — establish and review the plan

1. Read current instructions, accepted decisions, source owners and overlapping
   PRs. Record the source revision and correct inaccurate assessment claims.
2. Reproduce the default-query defect using a disposable valid catalog plus one
   malformed document; retain the actual exit code, envelope and diagnostics.
3. Review this plan independently for ownership/scope and for failure behavior /
   packaging. Apply justified findings and perform a second review round before
   implementation. Record actual verdicts and remaining limitations below.
4. Run the repository's changed/fast/workflow checks, commit the plan and open one
   draft PR before changing production behavior. Do not claim blocked or failed
   checks passed.

### Phase 1 — preserve query failure evidence

1. Reuse `DocumentAuthoringPortV3.findWithEvidence` in the default V2 projection.
   Preserve legacy exact query semantics, relation filters, deterministic
   ordering and the existing V2 wire envelope.
2. A partial catalog or any catalog diagnostic produces no document descriptors.
   The frozen V2 find schema admits `execution-failure` (exit 3) with `result: {}`,
   not `violation` or a zero-match result. Use that existing failure form with
   original catalog diagnostics. V3 and MCP retain `violation` (exit 1), zero
   matches and their current projection. Never mutate old schema bytes or rely
   on the generic invalid-output fallback to hide an invalid envelope.
3. Propagate the projection's outcome through `DocsProtocol.findV2`; do not
   change only the projection while retaining the hardcoded success wrapper.
4. Preserve a complete valid catalog with zero matches as success. Preserve
   default body search, fuzzy metadata ranking and read-only behavior.
5. Do not copy the catalog scanner, reparse Markdown, add a second authority read
   or turn metadata-only ranking into undocumented body search.
6. Include the empty failure alternative in the public TypeScript return type,
   update typed callers to narrow it and record the 0.x minor Changeset. Apply
   ADR-0004's exact fingerprint approval through the narrow ADR-0077 decision;
   preserve released API baselines and the compatibility algorithm.

### Phase 2 — make failures and daily usage actionable

1. Include an available diagnostic subject in human output. The current renderer
   has no sanitizer: use a small private helper to escape C0/C1/DEL/ESC and line
   breaks in diagnostic fields, with bounded expansion. Keep rule ID and message
   and ordinary readable paths. Protect diagnostic lines, not all rendered
   authored Markdown; preserve JSON data unchanged. Verify actual malformed-file
   output names the file and controlled malicious diagnostics stay on one line.
   An empty V2 failure result must not print an invented `Matches: 0` count.
2. Make the portable quickstart demonstrate exact body search first, optional
   fuzzy metadata search second, and bounded context as navigation to sources.
   Explain that a failed catalog needs repair before a trustworthy query.
3. Apply the same guidance to the bootstrap-generated local skill without
   changing its required adoption markers, mutation ownership or existing
   initialized consumer files.
4. Explain structural code-anchor limits and the consumer's independent semantic
   checks. Add a compact task-to-package route to existing authoritative docs.
5. Reconcile Foundation's stale maintained preset/v3/v5 descriptions and the
   corresponding v3 status sentence in `docs/architecture/executable-capabilities.md`
   using exact source/changelog evidence. Preserve frozen ADRs, historical
   evidence and explicitly qualified installation coordinates.
6. Preserve the closed executable walkthrough inventories: sixteen canonical
   Bash commands in `scripts/public-docs-quickstart.ts` and seven root-workflow
   commands in `packages/docs-protocol/tests/support/portable-walkthrough.ts`. Any changed command fence
   updates its owning expectation and executes the literal walkthrough; prose
   clarifications alone do not create new command obligations.

### Phase 3 — qualify the real boundary

Add independent expected results to existing disposable consumer mechanisms:

| Scenario | Required observation |
| --- | --- |
| Valid body-only term, absent from metadata | Default CLI V2 and public Node API find the intended document; schema validates; no files change. |
| Valid heading-only term | Exact search returns the intended document without enabling fuzzy search. |
| Valid catalog, absent term | Success, exit 0, zero matches; no claim of semantic absence. |
| Valid matching document plus malformed neighbor | Default V2 CLI/API return execution-failure, exit 3, empty result, preserved path/rule diagnostic; no partial success. |
| Query that would return zero with the same malformed neighbor | Still V2 execution-failure; invalid authority cannot be hidden behind an empty selection. |
| Duplicate-ID neighbor | Default V2 refuses the incomplete catalog and retains the duplicate-identity diagnostic, with no apparently valid subset. |
| Repair malformed neighbor | The same exact query succeeds again without cache reset or repository mutation by search. |
| Fuzzy and context on incomplete authority | Preserve existing refusal, bounds and diagnostics. |
| Installed npm/pnpm default CLI | Real installed artifacts reproduce the body-only hit and reject malformed/duplicate neighbors under the V2 failure contract. Use the existing scenario runner, not workspace imports. |
| Optional installed MCP over stdio | Real tools find the body-only term. Incomplete catalog yields source.outcome=violation, source.exitCode=1, no documents and original diagnostics in the existing schema-valid structured projection; no new isError behavior, writes or tools. |
| Human output | The affected relative path is readable; ESC, C0/C1, DEL and line breaks in diagnostic subjects/messages cannot inject a terminal action or extra line; JSON remains one valid envelope with unchanged field data. |
| Existing authoring/qualification | Preview/apply digest, manual reachability, check and exact-build recovery still pass existing scenarios. |

Prefer a small `.ts` suite and existing strict test project over growing untyped
test infrastructure. Add any new suite to the complete canonical Linux/Windows
inventories and required typecheck route. Narrow maintenance of legacy fixtures
may retain their format with the scope reason recorded. Do not shrink test
inventories, introduce retries/sleeps or duplicate the package qualification runner.

Use the existing npm/pnpm packed or hermetic-registry consumer qualification to
test installed artifacts; source tests alone are insufficient. Keep POSIX
bootstrap and Windows preinitialized/read-only claims distinct. Publication and
real consumer rollout remain outside this PR.

### Phase 4 — review, final CI and merge

1. Run targeted typecheck, changed checks, fast checks, workflow security, focused
   regressions and relevant installed qualification. Use the exact admitted
   Node/Bun/TypeScript versions; do not downgrade tools or regenerate lockfiles.
2. Perform independent implementation review of the actual head, fix findings,
   then review the fixes/current head again. Record reviewer role, exact SHA,
   verdict and any nonblocking limits in the PR. No self-approved status.
3. Request and await the complete native `full-ci` matrix bound to final head
   and base, plus other required checks. Queued, skipped and stale runs do not
   count. Reuse unchanged valid evidence; rerun only when an input changes or a
   concrete failure requires it.
4. Revalidate live PR actor, source commit identity, head/base, review and all
   merge requirements. Mark ready and squash through the canonical owner CLI
   guard or the authorized GitHub plugin route with exact expected head.
5. Independently verify the merged PR, resulting commit attribution and main CI.
   Report observed status and changes; do not call source merge an npm release.

## Estimated size and complexity

These incremental estimates assume existing prerequisites and an experienced
engineer. They exclude generated files, lockfiles, documentation, queue time and
unrelated qualification failures. P = handwritten production/integration LOC;
T = handwritten tests/fixtures LOC. U = confidence in fit; N = reliability for
this bounded claim; C = implementation/maintenance complexity (higher is worse).
Scores are ordinal judgments, not benchmarks or probabilities.

| Slice | P | T | Engineer-days | U / N / C |
| --- | ---: | ---: | ---: | --- |
| Default query evidence and actionable human diagnostics | 30–100 | 120–250 | 0.5–1.5 | 9 / 9 / 2 |
| Installed CLI/MCP regression integration | 20–80 | 100–250 | 0.5–1.5 | 9 / 9 / 3 |
| Maintained documentation and agent guidance | 5–30 | 0–40 | 0.25–0.75 | 9 / 8 / 2 |
| Total non-overlapping planned code | 55–210 | 220–540 | 1.25–3.75 | Estimate confidence: medium |

The existing evidence-bearing port and command-specific V2/V3 failure forms
express the correction without a new architectural abstraction. The honest
public return union requires the exact ADR-backed compatibility approval under
ADR-0004; the minor Changeset alone does not admit that signature change.
A new body-search API would duplicate current exact search and enlarge
compatibility/observation duties without addressing the confirmed defect.

## Review and delivery record

- Initial source audit: two independent readers confirmed the exact-vs-fuzzy
  correction and the dropped default-query evidence. Built baseline CLI reproduced
  the defect in a disposable copy of the portable qualification fixture: a
  `docs/decisions/broken.md` file without frontmatter plus an absent query returned
  exit 0, V2 success, no diagnostics and zero matches. No implementation changes
  were present. Both original audit suggestions overlooked the narrower V2 schema.
- Plan review round 1: independent scope/contract reviewer and independent
  failure/packaging reviewer both requested changes. Applied: V2's actual frozen
  failure form and truthful result typing; narrow new diagnostic escaping rather
  than claiming a sanitizer existed; duplicate-identity and installed CLI cases;
  precise MCP domain projection; protected walkthrough inventories; matching
  maintained Foundation authority status. No feature scope was added.
- Plan review round 2: both independent reviewers APPROVED the revised scope.
  The scope/contract reviewer bound its review to plan SHA-256
  `76d7335545edd4b26618834bc611d6c5d882fc701c147479da1693b0031b6efb`.
  The failure/packaging reviewer confirmed all requested corrections and added
  two nonblocking refinements, now applied: the full walkthrough path and no
  invented human match count for an empty failure. These are plan-only approvals.
- Implementation uses the existing evidence port and frozen V2 failure form,
  with truthful failure-result typing and a minor Docs changeset. A small human
  renderer helper escapes bounded diagnostic fields and includes their subjects.
- Source regression evidence: the new suite first failed on malformed and
  duplicate neighbors and missing human subjects, then passed after the fix.
  Existing protocol/CLI/context/qualification tests and strict TypeScript checks
  passed. Both the real built CLI and live stdio MCP workflows passed the new
  body/heading, malformed/duplicate, repair and read-only snapshot cases.
  These are source-built distributions, not registry installation evidence.
- The actual bootstrap workflow rejected a repeated check command in new skill
  guidance. The wording now refers to step 6, and the unchanged adoption validator
  and repeated workflow pass. Narrow legacy `.mjs` fixture edits only align the
  test doubles with existing evidence/kind contracts; all new test responsibility
  is strictly checked `.ts`.
- Environment failures were not counted as code passes: initial concurrent
  preflights changed an observed temporary directory; the sequential fast check
  passed. A full temporary volume interrupted fixture creation; moving the owned
  checkout and regenerating its installed source-tool links restored the checks.
  No dependency pins, locks, thresholds or assertions were weakened.
- Final installed E2E, independent implementation review and complete exact-head
  native CI are pending. Their final head-bound records belong in PR #495; a plan
  or earlier green revision does not qualify later edits.
- Independent implementation review round 1 requested one correction at
  `630803a2b3a1dc01d1b3cc446b10c81400a90f3d`: the shared installed harness also
  serves immutable public artifacts, which cannot satisfy the new source
  contract. Both verifier entrypoints now require an explicit evidence target.
  Current candidate npm/pnpm CLI/MCP routes require the new scenarios; published
  release, documented and canary routes retain their existing baseline checks.
  Omitted or unknown targets reject before fixture I/O. No version guessing or
  dual-outcome acceptance was introduced. Final re-review remains head-bound in
  the PR record.
- Full native CI at `cf9bc692867eaa33760011057b06363a51a2899a` rejected the
  intentional public return-type correction until its exact compatibility
  fingerprint has an accepted ADR. ADR-0077 records only the two changed
  signatures (`docsFindV2` and `PortableQualificationProtocol.findV2`), the empty
  failure-result alternative and caller narrowing. It adds no public symbol or
  export path. The exact approval and append-only decision history preserve all
  released baseline bytes and the compatibility check itself. This corrects the
  original plan's assumption that the minor Changeset was sufficient.
