# Documentation search benchmark — frozen pilot queries

**Research fixture, not an asserted engine result.** Contains 72 bilingual, analyst-authored realistic questions (36 source-backed paths × English/Russian) and four *unadjudicated* no-answer probes. The labels name source documents that were directly inspected in the pinned public repositories; they are not independent human relevance judgments. Positive cases count only when their exact original Markdown path is returned. Negative cases cannot count in accuracy until independently audited.

The frozen corpus consists of Markdown in `docs/` at:
- `agent-teams-ai/engineering-foundation` @ `a1d5f943514bcf1c01fa5190c334bb1224c6b8f3`
- `777genius/universal-agent-plugins` @ `8a4e4b1dda7ece261765d8c4bdd90de466c94765`
- `777genius/review-router-ai` @ `ef1d8be52b7a52ba9aef342e390a55620b8ab7df`

The manual CI experiment samples all 36 source-backed gold Markdown files plus up to 40 deterministic SHA-256-selected additional Markdown files per repository. This bounds CPU/model cost and prevents indexers from ingesting large non-Markdown evidence files. The exact selection and its SHA-256 are retained as `scope.txt` and `scope.sha256`; the same sampled corpus must be used for all engines. A separate original 918-document MCP Local RAG stress observation is not directly comparable with this bounded selection.

All paths in `questions.jsonl` use `<repository-name>/docs/<source-path>` as their unique authority identity. Place cloned docs under `corpus/<repository-name>/docs/`. Do not index working trees, branches other than the pinned refs, node_modules, secrets, or the benchmark prompts themselves. Query text deliberately differs from document titles where practical.

**Fairness:** same Markdown files and version snapshots per engine; no watcher; one writer/index; fixed model + runtime versions; separate cold download/indexing and warm query; record failed/missing/expired queries as INCOMPLETE, never as zero accuracy or a pass. Lexical and semantic algorithms cannot be considered ranked against each other if one cannot load or if it uses a smaller file set. The evaluator may report path-level MRR@10 and Recall@5 but cannot assert answer correctness from these labels. Measure resource costs on an explicitly invoked CI runner, not a user laptop.

**Do not enable any search provider by default.** This is a research-only fixture governed by [the plan](../../docs/development/docs-optional-capabilities-pilot-2026-11-29.md).
