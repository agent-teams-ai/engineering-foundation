# `@agent-teams/docs-protocol`

A deterministic, repository-native documentation library and CLI for humans
and coding agents. It keeps Markdown/YAML as authority, provides safe
create-only authoring, advisory fuzzy search, bounded `llms.txt` context, and a
portable setup that does not require an Agent Teams managed repository.

The package is the portable application layer over direct dependencies on
`@agent-teams/document-authoring` and `@agent-teams/repository-mutation`. The
optional read-only MCP transport is published separately as
`@agent-teams/docs-protocol-mcp`.

## Boundary

- Document Authoring owns authoring contracts, catalogs, Plans, Receipts,
  deterministic compilation, protected materialization, and strict sidecar merge.
- Repository Mutation owns the operation barrier, journal persistence,
  filesystem mutation safety, and exact-build recovery mechanism.
- Docs Protocol owns portable application and command semantics, the shared metadata vocabulary,
  relation queries, agent routing, and adoption checks.
- A consumer owns its data-only profiles, metadata schema, owners, templates,
  explicit reachability, and opaque semantic validator IDs.

Profiles cannot contain commands, hooks, callbacks, dynamic imports, remote
references, environment interpolation, or executable consumer code. Semantic
validator IDs are reported by `docs:info` and `docs:check`; this package never
executes them.

## Portable quick start

