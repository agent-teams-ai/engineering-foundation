# Docs delivery and context-link correctness

Status: approved after two independent plan-review rounds and committed before
implementation. Implementation, review, CI and publication evidence are tracked
in [PR #497](https://github.com/agent-teams-ai/engineering-foundation/pull/497).
Audit baseline: `d45d860e9faf854f7d611439807976da6b51f0a3`.
Owner: Engineering Foundation / portable Docs Protocol.

## Outcome and evidence

Deliver the accepted fixes through release PR #493, then publish one bounded
correction to the public `projectCommunityLlmsText` SDK helper. Keep Markdown as
authority and use the existing parser, qualification and release owners.
The owner explicitly requested delivery, practical improvement, repeated plan
criticism, a plan-only commit, implementation, E2E, review, fixes and merge.

Source inspection found a P2 navigation defect: `relativeMarkdownLink` uses
`encodeURIComponent`, which leaves `(` and `)` literal inside a Markdown
`(...)` destination. An accepted SDK path such as `docs/a).md` can therefore
produce a link to `./docs/a` instead of the complete filename. The helper is a
public root export. Its existing tests deliberately admit spaces and Unicode.
This is not a demonstrated ordinary CLI defect: the authoritative catalog uses
a narrower path grammar and rejects parenthesized paths before projection.
No new P0/P1 was confirmed by the bounded independent Docs audit.
The unchanged baseline was built and executed on Node 26.12.1. For an existing
`docs/a).md` fixture, the public parser read `./docs/a` and the resolver reported
`target-missing`; the expected complete-destination assertion failed. This is
executed defect evidence, not a passing corrected-behavior test.

## Decision and reuse

Compare solutions to this same defect, not unrelated documentation products.
P = incremental production/integration LOC; T = tests, fixtures and qualification
LOC. Estimates exclude generated files, documentation and hosted waiting time.
Days assume one experienced engineer and available prerequisites. U/N/C are
fitness confidence, expected reliability within this scope and complexity,
respectively, out of ten; these are judgments, not measured guarantees.

| Option                                                         | P / T           | Engineer-days | U / N / C | Decision and falsifiable check                                                                                                                         |
| -------------------------------------------------------------- | --------------- | ------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Additional percent encoding after the existing segment encoder | 3–10 / 100–180  | 0.5–1         | 9 / 9 / 1 | Selected subject to reproduction. Encode only `(` and `)`; parser/resolver must recover the whole filename while ordinary links remain byte-identical. |
| Angle-delimited destinations, e.g. `(<./docs/a)b.md>)`         | 3–10 / 110–190  | 0.5–1         | 7 / 8 / 2 | Credible but changes every emitted link. Requires equivalent path and formatting checks.                                                               |
| Introduce a maintained Markdown serializer                     | 30–80 / 150–250 | 1–2           | 5 / 8 / 4 | Too broad for this defect; adds formatting/dependency qualification. Must prove output compatibility, budgets and package closure.                     |

The strongest counterexample to the selected option is changing a literal
percent-looking filename into another path. Treat the input as a filesystem
path, never decode it before encoding, and test `%`, `%28` and `%29` explicitly.
No new ADR is expected because ownership, signatures and frozen schemas stay
unchanged. Reassess if implementation discovers a contract change.

| Existing or proposed tool           | Disposition                                                                                                                 |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| MiniSearch 7.2.0                    | Already powers fuzzy metadata ranking; retain the exact dependency.                                                         |
| Lychee 0.24.2                       | Already provides pinned weekly/manual advisory external-link checks; retain the existing workflow.                          |
| CommonMark/GFM observation          | Reuse Document Authoring's public observation API as the independent parser/resolver oracle.                                |
| Installed Docs qualification        | Reuse its current-candidate route for a public root-import smoke; historical published-baseline expectations stay separate. |
| QMD                                 | Defer: semantic retrieval is not an acceptance requirement here; native/model/index lifecycle needs separate qualification. |
| Doc Detective                       | Defer until a consumer has a concrete executable tutorial not covered by its existing tests.                                |
| Repomix, spec/ADR tools and portals | No adoption in this slice; no demonstrated missing requirement justifies another authority or framework.                    |

Profiles remain inert data. Optional external tools remain explicit consumer-owned
operator/CI steps. Source references: [MiniSearch](https://lucaong.github.io/minisearch/),
[CommonMark destinations](https://spec.commonmark.org/0.31.2/#link-destination),
[QMD](https://github.com/tobi/qmd), [Doc Detective](https://docs.doc-detective.com/docs/get-started/introduction),
and the existing [Lychee integration](quality-gates.md#optional-external-documentation-links).

## Scope boundaries

Included: the existing link segment transform; regression cases in the existing
strict TypeScript projection support file; a small installed SDK smoke in the
existing qualification owner; owning README guidance; this plan and navigation;
a patch changeset; and actual protected source/release delivery.
Reconcile only the stale status/header of
[the prior query plan](docs-query-correctness-and-adoption-plan.md) and its index
entry against PR #495 and actual publication evidence. Preserve its historical
scope and decisions.

Excluded: new search modes, body indexes, embeddings, model downloads, persistent
caches, MCP tools, execution of Markdown commands, new packages/dependencies,
portals, catalog-path grammar changes, filesystem access in the pure helper,
public signature/schema changes or manual/frozen baseline rewrites, renderer hardening, broad documentation
cleanup, new CI lanes, handwritten versions/changelogs and consumer-wide rollout.
Ordinary release-owned version/artifact baseline promotion remains with Changesets.

## Stages and acceptance

Stage 1 may run alongside planning and source qualification. The plan-only
checkpoint must precede implementation. Serialize source/release merges so a
new main revision cannot invalidate an active publication candidate.

### 1. Deliver the already accepted release

Re-read PR #493 head/base/main, complete review evidence and merge eligibility.
Finish the existing official attester and native matrix without changing gates.
At this observation, attempt 1 failed after a second CodeQL scan changed shared
GHAS suite timing; attempt 2 stopped before dispatch because a review-bot footer
changed the generated release body. The reviewed generated body was restored;
attempt 3 follows that concrete repair. Further retries require a diagnosed
cause and a corrected input or justified transient recovery, never blind reruns.
After ordinary guarded owner squash, await main CI and actual OIDC publication.
Verify exact package coordinates, SRI/provenance, tags/releases and release-owned
installed CLI/MCP evidence. Version preparation alone is not publication.
Preserve any newer legitimate release state and reconcile uncertain writes.

### 2. Review and commit the plan before implementation

Perform two independent critique rounds covering ownership, severity, safety,
minimality, packaging and the completion criteria. Apply accepted findings and
record the reviewer role, reviewed revision and verdict below. Commit and push a
plan-only checkpoint, then open one draft PR. Bind final implementation to the
current main; the audit SHA above remains historical evidence. Re-review an
intervening change that affects the defect or its ownership.

### 3. Prove and correct the public projection

Use the public root export and existing strict TypeScript test support owner.
First establish the failure with unmatched opening/closing parentheses, including
file and directory segments, using the existing Markdown observation API.
Where the old build can run, record the failing assertion against that build;
otherwise retain an explicit parser/resolver negative control for its observed
old output and label that evidence accurately. Do not launch an otherwise
unnecessary full native matrix merely to obtain a red baseline.
Then additionally encode only parentheses in `relativeMarkdownLink`.

Assert one complete link per descriptor and resolution to the intended regular
fixture file, not just a substring. Cover balanced parentheses, ordinary ASCII,
spaces, canonical NFC Unicode and literal percent-looking names in filtered and
fuzzy order. Preserve the existing NFC policy; path normalization is not redesigned.
Preserve input data, deterministic ordering, final newline, traversal/scheme/
absolute-path rejection, UTF-8 byte limits and explicit omissions. Include one
case where encoding expansion reaches the existing byte budget. Do not broaden
CLI catalog acceptance to accommodate the SDK fixture.

### 4. Qualify the actual artifact and document the boundary

Extend the existing current-candidate installed qualifier with one public bare
package import and projection assertion. Use its existing process deadlines,
output bounds and source snapshot. MCP already calls the CLI qualifier; do not
add a second identical smoke. Historical published-baseline fixtures must not be
required to exhibit the new behavior. Any inline JavaScript is a deliberate
ordinary-Node consumer syntax fixture; maintained helper logic stays strict TS.

Keep parser/resolver cases in their existing test owner and reuse the ordinary
portable CLI/MCP checks. Add a short package README explanation: the pure helper
projects caller-supplied descriptors, does not prove target existence or catalog
completeness, and does not relax the catalog grammar. Add one Docs Protocol patch
changeset; the existing release graph owns dependent version changes.

### 5. Review, merge and publish the correction

Run focused regression, strict typecheck, owned-file cleanup, changed/fast and
workflow-security checks using the supported exact toolchain. The local execution
environment recovered after a setup interruption; the canonical exact-toolchain
install passed. Use the documented local route. Only if it becomes unavailable
again, use an available official hosted route for required checks and retain
actual logs. Never substitute an unexecuted test or inspection for a pass.

Require independent implementation review on the final head; correct actionable
findings and re-review the affected code. Explicitly request the complete native
full-CI matrix on the final head/base, preserving inventories and coverage.
Queued, skipped and stale evidence cannot qualify the merge. Record review in
the PR, use ordinary owner squash and verify the resulting commit and main CI.
Then review/qualify/merge the generated Changesets release PR and wait for actual
npm publication. Verify the published artifact is the qualified candidate through
the existing integrity/provenance route and installed release E2E; verify the
public root export's corrected output by reusing the same SDK smoke against one
exact newly published npm artifact. This does not change historical baseline
expectations or require repeating the complete npm/pnpm matrix after publication.
Reuse valid artifact-bound evidence; do not duplicate full verification without
an uncovered risk. No local npm publication or production-key substitution.

## Review and delivery record

- Root self-review: compare three solutions to the same confirmed SDK defect;
  exclude unrelated feature adoption and unnecessary red full-CI execution.
- Independent plan round 1: APPROVED WITH MINOR CLARIFICATIONS by the independent
  Docs correctness and qualification reviewer, for plan SHA-256
  `9ae76c431ceb72215cfccb400ce6c2b5a4bd86edf69ad3ccc2156f26b6d929b9`.
  Applied explicit parallel planning/serialized merges, canonical NFC fixtures,
  reuse of one post-publication SDK smoke and the restored-environment status.
- Independent plan round 2: APPROVED by the independent architecture and delivery
  reviewer, for plan SHA-256
  `db50e5ab850b7ae0a6cdaf49f9f1a2232682483c9173ce53fbc69a9e02fb0fde`.
  Clarified that normal release-owned baseline promotion remains permitted;
  recorded the subsequently executed unchanged-baseline reproduction above.
- Plan-only checkpoint: [commit c626cf6](https://github.com/agent-teams-ai/engineering-foundation/commit/c626cf6927c1919df2182922a04824a4359c5e48)
  preceded implementation and opened [draft PR #497](https://github.com/agent-teams-ai/engineering-foundation/pull/497).
- Unchanged-baseline reproduction: expected complete-link assertion failed;
  this confirms the defect and does not qualify the correction.
- Implementation reviews, local/native qualification, source/release merges and
  exact npm coordinates are recorded in PR #497. Existing release delivery is
  tracked separately in [PR #493](https://github.com/agent-teams-ai/engineering-foundation/pull/493).

Completion requires both the accepted batch delivery and this scoped published
correction, with actual evidence for each stage and honest limits on wider claims.

## Qualification addendum: Windows containment test

The first complete native run for implementation head
`a6b210ac713416752ae56d75ef8fa4f86ff631fa`,
[CI 46210256770](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46210256770),
reported a `ProcessTimeoutError` in the existing
`contains descendants of a non-Node Windows command` test, in
`tests/local-mode-process-runner.test.mjs`. Its source is identical to the base,
and the earlier implementation run passed it. The observed failure proves that
the request deadline was exceeded; it does not establish OS load or a defect
in process containment. Installed Docs SDK qualification passed on all three
native platforms.

This is a successful-execution and containment test, not a five-second deadline
contract. It hardcodes `timeoutMs: 5_000`, while the same file already supplies
the Windows `PROCESS_DEADLINE_MS = 45_000`. The managed adapter starts the
request deadline before spawning its Windows wrapper, so launcher startup is
included. Reuse that existing constant only for this failed test.

The correction is one test line. Preserve successful `await execution`, PID
capture, the 30-second readiness bound, the three-second post-execution liveness
check, the 65-second outer test timeout, the bounded `ping -n 60` descendant
and forced cleanup in `finally`. A timeout remains a rejection and cannot turn
into a passing result. The request timer includes launch and clears after
successful process-exit observation; final settlement may include bounded
cleanup/capture. The 45-second request and three-second exit check retain nominal
margin against the usual approximately 59 seconds for 60 loopback pings,
not an absolute wall-clock guarantee. The [ping argument](https://learn.microsoft.com/en-us/windows-server/administration/windows-commands/ping)
is a request count, not a duration contract.

An unchanged rerun would leave the tight fixture deadline in place. A launcher
redesign would broaden production scope without evidence for it. Both are
excluded from this correction. Do not alter adjacent tests, runtime deadlines,
CI timeouts, inventories, assertions, skip conditions, dependencies or gates.
The existing JavaScript file receives narrow maintenance, not a rewrite.
This test-only correction needs no additional package changeset.

Commit this reviewed addendum before the test edit. Then make the one-line
correction, obtain independent exact-head review and require the full native
matrix on the corrected final head/base. Keep all existing source/release and
actual npm acceptance criteria. The failed old run stays failed evidence;
completed jobs from another revision cannot qualify the correction.

Review before implementation: root self-review confirmed the narrow scope and
unchanged failure propagation. The independent scope/architecture reviewer
APPROVED this one-line plan against source `a6b210ac`; the qualification reviewer
separately checked the pinned executor and clarified the cleanup/timing limit
above. No production change or additional fixture change was justified.
