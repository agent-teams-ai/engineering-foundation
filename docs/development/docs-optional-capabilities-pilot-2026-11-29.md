# Optional documentation capabilities — plan-first pilot (2026-11-29)

Status: plan-only proposal. **Not** an implemented default or package feature. Owner: Engineering Foundation / portable Docs Protocol, with consumer-owned execution policy. Base `a1d5f943514bcf1c01fa5190c334bb1224c6b8f3`.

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
