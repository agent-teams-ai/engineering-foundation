---
"@agent-teams/engineering-foundation": patch
"@agent-teams/feature-module-standard": patch
---

Prevent repeated scaffolding operations from colliding with retained terminal journal evidence when a process ID is reused. Private evidence names now include a random UUID; published prefixes, completed-evidence paths, and recovery classification remain unchanged.

Release Feature Module Standard alongside Foundation because its canonical packed development dependency records the new exact Foundation version. Its compatible peer window and runtime behavior remain unchanged.
