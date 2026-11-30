# EF70 published-controller disposable campaign

This validation fixture exercises the already published managed controller against
the real Extension Foundation source at `8c16e5dbf24d8a09d9f33fe7c3ee8f38bf74599c`.
It is a bounded test Host in Engineering Foundation, not a reusable public tool or
an adoption of consumer policy by a production package. It makes no change to the
historical M4 lifecycle fixture or to published package implementations.

The job uses the real qualified `docs-2026-11-27-stable35` record at an explicitly
selected immutable Central revision, real registry archives and installation
locks, physical Node 24.22.3 and 26.12.1, Corepack 0.36.0, and pnpm 11.18.0/11.20.0.
The required `authority_revision` input is a nonzero lowercase 40-character commit
SHA. Bootstrap parses this input once, before its own subprocess calls. It reads
the fixed official Central `branches/main` and `git/commits/<SHA>` endpoints,
requires the selected commit to be the current protected main, and obtains that
exact commit's tree. There is no default, branch-name input, implicit latest selection or fallback.

The selected revision and tree are retained in `bootstrap/authority-selection.json`
and `bootstrap-result.json`. The first record also binds both retained raw API
observations by path and SHA256. The canonical Central checkout must match both
identities. Bootstrap rechecks protected main after preparation, and every public
operation freshly checks that same selected revision. A moved authority is an
actual failed precondition; the fixture does not follow a new revision, rebind an existing preparation, rewrite the cohort or treat
cached branch state as current authority. A new execution requires a fresh owned
root and a newly reviewed literal input.

## Scope and results

The finite positive cases are ordinary forward/original restoration (O), stopped
forward and cold resume (F), deliberately quarantined receipt companion (L),
committed Host preservation and explicit overlap reversal (C), positive-phase
committed cold restoration (CC), and actual empty-store activation failure followed
by explicit restoration (M1) or cold forward recovery (M2). Every cold case must
establish its actual stopped process phase. A missed window is failed evidence.

The fifteen negative calls select exact owner diagnostics for runtime, manager,
lock scope/digest, image, pin bytes/mode, consumer root, controller build,
preparation/current digest, Host overlap, stale current HEAD, and completed
republish. A generic nonzero exit, signal, observer failure, timeout or compiler
denial does not count as a product refusal. Four owner guards retain a genuine
released-lease record; their evidence must not be mislabeled as wholly unchanged.

The Host patch is the exact six-file delta from source `8c16e5…` to the previously
reviewed `db48bb3…` checkpoint. Those files do not intersect the actual six managed
paths. Case C therefore creates and clearly labels a separate inert description
change in its disposable `package.json`, proves the overlap refusal, and reverses
only that injected change through an ordinary local commit. Actual Host work is
preserved throughout both committed restoration cases.

No case deletes a completion to manufacture a crash, fabricates a receipt,
modifies a published controller, removes a transaction guard, or substitutes a
fake runtime. Recovery preserves unknown state and stops. Where an actual owned
installation backup needs reconciliation, its captured identity must match before
an atomic rename; partial installations and backup shells remain quarantined as
evidence. Process observations distinguish captured child identities from the
limited same-user process census and never claim whole-host visibility.
If resolving a proc cwd target is denied, the observer tries the existing proc
link read and rechecks the PID/start identity before using that path. Both
ordinary operations keep their normal operating-system permission checks. Failed
reads retain the observed identity, directory UID, operation and error code.

When both ordinary reads are denied, the explicitly selected hosted observer may
use the Ubuntu runner's existing passwordless `sudo` capability for one additional
metadata observation. Its only privileged operation is the fixed system
`readlink --zero -- /proc/<validated PID>/cwd`, wrapped in the fixed system
`timeout` utility. It uses absolute system executables, a closed argument list,
an empty stdin, a token-free environment and `/` as its working directory. The
helper records its actual outcome, configured output and time bounds, and exact
PID/start and directory UID observations before and after the read. It accepts
only a successful, unambiguous absolute cwd result with unchanged identity. A
timeout is a refusal, not proof that every operating-system process has exited.

