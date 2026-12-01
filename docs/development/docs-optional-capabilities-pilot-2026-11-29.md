# Optional documentation capabilities — plan-first pilot (2026-11-29)

Status: P5 consumer-owned optional companion and P6 Linux/macOS hybrid implementation plus Windows fast-only fallback are implemented in PR #504. The latest completed exact-head qualification on `348a4baa817303dc17cc9d5a380fc7aba4135e4c` (base `366105a55267a0bc0debec1192f4a70119200910`) passed Full CI 35/35, installed companion E2E 5/5, 76-question benchmark 5/5, refresh lifecycle 3/3 engines (16/16 stage assertions each), Doc Detective 2/2, CodeQL, PR Feedback and commit-author identity. This documentation-only status correction requires exact-head requalification; do not transfer prior results to the new commit. Independent human review remains pending. Unicode/space source-path integration is not qualified because the existing canonical Docs Protocol v1 path contract rejects those paths; the P6 no-core-change constraint keeps that work outside this PR. Owner: Engineering Foundation / portable Docs Protocol, with consumer-owned execution policy. Current base `366105a55267a0bc0debec1192f4a70119200910`.

## Outcome

Integrate Doc Detective as an **optional externally executed documentation-procedure verifier**, without replacing existing product E2E. Compare QMD, grepai, and MCP Local RAG on one immutable multi-repository Markdown corpus using **60–80 grounded bilingual questions**, and measure retrieval quality, indexing freshness and CPU/RAM. Prefer small, consumer-owned adapters to an embedded engine; source Markdown/YAML, the catalog, and original-owner status stay authoritative. Do not enable background watchers, install models, or run unreviewed documentation snippets on a developer PC by default.

## Existing ownership and constraints

- Docs Protocol already provides exact full-body search, MiniSearch fuzzy *metadata* ranking, bounded context, and a read-only MCP adapter. Document Authoring already provides Markdown observation; Repository Mutation owns all writes.
- `tests/public-docs-documented.test.ts` and installed CLI/MCP npm/pnpm tests **already exercise the published quickstart**. Do not implement another identical Doc Detective test for it. Lychee already owns external link checks.
- Data-only profiles must not accept commands, lifecycle hooks, callbacks, remote references, or arbitrary executable plugin configuration. Portable Docs CLI/MCP must not gain shell or browser execution capabilities.
- Doc Detective **5.7.0** is **AGPL-3.0**; keep the CLI separate from Apache-2.0 published packages. It can download browsers/drivers and self-update; disable both for the CLI-only pilot and use a trusted, isolated runner with no production secrets.
- QMD **2.9.0** can load multiple models; grepai needs a configured embedding provider (default Ollama) and may use a watcher; MCP Local RAG **0.23.3** has a small initial embedding model and single-writer index. No watcher or model update is enabled by default. Verify exact versions and runtime compatibility before execution.
- New maintained TypeScript tooling must be strict and qualified under **TypeScript 7.0.2+**, without changing compiler, runner or compatibility baselines.

## Options and scope choice

| Option | Added integration LOC (estimate) | Complexity / expected reliability / fit (10) | Decision |
| --- | ---: | --- | --- |
| Keep all existing E2E only | 0 | 1 / 9 / 5 | Safe baseline, but misses untested real procedural docs |
| **Explicit external adapters + manual benchmark** | **0–100** + 200–450 tests/config | **3 / 8 / 9** | Selected for pilot |
| Import AGPL Doc Detective / native ML into the published portable SDK | 300–800 | 8 / 5 / 3 | Reject: security, runtime, licensing and API coupling |
| Build a universal documentation executor or vector search service | 1,000+ | 10 / 4 / 2 | Reject: redundant engine / extra authority |

These are planning estimates, not a measured implementation.

## P0 — review the plan, then commit before implementation

1. Critique it on duplication, safety/licensing, model resource limits and corpus quality. Amend after at least two author review rounds; **author review is not independent approval**.
2. Commit this plan **alone**, open one **draft PR**, and only then touch implementation.
3. Preserve current historical tests, runtime/toolchain/version policies and the protected merge requirements.

## P1 — Doc Detective optional verification capability

