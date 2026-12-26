---
"@agent-teams/feature-module-standard": minor
---

Add the `agent-teams-feature-modules` command (`check`, `topology --check`,
`topology --write`) and `readFeatureProfile` in `./node`, which own the consumer
profile reader that projects previously copied. Flat profile quality topologies
now list `applicationRoots` among `packageRoots`.

The profile is now decoded strictly by both commands: `schemaVersion` 1, at least
one module, no unknown fields and the digest of the installed standard.

Migration:

1. Move `publicApi`, `internalApi`, `compositionContract`, `compositionSurfaces`
   and `testing` under `surfaces` (`public`, `internalApi`, `compositionContract`,
   `compositionSurface`, `testing`).
2. Remove `featureTests`. A module whose tests have feature owners declares
   `testFeaturesRoot`; then every file in its `testRoots` is checked. Without it
   the module tests are not checked, and nothing asks you to say so. Checking only
   a part of `testRoots` is no longer possible.
3. Run `agent-teams-feature-modules check` where the local script ran. Keep every
   other check that script started, such as a Consumer Module Standard check, as
   its own command.
4. Move other imports of the local reader to `readFeatureProfile` from `./node`.
   It returns `{ modules: [{ id, root, sourceRoot, testRoots, config }] }`, where
   `config.surfaces` and `config.moduleComposition` replace the former module
   fields.
5. Run `agent-teams-feature-modules topology --write` and review the diff, then
   delete the local reader and topology scripts.

The package now also admits pnpm 12.
