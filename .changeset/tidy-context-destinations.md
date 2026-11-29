---
"@agent-teams/docs-protocol": patch
---

Preserve complete Markdown link destinations for caller-supplied document paths
containing parentheses in the public `projectCommunityLlmsText` SDK helper.
Encode parentheses within the existing path segments, preserve literal percent
filenames and account for the encoded bytes before admitting a document to the
context budget. The catalog path grammar and CLI selection remain unchanged.
