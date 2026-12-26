# Stack Toolchain

One versioned development dependency for TypeScript checking, linting,
format checking and compilation in ordinary Node and Bun projects.

The CLI runs on supported Node.js 24 (24.18.0 or newer) and Node.js 26.
Bun is an installed checker fallback, not the CLI host runtime.

## When to use it

Use Stack Toolchain when several projects repeat compiler and linter versions,
technical presets and package scripts. A released toolchain version fixes that
set together, so consumers can upgrade one dependency and their lockfile.
Projects retain their own source paths, tsconfig, environment types, output
locations, tests and product policies.

The package is intended for independent projects. It does not require
Engineering Foundation, organization credentials, a module architecture or
organization governance. Its source repository does not restrict its users.

The initial profiles are `typescript-node` and `typescript-bun`. Additional
technical entries require independently wired consumer qualification. Disposable
consumers can establish the bounded technical contract before products exist;
production activation retains the consuming project's own acceptance gates. Unrelated language toolchains belong in
separate packages rather than mandatory dependencies of every installation.

### Compiler-free ESLint syntax rules

The typed ESM subpath `stack-toolchain/eslint-syntax` exports `parser`, `plugin`
and `configs.recommended` for an explicit ESLint **10.16.0** host. It retains the
twenty syntax-only rules from typescript-eslint **8.59.1** under their existing
`@typescript-eslint` rule names. Parsing uses the public native
`eslint-parser-oxc` **0.1.1** API and the actual **8.73.0** scope-manager
constructors. These rules do not initialize a TypeScript compiler, the legacy
TypeScript ESLint parser, its plugin, or its utilities package.

```ts
import { configs } from "stack-toolchain/eslint-syntax";

export default [
  ...configs.recommended,
  {
    files: ["**/*.{js,jsx,mjs,cjs,ts,tsx,mts,cts}"],
    // Keep your existing globals, ignores, overrides and severity policy here.
  },
];
```

The recommended preset preserves three layers: native parser plus plugin
namespace, core-rule adjustments scoped to TS/TSX/MTS/CTS, then the twenty
recommended rules. Projects retain ESLint's CLI, discovery, directives, unused
disable reporting, fixes and suggestions. Projects also retain explicit
overrides such as their own `no-explicit-any` policy. The optional entry does
not change the existing Oxlint CLI or initialize when importing the root
`stack-toolchain` API.

Install the exact ESLint host in the consuming project. The parser itself has a
mandatory ESLint peer, so a lazy root entry does not promise an ESLint-free
dependency installation. Parser/scope package versions and a shared physical
scope-manager instance are checked before the parser initializes. An invalid
graph fails admission instead of silently substituting a parser or constructor.
The parser declares `^8.69.0` scope-manager and visitor-key dependencies; the
qualified installed graph resolves those dependencies, and the scope manager's
types/visitor-key dependencies, to **8.73.0**. This release does not qualify other
versions admitted by those transitive ranges. Fresh dependency resolution can
select a different graph and fail admission. Keep the actual qualified graph in
a real lockfile, use frozen installs, and requalify dependency updates. The npm
and pnpm packed-consumer gates inspect that graph and preserve their generated
locks through frozen reinstalls; no dependency override is embedded in the
published package.

The ESLint host successor changes the exact optional peer from **10.3.0** to
**10.16.0**. Upgrade an explicitly installed ESLint development dependency with
Stack Toolchain and refresh the compatible `minimatch` and `cross-spawn`
selections with the consumer's native package manager. A host update alone can
retain affected versions in an existing lockfile. Verify both installed
minimatch paths and cross-spawn, then retain the new lock for frozen installs.
The qualified ESLint and config-array paths both resolve
`minimatch` **11.0.10**, and ESLint resolves `cross-spawn` **7.1.2**. This removes
the affected older selections from this syntax-tool graph without embedding a
dependency override. Consumers with an explicit 10.3.0 host must update it; the
new exact peer does not accept that host. The retained rule implementation and
its ESLint 10.3.0 provenance remain unchanged by this host update.

