---
"stack-toolchain": minor
---

Move the exact optional ESLint host peer from 10.3.0 to 10.16.0 so ordinary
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
