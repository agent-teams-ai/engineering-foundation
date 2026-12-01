---
"@agent-teams/engineering-foundation": patch
---

Drain already-started asset and native gate mapping reads before returning the first input failure. Preserve existing error precedence, parallel execution and mapping order so rejected batches finish before callers clean up their resources.