This is syntax linting: no compiler `Program`, semantic type information or
typed ESLint rule support is exposed. Native parsing reports malformed source as
a fatal error. The qualified parser's documented AST differences, including
null absent children and stricter rejection of invalid TypeScript syntax, remain
visible; it does not claim full compiler-parser equivalence.

The source implementation, independent fixture evidence and delivery gates are
tracked in the [bounded syntax plan](https://github.com/agent-teams-ai/engineering-foundation/blob/main/docs/research/compiler-free-eslint-syntax-2026-11-23.md).
Use a released package that exports this subpath; older **0.2.0** artifacts do
not contain it. [Third-party notices](./THIRD_PARTY_NOTICES.md) and the shipped
provenance ledger identify all retained upstream portions and adaptations.

### Optional Effect diagnostics

The separate `stack-toolchain/effect` API and `effect:check` CLI enforce an
explicit Effect policy for selected standalone projects. Consumers install the
exact native companion only when they select this Linux x64 profile. Ordinary
Stack commands and their dependency graph remain unchanged. See
[Effect diagnostics](EFFECT.md) for installation, strict policy examples,
accepted/rejected usage, scope and qualification limits.

## Commands

| Command                         | Responsibility                                                  |
| ------------------------------- | --------------------------------------------------------------- |
| `typecheck`                     | Read-only checking of configured standalone TypeScript projects |
| `lint`                          | Run the pinned linter and selected technical preset             |
| `format:check`                  | Check formatting without changing files                         |
| `compile --project <path>`      | Compile with the pinned official TypeScript compiler            |
| `compile --build <path>`        | Build a TypeScript reference graph explicitly                   |
| `doctor`                        | Explain profile, tool versions and executable availability      |
| `consumer:check`                | Pack workspace packages and prove them in isolated consumers    |
| `effect:check --project <path>` | Check an explicitly opted-in strict Effect policy               |

`doctor --json` requires no consumer configuration and never installs or repairs
tools. Its existing outer `schemaVersion: 1` report contains doctor details with
`schemaVersion: 1`, the actual installed `packageVersion`, and a flat entry for
each tool in the exported `toolchain-manifest.json`. Each entry reports
`expectedVersion`, `installedVersion`, `resolvedVersion`, `required`, `available`
and `versionSource`; executed probes retain their raw `version` and `stderr`.
The typed companion has no supported version command: its installed package and
native package versions and executable permission are checked without launching
its unsupported CLI, and `versionSource` is `installed-package`.

Doctor exits 2 for required absence (`TOOLCHAIN_TOOL_UNAVAILABLE`), installed or
reported pin mismatch (`TOOLCHAIN_TOOL_PIN_MISMATCH`), or an unsuccessful or
unrecognized version probe (`TOOLCHAIN_TOOL_PROBE_FAILED`). Findings name the
tool and their `error` or `info` severity; failed executable resolution also
retains a bounded `resolutionCode`. Normal optional tsrs/Bun absence produces
`TOOLCHAIN_OPTIONAL_TOOL_UNAVAILABLE` information and permits exit 0. Typecheck
keeps its existing sequential fallback; doctor does not select a checker or
replace the consumer's qualification and dependency policies.

Installed dependency resolution checks physical package, executable, wrapper and
native binding paths against the installation's `node_modules` boundary.
Contained `.pnpm` and `.bun` stores and hardlinked files remain supported;
symlinks escaping that boundary reject before execution. Explicit source
development retains its existing external dependency layout and does not prove
the containment of an installed or registry-qualified package.

## Installed consumers

`consumer:check` proves the artifacts a consumer receives. Add the optional
`consumers` key to `toolchain.config.json`:

```json
{
  "consumers": {
    "packageRoots": ["packages"],
    "profiles": [
      {
        "id": "plain",
        "packages": ["@acme/document-contracts", "@acme/document"],
        "entry": "tests/consumers/plain.ts",
        "portable": true
      },
      {
        "id": "live",
        "packages": ["@acme/document-contracts", "@acme/document", "@acme/document-gm"],
        "install": ["@get-modular/core", "live-module-updates"],
        "entry": "tests/consumers/live.ts",
        "files": ["tests/fixtures/live-authority.ts"]
      }
    ]
  }
}
```

- Every package directly under `packageRoots` must appear in some profile.
- Each package is packed once with `pnpm pack`. Each profile gets a disposable
  project outside the repository: a strict install, a production dependency
  closure equal to `packages` plus `install`, a strict typecheck with the pinned
  compiler, then `node` on `entry`. The projects are removed afterwards.
- Nothing is hoisted, so a package resolves only what its manifest declares, and
  one package name may appear in only one version.
- The check runs `entry` as written: import every package of a profile there,
  otherwise that package is installed but not exercised.
- `entry` and `files` keep their repository-relative paths, so relative imports
  between them still resolve.
- `install` versions, and `@types/node` for non-portable profiles, come from the
  repository's root `node_modules`.
- The install uses the repository's pnpm `minimumReleaseAge` and
  `minimumReleaseAgeExclude`. Other repository settings, including its own
  overrides, do not apply.
- `portable: true` typechecks without Node types and without the DOM library.

Run it through a pnpm package script after building. A finding about the
packages exits 1; invalid configuration or tooling failure exits 2.

## Type checking and fallback

Optional tsrs and Bun binaries without execution permission are reported as unavailable; lifecycle scripts are never enabled to repair them.

The normal route starts only tsrs. Success ends the command. A classified
engine failure or unavailable executable permits Bun check; its success ends
the command. Only failure or unavailability of both engines permits the pinned
official TypeScript 7.0.2 checker. The three engines do not run together.

Source diagnostics, invalid project configuration, cancellation, incomplete
output capture, uncertain cleanup and unknown failure formats stop the command.
A different compiler must never turn a known project error into success.
Fallback restarts the complete project group and reports the actual engine and
reason. It shares the original deadline instead of resetting the budget.

The pinned tsrs `0.18.0-ts7.1.0-dev.20260929` implements a TypeScript 7.1
development revision; Bun 1.4.3 and the official fallback use TypeScript 7.0.2.
Qualification checks a defined corpus; it cannot prove complete language
equivalence or detect every newer feature after success.

The first read-only profile rejects project references explicitly, including
reference-only roots. Effective `noCheck: true` is also rejected. Standalone
composite projects retain their compiler constraints with incremental metadata
directed to the operating system null device. Existing reference-graph build
gates remain required.
Compilation is a separate operation; typecheck does not produce declarations,
JavaScript or incremental state, or silently build prerequisites.

## Ownership and delivery

Stack Toolchain owns exact tool versions, presets, executable resolution and
result classification. It uses the published node-or-bun process mechanism.
Consumers own checked scope and technical environment; Foundation may compose
the commands into its existing quality gates without becoming a prerequisite.

When syntax and typed lint cover different files, add an optional `lint.syntax`
scope with its own `config` and nonempty `paths`. The existing `lint.config` and
`lint.paths` remain the typed scope; configurations without `syntax` retain one
typed invocation. For example:

```json
{
  "lint": {
    "config": ".oxlintrc.type-aware.json",
    "paths": ["src"],
    "syntax": {
      "config": ".oxlintrc.json",
      "paths": ["src", "scripts", "tests"]
    }
  }
}
```

Both configurations are validated before execution. Syntax runs first and stops
the command on failure. Only syntax success starts typed lint and resolves its
typed companion. The lanes share the original cancellation signal and deadline;
multi-lane reports name each executed lane. Syntax configuration and its inherited
presets must not enable `typeAware` or `typeCheck`. No linter failure triggers a
checker fallback. Consumers declare and enforce their production census and
checked paths; the toolchain does not infer product ownership from directories.
Type checking and formatting keep their independently configured scopes.

Release qualification must cover positive and negative diagnostics, all
fallback routes, cancellation and cleanup, unchanged files during checks,
native platform support and clean installations with lifecycle scripts disabled.
Publication and consumer adoption are separate steps. No global executable or
on-demand download is a substitute for a qualified installed dependency.

### Technical presets

This package includes TypeScript and Oxlint presets,
retaining the existing Foundation settings and strictness. Foundation 2.x remains
the authority for its existing preset exports until the separately reviewed
consumer migration. New independent consumers may select these presets directly;
existing Foundation consumers migrate only with that later release.

TypeScript configurations extend `stack-toolchain/presets/typescript/node.json`
for Node or `stack-toolchain/presets/typescript/bun.json` for Bun. Both inherit
`typescript/base.json`; Bun uses bundler resolution and requires the consumer's
pinned `@types/bun` development dependency. The project owns its actual runtime
version, ambient type dependencies, source inclusion and output configuration.

Oxlint configurations extend the installed JSON file under
`./node_modules/stack-toolchain/presets/oxlint/`: `node.json` supplies the fast
Node rules and `type-aware.json` adds semantic lint rules with `typeCheck: false`.
The type-aware preset applies semantic rules to `.ts`, `.tsx`, `.mts` and `.cts`.
JavaScript (`.js`, `.jsx`, `.mjs` and `.cjs`) retains syntactic rules; this preset
does not qualify checked JavaScript. Its JavaScript exception covers the pinned
linter's complete typed-rule set and rejects unnoticed changes during upgrades.
Add `maintainability.json` for production budgets or
`maintainability-tests.json` for test budgets. These are portable technical
presets; product policy and organization conformance remain in their consumers.

#### Optional Landmines test-integrity overlay

The opt-in `test-integrity.json` preset selects exactly two external Oxlint
rules: `landmines-testing/no-fixed-sleep` and
`landmines-testing/no-flake-masking`. It does not load a plugin, change default
lint behavior, or prove tests are reliable.

A consumer choosing these rules must pin an exact
[`@interfere/landmines`](https://github.com/interfere-inc/landmines)
development dependency and register `@interfere/landmines/testing` under
`jsPlugins` in its own Oxlint configuration. Oxlint resolves plugin specifiers
relative to the declaring config, so do not register the plugin inside the
installed Stack preset. Qualify both rejected shortcuts and accepted
event-driven tests under the installed consumer's package manager before
enabling the rules in required CI.

Do not adopt Landmines `recommended.json` globally.
`no-test-doubles` can prohibit legitimate test adapters and fault injection,
while comment, test placement, exported API, and return-type rules can conflict
with consumer policy. The other testing rules require separate review of
known upstream detection gaps and false positives. See the
[Landmines upstream issues](https://github.com/interfere-inc/landmines/issues).
This optional preset does not replace E2E tests, complete test inventories, or
consumer-owned quality gates.

## Literal file input availability

An installed package whose public root exports `formatFilesContractVersion === 1`
supports `runCommand({ command: "format:check", cwd, signal, formatFiles })` for
callers that already own an explicit file census. This mode does not load
`toolchain.config.json`, TypeScript projects, or native `format.paths`.

Inputs are nonempty relative literal regular files, without aliases or symbolic
links. The whole request rejects before execution if any input is missing,
ambiguous, or unsupported by the pinned formatter contract. It never filters an
unsupported input into a successful subset. The existing native paths command
keeps its current glob and ignore behavior.

Literal execution uses the existing pinned formatter and process owner, an empty
owned ignore file, and explicit `./` arguments. Batches share the original budget
and cancellation signal. Reports distinguish requested, validated, and attempted
paths, completed batches, and selected-source byte revalidation; partial or
uncertain execution cannot pass. This mode does not discover maintained inputs
or prove repository-wide coverage. Consumer policy and alternate validators
remain outside Stack.

Before invoking this optional contract, callers check the public root export
`formatFilesContractVersion === 1`. Older releases can ignore an unknown input
field, so package presence or an ordinary successful format report is not feature
negotiation. Callers must refuse literal input when the marker is absent. This
optional API adds no literal-input CLI flag.

The initial literal applicability contract admits `.ts`, `.tsx`, `.mts`, `.cts`,
`.js`, `.jsx`, `.mjs`, `.cjs`, `.json`, `.jsonc`, `.yaml`, `.yml`, and `.md`.
Other types reject the entire request, including mixed requests. This contract
does not claim every native Oxfmt language. Consumers retain real alternate
validators for other types; they must not copy this table to filter their census.

Paths use relative POSIX separators and well-formed Unicode. Absolute paths,
dot segments, empty segments, control characters, backslashes, colons, trailing
dots/spaces and Windows device names reject. NFC/lowercase identity collisions, duplicate
paths, hardlink aliases and symbolic links reject before invocation. Filenames
must be permitted by the actual filesystem; POSIX literal `*` and `?` support
does not claim those names can be created on Windows. Filesystem observation
assumes cooperative source ownership, not a hostile concurrent filesystem.

The envelope permits at most 100,000 inputs, 4,096 UTF-8 bytes per path, 2 MiB of
path text, 4 MiB per file and 64 MiB of selected input bytes. Argument batches
include fixed executable/preset/control arguments in a conservative 24 KiB
quoting bound. Platform/environment limits can still refuse execution; no retry
or successful subset is substituted. Validation, revalidation, invocation and
final acceptance share the original budget. Physical cleanup can outlast that
budget to preserve custody, but expiry cannot return success.

Literal details contain schema version 1; sorted requested, validated and
attempted path arrays; SHA-256 digests of their UTF-8 JSON array encodings; batch
completion; and selected-source byte revalidation. A complete check with format
differences exits 1. Invalid, incomplete or uncertain execution exits 2; caller
cancellation exits 130 and never reports `passed`. A null byte status means
revalidation was not established. Early runtime/budget/mode refusals retain the
ordinary command failure envelope. Callers require the literal evidence for a
successful full-scope claim.

Temporary controls must be outside the consumer root. An inside-source temporary
directory is a named refusal, without silently writing elsewhere. If process
custody or control cleanup is uncertain, details retain the control directory;
Stack does not delete files that may still be in use. Operators establish
settlement before retiring that owned evidence. Source preparation tests are
not clean-install, cross-platform, public-release or consumer qualification.

## Minimal adoption

Install an exact released version as a development dependency. For version
`0.1.0`:

```sh
npm install --save-dev --save-exact stack-toolchain@0.1.0
```

A Node project can place this explicit `toolchain.config.json` beside its package
manifest (replace the paths with the consumer's actual source scope):

```json
{
  "schemaVersion": 1,
  "profile": "typescript-node",
  "typecheck": { "projects": ["tsconfig.json"] },
  "lint": { "config": ".oxlintrc.json", "paths": ["src"] },
  "format": { "paths": ["src"] }
}
```

Use JSON or JSONC for the linter configuration; JavaScript plugins and hidden
semantic `typeCheck` are rejected. Formatting uses the package's fixed JSON
preset, so consumer executable formatter configuration is never loaded.

Keep stable package scripts while upgrading the single pinned dependency:

```json
{
  "scripts": {
    "typecheck": "stack-toolchain typecheck",
    "lint": "stack-toolchain lint",
    "format:check": "stack-toolchain format:check",
    "compile": "stack-toolchain compile --project tsconfig.json"
  }
}
```

For Bun select `typescript-bun` and its TypeScript preset. The consumer supplies
its own exact Node or Bun ambient types, compiler environment and build outputs;
the toolchain does not infer or install product-specific environment types.

## Opt-in cleanup

Current source adds `stack-toolchain fix -- file...` and the separate
`fixFiles` API for explicitly selected JS/TS files. It combines two native
syntax fixes with existing formatting; ordinary checks remain read-only.
`prefer-const` is available as an optional diagnostic, not a default write rule,
because dynamic eval can invalidate its binding analysis.
Neither package installation nor upgrading enables writes or changes consumer
lint policy. See [explicit-file cleanup](CLEANUP.md) for configuration, limits,
partial-write reporting, standalone use and the Foundation source workflow.
This is not a claim that an older published package contains the command.
