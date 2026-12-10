---
"@agent-teams/engineering-foundation": patch
"@agent-teams/feature-module-standard": patch
---

Distinguish Windows launch confirmation failures with private finite producer
observations. Failure messages can identify invalid input, native acquisition,
command rejection, invalid or unreadable markers, an unconfirmed wrapper exit,
and an expired confirmation deadline alongside the existing bounded launch code
and wrapper phase.

Preserve the original marker read error, public failure codes and outcomes,
launch deadlines, interruption precedence, and cleanup. No process-start failure
is accepted as successful semantic completion. This diagnostic increment does
not attribute or resolve an earlier consumer failure without reproduction.

Release Feature Module Standard with the updated exact Foundation development
dependency in its canonical packed manifest. Its API and optional peer range
remain unchanged.
