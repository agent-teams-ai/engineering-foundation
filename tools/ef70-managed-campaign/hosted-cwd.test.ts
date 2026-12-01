import assert from "node:assert/strict";
import test from "node:test";
import { hostedCwd } from "./hosted-cwd.ts";

type Dependencies = NonNullable<Parameters<typeof hostedCwd>[1]>;
type Request = Parameters<Dependencies["run"]>[0];
type Result = ReturnType<Dependencies["run"]>;
const pid = 1234;
const enabled = {
  EF70_HOSTED_CWD_READLINK: "1",
  GITHUB_ACTIONS: "true",
  RUNNER_ENVIRONMENT: "github-hosted",
  GITHUB_EVENT_NAME: "push",
  GITHUB_REPOSITORY: "agent-teams-ai/engineering-foundation",
  GITHUB_REPOSITORY_ID: "1316243988",
  GITHUB_REF: "refs/heads/prep/ef70-controller-0101",
};
const binaries = ["/usr/bin/sudo", "/usr/bin/timeout", "/usr/bin/readlink"];
const corrective = {
  ...enabled,
  GITHUB_REPOSITORY: "agent-teams-ai/extension-foundation",
  GITHUB_REPOSITORY_ID: "1333298097",
  GITHUB_REF: "refs/heads/test/ef70-current-source-restore-20261129",
  GITHUB_WORKFLOW_REF:
    "agent-teams-ai/extension-foundation/.github/workflows/ef70-current-source-restore.yml@refs/heads/test/ef70-current-source-restore-20261129",
  GITHUB_JOB: "restore-current",
  GITHUB_SHA: "a".repeat(40),
  GITHUB_WORKFLOW_SHA: "a".repeat(40),
};

function returned(overrides: Partial<Result> = {}): Result {
  return {
    pid: 4321,
    status: 0,
    signal: null,
    error: null,
    stdout: Buffer.from("/outside\0"),
    stderr: Buffer.alloc(0),
    ...overrides,
  };
}
function fault(code: string): Error & { readonly code: string } {
  return Object.assign(new Error("Synthetic " + code), { code });
}
function fixture(overrides: Partial<Dependencies> = {}) {
  const inspected: string[] = [];
  const requests: Request[] = [];
  const dependencies: Dependencies = {
    platform: "linux",
    environment: enabled,
    effectiveUid: () => 1001,
    ...overrides,
    directoryUid: (selected) => {
      inspected.push("/proc/" + selected);
      return overrides.directoryUid?.(selected) ?? 1001;
    },
    binary: (path) => {
      inspected.push(path);
      return (
        overrides.binary?.(path) ?? {
          canonical: path,
          regular: true,
          uid: 0,
          mode: path === "/usr/bin/sudo" ? 0o104755 : 0o100755,
        }
      );
    },
    run: (request) => {
      requests.push(request);
      return overrides.run?.(request) ?? returned();
    },
  };
  return { dependencies, inspected, requests };
}

test("hosted cwd is disabled without the exact opt-in and performs no source or command access", () => {
  for (const flag of [undefined, "0", "true", "01"]) {
    const f = fixture({ environment: { ...enabled, EF70_HOSTED_CWD_READLINK: flag } });
    const observed = hostedCwd(pid, f.dependencies);
    assert.equal(observed.outcome, "disabled");
    assert.equal(observed.attempted, false);
    assert.deepEqual(observed.command, []);
    assert.deepEqual(f.inspected, []);
    assert.deepEqual(f.requests, []);
    assert.equal(Object.isFrozen(observed), true);
    assert.equal(Object.isFrozen(observed.command), true);
  }
});

