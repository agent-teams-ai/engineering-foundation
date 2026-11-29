# Documentation search benchmark — frozen pilot queries

**Research fixture, not an asserted engine result.** Contains 72 bilingual, analyst-authored realistic questions (36 source-backed paths × English/Russian) and four *unadjudicated* no-answer probes. The labels name source documents that were directly inspected in the pinned public repositories; they are not independent human relevance judgments. Positive cases count only when their exact original Markdown path is returned. Negative cases cannot count in accuracy until independently audited.

The frozen corpus consists of Markdown in `docs/` at:
- `agent-teams-ai/engineering-foundation` @ `a1d5f943514bcf1c01fa5190c334bb1224c6b8f3`
- `777genius/universal-agent-plugins` @ `8a4e4b1dda7ece261765d8c4bdd90de466c94765`
- `777genius/review-router-ai` @ `ef1d8be52b7a52ba9aef342e390a55620b8ab7df`

The manual CI experiment samples all 36 source-backed gold Markdown files plus up to 40 deterministic SHA-256-selected additional Markdown files per repository. This bounds CPU/model cost and prevents indexers from ingesting large non-Markdown evidence files. The exact selection and its SHA-256 are retained as `scope.txt` and `scope.sha256`; the same sampled corpus must be used for all engines. A separate original 918-document MCP Local RAG stress observation is not directly comparable with this bounded selection.

All paths in `questions.jsonl` use `<repository-name>/docs/<source-path>` as their unique authority identity. Place cloned docs under `corpus/<repository-name>/docs/`. Do not index working trees, branches other than the pinned refs, node_modules, secrets, or the benchmark prompts themselves. Query text deliberately differs from document titles where practical.

**Fairness:** same Markdown files and version snapshots per engine; no watcher; one writer/index; fixed model + runtime versions; separate cold download/indexing and warm query; record failed/missing/expired queries as INCOMPLETE, never as zero accuracy or a pass. Lexical and semantic algorithms cannot be considered ranked against each other if one cannot load or if it uses a smaller file set. The evaluator may report path-level MRR@10 and Recall@5 but cannot assert answer correctness from these labels. Measure resource costs on an explicitly invoked CI runner, not a user laptop.

**Do not enable any search provider by default.** This is a research-only fixture governed by [the plan](../../development/docs-optional-capabilities-pilot-2026-11-29.md).

## Decision policy and reproducibility

English is the primary selection metric. Report English and Russian Recall@5
and MRR@10 separately alongside overall metrics. The Russian pairs are useful
as multilingual stress probes; they do not outweigh the main English result.
Do not alter the frozen questions after inspecting the scores.

The runner records both the path-list SHA-256 and a digest of the sorted path
and content-hash manifest. The offline evaluator requires the exact path list:

```bash
node scripts/docs-search-benchmark.ts evaluate QUESTIONS.jsonl RECEIPTS.jsonl scope.txt
```

Any missing/failed receipt or out-of-scope path invalidates the full score.
The four negative probes remain unadjudicated. For QMD, the CPU-only hybrid
uses an explicit lex/vec query document and disables reranking; the child
process runs without CI mode, matching the successful one-query diagnostic.
It is not a test of QMD's complete query-expansion/reranking pipeline.

An engine result is only a candidate path. Keep current source and lifecycle
status authoritative; exact names and catalog lookup remain the default path
before any optional semantic retrieval. Do not enable background indexing
or a model download on ordinary developer sessions.

The `rg-exact` lane measures a literal, case-insensitive body search without an
index or model. It uses ripgrep's deterministic path ordering and is a proxy
for literal text discovery, **not** an end-to-end measurement of the published
Docs Protocol catalog/metadata ranking. No-match exit 1 is an empty successful
receipt; other failures are incomplete. This inexpensive baseline is not
expected to answer paraphrased questions well.

## Separate index lifecycle probe

Apply `docs:search-refresh` to an owner-controlled PR for a small synthetic
corpus, not the 144-document quality corpus. Each engine builds its own
disposable index; the shared shell harness invokes only its native one-shot
refresh commands. It measures unchanged refresh, then add, edit, rename and
delete; checks exact candidate paths against the current fixture and verifies
the actual indexed text after editing. It also checks the remaining control
document after deletion. No watcher, production runtime, second index
implementation or user-machine scan is introduced. The probe is bounded
evidence for those fixtures, not a guarantee of arbitrary concurrent worktree
freshness. Review retained time/status receipts separately from quality scores.

## Recorded hosted research evidence (2026-11-29)

The pinned 144-document, 76-question comparison at source revision `ca45e789b6cfaee1441be0acfb17e8146edfb901` completed for all three engines ([run 46309392043](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46309392043)). Positive path labels: 36 English and 36 Russian; four negative questions remain unadjudicated. The figures are exact candidate-path retrieval, not factual correctness or a human-adjudicated relevance benchmark.

| Engine | EN Recall@5 | RU Recall@5 | Overall Recall@5 | p50 query (ms) |
| --- | ---: | ---: | ---: | ---: |
| grepai (Ollama nomic-embed-text) | 36/36 | 13/36 | 49/72 | 84 |
| MCP Local RAG | 33/36 | 5/36 | 38/72 | 1057 |
| QMD typed lex+vec, no rerank | 32/36 | 31/36 | 63/72 | 1536 |
| QMD BM25 | 5/36 | 0/36 | 5/72 | 98 |
| ripgrep literal, separate run | 0/36 | 0/36 | 0/72 | 9 |

The separate [literal baseline](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46310161405) used full natural-language queries, not extracted identifiers. It is not evidence against identifier-based search.

The [index lifecycle fixture](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46310427678) passed QMD and MCP Local RAG without a watcher. grepai returned stale indexed text after an immediate edit: its next index command reported zero reindexed files. Retain that failed receipt; do not recommend grepai as a default freshness-safe engine. This fixture does not qualify concurrent index writers, production-scale CPU/RAM, or other languages. A slower edit/refresh or forced reindex is a separate diagnostic, not a replacement for the immediate-edit failure.

Decision: prefer QMD hybrid as the candidate for multilingual search; grepai is an English-first research candidate only until freshness is resolved; MCP Local RAG is an alternative. No automatic provider installation, watcher, or default activation is authorized by these results. Repeat qualification and independent review remain required.
