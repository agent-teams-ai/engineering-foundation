---
"@agent-teams/feature-module-standard": minor
---

Add profile coverage checks for explicitly selected source and test roots.
The new `checkConsumerFeatureProfile` API reports structural findings and
incomplete coverage together. Profiles with selections or delegated
dependency policy require this API and are rejected by `readFeatureProfile`.
Existing explicit profiles continue to work unchanged. Delegated coverage
requires separate qualification by its owner.