1. Add a **manual-only** consumer-owned, documented Doc Detective invocation. It must read steps **directly from explicitly selected Markdown**, not from a second manually duplicated command list.
2. Use a verified exact CLI version. Set `DOC_DETECTIVE_AUTOINSTALL=0`, `DOC_DETECTIVE_SKIP_AUTO_UPDATE=1`; disable broad automatic step detection; use a concrete allowlist of one tutorial/document and inspect `--dry-run` before actual `--allow-unsafe` execution. Reject zero resolved tests; capture its real result and one intentionally failing negative case.
3. Execute shell/UI/API procedures only in ephemeral, unprivileged CI/containers; no ambient credentials, uncontrolled writes, mutable caches or production endpoints. If version 5 needs browsers for a CLI-only procedure, reject the pilot instead of silently downloading and accepting unexpected runtime cost.
4. Explicit agent routing in `AGENTS.md` plus a canonical practice page: use Doc Detective for user-facing *procedures with real actions* that lack document-origin E2E, especially mixed UI/API; for conceptual docs/ADRs use schema, link and terminology checks; for the already-tested CLI quickstart reuse its existing tests. Never blindly execute every Markdown code fence.
5. Keep a future default-on option contingent on qualifying a **small, proven** set of safe procedures; never implicitly enable arbitrary-command execution.

## P2 — fair search benchmark (not a production dependency)

1. Freeze Markdown from **at least three public repos** at recorded SHA; make **60–80** English/Russian questions with exact gold paths, statuses (active/superseded/negative), and evidence references. Include API names, versions, recovery, old ADR traps and no-answer questions; freeze evaluation set before inspecting results.
2. Index the **same paths** in three independent, disposable engines. For grepai use `grepai index` (not `watch`); for QMD distinguish lightweight FTS from embedding + reranking; for MCP Local RAG use a single writer, no background service. Use `rg`/existing Docs exact search as a baseline.
3. Normalize provider results to ordered repository-relative paths; do **not** invent missing relevance scores. Measure Recall@5 and MRR@10, wrong/superseded document rate, no-answer behavior, p50/p95 latency, cold model download, first indexing time, unchanged refresh, one-file add/edit/rename/delete, peak RSS and on-disk bytes. Record hardware/OS/CPU-vs-GPU and budget.
4. Run explicit heavy benchmarking on a **hosted manual CI runner**, not the developer PC. No model download, index update or daemon on ordinary CLI calls, pull requests, or default CI. A provider that fails or cannot run is `INCOMPLETE`/`NOT_RUN`, **not** a zero score or PASS.

## P3 — decision, evidence, delivery

1. Use narrow optional provider invocation (read-only query => ordered path matches); **Docs Protocol**, not the search index, verifies source, catalog authority and supersession. Do not prematurely create a generic plugin registry or persist new protocol schemas.
2. Default-on only after **two reproducible complete runs**, measured resource budgets, safe incremental refresh, and consumer approval. Watchers and costly reranking remain explicit opt-ins.
3. Review the implementation against SOLID/Clean Architecture/DRY, perform focused E2E and existing fast/security/full gates, close critical review findings, and merge only at the exact reviewed head with full required native CI. Only claim npm release if published-package bytes actually changed and the real publication passed.

## Explicit exclusions

No new search mode in portable Docs Protocol, new production dependency, second catalog or vector DB, automatic shell in MCP, managed consumer upgrade, new docs portal, consumer-wide rollout, historic schema edits, security gate suppression or silent fallback to incomplete CI. Stop a provider's execution at a measured resource/timeout budget rather than proceeding indefinitely.

## Plan critique log — author assessment (not independent review)

- **Round 1: duplication.** The current quickstart has a document-derived E2E; Doc Detective must test a *different* user-facing document, not re-run its exact commands.
- **Round 2: safety and license.** External AGPL CLI is not bundled or linked into Apache-2.0 package. Exact tool pin, no auto-update, no default browser installation, isolated runner and allowlisted source document.
- **Round 3: performance, authority and honesty.** No permanent watcher, no automatic embeddings, worktree/commit-scoped indexes, measured PC impact. A semantic hit does not authorize action on an outdated ADR. Partial benchmark results must be reported as partial.

