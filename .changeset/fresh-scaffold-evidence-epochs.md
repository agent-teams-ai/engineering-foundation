---
"@agent-teams/engineering-foundation": patch
---

Prevent repeated scaffolding operations from colliding with retained terminal journal evidence when a process ID is reused. Private evidence names now include a random UUID; published prefixes, completed-evidence paths, and recovery classification remain unchanged.
