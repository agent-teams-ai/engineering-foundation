---
"@agent-teams/engineering-foundation": patch
"@agent-teams/feature-module-standard": patch
---

Publish a new Foundation patch with unchanged public API and runtime behavior
after the preceding publication lacked the required complete npm attestation
witness. Preserve the existing immutable version and release verification guards.

Release FMS with its exact packed development dependency on the new Foundation
artifact, retaining the existing compatible optional peer range and public API.
