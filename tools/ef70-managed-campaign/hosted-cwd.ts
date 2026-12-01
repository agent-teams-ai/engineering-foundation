import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { lstatSync, realpathSync } from "node:fs";
import { TextDecoder } from "node:util";

interface BinarySource {
  readonly canonical: string;
  readonly regular: boolean;
  readonly uid: number;
  readonly mode: number;
}
interface ReadlinkRequest {
  readonly executable: string;
  readonly args: readonly string[];
  readonly cwd: "/";
  readonly env: Readonly<Record<string, string>>;
  readonly timeoutMs: number;
  readonly maximumBytes: number;
  readonly killSignal: "SIGKILL";
}
interface ReadlinkResult {
  readonly pid: number | null;
  readonly status: number | null;
  readonly signal: string | null;
  readonly error: unknown;
  readonly stdout: Uint8Array;
  readonly stderr: Uint8Array;
}
interface HostedCwdDependencies {
  readonly platform: string;
  readonly environment: Readonly<Record<string, string | undefined>>;
  effectiveUid(): number | undefined;
  directoryUid(pid: number): number;
  binary(path: string): BinarySource;
  run(request: ReadlinkRequest): ReadlinkResult;
}
interface Failure {
  readonly code: string;
  readonly message: string;
}
interface RawStream {
  readonly observedBytes: number;
  readonly capturedBytes: number;
  readonly base64: string;
  readonly capturedSha256: string;
  readonly truncated: boolean;
}
export interface HostedCwdObservation {
  readonly outcome: "disabled" | "refused" | "observed";
  readonly attempted: boolean;
  readonly pid: number | null;
  readonly custody: "not-attempted" | "completed" | "uncertain";
  readonly rawStreams: Readonly<{ stdout: RawStream; stderr: RawStream }> | null;
  readonly command: readonly string[];
  readonly status: number | null;
  readonly signal: string | null;
  readonly error: Failure | null;
  readonly transportError: Failure | null;
  readonly stdoutBytes: number;
  readonly stderrBytes: number;
  readonly stderrPreviewBase64: string;
  readonly stderrPreviewTruncated: boolean;
  readonly limits: Readonly<{
    innerTimeoutSeconds: number;
    outerTimeoutMs: number;
    maximumBytesPerStream: number;
    stderrPreviewBytes: number;
    killSignal: "SIGKILL";
  }>;
  readonly cwd?: string;
  readonly scope: string;
}
export type CwdReadResult = Pick<HostedCwdObservation, "outcome" | "cwd"> &
  Partial<Omit<HostedCwdObservation, "outcome" | "cwd">>;

const maximumBytes = 64 * 1024;
const limits = Object.freeze({
  innerTimeoutSeconds: 2,
  outerTimeoutMs: 3_000,
  maximumBytesPerStream: maximumBytes,
  stderrPreviewBytes: 4 * 1024,
  killSignal: "SIGKILL" as const,
});
const systemBinaries = ["/usr/bin/sudo", "/usr/bin/timeout", "/usr/bin/readlink"] as const;
const childEnvironment = Object.freeze({ PATH: "/usr/bin:/bin", LANG: "C", LC_ALL: "C" });
const scope =
  "OS readlink observation only. Caller must recheck UID/PID/start; command timeout is not proof of descendant termination, complete stream closure or cwd absence.";

const native: HostedCwdDependencies = {
  platform: process.platform,
  environment: process.env,
  effectiveUid: () => process.geteuid?.(),
  directoryUid: (pid) => lstatSync("/proc/" + pid).uid,
  binary: (path) => {
    const source = lstatSync(path);
    return {
      canonical: realpathSync(path),
      regular: source.isFile(),
      uid: source.uid,
      mode: source.mode,
    };
  },
  run: (request) => {
    const result = spawnSync(request.executable, request.args, {
      cwd: request.cwd,
      env: request.env,
      shell: false,
      stdio: ["ignore", "pipe", "pipe"],
      encoding: "buffer",
      timeout: request.timeoutMs,
      maxBuffer: request.maximumBytes,
      killSignal: request.killSignal,
    });
    return {
      pid: result.pid ?? null,
      status: result.status,
      signal: result.signal,
      error: result.error ?? null,
      stdout: result.stdout ?? Buffer.alloc(0),
      stderr: result.stderr ?? Buffer.alloc(0),
    };
  },
};

