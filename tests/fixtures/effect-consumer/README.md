# Installed Effect browser consumer

This private disposable consumer is the readable implementation fixture for
[the browser-consumer plan](../../../docs/development/effect-browser-consumer-plan.md).
It is not a product runtime, a public package, or a second Foundation gate runner.

## Run in the owned installation

Use Linux x64, the repository's admitted Node and pnpm versions, the exact
package/artifact cohort in the installation receipt, and the pinned
Playwright Core Chromium headless shell. The package qualification owner must
install the current packed or hermetically registry-installed Foundation and
Stack artifacts and freeze the actual consumer dependency closure before running
these commands in the disposable copy. The source manifest by itself is not
evidence of that installed closure.

```sh
pnpm check:fast
pnpm check
```

The required full command performs the existing Foundation typed-quality
check, then invokes the public Quality Gate Runner through
`scripts/check-full.ts`. Its four mandatory tasks are source dependencies,
ordinary typechecking, Effect diagnostics and runtime. The runtime task must
wait for all three static tasks and must run real Chromium, never a skipped
browser placeholder.

Foundation capability configuration paths use the required `.yaml` extension.
The fixture uses ordinary YAML and the repository's exact existing YAML library
pin as a development dependency. The gate wrapper and mutation harness inspect
the same gate policy file; the original bytes are restored after each mutation.
YAML is not added to the browser or backend runtime dependencies.

The repository's Knip-only workspace covers all fixture TypeScript and discovers
the three script entrypoints from this manifest. Its five exact dependency
exceptions represent dynamically selected native Effect and esbuild inputs,
the explicit ESLint peer host, and the Oxlint and Tsgolint executables used by
the installed quality route. The exact CLI binary exception represents the
Foundation artifact installed only by the disposable consumer. These exceptions
do not change the runtime dependency declarations, compiler inputs, architecture
boundary, quality gates, or actual installed-artifact qualification.

## Ownership and evidence

- SDK exposes its public entrypoint and stable, owned contracts.
- Backend owns application/session acquisition, HTTP request settlement and
  stream finalization. Browser code uses the SDK public entry, not backend
  internals or private SDK files.
- The browser driver and bundler are development tooling. Neither Foundation
  nor the browser harness belongs in the application bundle.
- Stop, disconnect, reconnect and shutdown assertions observe real request
  and resource events; the writable backpressure fixture is a separate
  controlled port test. Deadlines are failure bounds, not synchronization.
- The outer qualification must exercise omitted projects/tasks, deleted or
  no-op scripts, forbidden imports, unstable use and unstable public type
  leakage. Restore each mutation and run the positive installed route again.

The fixture is under implementation. A successful source build or a passing
configuration assertion does not establish installed browser qualification.
The mandatory packed/registry integration and mutation evidence must be
completed before this fixture can claim the plan's E2E acceptance.
