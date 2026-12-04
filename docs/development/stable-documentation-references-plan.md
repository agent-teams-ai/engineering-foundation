# Stable documentation references delivery plan

Status: source implementation complete; the 2026-12-04 integration with current
main requires fresh final-head/base qualification in [delivery PR #513](https://github.com/agent-teams-ai/engineering-foundation/pull/513).
The earlier successful run `46750719574`, attempt 2, remains evidence for
`64b9712107ffb5d8745a189193ca04379fcd772b` on its original base only.
Original baseline: `964366fcf10fafc8e3c15d24b1d24bf6693b8b1f`.
Integration base: `36679c681f4864e3e75e5502a45acacc26ccd52e`; preserve its
released package versions and pnpm 11.28.10 while retaining the six source
commits. Historical observations below retain their original scope.
Owner: Engineering Foundation / Document Authoring observation.

## Goal and authority

Keep ordinary GitHub Markdown useful when headings, line numbers and repository
revisions change. Reuse maintained parsers and Lychee. Deliver one bounded EF PR
with executable negative controls, independent review, complete final-head/base
CI and ordinary protected merge. The owner authorized implementation and merge;
publication and organization-wide consumer adoption remain separate operations.

The [ownership boundary](../architecture/ownership.md) and
[executable capability model](../architecture/executable-capabilities.md) apply.
Existing catalog IDs, consumer metadata, adoption profiles and historical
artifacts remain authoritative for their existing claims. A link resolving does
not prove that its prose agrees with implementation or is the adopted contract.

| Reference purpose | Target and update rule |
| --- | --- |
| Current navigation | Relative path within a checkout; named branch between repositories, resolved once to a recorded SHA for a check |
| Adopted rule | The consumer's explicitly adopted immutable version/revision; upgrade in a reviewed adoption change |
| Historical evidence | Immutable commit and original location, including line evidence; never silently retarget to current text |
| Proposed work | An explicitly proposed document; discovery does not turn it into an accepted rule |

## Decision and ready-made alternatives

Estimates concern this bounded change, not an organization documentation platform.
Fitness/reliability/complexity are review judgments from 1 to 10, not measured
guarantees. LOC excludes lockfiles and documentation.

| Option | Production / test LOC estimate | Fitness / reliability / complexity | Decision |
| --- | --- | --- | --- |
| GitHub anchors + existing observation + Lychee exact snapshots | 150–450 / 200–500 | 9 / 8 / 3 | Selected, subject to actual spikes and negative controls |
| remark-validate-links alongside existing validator | 100–300 / 200–400 | 5 / 6 / 5 | Duplicates local resolution; same-repository URLs need extra revision safeguards |
| Sphinx/MyST inventories or Antora | Migration-dependent | 5 / 8 / 7 | Useful for a separately requested documentation build; unnecessary migration here |
| Custom global ID graph/resolver | 800+ / 800+ | 4 / 5 / 9 | No demonstrated need; introduces another registry and lifecycle |

Use the existing stable Lychee **0.24.2**, verified through the release API.
Keep its archive SHA-256:
`1f4e0ef7f6554a6ed33dd7ac144fb2e1bbed98598e7af973042fc5cd43951c9a`.
Compare current `parse5@8.1.1` with `hast-util-from-html@2.1.0` in an actual
typed spike, then install only the smaller suitable adapter. Live registry
metadata, not search snippets, determines the version. Both admit the existing
Node 24/26 engines; actual build/runtime qualification remains required.
Do not override incompatible transitive majors or upgrade unrelated dependencies.

Primary sources: [Lychee release](https://github.com/lycheeverse/lychee/releases/tag/lychee-v0.24.2),
[HAST registry manifest](https://registry.npmjs.org/hast-util-from-html/2.1.0),
[parse5 registry manifest](https://registry.npmjs.org/parse5/8.1.1), and
[GitHub anchors](https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/using-markdown-and-html-formatting).

## Implementation boundaries

1. Extend Document Authoring's existing GitHub anchor observation with supported
   explicit `<a name="stable-id"></a>` and a qualified `id` equivalent. Use a
   maintained HTML parser inside the filesystem adapter. Preserve generated
   heading slugs and duplicate-heading numbering. Do not export the HTML AST,
   claim complete GitHub sanitizer parity, treat fenced/commented text as
   anchors, or introduce a new duplicate-ID policy.
2. Keep `documentation.local-references` local, read-only and offline. Preserve
   its v1/v2 schemas and immutable historical semantics. Add no process/network
   execution to portable core or consumer data profiles.
3. Add an explicitly invoked EF-owned repository operator integration over Lychee's
   remap/offline/fragment support. Its closed scope is declared canonical GitHub
   blob Markdown section links and exact local Git snapshots. Record repository,
   requested ref, actual full SHA and coverage. No crawler, automatic fetch during
   ordinary checks, arbitrary host resolver or credential discovery. Snapshot
   acquisition is an explicit operator responsibility; reject dirty, missing,
   mismatched or ambiguous supplied snapshots.
   Lychee is the shared external engine; this integration is not a new portable
   package or a universal resolver to copy into consumers.
4. Match declared repository/ref prefixes exactly, never arbitrary refs to main.
   Reject unsupported/ambiguous encoding or path forms and fence snapshot reads.
   An omitted/excluded required link, missing snapshot, scanner error, lost output
   or zero covered required links cannot yield PASS. Distinguish checked,
   violation, unverified and incomplete outcomes. Determine required membership
   from declared source/ref scope before scanning, never from successful output.
   Reuse the existing public Markdown observation/resolution boundary to admit
   contained paths and real anchors before Lychee; no second local resolver.
5. Treat `#Lx`/`#Lx-Ly` evidence separately from Markdown sections. Preserve the
   original URL and explicitly report it outside section qualification. Do not
   pretend offline Markdown fragment lookup checks GitHub line ranges.
6. Write a concise author/agent guide: stable anchor naming, rename/move aliases,
   current navigation versus adoption/evidence, read the actual target revision,
   explicit supersession, and review dependents when meaning changes. Existing
   catalogs remain the document identity authority; hashes indicate changed
   bytes, not semantic staleness. Dogfood a real EF reference and one explicit
   existing external source snapshot without enrolling other repositories. The
   retained `standards/engineering-quality-standard.provenance.json` provides an
   exact real source without upgrading its bytes or calling it today's main.

New executable source, tooling and tests are ordinary `.ts`, strictly checked
with exact TypeScript >=7.0.2. Keep the parser in the existing Markdown
distribution and upstream attribution pipeline. Use a patch changeset; do not
hand-edit versions or frozen baselines. Operator integration is optional;
required deterministic tests cover its contract and bounded native qualification
proves actual Lychee in the existing required `linux-static` lane after build.
The weekly advisory workflow does not supply required E2E qualification.

## Execution and review sequence

1. Read live rules, current source and open PRs. Review this plan independently,
   apply critique, then commit/push the plan checkpoint before production edits.
   Do not assign human reviewers automatically.
2. Run actual parser and pinned Lychee spikes. Retain commands, versions,
   observed failures and limits here; source inspection alone is not E2E.
   Re-review after spike results and cut unnecessary machinery.
3. Implement the adapter, bounded operator route, guide and fixtures. Push each
   coherent commit promptly. Use distinct ownership for parallel tasks; no force
   pushes or unrelated cleanup.
4. Run strict build, focused behavior, owned-file cleanup, changed/fast/workflow
   security gates and relevant packed qualification. Add new tests to complete
   canonical/platform inventories and strict projects.
5. Independently review the actual final head, fix every valid finding and rerun
   affected evidence. Record reviewer role, exact SHA and verdict in the PR.
   Request complete native full CI bound to the final head/base. Pending work is
   not a reason to weaken gates or run duplicate full suites.
6. Recheck head/base, review and complete checks; use the canonical owner merge
   path with expected-head guard. Verify merged main and report the PR, tests,
   versions and remaining publication/adoption boundaries.

## Behavioral acceptance matrix

Use two disposable Git repositories with real commits and actual pinned Lychee,
plus the existing public Markdown observation/validation boundary.

| Scenario | Required observation |
| --- | --- |
| Stable anchor, then heading rename and inserted lines | Original section link still resolves |
| Remove anchor or target | Failure with original target identifiable |
| Two revisions with different section content | Pinned old link checks old snapshot; current ref checks its recorded new snapshot |
| Wrong/dirty/missing snapshot or overlapping mapping | Incomplete/refusal, never successful empty scan |
| Required unmapped internal URL | Visible unverified coverage; no complete PASS |
| External URL and pinned line evidence | Explicitly outside section scope, never counted checked |
| Fence, inline code, comment, escaped text, raw-text HTML | No false anchor in shared observation; record actual Lychee limits |
| Ordinary/duplicate headings and HTML aliases | Existing heading behavior unchanged |
| Traversal, symlink escape, ambiguous encoding | No read outside admitted snapshot roots |
| Scanner failure, missing/malformed report or zero input | Incomplete/nonzero result |
| Real EF guide and source snapshot | Bounded adoption evidence, no organization-wide claim |

Prefer independent observable behavior over tests mirroring implementation. Do
not add Doc Detective when the exact guide commands are already covered by the
same document-origin executable qualification.

## Review and evidence log

- Round 1, independent architecture/contract reviewer, baseline above: direction
  accepted with corrections. Incorporated narrow HTML support, unchanged heading
  numbering, exact-ref mapping, separate line evidence, incomplete coverage and
  the external operator boundary. Implementation evidence is pending.
- Round 2, independent architecture/contract reviewer: approved for the plan
  checkpoint after clarifying EF-only host ownership, declared required scope,
  required native lane and retained real-consumer provenance; incorporated above.
- Actual Lychee 0.24.2 spike: 23 cases with the archive checksum verified. Stable
  name/id anchors survive heading changes; missing anchors fail; exact revisions
  resolve separately. Unmapped HTTP links and an empty scan exit zero, so coverage
  must be checked independently. Markdown line evidence fails as a section while
  arbitrary code line ranges can pass: neither is line-range qualification.
  Fences, inline code and comments are handled, but an anchor-looking script
  string is falsely accepted. `--root-dir` does not fence traversal or symlinks.
  These observed limits require the existing contained Markdown observation
  boundary before invoking Lychee and explicit separate evidence scope.
- Typed parser comparison: 20 cases per parser passed under strict TypeScript
  7.0.2 and Node 24.22.3. Selected direct parse5 8.1.1 because only attributes,
  not HAST conversion, are needed. On a synthetic 19,600-byte corpus repeated
  200 times, parse5 took 284.6 ms and HAST 666.5 ms; isolated minified bundles
  were 173,130 bytes/20 inputs and 212,719 bytes/65 inputs respectively. These
  are bounded spike measurements, not package-size or general timing promises.
- Current-head independent review, complete hosted qualification and merge
  evidence: [delivery PR #513](https://github.com/agent-teams-ai/engineering-foundation/pull/513).
- Round 3, independent post-spike design review: retain public resolver plus
  explicit anchor membership, scan admitted whole URLs only, copy observed
  target bytes into private temporary files, and distinguish unique scanner URLs
  from occurrences. Incorporated in the host design.
- Anchor-slice review accepted the supported behavior. Corrected the guide's
  quality-standard example to retained offline fallback, not independently
  adopted policy; live organization authority remains canonical under AGENTS.
- Operator review corrected diagnostic binding: every requested observed target
  is compared to its Git blob even when its anchor is absent. A committed file
  omitted from a checkout remains unverified. Added controls for hidden index
  drift, omitted files, noncanonical required URLs and malformed scanner output.
  Private target copies are deduplicated and have a 64 MiB aggregate byte bound.
- The host implementation exceeded the initial LOC estimate (about 690 formatted
  lines before the input-adapter split; about 650 test/E2E lines). Exact snapshot
  checks and explicit per-link report qualification account for the increase.
  Independent review accepted the ownership/scope; split the private input
  adapter to satisfy the existing 500-line lint budget. No new package, public
  schema, resolver or registry was added. Revised complexity judgment: 4/10.
- A runtime reset discarded the transient checkout after initial focused passes.
  Restored source from retained patches into the persistent checkout; subsequent
  qualification must run against the restored committed head. Earlier passing
  observations are historical evidence, not a substitute for that rerun.
- Restored-source checks passed: complete source build, 19 anchor tests on each
  of Node 24.22.3 and 26.12.1, strict tooling typecheck, owned-file cleanup and
  lint, and 12 deterministic operator tests without skips. Actual Lychee 0.24.2
  passed all 30 native scenarios, including the documented CLI and a target
  changed after a successful scan: required links were demoted to unverified.
- Final scope review found that applying local unsafe-path findings inside this
  cross-repository operator could contradict admitted historical local evidence.
  Removed that duplicate policy: all non-required references are out of scope.
  Mixed local/required and local-only controls pass; existing local-reference
  governance and required cross-repository containment remain authoritative.
- Full typed lint exposed parse5's namespace enum/string comparison. Normalize
  that enum to a primitive string before the same exact URI comparison; no
  suppression or broader anchor acceptance. The owning build, strict tooling,
  scoped typed lint and 19 public tests on each Node version passed afterward.
  The independent architecture and documentation-contract reviewer approved
  implementation head `9d2887dc210641724bfedc509bd4213038808235` without remaining
  findings. The final evidence-only documentation delta is reviewed in the PR.
- At that head, all 30 real Lychee scenarios and the bounded actual EF-guide
  reference to central source `1a692c151d11fb9b917513a3a6875fdec6fc9ed3`
  passed: one required section checked, zero violations and zero unverified.
  Fast and workflow-security gates passed. The full local changed-check run
  passed typed lint and typechecking but lost its execution session at the
  Foundation gate; it is not counted as successful complete qualification.
  The PR owns the required final-head/base hosted native, coverage and packed
  consumer evidence; no incomplete local run substitutes for those gates.
