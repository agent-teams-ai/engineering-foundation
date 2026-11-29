---
"@agent-teams/engineering-foundation": patch
"@agent-teams/feature-module-standard": patch
---

Keep Foundation's existing exact Node types provider in its required dependencies
so its API model's optional peer resolves identically in isolated and consuming
repositories. Preserve the consumer's own Node types selection. Refresh the FMS
package for its changed exact development dependency on Foundation; its public API
and compatible peer window are unchanged.

Allow package self-checks to inspect required packages that contain only type
declarations. Keep rejection of missing packages, missing declaration files, and
broken JavaScript entries.