Each selected hosted read now retains its own numbered attempt before the target
identity is read again. The record includes the actual returned subprocess PID,
status, signal and transport error, with byte-exact stdout/stderr captures up to
64 KiB per stream. Captures report their observed and retained lengths, a digest
of the retained bytes and explicit truncation. An ordinary completed nonzero
command is a refusal; timeout statuses 124/125/137, transport failures, signals,
output overflow or an unobserved child PID keep helper custody uncertain.
That uncertainty remains in the reconciliation history across later censuses,
target disappearance, UID changes and PID reuse. Neither a later successful read
nor an empty target census clears it. Disabled or unattempted reads create no
subprocess debt. The three existing target-settlement assertions remain required.
If a later census throws, its failure record retains the shared attempt history
and the last actual observation without claiming a successful final census. A
failure to retain that record preserves both errors and the original cause.
An attempt-write failure cannot be treated as procfs disappearance. Its full raw
attempt stays in the failure history; a history entry is marked separately
retained only after its writer returns successfully.

One monotonic 10-second budget begins before the first census and allows at most
32 hosted-read selections across the entire reconciliation. Checks run before
census entries, before the fixed helper command after binary admission, after
each attempt record and after the final process record. This is an admission and
settlement budget around synchronous IO, not a physical preemption guarantee:
the configured outer spawn timeout cannot prove that a privileged descendant
terminated. Any observed overrun or uncertain helper custody prevents success.
Raw attempt records are retained separately; final history keeps their numbered
summaries without copying their raw streams into every census snapshot.

The observer selection is removed from production child environments. Candidate
code, Node, the published controller and package-manager commands keep their
ordinary runner identity. No OS access policy is changed. A live same-user
process whose cwd remains inaccessible is still unresolved debt; recorded
children, occupied consumer paths and unresolved live processes still prevent
recovery. A different process group or session is not evidence of release. The
early native census exercises this same observation path before the long producer
checks and must succeed on the actual hosted runner.

## Execution and custody

The ordinary push workflow is restricted to the producer preparation branch
`test/ef70-managed-campaign` and runs the unchanged producer quality checks.
After that exact harness commit passes, a minimal caller in the existing EF
PR #70 invokes the reusable workflow by immutable commit, with the actual
successful producer preflight run as a second selected input and the then-current
protected Central commit as `authority_revision`. Source qualification stays bound
to the immutable harness and all seven ordinary preflight gates; it does not
preselect Central for a later execution. Changes to caller-selected Central data
do not change the frozen EF source, candidate digest, target lock or test matrix.
The campaign checks out that producer commit explicitly and retains the real EF
caller's GitHub repository identity. The caller commit and the producer harness commit
are separate recorded identities; GitHub identity variables are never removed
or substituted. Opening a PR does not trigger another campaign.

Each complete case runs in one job and one canonical owned root under the real
runner temporary directory. Output is external to consumer and controller roots.
Evidence artifacts are retained on both success and failure. The optional
ephemeral GitHub token is scoped to read-only GitHub observations and removed
from public CLI and package-manager subprocess environments. The public
controller continues to use its genuine anonymous authority requests; observed
API rate limits are respected before launching operations, without retrying
managed operations or treating available request budget as authority.

### Finite evidence budgets

Each refusal local snapshot has a 128 MiB aggregate budget and retains every raw
name, including both names of a completed known-file journal. Its 64 MiB file,
2,048 entry and depth-16 limits remain. Activation's two owned-local snapshots use
the same terminal-name reader while retaining their original 64 MiB aggregate
budget, `root/...` paths, entry schema and 32 MiB file limit. Their public idle-barrier
admission excludes an active canonical journal; that journal receives no two-link
exception. The generic empty-store observer remains at 32 MiB per file and 64 MiB
total and still rejects files with more than one link.

Owned-local file identity and mode come from the same checked descriptor as the
raw bytes. Identities outside the safe numerical range reject, and the selected
file pathname must be canonical both before and after its read. Activation keeps
its existing observation of static symlink entries without following them.

