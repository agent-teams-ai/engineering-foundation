---
"@agent-teams/engineering-foundation": patch
"@agent-teams/feature-module-standard": patch
---

Drain already-started asset and native gate mapping reads before returning the first input failure. Preserve existing error precedence, parallel execution and mapping order so rejected batches finish before callers clean up their resources.

Release Feature Module Standard with the updated exact Foundation development dependency in its canonical packed manifest.