**Independent reviewer approval, actual 60–80-query executed results and full CI are pending at this plan-only checkpoint.**

## P4 — continuation: English-first evidence and bounded hybrid retrieval (2026-11-29)

This amendment preserves the frozen corpus, all 76 questions, and the P0–P3
merge/qualification requirements. English is the primary decision metric;
Russian remains a separately disclosed multilingual stress test, not a reason
to discard a good English engine outright. Do not change gold labels after
seeing results or use the same set to tune and independently qualify a winner.

1. Reuse the successful one-document QMD diagnostic (run 46308843013):
   explicit lex/vec, no reranking, forced CPU, CI removed from the child
   environment only. Apply these settings to the matched corpus run. The
   diagnostic establishes a working configuration, not root-cause isolation
   or a full quality pass. Keep the diagnostic temporary; remove after
   qualification.
2. Re-run grepai on the bounded Markdown-only corpus, not the cancelled
   1,073-file attempt. Retain errors, actual indexed coverage, model identity,
   and measured costs. If a provider exceeds the 45-minute limit, report
   incomplete and do not treat it as a poor-quality score.
3. Add per-language Recall@5/MRR@10, explicitly distinguish no-answer probes
   from adjudicated negatives, and reject provider results outside the actual
   frozen path manifest rather than trusting a syntactically plausible path.
   Fix the research README's plan link. Keep the evaluator a small offline
   research adapter; no new core search APIs or dependency.
4. Compare exact lookup / existing Docs Protocol search and candidate hybrid
   retrieval. A semantic candidate is never authority: resolve the original
   current document and check lifecycle status before presenting it. Prefer
   exact identifiers first; use semantic search only when needed. Record
   unchanged refresh and bounded add/edit/rename/delete separately before
   proposing default-on. No automatic indexing on a developer machine.
5. After the pilot, evaluate additional high-value doc integrity mechanisms
   against existing ownership, reuse, runtime cost and measured coverage.
   Prefer existing link/schema/ownership checks; do not duplicate them or
   introduce a second catalog. A new production capability requires evidence
   and a narrow scope. Preserve review and exact-head required CI gates.

### Amendment critique (author, not independent review)

- Fairness: preserve the bilingual fixture and report both strata plus overall;
  no language-specific cherry-picking or retroactive label changes.
- Reliability: a successful one-query diagnostic is not a successful full run;
  canceled or partial jobs are not PASS. Verify membership and receipt completeness.
- Architecture/security: research-only scripts and consumer-owned invocation,
  no watcher, no new portable execution surface or runtime dependencies.
- Cost: explicit hosted runs only, CPU-bounded hybrid; no automatic model
  downloads in ordinary developer sessions.
- Scope: complete this pilot before expanding production integrations;
  estimate 50–100 tooling/test LOC, complexity 3/10, expected reliability
  8/10 after qualification, confidence 7/10 pending actual provider runs.

### P4 follow-up: actual documented precondition and execution trust

Author review found a concrete documentation false-positive: the preflight
claims Node 26 is required, but `node --version` succeeds on any Node major.
Before final qualification, assert the stated major directly in the sole
Markdown executable annotation; pin the entire parsed source annotation list
(including options), not only command strings. Keep one negative missing-file
control, and verify the version assertion itself fails on an incompatible
runtime. Restrict optional label-triggered runs to same-repository PRs; label
application and an in-branch digest are not independent approval or an OS
sandbox. No production secrets, elevated permissions, auto-installation or
general-purpose execution is added.

Critique: this fixes the actual documentation claim rather than duplicating
the existing product quickstart. The stronger digest prevents accidental
drift of annotation options; a malicious author who controls workflow code
can still change the digest, so only a trusted disposable runner and
independent review provide the appropriate execution boundary. Keep
search-engine evidence tied to the exact unchanged search inputs rather
than claiming an unrelated documentation change requalified all search runs.

## P5 — owner-authorized operational hybrid search (2026-11-29)

The owner explicitly authorizes an optional operational search feature with
hybrid mode as its default and a lightweight fast mode. This supersedes the
earlier research-only restriction **only for the separate consumer-owned
companion**. The portable SDK, MCP tools, profiles and existing `find` wire
contracts remain unchanged. This PR ships a reusable Node TypeScript companion
and documented consumer activation; publishing a new npm package or rolling it
out to every consumer is not implied.

