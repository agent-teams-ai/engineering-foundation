---
"@agent-teams/docs-protocol-agent-teams": minor
"@agent-teams/engineering-foundation": minor
"@agent-teams/docs-protocol": patch
"@agent-teams/document-authoring": patch
"@agent-teams/feature-module-standard": patch
"@agent-teams/repository-mutation": patch
---

Support Node 26.15.1 and pnpm 12.

Managed runtime policy 3.4.0 qualifies on Node 26.15.1 and pnpm 12.31.0.
Consumers may now pin any newer stable Node 26 release and any exact pnpm
within `>=11.28.10 <13`, so a patch release no longer needs a new Cohort. Check
and plan also run on macOS and Windows.

The registry and development-only checks accept pnpm 12 and its separate
package manager document in `pnpm-lock.yaml`. Local attach and detach still
need pnpm 11.

Migration: a managed consumer needs a Cohort qualified with policy 3.4. Move to
that Cohort, then set `.node-version` to 26.15.1 or newer and choose the pnpm
version. pnpm 12 needs Corepack 0.34.5 or newer. Published policy and runtime types are now `string` instead of one
literal version. Code that relied on the literal should compare with the packed
runtime policy.
