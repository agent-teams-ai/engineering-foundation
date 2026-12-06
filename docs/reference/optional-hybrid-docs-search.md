# Optional hybrid documentation search

Status: consumer-owned companion implementation; qualification and merge are separate.
This is not a new Docs Protocol package API or MCP method.

## Choose the mode

| Command | Behavior |
| --- | --- |
| `find "question"` | Default: QMD lexical + semantic retrieval; exact IDs take priority |
| `find --fast "question"` | Existing Docs Protocol literal or fuzzy metadata search; no model, cache, or QMD process |
| `refresh --model PATH` | Explicitly reconcile current source, then incrementally update/embedding-index it |
| `refresh` | Reuse the previous completed local model receipt |

No watcher, daemon, or automatic download runs when an agent starts. Indexes
are disposable and worktree-scoped. Hybrid queries use only the local
EmbeddingGemma model; they do not use an expansion LLM or reranker. A query
can return `mode: "fast"` and a `fallback` reason if the index is
not ready, stale, busy, invalid, or unavailable. Do not interpret that as
hybrid having succeeded.

## Explicit consumer activation

Use an existing, valid portable Docs Protocol consumer (see the
[installation guide](open-source-docs-protocol.md)). Copy the two reviewed
companion files, `scripts/docs-hybrid-search.ts` and
`scripts/docs-hybrid-policy.ts`, together into that repository at the
same relative paths. Use a reviewed exact revision, not a floating download.
They are separate from the published core; no profile hooks are introduced.

For hybrid mode on Linux or macOS, install the exact optional QMD version
using the project's package manager. Windows and fast-only sessions need
neither QMD nor the local embedding model:

```bash
npm install --save-dev --save-exact @tobilu/qmd@2.9.0
# Or: pnpm add --save-dev --save-exact @tobilu/qmd@2.9.0
```

The companion expects the already installed Docs Protocol under the
consumer's node_modules, and QMD there only for hybrid mode. It invokes the pinned QMD package directly, never
a floating npx or a binary from an arbitrary checkout.

On macOS, install the SQLite extension dependency once and export its
library path in the shell or agent launcher before invoking the companion:

```bash
brew install sqlite
sqlite_lib="$(brew --prefix sqlite)/lib"
export DYLD_LIBRARY_PATH="$sqlite_lib${DYLD_LIBRARY_PATH:+:$DYLD_LIBRARY_PATH}"
export DYLD_FALLBACK_LIBRARY_PATH="$sqlite_lib${DYLD_FALLBACK_LIBRARY_PATH:+:$DYLD_FALLBACK_LIBRARY_PATH}"
```

The companion forwards these environment variables to QMD; it does not
discover Homebrew's installation automatically. On Linux no additional system
package is required.

