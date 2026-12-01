---
"@agent-teams/document-authoring": patch
"@agent-teams/engineering-foundation": patch
"@agent-teams/feature-module-standard": patch
---

Observe explicit HTML anchor names and IDs on supported anchor elements in the
GitHub Markdown profile. Stable section links continue to resolve after heading
renames, while code, comments and raw-text content do not create anchors. Keep
ordinary generated heading slugs and the existing local resolution contract.

Version Feature Module Standard with the Foundation release because its canonical
packed manifest binds the exact Foundation development dependency.