The failed original [run 46186854784, attempt 1](https://github.com/agent-teams-ai/extension-foundation/actions/runs/46186854784)
stopped in the O completed-republish observer before invoking the public CLI.
Its artifact contains 112 retired journal files totaling 49,579,970 bytes, across
two real plans with 56 generations each. The published repository-mutation 0.5.2
archive (`7232f641ad670abccd1af40262c2a49aa699d3dca1eea0598523c7c316e41ceb`)
retains a second name for each completed generation. The resulting complete
two-transaction snapshot projects to 99,160,416 bytes including the observed
small records. Raw capture crossed the old 64 MiB budget while visiting those
names; identical contents are not deduplicated or omitted.

The whole-artifact census has an explicit 1280 MiB budget. The finite O/C refusal
and M1/M2 activation before/after captures retain sixteen transaction-equivalents.
Rounding each of 56 journal generations to 512 KiB and counting both retained names
gives 56 MiB per transaction, or 896 MiB across these copies. The remaining budget
allows 256 MiB of other evidence and 128 MiB of headroom. Each M1/M2 local snapshot
contains one completed transaction and stays within its original 64 MiB aggregate
bound. These are sizing projections for this fixed campaign, not observations of
future successful cases or guarantees about arbitrary owner histories. Exceeding
any selected budget still fails. The census keeps its 32 MiB file, 20,000 file,
40,000 entry and depth-16 limits; selected log transport remains 64 MiB before
compression and 16 MiB compressed. Regression fixtures exercise paired raw
captures at exactly 128 MiB for refusals and 64 MiB for activation and the actual
reporter at exactly 1280 MiB, then require rejection of one additional byte.

All new maintained TypeScript, including copied observers and orchestration, is
enrolled in the required strict typecheck route. Node type stripping only executes
the fixture. It is not typechecking evidence. No compiler or parser older than
TypeScript 7.0.2 may execute; old source packages are installed with scripts and
pnpm hooks disabled and are observed through the retained successor controller.

The producer validation branch is not intended to merge. Successful artifacts
establish only the actual published-controller campaign. Disposable source
`8c16e5d…` is historical and fixed; subsequent canonical EF adoption must select
the actual advanced EF head after adding the caller. Final EF adoption remains
in PR #70 and separately requires a newly qualified cohort on the repaired Central
source, permitted enrollment, actual EF checks and protected merge, merged-main
checks, archive/LMU reconciliation, observed binding, and the separate CANARY.

## Focused authority admission checks

`tests/ef70-managed-campaign-authority.test.ts` exercises explicit selection,
protected-main freshness, immutable commit/tree binding and refusal of malformed
or changed observations without network or managed operations. It belongs to the
required EF70 strict project and canonical test shard 1. The six native
hardlink, owner/UID and sparse-evidence cases are in
`tests/ef70-managed-campaign-linux-authority.test.ts`, also in the strict
project, canonical Linux x64 shard 1, and explicit preflight cleanup and test
selection. The 27 portable cases remain in the original suite; the full
33-case authority inventory is preserved. The split has no new measured
shard timing; all existing test assignments are preserved.
The private `tools/ef70-managed-campaign/local-evidence.test.ts` suite exercises the
raw observer boundaries and is included by the same strict project and explicitly
executed alongside the 33 authority and observer regressions in the required source preflight.
The private `cold-processes.test.ts` suite exercises permission failures,
identity races, retained children and unresolved same-user processes. Its native
Linux census uses a fresh empty consumer root and emits the observed process
diagnostics on failure. These checks run before the complete committed-delta
route, so an unreadable live process is discovered without waiting for that route.
The ten private `process-reconciliation.test.ts` cases exercise retained raw
helper evidence, ordinary nonzero completion, uncertainty across immediate and
later target transitions, unattempted reads, the initial/pre-command/final-write
deadline boundaries, the finite helper selection count and attempt-write ENOENT
without mistaking a still-occupied target for an absent process. They use explicitly
synthetic boundary IO and do not execute privileged commands. Together with the
unchanged 33 authority, 10 local-evidence, 24 census and 15 hosted-reader cases,
the source preflight explicitly selects 92 tests. The native census additionally
requires no unresolved helper attempts. All files remain in the existing strict
project and selected built-Stack cleanup route.
The ordinary required producer checks and later actual seven-chain campaign
remain separate evidence.