Use the [canonical community workflow](https://github.com/agent-teams-ai/engineering-foundation/blob/main/docs/reference/open-source-docs-protocol.md#install-one-exact-version)
to prove and install the exact artifact-qualified coordinate. It is the single authority
for versions, registry pinning, package-manager support, and optional MCP pairing.

Portable bootstrap apply and recovery are initially POSIX-only. Windows is
capability-qualified for read-only CLI and MCP use of authority initialized on a supported
POSIX host, committed, and then cloned; local Windows bootstrap mutation is not
yet a support claim.

Preview setup without writing:

```bash
docs-protocol init --project-id example/widgets \
  --owner documentation/team --dry-run --json
```

Review the returned files and digest, then repeat the same authority inputs:

```bash
docs-protocol init --project-id example/widgets \
  --owner documentation/team --apply \
  --expect sha256:PLAN_DIGEST_FROM_PREVIEW --json
```

Bootstrap creates inert local profiles, a metadata schema, owners, Diataxis
templates and indexes, a documentation Skill, and one marker-bounded route in
`AGENTS.md`. It does not edit a package manifest, lockfile, workflow, or existing
create-only target. A changed preimage requires a fresh preview.

The generated `docs.config.yaml` is discovered automatically. Preview a decision:

```bash
docs-protocol new --type adr --id ADR-0001 --title "Portable documentation" \
  --owner documentation/team --summary "Adopt portable documentation." \
  --dry-run --json
```

Review its compiled bytes, then apply the **new-document** preview digest:

```bash
docs-protocol new --type adr --id ADR-0001 --title "Portable documentation" \
  --owner documentation/team --summary "Adopt portable documentation." \
  --apply --expect sha256:NEW_PLAN_DIGEST_FROM_PREVIEW --json
```

Add the returned `markdownLink` to the returned `indexPath`. Start discovery with
`docs-protocol find "portable documentation" --json`, which searches literal
text in headings and bodies as well as IDs, titles and summaries. For approximate
metadata suggestions and a bounded navigation index, use the optional fuzzy mode:

```bash
docs-protocol find "portable documentation" --fuzzy --json
docs-protocol context "portable documentation" --fuzzy --max-documents 12 --json
docs-protocol check --json
```

Fuzzy ranking and context are disposable advice; identity, metadata, paths,
collision checks, and writes come from the canonical catalog. The public Node
API exposes the same operations without a terminal.

### Consumer-defined document taxonomies

Document Authoring profiles own the allowed artifact types, initial status,
identity, placement, template, owner set and reachability. Each consumer's
metadata JSON Schema owns the permitted type-specific fields and status values.
Docs Protocol does not reserve an organization taxonomy or infer document
meaning from filenames or prose.

For example, a consumer may declare `implementation-plan` with statuses
`draft/active/complete/superseded` and `qualification` with statuses
`active/qualified/failed/superseded`. Add those types to the local
`document-authoring.yaml` profile and the local metadata schema; use the
existing `artifactTypes` and conditional JSON Schema mechanisms. Other
consumers can use different names or only a subset.

Exact filters are deterministic and combine as AND:

```bash
docs-protocol find --type implementation-plan --status active
docs-protocol find --type adr --status accepted
docs-protocol context --type implementation-plan --status active --max-documents 8
```

`find` returns catalog matches in stable ID/path order. `context` applies the
same filters but emits only a bounded navigation projection (summaries,
metadata and source links), not document bodies or proof of current execution.
Read linked Markdown and verify its exact GitHub/qualification evidence before
acting. Fuzzy ranking remains advisory. Status validation does not enforce
transitions, establish approval, or prove completion; those remain consumer
and owner responsibilities. Do not create a second task registry or put
organization-specific vocabulary into this universal package.

### Choose the query you need

| Operation                      | Selection and result                                                                                                                        |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `find --text QUERY`            | Case-insensitive literal substring search over ID, title, summary, headings and Markdown body; results use binary ID/path order             |
| `find --text QUERY --fuzzy`    | Advisory lexical ranking over ID, title, summary, path, owner, type, status and relation IDs; document bodies are not indexed by fuzzy mode |
| `context --text QUERY`         | Selects with exact text search, then emits summaries, metadata and repository-relative source links                                         |
| `context --text QUERY --fuzzy` | Uses fuzzy metadata selection for the same bounded navigation projection                                                                    |

Context does not include document bodies or establish that prose is current.
Open the referenced Markdown and its owner evidence before acting. Default
context limits are 64 documents and 262144 UTF-8 bytes; `--max-documents` and
`--max-bytes` set explicit bounds and omissions are reported. Neither query mode
is semantic search; zero matches in a valid catalog do not prove that a concept
is absent under another term.

The public `projectCommunityLlmsText` SDK helper also accepts caller-supplied
document descriptors. It emits repository-root-relative Markdown destinations
with encoded path segments, including spaces, Unicode and parentheses. It is a
pure projection: it does not check catalog completeness or whether target files
exist. The authoritative `docsContextV1` API and CLI read the catalog, whose
canonical path grammar is narrower; the helper does not broaden that grammar.

### V2 query failure compatibility

Current source rejects an incomplete catalog instead of returning a successful
partial or empty search. The frozen default V2 envelope reports
`execution-failure`, exit 3 and an empty result with catalog diagnostics. V3 fuzzy
find retains `violation`, exit 1 and no matches. MCP retains a structured
projection with `source.outcome: "violation"`, `source.exitCode: 1` and no
documents; this is not an instruction to terminate the stdio server. Complete
zero-match queries still succeed. This correction must be present in the selected released
artifact; the canonical installation guide retains its separately qualified
coordinates until a release is qualified.

The V2 Node return type now includes its already-valid empty failure result.
Callers that previously assumed every resolved query contained documents must
check the outcome and narrow the result to its `kind: "find"` shape before
accessing `matches` or `documents`. Handle catalog failure by inspecting its
diagnostics and repairing authority, not by treating the empty result as a
successful search. No profile or persisted-data migration is needed.

See the [community workflow](https://github.com/agent-teams-ai/engineering-foundation/blob/main/docs/reference/open-source-docs-protocol.md)
for the complete safety contract.

## Portable commands

Install this tooling package at one exact version in `devDependencies`, never in
production `dependencies`. The portable profile is `docs.config.yaml`; override
it explicitly with `--profile` and override the repository with `--consumer`.

`new` requires exactly one of `--dry-run` or `--apply`. Preview never reserves
an ID or writes. For reviewed Apply, pass its `planDigest` as `--expect` (Node:
`DocsNewRequest.expectedPlanDigest`). Malformed digests return `invalid-input`
(exit 2); a different compiled Plan returns `authority-stale` (exit 1). Both
have no mutation effects. `--expect` is valid only with `--apply`. Explicit
direct `--apply` without `--expect` compiles and applies current authority;
it does not claim approval of an earlier preview. Matching the digest still
requires current profile policy, authority, anchors, and transaction checks.

Apply creates only the planned document and reports the exact
index path and Markdown link; it never edits an index.
Every authoring request selects Document Authoring's closed
`create-missing-real-directories` policy. The resulting Plan v2 may create only
its verified missing parent chain and records directory evidence for recovery.

```bash
agent-teams-docs find --type adr --owner architecture/tooling --related ADR-0004
agent-teams-docs new --type adr --id ADR-0083 --title "Tenant isolation" \
  --owner architecture/tooling --summary "Defines tenant isolation." \
  --blocked-by ADR-0082 --metadata evidence='["test:tenant-isolation"]' --dry-run
```

All filters are combined with AND. Exact results use binary ID/path ordering and
zero matches from a complete valid catalog are success. `related`, `blocked_by`, and `code_anchors` are the stable
v1 vocabulary. Repeat `--code-anchor` with one strict JSON value. Repeat
`--metadata key=<strict JSON>` for additional consumer-schema-validated data.

`code_anchors` checks whether declared patterns match contained regular files.
It does not prove that a document describes the code's behavior correctly or
that prose stayed current after a code change. The consumer owns semantic
validation and the independent checks that execute it.

## Profile routing

Portable profile v4 routes to a Document Authoring profile v3. Existing portable
profile v3 remains readable with its historical semantics.
Document Authoring alone loads inline frontmatter and any declared metadata
sidecar, performs the strict path-to-full-metadata merge, validates the final
instance, and exposes a bounded inert metadata projection. Docs Protocol never
reparses documents.

The referenced Document Authoring profile is the only authority for authorable
types, identity, placement, heading, owners, required metadata, and explicit
reachability. `not-required` requires a human-readable reason; omission is
invalid. The Docs Protocol profile contains only routing, protocol identity,
the agent Skill route, opaque semantic validator IDs, and v4's required data-only
`relations.blockers` policy. Its `types` and `statuses` admit blocker targets;
`subjectIncompatibleStatuses` forbids blockers on those subject states. Starter
v4 data permits proposed ADR/Diataxis blockers; consumers choose their own
vocabulary. [Profile v4 migration](docs/profile-v4.md) records wire identities,
frozen v3 compatibility, portable path rules, migration and rollback.

Metadata JSON Schema `format` is an annotation: Document Authoring uses
`validateFormats: false`. It does not assert URI, date, or other format validity.
Use explicit supported schema constraints when validity is required.
The [data-only feature example](docs/feature-module-example.md) demonstrates
consumer-owned DDD/Clean boundaries using the existing source policy schema.

The portable JSON schemas are exported under
`@agent-teams/docs-protocol/schemas/*`.
Machine output uses one JSON envelope with protocol ID/version and stable exit
codes: `0` success, `1` violation/conflict/stale/recovery, `2` invalid input, `3`
execution failure, and `130` cancellation.
Human `--help`, subcommand `--help`, and `--version` use stdout and exit 0.
With `--json`, help/version return a schema-valid invocation error on stdout,
exit 2, and empty stderr; their human text has no JSON success contract.
Generic v1/v2 commands retain their existing envelope shapes. Portable
`init`, bounded `context`, and opt-in fuzzy `find` use the additive v3 envelope;
default exact `find` remains v2. Consumers must dispatch on `schemaVersion` and
validate against the matching exported schema.
Recovery is bound to the persisted transaction and exact installed Document
Authoring build, so it does not parse mutable authoring profiles before
resuming. Historical wire names that contain `foundation` remain unchanged
persisted contract identities.

## Consumer qualification

`@agent-teams/docs-protocol/qualification` exports
`runDocsProtocolQualification`. A consumer supplies a deliberately disposable
fixture and one authoring scenario. The runner copies that fixture into its own
temporary directory, then proves info, deterministic find, preview/apply parity,
explicit reachability, check, doctor, and recovery end to end. It rejects fixture
symlinks, verifies that the source tree did not change, and removes only the
temporary directory it created.

Managed cohort qualification is intentionally outside this package. Agent Teams users
install `@agent-teams/docs-protocol-agent-teams` and use its distinct
`agent-teams-docs-managed` executable; the portable core neither discovers nor
imports that adapter.
