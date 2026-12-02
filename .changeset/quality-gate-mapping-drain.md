---
"@agent-teams/engineering-foundation": patch
"@agent-teams/feature-module-standard": patch
---

Drain already-started asset and native gate mapping reads before returning the first input failure. Preserve existing error precedence, parallel execution and mapping order so rejected batches finish before callers clean up their resources.

Release Feature Module Standard with the updated exact Foundation development dependency in its canonical packed manifest.

Keep private Git index snapshots alive until admitted read processes settle, and refuse new reads once their owner starts cleanup. Preserve callback results and errors, including the existing precedence of removal failures.

Keep package-local path names when resolving contained regular files through Node's callback realpath API. Preserve all containment, symlink, descriptor stability, byte-limit and cleanup checks.

Use a private promise bridge for callback realpath within the existing filesystem adapter boundary, preserving string and Buffer results and original filesystem errors.

Reject awaited Windows process containment when its private control directory cannot be retired. Preserve bounded cleanup attempts, original startup failures and safe deferred cleanup; report the retirement phase and bounded filesystem code while retaining the original cause.

Retire only the five files owned by the Windows control protocol, then remove its empty directory without recursive traversal. Refuse unexpected root kinds and retain unexpected entries, preserving bounded retries and operation-specific filesystem errors.

Retire only the private Git index snapshot and its two recognized lock artifacts after admitted reads settle. Preserve unexpected entries, original cleanup failures and existing failure precedence without recursive traversal or additional retries.