Download the local embedding model separately, after accepting its model
terms, from the [official GGUF repository](https://huggingface.co/ggml-org/embeddinggemma-300M-GGUF).
Use revision `0f741b5a6585bd53aeb15cd1372c56f2a0f65e12` and verify its
SHA-256 `b5ce9d77a3fc4b3b39ccb5643c36777911cc4eb46a66962eadfa3f5f60490d63`.
The approximately 334 MB file can be reused by different worktrees. QMD
selects local hardware acceleration automatically (Metal on supported Macs,
otherwise CPU); this companion still disables query expansion and reranking.

Run from the consumer root:

```bash
node scripts/docs-hybrid-search.ts refresh --model /absolute/path/embeddinggemma-300M-Q8_0.gguf
node scripts/docs-hybrid-search.ts find "How can an interrupted change be recovered?"
node scripts/docs-hybrid-search.ts find --fast "ADR-0042"
```

For an entire lightweight agent session, set the environment variable
`DOCS_SEARCH_MODE=fast` in its launcher or shell. The default is
`hybrid`; set it back to `hybrid` (or unset the variable) to restore
hybrid lookup. Invalid values fail explicitly. The per-command
`--fast` switch also works in a hybrid session.

Later, run `node scripts/docs-hybrid-search.ts refresh` after a batch
of documentation edits when needed. Do not run it on every save or every
agent launch. When an index is stale, the default search still works in
fast mode and reports the reason. An unchanged refresh reuses QMD's native
vectors. Use the fast mode for constrained machines or exact lookups.

The installed E2E workflow covers Linux x64 and macOS 15 arm64/x64
with Node 26, including add/edit/rename/delete and explicit stale-index
recovery. The Windows x64 job checks the installed fast-only consumer,
including refusal to refresh without hybrid platform support. Windows does
not install QMD or download a model. Native hybrid support remains subject to
successful platform qualification; Windows uses fast fallback until its QMD
and filesystem lifecycle are separately qualified. The fast path uses the
existing installed portable CLI. The companion is not a new MCP server and cannot execute any
retrieved Markdown.

## Source authority and resources

Canonical-path limitation: the current portable Docs Protocol v1 repository-path contract permits only ASCII filename segments and rejects spaces and non-ASCII path segments. The companion's decoder and hash-only projection unit tests accept Unicode/spaced path values when supplied, but cannot make files rejected by the canonical catalog discoverable. The real installed-consumer E2E therefore uses a portable ASCII source path. Expanding canonical path support requires a separately versioned shared path-contract change and is outside this companion-only scope.

The index is a disposable copy of **only** the current successful Docs
Protocol catalog's Markdown, in a cache under the user's home directory,
separated by the canonical worktree path. Source bytes are fingerprinted
before and after hybrid lookup; a stale or missing receipt fails back to
fast search. This bounded read/hash scan costs filesystem I/O and CPU,
but is not an embedding computation. It is limited to 2,000 documents,
4 MiB per document and 64 MiB total. The optional provider has one
cooperative operation lock; a busy cache falls back rather than launching
another model. Reads of source and cache files use bounded regular-file descriptors; projection, configuration and receipt updates are published atomically. A corrupted projection produces fast fallback until an explicit refresh repairs it. It is not a hostile-local-filesystem sandbox.

Results contain canonical IDs, repository paths, status, title and summary
only. They never return cached snippets as authority. The companion excludes
explicit superseded/retired/rejected/historical status names and nonempty
`superseded_by` metadata; other lifecycle semantics remain consumer-owned.
For historical research use the existing core find with an explicit status.
Read the original Markdown and check its status before applying a decision.
An empty result or a semantically similar candidate does not prove absence
or answer correctness.

An interrupted refresh leaves no valid new receipt. A leftover operation
lock must not be removed while its process is alive; after verifying no
operation is running, the operator may remove the disposable cache and
explicitly rebuild it. Do not remove or edit canonical source files.

## Agent routing

If a consumer explicitly installs this companion, use its default hybrid
command for ordinary natural-language discovery. Use `--fast` for
identifier lookups, constrained machines, or when models are unavailable.
Never trigger refresh automatically just because a document changed;
report fallback and ask for or schedule a separately authorized refresh.
Continue to use the existing Docs Protocol authoring, checks, and MCP
authority contracts. Use [Doc Detective](optional-documentation-verification.md)
only for uncovered executable documentation procedures.

## Qualification evidence

The installed Linux / Node 26 lifecycle run on `cd706d43058951034435de692b8ba8c3263bbfb0`
[passed](https://github.com/agent-teams-ai/engineering-foundation/actions/runs/46313541548)
with Docs Protocol 0.6.2 and QMD 2.9.0. The tiny fixture recorded about
0.45 s for fast discovery, 2.53 s for hybrid discovery, 3.14 s for initial
refresh and 1.16 s for unchanged refresh. These are hosted-runner timings,
not latency or memory guarantees for a developer machine. The separate
76-question engine benchmark is not a companion benchmark. The protected
merge gate remains independent of this evidence.
