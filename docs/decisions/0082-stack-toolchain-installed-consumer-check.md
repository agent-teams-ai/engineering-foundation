---
id: ADR-0082
status: accepted
supersedes: []
superseded_by: []
---

# ADR-0082: Installed Consumer Check in Stack Toolchain

## Context

Maintained TypeScript templates each carried their own script that packed the
workspace packages and proved them in temporary consumers. The copies drifted
and every new project would copy them again. ADR-0064 fixes the Toolchain
command list, so adding this command needs a decision.

## Decision

1. Add `consumer:check` to `stack-toolchain`. This is a scoped amendment of the
   command list in ADR-0064 item 1; the rest of ADR-0064 remains accepted.
2. The consumer declares its package roots and consumer profiles in the optional
   `consumers` key of `toolchain.config.json`. Toolchain owns packing, the
   isolated install, the production closure comparison, the typecheck with its
   pinned compiler, the execution of the entry and the cleanup. The consumer
   owns the entry sources and their assertions.
3. Every package under a declared root must belong to a profile.
4. pnpm is the only supported package manager for this command. It comes from
   the invoking pnpm script; Toolchain neither downloads nor bundles it.
5. Finding that pnpm requires the `npm_execpath` environment value. One named
   input adapter, `node-process-inputs.ts`, reads it and is the only Toolchain
   file exempt from the ambient environment rule.

## Consequences

The public `CommandInput` and `CommandReport` command union gains a member, so
an exhaustive caller must handle it. Approve only breaking fingerprint
`sha256:08ac9b2bbe180823136959fa93fb22fb9ee079f1cf76f4596bd835b9f167c5d2` for
`stack-toolchain`.

Toolchain reads the consumer's installed versions and release-age settings but
does not choose dependencies or publish anything. Other package managers and
registry publication checks remain with their existing owners.
