---
"@agent-teams/engineering-foundation": patch
"@agent-teams/feature-module-standard": patch
---

Read packaged schemas through their stable installed package namespace so ordinary
Windows pnpm hardlink installations do not fail when native realpath selects a
second name in the pnpm store. Keep bounded regular-file reads, below-root link
refusals, handle identity and mutation checks. Repository-input reader defaults
and published schema bytes remain unchanged.

Release Feature Module Standard together with the Foundation patch because its
canonical packed manifest records the exact Foundation development dependency.
Keep the existing compatible peer range unchanged.
