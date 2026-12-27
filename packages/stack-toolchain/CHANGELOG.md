# Stack Toolchain

## 0.7.0

### Minor Changes

- [#550](https://github.com/agent-teams-ai/engineering-foundation/pull/550) [`530fa3c`](https://github.com/agent-teams-ai/engineering-foundation/commit/530fa3cd9e215be1bd1f728942ae10b85bcf682b) Thanks [@777genius](https://github.com/777genius)! - Add `consumer:check`, which packs workspace packages and proves them in isolated
  installed consumers declared under the new `consumers` configuration key. `fix`
  also accepts `.json` files and only formats them.

## 0.6.0

### Minor Changes

- [#468](https://github.com/agent-teams-ai/engineering-foundation/pull/468) [`73c6507`](https://github.com/agent-teams-ai/engineering-foundation/commit/73c6507ddde0f2f42ed40fd05a1bbcfea5b92618) Thanks [@777genius](https://github.com/777genius)! - Add a narrow opt-in Oxlint test-integrity preset for Landmines fixed sleeps
  and flake masking. Keep third-party plugin registration and exact dependency
  pins consumer-owned; do not change default linting or mandatory toolchain
  dependencies.

## 0.5.0

### Minor Changes

- [#519](https://github.com/agent-teams-ai/engineering-foundation/pull/519) [`f901cfd`](https://github.com/agent-teams-ai/engineering-foundation/commit/f901cfdf82031e351935da040e023197ceb8b862) Thanks [@777genius](https://github.com/777genius)! - Move the exact optional ESLint host peer from 10.3.0 to 10.16.0 so ordinary
  consumer resolution can select patched minimatch and cross-spawn dependencies.
  The compiler-free syntax rules, parser and retained upstream source attribution
  remain unchanged.

  Consumers that explicitly install ESLint must update that development dependency
  to 10.16.0 with Stack Toolchain and refresh the compatible minimatch and
  cross-spawn selections in their native lockfile before a frozen installation.
  A host update alone can retain affected transitive versions in an existing
  lockfile. The previous exact host is no longer accepted by the peer.
  Packed npm and pnpm consumers qualify both minimatch paths at 11.0.10 and
  cross-spawn at 7.1.2 without dependency overrides.

## 0.4.0

### Minor Changes

- [#476](https://github.com/agent-teams-ai/engineering-foundation/pull/476) [`2d0a0ff`](https://github.com/agent-teams-ai/engineering-foundation/commit/2d0a0fff14b758cb11a16fd9fc4e87ec9f71f2a8) Thanks [@777genius](https://github.com/777genius)! - Add the optional `stack-toolchain/effect` API and `effect:check` CLI for explicitly selected strict TypeScript projects. The Linux x64 profile verifies a separately installed pinned native Effect compiler and its standard libraries, requires the declared Effect policy, and preserves ordinary diagnostics without a compiler fallback. Existing Stack commands and dependency installation remain unchanged.

## 0.3.1

### Patch Changes

- [#473](https://github.com/agent-teams-ai/engineering-foundation/pull/473) [`c4b0576`](https://github.com/agent-teams-ai/engineering-foundation/commit/c4b0576f4ca935446d44bf97db92aafc99d8fcd5) Thanks [@777genius](https://github.com/777genius)! - Pin the parser's visitor-keys dependency to the qualified 8.73.0 scope cohort so
  fresh npm and pnpm consumers preserve the same syntax graph without overrides.

## 0.3.0

### Minor Changes

- [#470](https://github.com/agent-teams-ai/engineering-foundation/pull/470) [`9f7f091`](https://github.com/agent-teams-ai/engineering-foundation/commit/9f7f091121da4486301d1cb7444373d9fa67cfac) Thanks [@777genius](https://github.com/777genius)! - Add the lazy `stack-toolchain/eslint-syntax` public export with the twenty retained TypeScript syntax rules, native Oxc parser and recommended ESLint configuration. Preserve consumer policy, directives, fixes and suggestions without initializing a TypeScript compiler.

- [#462](https://github.com/agent-teams-ai/engineering-foundation/pull/462) [`b66641c`](https://github.com/agent-teams-ai/engineering-foundation/commit/b66641cad3e4ff2042872a8a1b66214cc775d5d2) Thanks [@777genius](https://github.com/777genius)! - Add opt-in native cleanup presets and an explicit-file `fix` command and `fixFiles`
  API. Reuse the installed process owner and literal input protections while keeping
  ordinary checks read-only. Default cleanup performs two bounded syntax fixes
  and existing formatting without typed fixers, JavaScript plugins, import sorting,
  Git discovery or automatic activation in consumer repositories.

  Keep `prefer-const` diagnostic-only by default: direct eval can write local and
  loop bindings that native binding analysis does not see.

## 0.2.0

### Minor Changes

- [#457](https://github.com/agent-teams-ai/engineering-foundation/pull/457) [`4e98a9a`](https://github.com/agent-teams-ai/engineering-foundation/commit/4e98a9a674f6dcdc1c4d9b4485a44f45b534d3ff) Thanks [@777genius](https://github.com/777genius)! - Add an opt-in read-only literal-file formatting API with explicit contract
  negotiation, bounded execution and partial-result evidence. Preserve the existing
  configured native formatter scope and ignore semantics.

  Use node-or-bun 0.2.5 for bounded capture allocation and a monotonic EOF grace
  period without changing checker selection or fallback behavior.

## 0.1.1

### Patch Changes

- [#444](https://github.com/agent-teams-ai/engineering-foundation/pull/444) [`dae3f65`](https://github.com/agent-teams-ai/engineering-foundation/commit/dae3f6565698a0f9a1dff71c2aa8c3ff2e674a73) Thanks [@777genius](https://github.com/777genius)! - Publish fresh declaration and source-map artifacts after applying the required
  full-scope source formatting. Preserve the checker, diagnostic, fallback and
  installed-tool contracts; never replace the existing 0.1.0 registry archive.

## 0.1.0

### Minor Changes

- [#437](https://github.com/agent-teams-ai/engineering-foundation/pull/437) [`b64506c`](https://github.com/agent-teams-ai/engineering-foundation/commit/b64506c4b2ed3d1f28e68934017ecba84ae09204) Thanks [@777genius](https://github.com/777genius)! - Report actual installed versions and availability for all six pinned tools through
  `doctor --json`, with stable findings for missing required tools and pin mismatches.
  Keep optional engine absence informational and resolve executable files within the
  consumer installation, including pnpm and Bun stores.

- [#430](https://github.com/agent-teams-ai/engineering-foundation/pull/430) [`24525ef`](https://github.com/agent-teams-ai/engineering-foundation/commit/24525efc78ab05a67851c3e888077cf8401cc5bf) Thanks [@777genius](https://github.com/777genius)! - Introduce a universal Node/Bun development toolchain with pinned tools, technical
  presets, sequential typecheck fallback and explicit output-producing compilation.

### Patch Changes

- [#435](https://github.com/agent-teams-ai/engineering-foundation/pull/435) [`67ccfb3`](https://github.com/agent-teams-ai/engineering-foundation/commit/67ccfb359fa2112e7a3554576391d4369477f937) Thanks [@777genius](https://github.com/777genius)! - Allow a separate syntax lint scope before the existing typed lint scope. Keep flat
  configurations unchanged, short-circuit syntax failures, and preserve named lane
  results under one cancellation signal and deadline.

- [#434](https://github.com/agent-teams-ai/engineering-foundation/pull/434) [`34a3d45`](https://github.com/agent-teams-ai/engineering-foundation/commit/34a3d453d98c9400c0231b65c109e7f00dca00d6) Thanks [@777genius](https://github.com/777genius)! - Treat missing optional Bun and tsrs native executables as unavailable while
  preserving mandatory compiler and corrupt-installation failures.

- [#438](https://github.com/agent-teams-ai/engineering-foundation/pull/438) [`02ba22a`](https://github.com/agent-teams-ai/engineering-foundation/commit/02ba22adc82117402bb471c9772daa97d4b757e2) Thanks [@777genius](https://github.com/777genius)! - Record the bootstrap-only release history so ordinary Changesets versioning preserves the changelog title and existing entries.

## 0.0.0

Bootstrap-only artifact; do not adopt. Use a supported release instead.
