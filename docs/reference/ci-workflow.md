# Declarative CI workflows

Status: implemented candidate. Public release and GM/LMU registry adoption are
separate qualification steps tracked by the shared CI delivery.

`repository.ci-workflow` owns the common GitHub Actions cadence, required-name
projection and first-step qualification guards. Repositories retain their real
checks, trusted selectors, native setup, matrices, artifact joins and release
rules. Existing `quality.gate-runner` profiles own package-script execution.

## Declaration

Root configuration v4 enables the capability explicitly:

```yaml
schemaVersion: 4
project:
  id: example-library
capabilities:
  repository.ci-workflow:
    configPath: architecture/foundation/ci-workflows.yaml
```

A consumer can declare a client campaign without supplying expressions or
executable plugins:

```yaml
schemaVersion: 1
workflows:
  - id: clients
    path: .github/workflows/clients.yml
    mode: deferred
    runName: Clients
    request: { job: request }
    feedbackJobs: [feedback]
    jobs:
      - id: clients
        role: native
        name: { matrixKey: profile, prefix: 'client-' }
        deferredPrefix: deferred-
        needs: [request, feedback]
        guard: { results: [feedback] }
      - id: qualified
        role: aggregate
        name: client-qualification
        deferredPrefix: deferred-
        needs: [request, feedback, clients]
        guard: { results: [feedback, clients] }
```

The existing workflow supplies those jobs and its actual platform matrix. Static
names or a matrix key with literal prefixes describe published result names.
Selection declarations may name a direct dependency output and a closed list of
values; Foundation builds the requested-and-selected condition. Consumer lane
proof and supported platform/runtime profiles remain independent checks.

## Commands and output

| Interface | Contract |
| --- | --- |
| `agent-teams-foundation check repository.ci-workflow --consumer .` | Validates the declared workflows and rejects managed-field drift. Included in the ordinary Foundation check after activation. |
| `agent-teams-foundation ci render clients --consumer .` | Emits reviewable YAML for one declared existing workflow. Reads contained files and never writes the repository. |
| `@agent-teams/engineering-foundation/ci-workflow` | Public pure declaration, field derivation, validation and rendering functions. |

Rendered YAML is derived output. The declaration and the exact Foundation pin
are its maintained inputs. Consumer review applies rendered changes through the
normal Git route; the existing required check prevents independently edited
copies from silently diverging. A managed guard replaces only a first step named
`Validate CI qualification request`; an unknown first step is preserved by
refusing the migration. Shared step anchors remain shared, and conflicting
managed aliases refuse rendering. Rendering does not change native payloads.

## Event and qualification semantics

- Ordinary Draft opened, synchronize and reopened events defer the expensive
  declared campaign while retaining applicable feedback.
- Adding `ci:full` or `ci:full:<request-id>` requests qualification. An existing
  label is not a persistent full-CI switch. Inspect current head/base and matching
  successful or in-flight runs before another request.
- Ready alone starts no additional campaign. Non-Draft updates, applicable
  retargets, unclassified edits and declared release branches request full work.
- Known title/body-only edits and unrelated labels use a separate concurrency
  group. Ordinary deferred Draft opened/reopened events also cannot displace a
  pending explicit request. Synchronize and retarget retain cancellation of
  obsolete candidate work.
- Deferred names cannot satisfy canonical required checks. Missing, failed,
  cancelled or unclassified request evidence reaches the canonical guard and
  rejects qualification; a healthy deferred request stays deferred.
- `unconditional` mode preserves an unfiltered PR trigger and the complete
  declared native dependency closure. It cannot be used to defer a repository's
  mandatory native admission route.

Main/manual event wiring, permissions, actual commands and result inventories
remain consumer-owned. Each adopter qualifies its real hosted behavior and
retains required names, release checks and native coverage. Static validation
provides neither workflow-source authentication nor permission to reuse old
execution evidence. No scheduler, run database or evidence authority is added.

The versioned schemas are artifact-protected. Historical root schemas remain
unchanged; upgrading a package never activates this capability automatically.
