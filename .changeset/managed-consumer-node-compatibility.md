---
"@agent-teams/docs-protocol-agent-teams": minor
---

Preserve declared consumer Node compatibility during retained generation2-to3
upgrades. Strict frozen source preparation now proves the original Node24
installation before publication, and strict target installation validates the
preserved declaration under the selected Node26 runtime. Incompatible declared
ranges refuse before consumer mutation instead of being silently replaced.
