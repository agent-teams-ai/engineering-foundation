# Local Foundation Mode

Registry mode is always the reproducible default. `package.json` and the lockfile
keep an exact published foundation version.

Local development is explicit:

```text
foundation:attach <absolute-path>
foundation:status
foundation:detach
foundation:assert-dev-only
foundation:assert-registry
```

`assert-dev-only` requires one exact version in `devDependencies` and rejects
runtime, bundled, overridden, resolved, or patched declarations. The consumer
manager must pin exact pnpm 11 or 12, or an exact stable Bun 1 version.

For pnpm 11 and 12, `assert-registry` also parses `pnpm-lock.yaml` structurally. The root importer
specifier must equal the manifest version. Its resolution must be that exact
version, optionally followed by pnpm's peer-context suffix, and the matching
snapshot must exist. The lockfile must contain the exact npm package key and
sha512 integrity, with no
file/link/workspace/git/http source, override, patch, or non-npm tarball. The
same provenance must be present in the installed pnpm virtual-store lockfile;
this detects stale `node_modules` after a lockfile-only change.

For stable Bun 1, inspection instead reads the active `bun.lock` text format
(`lockfileVersion: 2`, `configVersion: 1`). A unique root development dependency
and exact default npm registry tuple must match the manifest version and carry
canonical sha512 integrity. The reported locked-package key is the actual
`packages` object key (`@agent-teams/engineering-foundation`); the tuple carries
the separate name-and-version identity. Duplicate keys, ambiguous tuples, overrides, patches
and other sources reject. The lock is bounded to 4 MiB; root and installed
manifests are bounded to 1 MiB and must be unambiguous JSON. The installed package
must resolve to the matching project-contained `.bun` isolated store coordinate
(with an optional peer-layout suffix), with a regular canonical manifest of the
same name and version. Hoisted, external/global-store and unknown layouts are
unsupported. The peer suffix is layout identity, never integrity evidence.