### Decision

Reuse the exact qualified QMD 2.9.0 CLI as the initial hybrid provider
(explicit lex/vec, no query-expansion LLM or reranker). Its observed multilingual
Recall@5 is 63/72 and its rapid-edit lifecycle passed. grepai v1.2.0 has a
confirmed mtime truncation stale-index defect despite 36/36 English recall;
do not create or maintain a fork solely to regain one or a few benchmark hits.
Retain upstream issue evidence and reconsider an upstream-fixed release only
after a new benchmark and lifecycle run. Do not run two embedding engines
for every agent query.

### Deliverable and boundaries

- `node scripts/docs-hybrid-search.ts find "question"` is **hybrid by
  default** in the activated companion; `find --fast "question"` uses only
  installed Docs Protocol literal/fuzzy search. Exact ID or path matches
  retain canonical priority. Unavailable, stale, busy or incompatible QMD
  produces an explicit fast fallback with reason (never pretend hybrid ran).
- `refresh` is an explicit operator action; builds a disposable projection
  of only the current successful Docs Protocol catalog's Markdown sources,
  never arbitrary repository folders. Keep a user-owned external cache
  isolated by real worktree path; lock concurrent refresh/query, preserve
  unchanged source bytes and native QMD incremental embedding. No watcher,
  automatic model installation, background daemon, cloud embeddings, arbitrary
  shell/hooks, user config adoption, or source writes.
- Read the catalog through the installed exact Docs Protocol binary/API.
  Filter retired/superseded/rejected documents by current catalog status
  and explicit supersession metadata where present. Return canonical ID,
  path, status, title and summary, not stale vector snippets. A result is
  advisory; read its current source before acting. No-match is not proof
  of absence. Catalog violation fails closed, not a successful fallback.
- Validate canonical relative paths, containment, bounded source bytes and
  the source fingerprint; compare current catalog/content against the
  published cache receipt. Missing/changed files, worktree mismatch,
  interrupted refresh, empty/bad receipts, unknown provider paths and changed
  snapshot during query cannot be represented as a fresh hybrid result.
  A bounded read/hash scan is not an embedding job. Fast mode does not
  touch the index, launch QMD or perform this extra scan.
- Keep QMD config/model/cache directories under the isolated operator-owned
  cache; invoke fixed argv with no shell, fixed provider version, CPU-only,
  bounded result size and time. Never run QMD inside an untrusted checkout
  or load its project-local config. Explicit refresh may download the model;
  query only uses already qualified cache. Initial platform qualification
  Linux; fast path is portable Node, native Windows/macOS hybrid claims need
  separate evidence.
- Agent routing: document command, quick fast switch, no automatic refresh,
  explicit fallback, and existing document-origin tests. Add a real installed
  consumer + QMD workflow exercising hybrid default, fast path without QMD,
  positive source lookup, stale edit, refresh, deletion, and retired status.
  Add small deterministic adapter tests for invalid paths/receipts and
  fallback; reuse existing test inventory rather than a second product runner.
- No change to core package versions, immutable schemas, release/CI policies,
  or upstream source. Merge only after exact-head checks and independent review.

### Seven author critique rounds before implementation

1. **DRY:** use existing Docs Protocol catalog and fast query, QMD's real
   native index; no custom embedding database, ranking engine or registry.
2. **Availability:** explicit optional setup; default hybrid for the companion,
   fast fallback stays functional even when QMD isn't installed.
3. **Freshness:** full canonical content fingerprint before query, verify
   after query; no timestamp-only oracle. Interrupted refresh invalidates
   its receipt; changed source cannot masquerade as current.
4. **Authority:** join provider paths to current catalog, filter lifecycle,
   exact lookup precedes advisory ranking, no untrusted snippet execution.
5. **Isolation:** external private worktree cache; no inherited project config
   or trust override, fixed commands, bounded paths/files and process limits.
6. **Resources:** one engine, one writer, no watcher/daemon or per-agent
   embedding; explicit refresh; fast mode bypasses all model/cache operations.
