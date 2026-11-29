---
"stack-toolchain": minor
---

Select ESLint 10.16.0 as the exact host for the optional syntax entry, replacing
the previous exact 10.3.0 peer. This adopts ESLint's upstream minimatch security
correction without a dependency override.

Consumers using the syntax entry must upgrade their explicit ESLint dependency
together with Stack and regenerate their ordinary lockfile. Preserve the retained
rule behavior, parser and scope graph, compiler-free initialization contract and
historical source provenance; repeat the existing installed qualification on the
new host before release.
