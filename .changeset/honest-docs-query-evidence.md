---
"@agent-teams/docs-protocol": minor
---

Preserve catalog failures in default exact documentation search instead of
returning successful partial or empty results. Keep the frozen V2 wire contract:
an incomplete catalog produces `execution-failure`, exit 3 and an empty result
with the original bounded diagnostics. V3 fuzzy and MCP domain projections keep
their existing violation behavior. Include readable affected subjects in human
diagnostics, escape their terminal controls and avoid inventing a match count
when the search failed.

The V2 public TypeScript return type now honestly includes its existing empty
failure result. Callers must check outcome and narrow to `kind: "find"` before
reading documents or matches; see the V2 query failure compatibility section in
the package README. ADR-0077 records the exact public signature correction.
No schema, profile or persisted-data migration is required.

Clarify existing exact body search, fuzzy metadata suggestions, bounded context
and structural code-anchor limits in the portable guidance. Registry publication
and explicit consumer adoption remain separate from source qualification.