7. **Delivery:** test actual installed tool and real docs, prove negative
   cases and unchanged-index behavior, record limits honestly, preserve review
   requirement. Estimate 250–400 source LOC plus focused tests/workflow,
   complexity 5/10, expected reliability 8/10, confidence 7/10 until E2E.

This is a deliberately narrow companion feature, not a new generic Docs
Protocol plugin runtime or an automatic installation in existing consumers.

### P5 implementation checkpoint

Installed companion lifecycle and Doc Detective gates passed on `cd706d4`
([companion](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46313541548),
[procedure](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46313547855)).
This proves Linux installed operation, same-mtime freshness, explicit fallback,
worktree isolation, deletion and authority rejection, not other platforms.
The agent-session environment selector is a narrow usability addition to
per-command fast mode and must pass the installed lifecycle again. No core
or provider fork is introduced. Exact-head full CI and independent review
are still mandatory.

### P5 security review follow-up

CodeQL reported seven potential filesystem check/use races (alerts 151–157).
Replace path-check/read pairs in the companion with a bounded regular-file
descriptor read (no-follow, nonblocking, fstat before/after), and publish
projection/config/receipt bytes by exclusive temporary file and atomic rename.
Retain containment validation, cooperative locks and the explicit trusted-local
filesystem scope; this is not an OS sandbox against a malicious local user.
The fixture's same-mtime mutation must operate on the opened descriptor rather
than check and reopen the path. Cover final-component symlink refusal, oversized
files and the existing stale/foreign-result tests; add cache corruption and
recovery checks at the installed E2E boundary. Preserve all existing CI gates.
Use the canonical unconditional dependency-review job and exact refs in each
optional workflow; heavy jobs still run only for the explicit label/dispatch.
Critique: one descriptor helper, no new dependency or generic filesystem
framework; no suppression of findings; retain identical unchanged projection
bytes and mtimes; test failure without any external model in fast mode.


### P5 final exact-head qualification checkpoint

On exact HEAD `585a17de6e7794099961716480c113d9e85b7466` and base
`9d4707635b313dac9806b5fb195f048893c6ee5a`, the installed companion E2E
([46317186692](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46317186692)),
Doc Detective ([46318635452](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46318635452)),
CodeQL and PR Feedback passed. The complete 35-job native matrix
([46317193881](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46317193881))
passed, including Linux, Windows and macOS package/aggregate gates. Independent
review remains incomplete: ReviewRouter's only configured provider returned
HTTP 503 and Cubic's quota is exhausted. No approval or merge is implied.

## P6 — macOS-native hybrid and multilingual path correctness (2026-11-30)

### Reason and decision

The P5 companion was deliberately restricted to Linux because only Linux had
been qualified. This leaves the user's macOS agent sessions permanently on
fast fallback, despite QMD 2.9.0 publishing native `sqlite-vec` dependencies
for Darwin arm64 and x64 and documenting Homebrew SQLite as its macOS
requirement. Also, the P5 catalog path validator and projection filename
validator accepted ASCII only; one Markdown path containing spaces or Unicode
would fail the whole hybrid snapshot. Both are real product gaps, not cosmetic.

Extend the same QMD-backed companion to Linux and macOS (Apple Silicon and
Intel), not a fork. Keep Windows on explicit fast fallback until its native
filesystem and QMD package lifecycle are independently qualified. On macOS,
install/use Homebrew SQLite and let QMD select its available local hardware
backend (Metal when available, CPU otherwise). Keep query expansion and
reranking disabled: lexical + vector retrieval is the measured hybrid path;
fast mode continues to bypass QMD, models and the index entirely.

### Scope

- Replace the Linux-only runtime guard with a Linux/Darwin allowlist.
- Add exact E2E matrix entries for `macos-15` arm64 and `macos-15-intel` x64,
  alongside the existing Linux qualification. Use the same installed Docs
  Protocol 0.6.2, QMD 2.9.0, pinned GGUF SHA-256, disposable consumer and
  complete add/edit/same-mtime/rename/delete/retired/busy-cache lifecycle.
- Install Homebrew SQLite on macOS and pass its library directory to the QMD
  child process. Enable QMD's automatic local accelerator selection; do not
  introduce a daemon or persist a model process.
