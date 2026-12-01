# Universal SDK authoring

Use this guide to build an ordinary library, a client for an existing service,
or language bindings for a native component. Universal SDK is the common
development workflow in Engineering Foundation. Your SDK keeps its own API,
runtime, package identity and release. Foundation is a **development dependency**.

The [organization standard](https://github.com/agent-teams-ai/.github/blob/main/docs/universal-sdk-standard.md)
requires this workflow for organization-owned SDK work. External projects use
the same public tools without an organization account, product catalog or
managed enrollment. Select only the profile you need.

## Start with the boundary

| You are building                             | Choose      | Write and own                                                            | Generate with                                                              |
| -------------------------------------------- | ----------- | ------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| A reusable in-process TypeScript API         | **Library** | Public contracts, implementation, optional adapters                      | Ordinary compiler emits JavaScript/declarations; no SDK generator          |
| A client of a separately running API         | **Service** | The existing service IDL, transport policy and ergonomic language facade | Existing Buf/Connect local plugins, or the existing REST owner's generator |
| Foreign-language calls into a native library | **Native**  | The actual native library, exported interface and resource semantics     | Its selected upstream binding generator, such as UniFFI                    |

A feature can have more than one profile. Adding a Go service client does not
require rewriting the service in Go. Adding Python bindings does not translate
a TypeScript implementation into Rust. A service client cannot make its server
available offline. Keep these choices with the semantic owner.

## Library: the ordinary SDK path

Start in the SDK repository. Use the owning package manager and exact compatible
Foundation/Stack versions. For an external project using the currently qualified
Foundation API, the installation is:

```sh
pnpm add --save-dev --save-exact @agent-teams/engineering-foundation@4.2.1
```

This installs tooling, not product behavior. Keep the compiler at 7.0.2 or newer
and pin its tested version. Existing organization consumers must use their
accepted dependency profile; the example is not a silent cohort upgrade.

1. Define the smallest useful public contract. At an independently consumed or
   replaceable boundary, keep the contract package independently installable
   from its implementation. Private same-release helpers need no extra package.
2. Implement an idiomatic facade. Keep infrastructure, framework and optional
   adapters out of the ordinary entry. A pure library needs no Host or lifecycle
   methods. Resource-owning adapters expose their real close/cancel contract.
3. Give the package explicit ESM exports for compiled JavaScript and declarations,
   an explicit packed file list, accurate side-effect metadata and exact dependencies.
   For a new repository-owned package envelope, reuse the existing
   [library scaffold](node-typescript-library-boundary.md) with reviewed Plan/Apply.
   It does not generate business logic or require an external community project
   to adopt an organization catalog.
4. Name the repository entry `sdk:check`: strict compilation, applicable existing
   Foundation public API/export/dependency checks, then actual behavior and packed
   external-consumer tests. It delegates to your existing native checks.
5. Make `sdk:pack` invoke the native package build/pack route. Install that actual
   archive in a fresh directory and import only public exports. Verify the promised
   success and refusal behavior, declaration resolution and optional-dependency
   isolation. Source aliases and a workspace import are insufficient.

For example, an existing Node SDK whose native commands already own those checks
may expose:

```json
{
  "scripts": {
    "sdk:check": "pnpm check && pnpm test:packed",
    "sdk:pack": "pnpm build && pnpm pack"
  }
}
```

Use the actual command names in your repository and avoid running the same suite
twice if `check` already owns packed tests. There is no empty `sdk:generate` command
for authored libraries. The [consumer adoption guide](../development/consumer-adoption.md)
owns Foundation configuration, and the existing
[public API compatibility route](../architecture/public-api-compatibility.md)
owns release baselines. Do not create a second API checker or auto-accept a baseline.

## Service: generate, check, then call the real endpoint

Keep one service-owned contract. With an already selected Protobuf/Connect
profile, use the existing Buf module and generation configuration. Pin Buf,
each local plugin, the target-language compiler/runtime and package locks.
Never download a floating plugin while performing a frozen check.

| Command        | Required behavior                                                                                                               |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `sdk:generate` | Explicitly run the selected native generator into its owned generated-only paths                                                |
| `sdk:check`    | Regenerate into a separate temporary directory, compare complete output, compile each language and run its actual service calls |
| `sdk:pack`     | Build and package the supported language artifacts using their native package tools                                             |

For an existing Buf project, `pnpm exec buf generate` remains the generation
command. Use your selected local plugin configuration, not a new Foundation
generator or duplicated IDL. Keep generated-only leaves separate from authored
facades, `go.mod` and other package files so a check cannot erase user code.

Save this complete example as `tools/check-generated.ts`. Include it in the
repository's strict TypeScript project. After native generation into a temporary
directory, run `node tools/check-generated.ts <committed-generated-root> <fresh-generated-root>`.
Both arguments may be relative; the script resolves them to distinct absolute
directories. It refuses empty or overlapping roots and reports changed paths.

<!-- sdk-example:check-generated -->

```ts
import { resolve } from "node:path";
import { compareGeneratedSdkDirectories } from "@agent-teams/engineering-foundation/sdk-generation";

const [expected, regenerated, extra] = process.argv.slice(2);
if (expected === undefined || regenerated === undefined || extra !== undefined) {
  throw new Error("Usage: check-generated.ts <committed-generated-root> <fresh-generated-root>");
}
const result = await compareGeneratedSdkDirectories({
  expectedRoot: resolve(expected),
  regeneratedRoot: resolve(regenerated),
});
if (
  result.missingPaths.length !== 0 ||
  result.unexpectedPaths.length !== 0 ||
  result.changedPaths.length !== 0
) {
  throw new Error(
    "Generated SDK drift: " +
      JSON.stringify({
        missing: result.missingPaths,
        unexpected: result.unexpectedPaths,
        changed: result.changedPaths,
      }),
  );
}
process.stdout.write("Generated SDK matches the committed output.\n");
```

<!-- /sdk-example:check-generated -->

The comparator reads actual bytes through the public installed package. It does
not start generators, attest their identity, check wire compatibility, run an RPC
or promote a release baseline. Keep tool verification, complete input staging,
read-only input observations and native semantic tests in the existing consumer
route. Reuse `protobuf-qualify-breaking` for the separate Buf compatibility claim.
The [API reference](sdk-generation.md) documents observation bounds and results.

### Prove each service language

The maintained qualification uses the reviewed Identity contract as a TEST
service boundary, then installs its built TypeScript contract archive outside
the workspace. The following actual consumer creates a loopback Connect server,
calls it through the generated TypeScript service and invokes an independent Go
client built against the same generated contract. It tests uint64 precision,
absence and typed unauthenticated failure. Its in-memory service is a transport
fixture, not Identity account/authentication qualification.

<!-- sdk-example:service-consumer -->

```ts
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createServer } from "node:http";
import { promisify } from "node:util";
import { Code, ConnectError, createClient } from "@connectrpc/connect";
import { connectNodeAdapter, createConnectTransport } from "@connectrpc/connect-node";
import { AccountEligibility, IdentityService } from "@agent-teams/identity-contracts";

const execute = promisify(execFile);
const goConsumer = process.argv[2];
assert.ok(goConsumer, "Pass the independent Go consumer directory.");
const server = createServer(
  connectNodeAdapter({
    routes(router) {
      router.service(IdentityService, {
        getSelfStatus(_request, context) {
          if (context.requestHeader.get("authorization") !== "Bearer sdk-fixture") {
            throw new ConnectError("Authentication required", Code.Unauthenticated);
          }
          return {
            status: {
              account: { accountId: "sdk-fixture", authorityIncarnation: "test-1" },
              consumerId: "external-sdk-consumer",
              eligibility: AccountEligibility.ACTIVE,
              accountRevision: 9_007_199_254_740_993n,
            },
          };
        },
      });
    },
  }),
);
try {
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address !== null && typeof address === "object");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  const client = createClient(
    IdentityService,
    createConnectTransport({
      baseUrl,
      httpVersion: "1.1",
    }),
  );
  await assert.rejects(
    client.getSelfStatus({}, { timeoutMs: 5_000 }),
    (error: unknown) => error instanceof ConnectError && error.code === Code.Unauthenticated,
  );
  const response = await client.getSelfStatus(
    {},
    {
      headers: { authorization: "Bearer sdk-fixture" },
      timeoutMs: 5_000,
    },
  );
  assert.equal(response.status?.accountRevision, 9_007_199_254_740_993n);
  assert.equal(response.status.eligibility, AccountEligibility.ACTIVE);
  assert.equal(response.status.observedAt, undefined);
  const go = await execute("go", ["run", "-mod=readonly", ".", baseUrl], {
    cwd: goConsumer,
    timeout: 180_000,
    maxBuffer: 1_048_576,
  });
  assert.equal(go.stdout.trim(), "Go SDK service success and typed refusal passed.");
  process.stdout.write("TypeScript and Go SDK service consumers passed.\n");
} finally {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => (error === undefined ? resolve() : reject(error)));
    server.closeAllConnections();
  });
}
```

<!-- /sdk-example:service-consumer -->

This is a test example, not code to copy into the product SDK. The qualification
runner supplies the exact native tools, installed contract and Go consumer.
For your service, use its owned semantic vectors and real endpoint: request
identity, errors, large numbers, optional values, deadlines and resource lifetime
where applicable. A generated client's successful compilation does not prove
those semantics.

## Native: use the native owner's binding and packaging tools

Keep the implemented native component as the owner. The bounded reference uses
the exact upstream UniFFI arithmetic component and local generator, then calls
the actual Rust dynamic library through Python. The native workflow records the
Rust toolchain, UniFFI commit, platform and Python interpreter. Two independent
binding generations must match before installing the binding and native library
into an isolated Python environment and testing success and typed failure.

For your selected UniFFI component the native sequence is `cargo build --locked`,
the pinned `uniffi-bindgen` invocation for the needed language, and your native
package tool. `sdk:check` delegates to these existing commands and actual installed
calls. Ship the target's native library with the binding; a `.py` file alone is
not an installable native SDK. Ordinary users should consume the finished native
artifact without installing your Rust compiler or Foundation.

This reference qualifies Linux x64 and a scalar Rust/Python binding only. It does
not prove a wheel release, Windows/macOS/mobile, callbacks, owned handles,
concurrency, cancellation or binary interchangeability between targets.

## Add another language without changing Foundation

1. Select an existing supported generator for the **same owned contract**.
   For a service this may be another Buf/Connect local plugin; for a native
   component it must support the chosen ABI and target. For an ordinary library,
   choose an actual implementation/binding boundary before promising a language.
2. Add its exact tool and dependency locks to the owner repository. Keep the new
   generated leaf set, handwritten facade and language-native package distinct.
3. Extend the existing native generation/check script. The directory comparator
   is language-neutral and needs no language enum, central plugin registration
   or new Foundation release.
4. In a clean external consumer, install the real artifact, compile and call it.
   Run shared semantic vectors plus language-specific errors, data conversion and
   resource-lifetime cases. Include one actual rejecting control.
5. Only then add that exact language/runtime/platform to the supported matrix.
   The existence of an upstream plugin alone is not supported SDK evidence.

Use the existing release checks and package registry for each language. Keep the
compatibility envelope, deprecation/migration path and released artifacts with
the SDK owner. SDK Growth authority remains a separate opt-in engineering
capability; this guide does not activate a dormant profile.

## Reproduce the maintained evidence

| Profile         | Existing qualification entry                                                            | Evidence boundary                                                                                                          |
| --------------- | --------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| Library/tooling | Complete native package CI, including `packed consumer E2E` and `authority scaffolding` | Actual installed public package, documentation example strict compilation, API/exports/closure and native library scaffold |
| Service         | `SDK generation qualification` workflow, `native-sdk-generation` job                    | Pinned Identity TS/Go generation, drift rejection and external TS/Go loopback service consumers                            |
| Native          | Same workflow, `native-rust-python-sdk` job                                             | Pinned native build, independent binding generations, isolated Python import and actual success/error calls                |

The workflow provisions its listed native tools; its scripts fail when those
prerequisites are missing. See the [delivery record](../development/sdk-engineering-delivery-plan.md)
for actual source revisions and completed runs. Planned or running jobs are not
PASS. Production service policy, native distribution and an SDK consumer's own
adoption remain separately qualified by their owners.