function initial(): HostedCwdObservation {
  return Object.freeze({
    outcome: "disabled",
    attempted: false,
    pid: null,
    custody: "not-attempted",
    rawStreams: null,
    command: Object.freeze([]),
    status: null,
    signal: null,
    error: null,
    transportError: null,
    stdoutBytes: 0,
    stderrBytes: 0,
    stderrPreviewBase64: "",
    stderrPreviewTruncated: false,
    limits,
    scope,
  });
}
function rawStream(bytes: Uint8Array): RawStream {
  const captured = Buffer.from(bytes.subarray(0, maximumBytes));
  return Object.freeze({
    observedBytes: bytes.byteLength,
    capturedBytes: captured.byteLength,
    base64: captured.toString("base64"),
    capturedSha256: createHash("sha256").update(captured).digest("hex"),
    truncated: captured.byteLength !== bytes.byteLength,
  });
}
function commandCustody(result: ReadlinkResult): HostedCwdObservation["custody"] {
  return result.pid !== null &&
    Number.isSafeInteger(result.pid) &&
    result.pid > 0 &&
    result.error === null &&
    result.signal === null &&
    result.status !== null &&
    Number.isSafeInteger(result.status) &&
    result.status >= 0 &&
    result.status <= 255 &&
    ![124, 125, 137].includes(result.status) &&
    result.stdout.byteLength <= maximumBytes &&
    result.stderr.byteLength <= maximumBytes
    ? "completed"
    : "uncertain";
}
function refuse(
  observed: HostedCwdObservation,
  code: string,
  message: string,
): HostedCwdObservation {
  return Object.freeze({
    ...observed,
    outcome: "refused",
    error: Object.freeze({ code, message }),
  });
}
function errorDetail(error: unknown): Failure {
  const code = error instanceof Error && "code" in error ? error.code : undefined;
  return Object.freeze({
    code: typeof code === "string" && /^[A-Z0-9_]{1,48}$/u.test(code) ? code : "READLINK_ERROR",
    message:
      error instanceof Error ? error.message.slice(0, 1024) : "OS readlink observation failed",
  });
}
function failure(observed: HostedCwdObservation, error: unknown): HostedCwdObservation {
  const detail = errorDetail(error);
  return refuse(observed, detail.code, detail.message);
}
function eligible(dependencies: HostedCwdDependencies): boolean {
  const e = dependencies.environment;
  if (
    dependencies.platform !== "linux" ||
    e["GITHUB_ACTIONS"] !== "true" ||
    e["RUNNER_ENVIRONMENT"] !== "github-hosted" ||
    e["GITHUB_EVENT_NAME"] !== "push"
  ) {
    return false;
  }
  if (
    e["GITHUB_REPOSITORY"] === "agent-teams-ai/extension-foundation" &&
    e["GITHUB_REPOSITORY_ID"] === "1333298097"
  ) {
    if (e["GITHUB_REF"] === "refs/heads/docs/coordinated-module-foundation-20261126") {
      return true;
    }
    const revision = e["GITHUB_SHA"];
    return (
      e["GITHUB_REF"] === "refs/heads/test/ef70-current-source-restore-20261129" &&
      e["GITHUB_WORKFLOW_REF"] ===
        "agent-teams-ai/extension-foundation/.github/workflows/ef70-current-source-restore.yml@refs/heads/test/ef70-current-source-restore-20261129" &&
      e["GITHUB_JOB"] === "restore-current" &&
      typeof revision === "string" &&
      revision.length === 40 &&
      /^(?!0{40}$)[0-9a-f]{40}$/u.test(revision) &&
      e["GITHUB_WORKFLOW_SHA"] === revision
    );
  }
  return (
    e["GITHUB_REPOSITORY"] === "agent-teams-ai/engineering-foundation" &&
    e["GITHUB_REPOSITORY_ID"] === "1316243988" &&
    [
      "refs/heads/prep/ef70-controller-0101",
      "refs/heads/prep/ef70-followup-0101",
      "refs/heads/test/ef70-canonical-adoption",
      "refs/heads/test/ef70-committed-recovery",
    ].includes(e["GITHUB_REF"] ?? "")
  );
}
function readlinkRequest(pid: number): ReadlinkRequest {
  return Object.freeze({
    executable: "/usr/bin/sudo",
    args: Object.freeze([
      "-n",
      "--",
      "/usr/bin/timeout",
      "--signal=KILL",
      "2s",
      "/usr/bin/readlink",
      "--zero",
      "--",
      "/proc/" + pid + "/cwd",
    ]),
    cwd: "/",
    env: childEnvironment,
    timeoutMs: limits.outerTimeoutMs,
    maximumBytes,
    killSignal: "SIGKILL",
  });
}
function checkedOutput(
  observed: HostedCwdObservation,
  result: ReadlinkResult,
): HostedCwdObservation {
  if (result.stdout.byteLength > maximumBytes || result.stderr.byteLength > maximumBytes) {
    return refuse(observed, "OUTPUT_BOUND", "OS readlink output exceeded its byte bound");
  }
  if (result.error !== null && result.error !== undefined) {
    return failure(observed, result.error);
  }
  if (result.status !== 0 || result.signal !== null) {
    return refuse(
      observed,
      "COMMAND_FAILED",
      "OS readlink did not finish with zero exit and no signal",
    );
  }
  if (observed.custody !== "completed") {
    return refuse(observed, "UNKNOWN_CUSTODY", "OS readlink child completion is not established");
  }
  const bytes = result.stdout;
  if (bytes.byteLength < 2 || bytes.indexOf(0) !== bytes.byteLength - 1) {
    return refuse(
      observed,
      "MALFORMED_OUTPUT",
      "OS readlink must return exactly one NUL-terminated path",
    );
  }
  const cwd = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    bytes.subarray(0, -1),
  );
  if (!cwd.startsWith("/")) {
    return refuse(observed, "MALFORMED_OUTPUT", "OS readlink cwd must be absolute");
  }
  return Object.freeze({ ...observed, outcome: "observed", cwd });
}