- Accept valid relative Markdown paths containing spaces and Unicode while
  still rejecting absolute paths, drive prefixes, backslashes, empty/dot/
  dot-dot segments, control characters and oversized paths. Use hash-only
  ASCII filenames in the disposable QMD projection, so original source names
  never become provider filesystem names. Normalize filesystem comparisons
  on Darwin to handle APFS Unicode normalization without accepting symlinks.
- Add deterministic tests for Unicode/space paths, projection mapping and
  traversal rejection, plus a real installed QMD fixture containing a
  non-ASCII Markdown filename. Preserve content hashing and descriptor-based
  source verification.
- Update the agent guide and operational docs: hybrid by default on qualified
  Linux/macOS; fast on Windows or constrained sessions; explicit refresh only.
  Record actual per-architecture runtime and RSS; do not promise laptop numbers
  from GitHub runner measurements.
- No change to Docs Protocol schemas, MCP wire contracts, package versions,
  provider fork, automatic installation, watchers, or production dependencies.

### Seven P6 critique rounds before implementation

1. **Upstream-first:** QMD 2.9.0 already supplies Darwin arm64/x64 native
   packages; no fork and no second vector engine.
2. **Platform evidence:** qualify both GitHub-hosted macOS architectures and
   existing Linux; Windows remains an explicit, honest fast fallback.
3. **Hardware/resource:** allow QMD auto acceleration on macOS, keep
   `QMD_EMBED_PARALLELISM=1`, no reranker/query expansion, no background
   process; fast mode starts no QMD process.
4. **Multilingual paths:** permit Unicode and spaces in canonical source
   paths, but project them to deterministic SHA-256 filenames. Normalize only
   Darwin filesystem comparisons; never weaken traversal/symlink checks.
5. **Freshness/security:** retain same-mtime content hashing, descriptor reads,
   atomic projection publication, exact current catalog joins and fallback on
   changed sources.
6. **DRY/architecture:** reuse the same installed companion, policy helper,
   workflow matrix and QMD CLI. No platform-specific second search adapter or
   core Docs Protocol change.
7. **Qualification/docs:** test real native packages, model digest, add/edit/
   rename/delete and Unicode filename; record memory/time by OS/architecture;
   update documented support only after green exact-head E2E.

Estimate: 60–120 source/test/workflow LOC, complexity 4/10, expected
reliability 8/10, confidence 6/10 until both macOS jobs pass. P6 does not
remove the independent-review or canonical owner-merge requirements.

### P6 implementation boundary discovered during installed E2E

The companion's own catalog decoder, filesystem projection and deterministic policy test accept Unicode and spaced relative paths. However, the canonical Docs Protocol source contract still rejects them: `packages/document-authoring/src/document-authoring/application/policies/document-repository-path.ts` restricts every path segment to ASCII, and the shared `tests/fixtures/repository-path-conformance-v1.json` explicitly marks `docs/café.md` invalid. The installed consumer can therefore never return such a source path to this companion. The real QMD lifecycle fixture uses an ASCII canonical path; Unicode/spaced behavior remains policy-unit-tested only and must not be described as end-to-end qualified. Changing this requires a separately versioned repository-path contract and cross-consumer migration, which conflicts with P6's explicit no-core-change boundary.

### P6 final lifecycle coverage

The latest completed exact-head qualification on `348a4baa817303dc17cc9d5a380fc7aba4135e4c` passed: Full CI [46650015471](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46650015471) 35/35; installed companion E2E [46650032143](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46650032143) 5/5 across Linux x64, macOS ARM64, macOS Intel and Windows fast-only; 76-question benchmark [46650068185](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46650068185) 5/5; refresh lifecycle [46668334112](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46668334112) 5/5 with QMD, GrepAI and Local RAG each passing all 16 stage assertions; Doc Detective [46650051704](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46650051704) 2/2; CodeQL, PR Feedback and canonical commit-author identity all passed. The seven old CodeQL review threads are resolved and outdated. This status-only document correction is followed by exact-head requalification. Independent human review remains pending. Policy tests cover UTF-8 byte and segment bounds, invalid portable names, macOS NFC/NFD collision refusal and POSIX symlinks. The setup guide describes the actual SQLite library-path configuration on macOS. No public contract or package version changes; final-head gates and independent review remain mandatory.
