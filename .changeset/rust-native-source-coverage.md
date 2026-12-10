---
"@agent-teams/engineering-foundation": minor
"@agent-teams/feature-module-standard": patch
---

Add Rust `.rs` files to native source coverage, including files outside
TypeScript roots and under development-owned boundaries. Files inside production
roots can now satisfy native coverage instead of reporting an unsupported
language. Newly observed files outside TypeScript roots require the existing
semantic ownership, suppression coverage and reachable native gate mapping;
missing obligations now produce diagnostics.
Rust remains outside TypeScript and Oxlint selection; this does not execute Cargo
or admit a pure-Rust repository profile.

FMS retains an exact Foundation development dependency in its packed manifest.
Release FMS alongside the Foundation minor so the changed manifest bytes receive
a new immutable package version.
