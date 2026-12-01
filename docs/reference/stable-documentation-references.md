# Stable documentation references

Status: source implementation in [delivery PR #513](https://github.com/agent-teams-ai/engineering-foundation/pull/513).
This guide owns the authoring convention and explicitly invoked EF operator
procedure. The PR records exact-head qualification and merge evidence.
Publication and adoption by other repositories remain separate. See the
[delivery plan](../development/stable-documentation-references-plan.md).

<a name="reference-contract"></a>

## Choose the meaning of the reference

Use the existing document catalog ID for document identity and ordinary Markdown
links for navigation. Neither a line number nor an automatically generated
heading slug is a durable section identity.

| Purpose | Link target | How to keep it useful |
| --- | --- | --- |
| Current guidance in the same repository | Relative file and stable anchor | Read it from the same checkout as the work |
| Current guidance in another repository | Explicit branch and stable anchor | Resolve that branch once per check; record the actual full commit |
| Rule adopted by a consumer | Adopted version or immutable revision | Change adoption explicitly with dependent code and docs |
| Evidence for a past claim | Original full commit and location | Preserve it; add separate current guidance if useful |
| Proposed design | Its document, with proposed status visible | Recency and search relevance do not establish acceptance |

This repository retains an
[exact quality-standard source snapshot](https://github.com/agent-teams-ai/.github/blob/1a692c151d11fb9b917513a3a6875fdec6fc9ed3/docs/engineering-quality-standard.md#library-first-design-and-deliberate-evolution)
with [provenance](../../standards/engineering-quality-standard.provenance.json).
This is an offline fallback under [repository instructions](../../AGENTS.md),
not an independently adopted policy version. The live organization standard
remains canonical. This exact source supports snapshot qualification, but does
not claim to be today's main or override current guidance. Explicit version
adoption applies only where the governing contract actually requires it.

<a name="stable-section-anchors"></a>

## Give cited sections a stable anchor

Place a short, unique, lowercase ASCII anchor before a section others cite:

```md
<a name="retry-policy"></a>

## When a failed operation may be retried
```

Then link to `[Retry policy](operations.md#retry-policy)`. The supported
Document Authoring GitHub profile also recognizes `id` on an `a` element.
Prefer the `name` form above for the shared authoring convention. Ordinary
heading links keep their generated slugs; explicit aliases do not change
duplicate-heading numbering. Arbitrary HTML element IDs, executable HTML content
and renderer extensions such as `{#id}` are outside this convention.

When renaming a heading, preserve its explicit anchor. When replacing an anchor,
retain the old anchor beside the new one while callers migrate. Do not reuse an
old anchor for a different concept. Keep IDs unique: the checker does not add a
new duplicate-ID policy or prove that identically named sections mean the same.

When moving a file, update callers and the existing catalog's ID-to-path mapping
in the same change. If external callers cannot all migrate at once, leave a
small old-path document with the old anchor and a clear link to the new section.
That is a visible forwarding page, not an automatic GitHub redirect. Preserve
immutable historical documents; explain successors in current navigation.

<a name="snapshot-section-check"></a>

## Check explicitly selected repository snapshots

The existing local-reference capability still checks local documents. The EF
operator `scripts/docs-reference-snapshots.ts` adds a bounded cross-repository
check using the existing public Markdown observation/resolution API and
**Lychee 0.24.2**. The JSON manifest is inert data; it cannot supply callbacks or
Markdown commands. The operator does not clone repositories or update refs.
Supplied snapshots are operator-trusted inputs, and ordinary Git inspection
retains host Git configuration rather than claiming to sandbox Git.

Prepare clean local Git checkouts for source and target revisions. Bind each
root to its full commit and declare Markdown input files/directories in an
operator-owned JSON manifest. A named branch is a navigation label; its commit
records the local snapshot inspected. Keep different revisions in different
clean checkouts. Refresh current-navigation observations deliberately; retain
adopted/evidence snapshots until their own change is approved.

Run from a built EF checkout with the pinned scanner supplied explicitly:

```sh
node scripts/docs-reference-snapshots.ts --manifest /absolute/reference-check.json --lychee /absolute/lychee
```

The manifest has `source` (`repository`, `ref`, full `commit`, `root`, `files`),
`requiredRepositories`, and `targets` (`repository`, exact URL `ref`, full
`commit`, `root`, `roots`). Roots are absolute paths; file/directory scopes are
repository-relative. The target root `.` admits repository-root documents such
as `README.md`. Required repository membership is declared before scanning: a
missing mapping cannot disappear from coverage. Use admitted canonical GitHub
blob Markdown URLs. Target roots must include the linked file. Do not map every
branch/tag to one checkout. The E2E exercises this CLI with real disposable Git
repositories. Local origin/ref consistency is not a check of remote availability
or proof that a supplied checkout is the newest upstream revision.

The report separates required sections from other references:

- **Checked:** the URL resolves to its exact snapshot, passes existing
  contained-path and anchor checks, and appears in Lychee coverage.
- **Violation:** a selected target or supported section is missing.
- **Unverified:** a required repository/ref is unmapped or outside its declared
  target scope. This prevents a complete successful result.
- **Outside section scope:** local references, unrelated external URLs,
  whole-document citations without fragments and GitHub `#L...` evidence are
  listed separately and never counted as checked sections. The existing
  local-reference capability owns local containment and historical exceptions.
- **Incomplete:** missing/dirty/mismatched snapshots, empty required scope,
  scanner failure or incomplete output prevents successful qualification.

Lychee's offline exit code alone is insufficient: unmapped HTTP URLs and empty
input can exit zero. Its `--root-dir` is not a filesystem boundary, and its HTML
fragment extractor accepts some anchor-looking script text. The integration
first uses the existing Markdown observer/resolver and copies admitted target
bytes into private temporary files. Lychee receives admitted whole URLs with
exact remaps; it does not scan arbitrary source Markdown or unrelated links.

Required Linux fixture qualification provisions the checksum-pinned binary and
runs offline. Package tests and the complete native matrix remain required for
the shared parser. Weekly external-URL checks remain advisory and do not
establish section coverage.

<a name="meaning-change-review"></a>

## Keep the meaning current

When changing a contract's meaning, inspect dependent documents and code. Update
their wording, tests and adoption together where applicable; retain supersession
links. An unchanged URL proves only addressability. A changed content hash is a
review signal, not proof that every dependent document is stale. No link checker
proves prose-to-code agreement.

An agent should open the actual target from the selected revision and read its
status and adoption context before applying it. Search snippets and caches are
discovery aids. A missing target, conflicting rule or unverified revision is an
explicit gap to resolve, not permission to substitute the most recently indexed
document.