Bun has no installed lock mirror in this supported layout. Its root-lock SRI plus
physical store coordinate and manifest identity are cooperative installed-selection
evidence; they cannot detect every stale in-place package or authenticate expanded
archive bytes. A retained pnpm rollback lock is never Bun provenance or a fallback.
Clean frozen installs and separate artifact qualification remain required. See
[Bun lockfiles](https://bun.com/docs/pm/lockfile) and
[isolated installs](https://bun.com/docs/pm/isolated-installs).

Bun support is registry inspection only. The concrete Node service and concrete
Node lifecycle ports refuse attach, reattach and detach before an operation lease
or target process; leased reinspection rejects a manager change before normal
mutation. Existing pnpm rollback and lease cleanup remain available. Abstract
custom lifecycle ports remain manager-neutral and gain no Bun mutation claim.
The parser and selection policy are private helpers of the existing local-package
mode feature, not independently composed modules or a new package-manager API.

For pnpm 11, attach validates that registry evidence first. It then validates the target
package identity, versioned local-mode protocol and compatibility metadata,
required exports and build outputs, resolvable runtime dependencies, real CLI
self-check, and Git evidence before creating a package-manager-neutral directory
link beneath consumer `node_modules`. Durable recovery state is synced before
replacement: real package directories move to a local backup, while pnpm
symlink/junction entries get an absolute recovery link. It does not modify
`package.json`, `pnpm-workspace.yaml`, or the lockfile. Foundation-owned marker,
backup, and operation-lock artifacts stay beneath `.agent-teams-local/`, which
must be a real directory inside the consumer and is excluded through the
consumer's local Git exclude file.

A required declaration package with an explicit `types` entry, no nonempty `main`,
and no `exports` field can be inspected through its installed manifest and a regular
declaration file inside that package. Missing packages, missing declarations,
and broken declared JavaScript entries still reject; dependency inspection does
not execute the dependency.

Status reports package version, source path, Git commit, dirty state, and one of:

- `REGISTRY`: exact development-only manifest and npm lockfile evidence match
  the installed package identity and version beneath consumer `node_modules`;
- `LOCAL`: installed package resolves to the recorded local target;
- `INVALID`: marker, manifest, installed package, or source evidence disagree.

Status also reports shared transaction evidence. A frozen legacy scaffolding
journal exposes its exact recovery command and package version when its observed
lock permits that route. Exact 0.9.0 evidence with a regular or unverifiable lock
instead preserves compiler attribution and reports manual recovery without an
executable route; see [legacy recovery limits](../reference/scaffolding-recovery.md#legacy-090-refusal-and-incompatible-locks).
An incomplete
local-mode phase exposes `detach` as its only automatic recovery route. A
verified envelope v2 is preserved with its recorded package identity but remains
manual until its registered handler is implemented and capability-qualified. Attach and
detach refuse recognized mismatching 0.9.0 evidence before acquiring the shared
operation lock; other observations still acquire and inspect afresh. They refuse to switch package bytes
while any foreign, incompatible, unknown, or manual-recovery evidence exists.

Detach verifies the installed entry before removing the recorded local link and
restoring the preserved registry package entry. A matching link may be dangling
because its local checkout was deleted; its recorded target still supplies the
required evidence. An absent installed entry can also be restored from a valid
backup. An already restored registry entry is admitted independently, without
deleting it to infer ownership. Detach never runs a workspace install.

A foreign directory, file, or link at the installed package path is preserved and
automatic recovery refuses. An orphan backup without a marker can restore an
absent installed entry. If an installed link independently points to the same
admitted registry directory as the backup, recovery preserves that installed
entry and removes only the redundant backup link. An installed local or unproven
entry and its backup remain for manual reconciliation instead of guessing
whether the entry belongs to the interrupted attach. This intentionally tightens
the previous orphan recovery behavior. A refused detach may already have recorded
the durable `DETACHING` phase; that phase is recovery intent, not proof that any
installed bytes were replaced.

Marker publication uses a fresh exclusively created temporary file. Phase
replacement and marker removal require the canonical entry and its parent to
match evidence observed during the held operation. A new operation reads the
durable predecessor again. Cleanup removes only a temporary entry still owned
by that operation; historical or substituted `foundation-link.json.*.tmp` files
remain for inspection. A filename pattern alone grants no deletion authority.
These checks fence cooperative local operations; they do not claim an atomic
compare-and-unlink primitive against an unrelated hostile filesystem writer.

When both the local operation and lease finalization fail, the reported
`LOCAL_STATE_INVALID` error retains both original failures, in that order, in its
aggregate cause. A cancellation with failed finalization is an execution failure
with CLI exit code 1, because retained recovery evidence must be reconciled.
When only one step fails, its original failure is preserved.

A consumer-scoped
owner-token regular-file lock rejects concurrent mutations. Creation uses a
no-replace exclusive file creation; takeover and release are token- and
file-identity-fenced. Takeover and barrier retention rewrite the already verified
inode in place, so they do not depend on platform-specific replace-rename
semantics; an interrupted rewrite remains a regular file and therefore fails
closed. Only a same-host owner whose recorded process is provably dead may be
reclaimed on a single-host/local filesystem. The lock protocol does not claim
safe dead-owner detection on a shared filesystem whose machines can reuse the
same hostname. Foreign, malformed, partial, legacy-directory, stale takeover
claim for the current lock generation, or otherwise unverifiable evidence fails
closed and requires manual recovery. Claims are keyed by the observed lock token,
so cleanup residue from an already-replaced generation is inert. Canonical and
claim paths are created before their evidence is fully written, so a crash in
that narrow window deliberately leaves a regular-file manual-recovery barrier
instead of an unlocked window. Process liveness cannot
distinguish PID reuse, so that case also prefers an availability block over
unsafe reclamation. While a transaction remains, release durably publishes
a persistent regular-file downgrade barrier that older Foundation versions
cannot mistake for their directory lock. Durable `ATTACHING` and `DETACHING`
phases and an orphan registry backup block every other Foundation mutation while
letting only a later detach finish recovery after process interruption.

`NodeProcessRunner` preserves the pre-existing no-deadline behavior when
`timeoutMs` is omitted and validates an explicit deadline before process
creation. Cancellation and deadlines terminate the platform containment
boundary. Windows uses a Job Object for strict descendant containment. POSIX
uses a process group; a child that deliberately creates a new session leaves
that portable boundary and must be governed by a stronger host sandbox when
adversarial process containment is required.

On POSIX filesystems, file and directory syncs also preserve mutation ordering
across ordinary power loss. Node cannot portably fsync directories on Windows,
so Windows provides process-crash recovery but does not claim the same hard
power-loss guarantee. The package gate exercises the real lifecycle
against an isolated tarball consumer. CI, package, and release commands use
`foundation:assert-registry` and reject local or ambiguous state.

The registry assertion reports the supported manager-specific selection evidence
from the consumer manifest, active lockfile and installed package. It does not claim to cryptographically re-hash every
expanded file beneath `node_modules`; clean frozen installs remain a release and
CI requirement.
