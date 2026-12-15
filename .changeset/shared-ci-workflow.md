---
"@agent-teams/engineering-foundation": minor
"@agent-teams/feature-module-standard": patch
---

Add opt-in declarative GitHub CI workflows with one shared cadence generator,
managed-field drift validation and reviewed YAML rendering. Preserve consumer
selectors, native payloads, platforms, required names and release ownership.
Expose the pure `ci-workflow` API and root configuration v4 without changing
historical schema bytes. Ordinary Draft reopen events cannot displace queued
explicit qualification; changed head/base work still follows cancellation rules.

Consumer impact: GM and LMU adoption is tracked in this delivery, using exact
published pins after artifact qualification. Existing consumers, including the
maintained starter, do not enable this capability on upgrade. The starter has no
implicit migration: it retains its current CI until an explicit declaration and
consumer qualification are reviewed. No change to CMS, product runtime or the
existing Quality Gate Runner execution contract.

Refresh FMS's exact development dependency on Foundation in its published
manifest; the compatible optional peer range and FMS contract stay unchanged.