test("hosted cwd refuses invalid PIDs before source access or subprocess construction", () => {
  for (const value of [0, -1, 1.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    const f = fixture();
    const observed = hostedCwd(value, f.dependencies);
    assert.equal(observed.outcome, "refused");
    assert.equal(observed.error?.code, "INVALID_PID");
    assert.equal(observed.attempted, false);
    assert.deepEqual(f.inspected, []);
    assert.deepEqual(f.requests, []);
  }
});

test("hosted cwd refuses other operating systems, hosts, events and repository bindings", () => {
  const cases: Partial<Dependencies>[] = [
    { platform: "darwin" },
    { environment: { ...enabled, GITHUB_ACTIONS: "false" } },
    { environment: { ...enabled, RUNNER_ENVIRONMENT: "self-hosted" } },
    { environment: { ...enabled, GITHUB_EVENT_NAME: "pull_request" } },
    { environment: { ...enabled, GITHUB_REPOSITORY: "foreign/engineering-foundation" } },
    { environment: { ...enabled, GITHUB_REPOSITORY_ID: "1333298097" } },
    { environment: { ...enabled, GITHUB_REF: "refs/heads/main" } },
    { environment: { ...enabled, GITHUB_REF: "refs/heads/test/ef70-managed-campaign" } },
    { environment: { ...enabled, GITHUB_REF: "refs/pull/70/merge" } },
    {
      environment: {
        ...enabled,
        GITHUB_REPOSITORY: "agent-teams-ai/extension-foundation",
        GITHUB_REPOSITORY_ID: "1333298097",
      },
    },
  ];
  for (const value of cases) {
    const f = fixture(value);
    const observed = hostedCwd(pid, f.dependencies);
    assert.equal(observed.outcome, "refused");
    assert.equal(observed.error?.code, "INELIGIBLE_HOST");
    assert.equal(observed.attempted, false);
    assert.deepEqual(f.inspected, []);
    assert.deepEqual(f.requests, []);
  }
});

test("hosted cwd preserves admission for the three producer branches and the selected EF branch", () => {
  const environments = [
    enabled,
    ...["canonical-adoption", "committed-recovery"].map((branch) => ({
      ...enabled,
      GITHUB_REF: "refs/heads/test/ef70-" + branch,
    })),
    {
      ...enabled,
      GITHUB_REPOSITORY: "agent-teams-ai/extension-foundation",
      GITHUB_REPOSITORY_ID: "1333298097",
      GITHUB_REF: "refs/heads/docs/coordinated-module-foundation-20261126",
    },
  ];
  for (const environment of environments) {
    const f = fixture({ environment });
    const observed = hostedCwd(pid, f.dependencies);
    assert.equal(observed.outcome, "observed");
    assert.equal(f.requests.length, 1);
    assert.deepEqual(f.inspected, ["/proc/1234", ...binaries]);
  }
});

test("hosted cwd admits the exact corrective diagnostic job and matching immutable workflow source", () => {
  const f = fixture({ environment: corrective });
  const observed = hostedCwd(pid, f.dependencies);
  assert.equal(observed.outcome, "observed");
  assert.equal(observed.custody, "completed");
  assert.equal(f.requests.length, 1);
  assert.deepEqual(f.inspected, ["/proc/1234", ...binaries]);
  assert.deepEqual(f.requests[0]?.args, [
    "-n",
    "--",
    "/usr/bin/timeout",
    "--signal=KILL",
    "2s",
    "/usr/bin/readlink",
    "--zero",
    "--",
    "/proc/1234/cwd",
  ]);
  assert.deepEqual(f.requests[0]?.env, { PATH: "/usr/bin:/bin", LANG: "C", LC_ALL: "C" });
});

test("hosted cwd refuses corrective diagnostic identity near misses before native access", () => {
  const cases: Readonly<Record<string, string | undefined>>[] = [
    { GITHUB_ACTIONS: "false" },
    { RUNNER_ENVIRONMENT: "self-hosted" },
    { GITHUB_EVENT_NAME: "pull_request" },
    { GITHUB_EVENT_NAME: "workflow_dispatch" },
    { GITHUB_REPOSITORY: "foreign/extension-foundation" },
    { GITHUB_REPOSITORY_ID: "1316243988" },
    {
      GITHUB_REPOSITORY: "agent-teams-ai/engineering-foundation",
      GITHUB_REPOSITORY_ID: "1316243988",
    },
    { GITHUB_REF: "refs/heads/main" },
    { GITHUB_REF: "refs/heads/test/ef70-current-source-restore-20261129-other" },
    { GITHUB_REF: "refs/tags/test/ef70-current-source-restore-20261129" },
    { GITHUB_REF: "refs/pull/70/merge" },
    { GITHUB_WORKFLOW_REF: undefined },
    { GITHUB_WORKFLOW_REF: corrective.GITHUB_WORKFLOW_REF + "-other" },
    {
      GITHUB_WORKFLOW_REF: corrective.GITHUB_WORKFLOW_REF.replace(
        "ef70-current-source-restore.yml",
        "other.yml",
      ),
    },
    { GITHUB_JOB: undefined },
    { GITHUB_JOB: "other" },
    { GITHUB_JOB: "restore-current-copy" },
    { GITHUB_SHA: undefined, GITHUB_WORKFLOW_SHA: undefined },
    { GITHUB_SHA: "0".repeat(40), GITHUB_WORKFLOW_SHA: "0".repeat(40) },
    { GITHUB_SHA: "a".repeat(39), GITHUB_WORKFLOW_SHA: "a".repeat(39) },
    { GITHUB_SHA: "g".repeat(40), GITHUB_WORKFLOW_SHA: "g".repeat(40) },
    { GITHUB_SHA: "A".repeat(40), GITHUB_WORKFLOW_SHA: "A".repeat(40) },
    { GITHUB_SHA: "a".repeat(40) + "\n", GITHUB_WORKFLOW_SHA: "a".repeat(40) + "\n" },
    { GITHUB_WORKFLOW_SHA: undefined },
    { GITHUB_WORKFLOW_SHA: "b".repeat(40) },
  ];
  for (const changed of cases) {
    const f = fixture({ environment: { ...corrective, ...changed } });
    const observed = hostedCwd(pid, f.dependencies);
    assert.equal(observed.outcome, "refused", JSON.stringify(changed));
    assert.equal(observed.error?.code, "INELIGIBLE_HOST", JSON.stringify(changed));
    assert.equal(observed.attempted, false);
    assert.equal(observed.custody, "not-attempted");
    assert.deepEqual(f.inspected, []);
    assert.deepEqual(f.requests, []);
  }
});

test("hosted cwd corrective diagnostic retains opt-in, OS, target UID and binary restrictions", () => {
  const disabled = fixture({
    environment: { ...corrective, EF70_HOSTED_CWD_READLINK: "0" },
  });
  assert.equal(hostedCwd(pid, disabled.dependencies).outcome, "disabled");
  assert.deepEqual(disabled.inspected, []);
  assert.deepEqual(disabled.requests, []);
  const cases: readonly [Partial<Dependencies>, string][] = [
    [{ platform: "darwin" }, "INELIGIBLE_HOST"],
    [{ directoryUid: () => 2002 }, "UID_SCOPE"],
    [
      { binary: (path) => ({ canonical: path, regular: true, uid: 1001, mode: 0o100755 }) },
      "UNSAFE_BINARY",
    ],
  ];
  for (const [changed, code] of cases) {
    const f = fixture({ environment: corrective, ...changed });
    const observed = hostedCwd(pid, f.dependencies);
    assert.equal(observed.outcome, "refused");
    assert.equal(observed.error?.code, code);
    assert.equal(observed.attempted, false);
    assert.deepEqual(f.requests, []);
  }
});

test("hosted cwd corrective diagnostic preserves uncertain timeout custody and complete raw failure", () => {
  const f = fixture({
    environment: corrective,
    run: () =>
      returned({
        status: 124,
        stdout: Buffer.from("/outside\0"),
        stderr: Buffer.from("timeout\n"),
      }),
  });
  const observed = hostedCwd(pid, f.dependencies);
  assert.equal(observed.outcome, "refused");
  assert.equal(observed.attempted, true);
  assert.equal(observed.custody, "uncertain");
  assert.equal(observed.error?.code, "COMMAND_FAILED");
  assert.equal(observed.rawStreams?.stdout.base64, Buffer.from("/outside\0").toString("base64"));
  assert.equal(observed.rawStreams?.stderr.base64, Buffer.from("timeout\n").toString("base64"));
  assert.equal("cwd" in observed, false);
});

test("hosted cwd refuses a foreign or unobservable effective UID before privilege", () => {
  const unavailableUid = new Map<string, number>();
  for (const value of [
    { directoryUid: () => 2002 },
    { effectiveUid: () => unavailableUid.get("effective") },
    { effectiveUid: () => NaN },
  ]) {
    const f = fixture(value);
    const observed = hostedCwd(pid, f.dependencies);
    assert.equal(observed.outcome, "refused");
    assert.equal(observed.error?.code, "UID_SCOPE");
    assert.equal(observed.attempted, false);
    assert.deepEqual(f.requests, []);
    assert.equal(
      f.inspected.some((path) => path.startsWith("/usr/")),
      false,
    );
  }
});

test("hosted cwd refuses disappearing proc identity without inferring cwd absence", () => {
  const f = fixture({
    directoryUid: () => {
      throw fault("ENOENT");
    },
  });
  const observed = hostedCwd(pid, f.dependencies);
  assert.equal(observed.outcome, "refused");
  assert.equal(observed.error?.code, "ENOENT");
  assert.equal(observed.attempted, false);
  assert.equal("cwd" in observed, false);
  assert.deepEqual(f.requests, []);
});

test("hosted cwd independently validates canonical root-owned regular safe-mode system binaries", () => {
  for (const selected of binaries) {
    for (const invalid of [
      { canonical: "/elsewhere/readlink" },
      { regular: false },
      { uid: 1001 },
      { mode: 0o100775 },
      { mode: 0o100757 },
    ]) {
      const f = fixture({
        binary: (path) => ({
          canonical: path,
          regular: true,
          uid: 0,
          mode: 0o100755,
          ...(path === selected ? invalid : {}),
        }),
      });
      const observed = hostedCwd(pid, f.dependencies);
      assert.equal(observed.outcome, "refused");
      assert.equal(observed.error?.code, "UNSAFE_BINARY");
      assert.equal(observed.attempted, false);
      assert.deepEqual(f.requests, []);
    }
  }
});

test("hosted cwd missing system capability remains refused without a subprocess", () => {
  const f = fixture({
    binary: () => {
      throw fault("ENOENT");
    },
  });
  const observed = hostedCwd(pid, f.dependencies);
  assert.equal(observed.outcome, "refused");
  assert.equal(observed.error?.code, "ENOENT");
  assert.equal(observed.attempted, false);
  assert.deepEqual(f.requests, []);
});

test("hosted cwd uses the fixed token-free bounded command and preserves path bytes", () => {
  const cwd = "/outside/space name\nline (deleted)";
  const f = fixture({
    environment: {
      ...enabled,
      GITHUB_TOKEN: "must-not-pass",
      HOME: "/private/home",
      NPM_TOKEN: "secret",
    },
    run: () => returned({ stdout: Buffer.from(cwd + "\0"), stderr: Buffer.from("diagnostic\n") }),
  });
  const observed = hostedCwd(pid, f.dependencies);
  const expected = [
    "-n",
    "--",
    "/usr/bin/timeout",
    "--signal=KILL",
    "2s",
    "/usr/bin/readlink",
    "--zero",
    "--",
    "/proc/1234/cwd",
  ];
  assert.deepEqual(f.requests, [
    {
      executable: "/usr/bin/sudo",
      args: expected,
      cwd: "/",
      env: { PATH: "/usr/bin:/bin", LANG: "C", LC_ALL: "C" },
      timeoutMs: 3000,
      maximumBytes: 65536,
      killSignal: "SIGKILL",
    },
  ]);
  assert.equal(observed.outcome, "observed");
  assert.equal(observed.cwd, cwd);
  assert.deepEqual(observed.command, ["/usr/bin/sudo", ...expected]);
  assert.equal(observed.stdoutBytes, Buffer.byteLength(cwd) + 1);
  assert.equal(observed.stderrBytes, 11);
  assert.equal(observed.stderrPreviewBase64, Buffer.from("diagnostic\n").toString("base64"));
  assert.equal(observed.stderrPreviewTruncated, false);
  assert.equal(observed.error, null);
  const actual = f.requests[0];
  assert(actual !== undefined);
  for (const value of [
    actual,
    actual.args,
    actual.env,
    observed,
    observed.command,
    observed.limits,
  ]) {
    assert.equal(Object.isFrozen(value), true);
  }
});

test("hosted cwd retains a bounded byte-exact stderr preview for a failed OS command", () => {
  const stderr = Buffer.concat([
    Buffer.from("sudo: synthetic capability refusal\n"),
    Buffer.alloc(5000, 255),
  ]);
  const f = fixture({ run: () => returned({ status: 1, stderr }) });
  const observed = hostedCwd(pid, f.dependencies);
  assert.equal(observed.outcome, "refused");
  assert.equal(observed.stderrBytes, stderr.byteLength);
  assert.equal(observed.stderrPreviewBase64, stderr.subarray(0, 4096).toString("base64"));
  assert.equal(observed.stderrPreviewTruncated, true);
  assert.deepEqual(observed.limits, {
    innerTimeoutSeconds: 2,
    outerTimeoutMs: 3000,
    maximumBytesPerStream: 65536,
    stderrPreviewBytes: 4096,
    killSignal: "SIGKILL",
  });
  assert.equal("cwd" in observed, false);
});

test("hosted cwd rejects nonzero timeout statuses and signals even with a valid partial path", () => {
  for (const result of [
    returned({ status: 1 }),
    returned({ status: 124 }),
    returned({ status: 137 }),
    returned({ status: null, signal: "SIGKILL" }),
    returned({ signal: "SIGTERM" }),
    returned({ error: fault("ETIMEDOUT") }),
    returned({ error: fault("ENOBUFS") }),
  ]) {
    const f = fixture({ run: () => result });
    const observed = hostedCwd(pid, f.dependencies);
    assert.equal(observed.outcome, "refused");
    assert.equal(observed.attempted, true);
    assert.equal(observed.status, result.status);
    assert.equal(observed.signal, result.signal);
    assert.equal("cwd" in observed, false);
    assert.equal(Object.isFrozen(observed.error), true);
  }
});

test("hosted cwd retains a thrown transport failure as an attempted refusal", () => {
  const f = fixture({
    run: () => {
      throw fault("EACCES");
    },
  });
  const observed = hostedCwd(pid, f.dependencies);
  assert.equal(observed.outcome, "refused");
  assert.equal(observed.attempted, true);
  assert.equal(observed.error?.code, "EACCES");
  assert.equal(observed.status, null);
  assert.equal("cwd" in observed, false);
});

test("hosted cwd enforces both stream byte bounds independently", () => {
  for (const result of [
    returned({ stdout: Buffer.alloc(65537, 47) }),
    returned({ stderr: Buffer.alloc(65537, 120) }),
  ]) {
    const f = fixture({ run: () => result });
    const observed = hostedCwd(pid, f.dependencies);
    assert.equal(observed.outcome, "refused");
    assert.equal(observed.error?.code, "OUTPUT_BOUND");
    assert.equal(observed.stdoutBytes, result.stdout.byteLength);
    assert.equal(observed.stderrBytes, result.stderr.byteLength);
  }
});

test("hosted cwd rejects malformed framing, relative output, BOM and invalid UTF-8", () => {
  const outputs = [
    Buffer.alloc(0),
    Buffer.from("\0"),
    Buffer.from("/path"),
    Buffer.from("/a\0/b\0"),
    Buffer.from("relative\0"),
    Buffer.from("\ufeff/path\0"),
    Buffer.from([47, 255, 0]),
  ];
  for (const stdout of outputs) {
    const f = fixture({ run: () => returned({ stdout }) });
    const observed = hostedCwd(pid, f.dependencies);
    assert.equal(observed.outcome, "refused");
    assert.equal(observed.attempted, true);
    assert.equal("cwd" in observed, false);
  }
});

test("hosted cwd accepts a NUL-terminated root and preserves a trailing newline", () => {
  for (const cwd of ["/", "/outside\n"]) {
    const f = fixture({ run: () => returned({ stdout: Buffer.from(cwd + "\0") }) });
    const observed = hostedCwd(pid, f.dependencies);
    assert.equal(observed.outcome, "observed");
    assert.equal(observed.cwd, cwd);
  }
});
