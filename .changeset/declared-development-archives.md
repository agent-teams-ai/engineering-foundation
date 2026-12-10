---
"@agent-teams/engineering-foundation": patch
---

Recognize a single direct, package-contained `file:...tgz` development dependency
as a declared external package in the strict source-dependency inventory.
Preserve runtime, package-allow, workspace, alias and mixed-declaration guards.
This declaration classification does not validate or execute an archive; its
immutable installation and native qualification remain the artifact owner's work.
