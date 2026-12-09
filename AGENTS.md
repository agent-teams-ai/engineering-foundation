# Agent Instructions

**Live-update-first:** before applicable module design, implementation or review, read the [organization rule and maintained executable examples](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md#live-update-first-start-here). Check the current example sources and qualification status before copying them; use LMU only for qualified target profiles and keep any temporary fallback explicit in the owning plan/ADR.

For new or materially changed launch paths for finite external commands in maintained JS/TS code, follow the [shared node-or-bun rule](https://github.com/agent-teams-ai/.github/blob/main/docs/development-tools.md#node-or-bun-process-execution): use node-or-bun directly or an existing qualified runner that delegates the actual launch to it. A runner is qualified only if it preserves bounded stdout/stderr, timeout/cancellation and direct-child cleanup semantics, has real-process consumer tests on the target runtime, and does not reimplement those mechanisms. Select the Node/Bun adapter explicitly at the existing entrypoint; never autodetect. Exceptions are limited to capabilities outside the current contract (PTY, interactive stdin, live streaming, supervision, detached descendants/process-tree control, OS-specific or Electron/Host lifecycle); record the exact gap and existing owner. Develop reusable gaps upstream. Preserve existing Foundation Windows/Host containment and its actual owner. Do not migrate unrelated code.

This repository owns reusable engineering tooling. It does not own any consuming
repository's business architecture.

For cross-product planning, read the [Foundation-first ecosystem vision](https://github.com/agent-teams-ai/.github/blob/main/docs/architecture/ecosystem-vision.md) as owner direction and navigation. It does not change this repository's exact adopted standards or make Foundation a product runtime dependency.

Hard rules:

- never import this package from production runtime code;
- keep consumer-specific catalogs, bounded contexts, classifications, and ADRs in
  the consumer repository;
- keep core capabilities architecture-neutral; checks
  for a standard that defines one architecture's layout or vocabulary ship only
  as an opt-in package named after it (see
  [Architecture neutrality](docs/architecture/executable-capabilities.md#architecture-neutrality));
- follow the [extraction admission invariant](docs/architecture/executable-capabilities.md#extraction-admission-invariant)
  before moving consumer implementations into Foundation;
- keep registry mode reproducible and local mode explicit;
- never commit local-link state or floating dependency ranges;
- do not select or introduce a user-facing documentation site generator,
  documentation portal, or visual documentation search UI without explicit
  product-owner approval; VitePress is only a possible future candidate, not an
  accepted decision;
- machine-readable documentation indexes used only by developer tooling or AI
  agents may be evaluated independently, but they remain rebuildable caches and
  never become documentation sources of truth;
- use ordinary `.ts` for new or substantially rewritten JavaScript-runtime source,
  tests, scripts, and spikes; use the package's ESM declaration instead of adding
  `.mts` or `.mjs`. Retained historical fixtures and narrow maintenance of existing
  files do not require an unrelated repository-wide rename;
- every executed TypeScript compiler or parser, including embedded tooling and
  comparison oracles, must be version 7.0.2 or newer. Keep native SDK pins exact;
  an unsupported tool is a reported gate blocker, never a reason to run an older
  compiler or silently remove a gate;
- put new `.ts` tooling and tests in a strict project on the required `typecheck`
  route and preserve the complete test inventories; Node type stripping is not
  type checking;
- use conventional commits and short feature branches;
- after a source build, use `node packages/stack-toolchain/dist/cli.js fix -- <file...>`
  for mechanical cleanup of explicitly selected JS/TS files owned by the current
  task; follow [cleanup scope and failure handling](packages/stack-toolchain/CLEANUP.md).
  Never select another agent's files or protected/generated artifacts merely
  because they appear in `git diff`. Cleanup does not replace the checks below;
- run `bun tools/dev.mts check:changed` while editing and `bun tools/dev.mts check:fast` before handoff;
- before opening a pull request, run `bun tools/dev.mts check:changed`, `bun tools/dev.mts check:fast`,
  `bun tools/dev.mts security:workflows`, and focused checks for the changed behavior;
- before merging, require independent technical review and the complete
  successful explicitly requested `full-ci` matrix on the final PR head/base
  (`bun run ci:full -- --pr N --wait`), including native qualification,
  complete inventories, and the adopted coverage authority. Reuse that evidence
  instead of also requiring a sequential local `node tools/dev.mts --profile node verify`;
- treat `ci:full` and `ci:full:`-prefixed labels only as requests, never as
  qualification or trusted workflow-source authority. Feedback and full CI have
  separate concurrency groups; old snapshots may finish but cannot qualify a
  new head/base. Preserve the complete native matrix and strict aggregate union;
- reconcile uncertain label reservation/attachment effects through reads; never
  blindly retry writes. Use the user's authorized credential for a labeled
  request; `GITHUB_TOKEN` labeling suppresses that workflow event. Follow the
  [request and recovery contract](docs/development/quality-gates.md);
- `ci:merge` is an optional, stricter operator path for a change whose review
  ran as a hosted job; when used, run the reviewed pinned tool outside the
  candidate checkout, binding the actual protected hosted receipt and complete
  source tree to the final head/base/ref; do not substitute a caller-supplied
  review JSON;
- the merging agent records the independent review in the pull request
  (description or comment) with the reviewer role (not a model or tool name),
  the reviewed head SHA and the verdict. It chooses the review form (for example
  a separate local reviewer agent or a hosted review job); a completed
  independent review of the current head is sufficient, so no additional hosted
  review is required. `ReviewGate` is
  retired and review must not become a self-attested Actions status. Before an
  owner squash, revalidate the current PR head/base, merge intent, complete native
  evidence and independent review, then use the canonical organization
  [`scripts/merge-owner-pr.mjs`](https://github.com/agent-teams-ai/.github/blob/main/scripts/merge-owner-pr.mjs)
  with `--expected-head`. Required-workflow authority is currently unavailable
  on GitHub Free; Actions integration `15368` alone does not authenticate
  workflow source. Keep this trust limitation explicit;
- prepare the isolated Node profile with `node tools/dev.mts --profile node install`;
  keep `node tools/dev.mts --profile node verify` as the full local diagnostic path when full CI cannot run
  or does not cover the changed risk; retain any uncovered check. Pending CI
  alone does not require a duplicate local full run. Never relabel evidence
  from an older SHA as current-head CI;
- a JSON Schema family support claim requires `contract.json-schema-releases`
  plus corpus and consumer evidence; exported schema bytes without that claim
  stay artifact-protected;
- schema mutation of a claimed family needs a new public contract version and a
  release-owned baseline, not edited old bytes;
- greening CI by shrinking governed scope, pending a root, or adding an
  unbounded suppression is forbidden.

Optional documentation tooling (not a default product capability):

- For a changed **user-executable documentation procedure** not already checked by document-origin E2E, read [optional procedure verification](docs/reference/optional-documentation-verification.md) and use its explicitly approved Doc Detective input on an isolated runner. Its AGPL CLI is external; do not install it in the portable package, execute untrusted Markdown, or turn on automatic discovery.
- For conceptual docs/ADRs, links or the already tested portable CLI quickstart, reuse existing Docs Protocol checks and E2E. A passing CLI test is not proof a separate tutorial was executed; a Doc Detective test is not proof of all product behavior.
- Semantic index providers remain research-only until the [approved comparison plan](docs/development/docs-optional-capabilities-pilot-2026-11-29.md) and measured resource gates permit explicit adoption. Never start a permanent watcher or download local models automatically.

Start with:

- [README.md](README.md)
- [Documentation index](docs/README.md)
- [Ownership](docs/architecture/ownership.md)
- [Executable capabilities](docs/architecture/executable-capabilities.md)
- [Quality gates](docs/development/quality-gates.md)
- [Local mode](docs/development/local-mode.md)
- [Release](docs/release.md)
- For SDK work, follow the [Universal SDK authoring guide](docs/reference/universal-sdk.md)
  and its organization standard. Choose Library, Service or Native explicitly;
  reuse the existing native checks and qualify actual installed consumers.

<!-- agent-teams:quality-standard:start -->

Before planning, implementing, or reviewing changes, read and follow the
[organization Engineering Quality Standard](https://github.com/agent-teams-ai/.github/blob/main/docs/engineering-quality-standard.md).
Apply it with this repository's instructions, accepted decisions and local
adoption profiles. This reference does not change pinned architecture contracts
or certify existing code as conformant.
If live retrieval is unavailable, read the byte-exact [retained snapshot](standards/engineering-quality-standard.md)
and its [provenance](standards/engineering-quality-standard.provenance.json).
The organization URL remains canonical authority; the snapshot is retained input,
not a separately maintained policy. Resolve its relative links at the exact
canonical repository revision recorded in provenance. Report offline use; before
updating this pin, review upstream delta instead of silently following main.
`bun run standards:check` enforces this pin in repository checks; missing or drifted retained input rejects.
<!-- agent-teams:quality-standard:end -->

- If a portable consumer has explicitly installed the [optional hybrid search companion](docs/reference/optional-hybrid-docs-search.md), use its default hybrid `find` for natural-language discovery and `find --fast` for constrained sessions. Do not automatically install models or refresh on every edit; honor fallback reasons and verify current source and status. Existing Docs Protocol commands remain authoritative.