function returnedCommand(
  observed: HostedCwdObservation,
  result: ReadlinkResult,
): HostedCwdObservation {
  return Object.freeze({
    ...observed,
    pid:
      result.pid !== null && Number.isSafeInteger(result.pid) && result.pid > 0 ? result.pid : null,
    custody: commandCustody(result),
    transportError:
      result.error === null || result.error === undefined ? null : errorDetail(result.error),
    rawStreams: Object.freeze({
      stdout: rawStream(result.stdout),
      stderr: rawStream(result.stderr),
    }),
    status: result.status,
    signal: result.signal,
    stdoutBytes: result.stdout.byteLength,
    stderrBytes: result.stderr.byteLength,
    stderrPreviewBase64: Buffer.from(result.stderr.subarray(0, limits.stderrPreviewBytes)).toString(
      "base64",
    ),
    stderrPreviewTruncated: result.stderr.byteLength > limits.stderrPreviewBytes,
  });
}

export function hostedCwd(
  pid: number,
  dependencies: HostedCwdDependencies = native,
  beforeCommand?: () => void,
): HostedCwdObservation {
  let observed = initial();
  if (dependencies.environment["EF70_HOSTED_CWD_READLINK"] !== "1") {
    return observed;
  }
  if (!Number.isSafeInteger(pid) || pid <= 0) {
    return refuse(observed, "INVALID_PID", "OS readlink requires a positive safe integer PID");
  }
  if (!eligible(dependencies)) {
    return refuse(
      observed,
      "INELIGIBLE_HOST",
      "OS readlink is restricted to the selected hosted workflows",
    );
  }
  const command = readlinkRequest(pid);
  observed = Object.freeze({
    ...observed,
    command: Object.freeze([command.executable, ...command.args]),
  });
  try {
    const uid = dependencies.effectiveUid();
    if (
      uid === undefined ||
      !Number.isSafeInteger(uid) ||
      uid < 0 ||
      dependencies.directoryUid(pid) !== uid
    ) {
      return refuse(
        observed,
        "UID_SCOPE",
        "OS readlink requires the caller's current effective UID",
      );
    }
    for (const path of systemBinaries) {
      const source = dependencies.binary(path);
      if (
        !source.regular ||
        source.uid !== 0 ||
        (source.mode & 0o022) !== 0 ||
        source.canonical !== path
      ) {
        return refuse(
          observed,
          "UNSAFE_BINARY",
          "OS readlink system binary is not admitted: " + path,
        );
      }
    }
    beforeCommand?.();
    observed = Object.freeze({ ...observed, attempted: true, custody: "uncertain" });
    const result = dependencies.run(command);
    observed = returnedCommand(observed, result);
    return checkedOutput(observed, result);
  } catch (error) {
    return failure(
      observed.attempted && observed.rawStreams === null
        ? Object.freeze({ ...observed, transportError: errorDetail(error) })
        : observed,
      error,
    );
  }
}
