import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import {
  effectiveUID,
  identity,
  nativeProcReader,
  procText,
  ProcLookupError,
  type ProcField,
  type ProcReader,
  type ProcessIdentity,
} from "./activation-proc-io.ts";

export interface ProcessAnchor extends ProcessIdentity {
  readonly effectiveUID: number;
}
interface ProcessFields {
  /** Set only when a coherent non-witness does not require sensitive environ observation. */
  readonly environmentScope?: "non-witness-no-environ";
  readonly executable: string;
  readonly cwd: string;
  readonly arguments: readonly string[];
  readonly selectedEnvironment: Readonly<Record<string, string>>;
}
export interface ProcessSample extends ProcessAnchor, ProcessFields {
  readonly observedAt: string;
}

/** The already captured original install invocation, not a new source of authority. */
export interface InstallerProcessSelection {
  readonly controllerPid: number;
  readonly executable: string;
  readonly cwd: string;
  readonly arguments: readonly string[];
}
export interface SampleFieldsEvidence {
  readonly environmentScope?: "non-witness-no-environ";
  readonly executable: string;
  readonly cwd: string;
  readonly argumentCount: number;
  readonly argumentBytes: number;
  readonly argumentsDigest: string;
  readonly argumentsEncoding: "json-array-utf8";
  readonly selectedEnvironment: Readonly<Record<string, string>>;
}
export interface SamplingObservation {
  readonly selected: ProcessIdentity;
  readonly disposition: "sample" | "absent" | "terminal" | "incoherent" | "refused";
  readonly phase: string;
  readonly identities: readonly {
    readonly phase: string;
    readonly current: ProcessIdentity | null;
  }[];
  readonly anchors: readonly { readonly phase: string; readonly current: ProcessAnchor }[];
  readonly passes: readonly SampleFieldsEvidence[];
  readonly lookupFailure?: { readonly field: ProcField; readonly code: string | null };
  readonly error?: string;
  readonly failures?: readonly Readonly<Record<string, unknown>>[];
  readonly sample?: ProcessSample;
}
const environmentKeys = ["pnpm_config_store_dir", "COREPACK_HOME", "COREPACK_ENABLE_NETWORK"];

function hash(value: string): string {
  return "sha256:" + createHash("sha256").update(value).digest("hex");
}
export function fieldEvidence(value: ProcessFields): SampleFieldsEvidence {
  const args = JSON.stringify(value.arguments);
  return {
    executable: value.executable,
    cwd: value.cwd,
    argumentCount: value.arguments.length,
    argumentBytes: Buffer.byteLength(args),
    argumentsDigest: hash(args),
    argumentsEncoding: "json-array-utf8",
    ...(value.environmentScope === undefined ? {} : { environmentScope: value.environmentScope }),
    selectedEnvironment: Object.fromEntries(
      environmentKeys
        .filter((key) => Object.hasOwn(value.selectedEnvironment, key))
        .map((key) => [key, value.selectedEnvironment[key]!]),
    ),
  };
}
function failureEvidence(error: unknown): readonly Readonly<Record<string, unknown>>[] {
  const errors: readonly unknown[] = error instanceof AggregateError ? error.errors : [error];
  if (errors.length > 4) {
    throw new Error("Process failure diagnostics exceed their explicit bound.");
  }
  return errors.map((cause) => {
    if (cause instanceof ProcLookupError) {
      return { kind: "proc-lookup", pid: cause.pid, field: cause.field, code: cause.code };
    }
    const code =
      cause instanceof Error && "code" in cause && typeof cause.code === "string"
        ? cause.code
        : null;
    return { kind: cause instanceof Error ? cause.name : "unknown", code };
  });
}
function lineage(left: ProcessIdentity, right: ProcessIdentity): boolean {
  return (
    left.pid === right.pid &&
    left.start === right.start &&
    left.ppid === right.ppid &&
    left.pgid === right.pgid &&
    left.session === right.session
  );
}
function sameAnchor(left: ProcessAnchor, right: ProcessAnchor): boolean {
  return lineage(left, right) && left.effectiveUID === right.effectiveUID;
}
function path(bytes: Buffer, field: "exe" | "cwd"): string {
  const value = procText(bytes, field);
  if (!isAbsolute(value) || /[\0\r\n]/u.test(value)) {
    throw new Error("Process " + field + " is not an admitted absolute kernel path.");
  }
  // A literal " (deleted)" target is retained. It never becomes a configured path.
  return value;
}
function argumentsFrom(bytes: Buffer): readonly string[] {
  const args = procText(bytes, "cmdline");
  if (args.length > 0 && !args.endsWith("\0")) {
    throw new Error("Process NUL-delimited argv observation is incomplete.");
  }
  // Preserve empty arguments; dropping them could fabricate the exact install argv.
  return args.length === 0 ? [] : args.slice(0, -1).split("\0");
}
function environmentFrom(bytes: Buffer): Readonly<Record<string, string>> {
  const env = procText(bytes, "environ");
  const selectedEnvironment: Record<string, string> = {};
  for (const entry of env.split("\0")) {
    const equals = entry.indexOf("=");
    if (equals < 0) {
      continue;
    }
    const key = entry.slice(0, equals);
    if (environmentKeys.includes(key)) {
      if (Object.hasOwn(selectedEnvironment, key)) {
        throw new Error("Process selected environment contains an ambiguous key.");
      }
      const value = entry.slice(equals + 1);
      if (Buffer.byteLength(value) > 16 * 1024 || /[\r\n]/u.test(value)) {
        throw new Error("Process selected environment exceeds its diagnostic bound.");
      }
      selectedEnvironment[key] = value;
    }
  }
  return Object.fromEntries(
    environmentKeys
      .filter((key) => Object.hasOwn(selectedEnvironment, key))
      .map((key) => [key, selectedEnvironment[key]!]),
  );
}

function isPotentialInstaller(
  process: ProcessAnchor,
  argv: readonly string[],
  executable: string,
  cwd: string,
  expected: InstallerProcessSelection,
): boolean {
  return (
    process.ppid === expected.controllerPid &&
    process.pgid === expected.controllerPid &&
    process.session === expected.controllerPid &&
    executable === expected.executable &&
    cwd === expected.cwd &&
    JSON.stringify(argv) === JSON.stringify(expected.arguments)
  );
}

class ProcessSampling {
  private readonly selected: ProcessIdentity;
  private readonly reader: ProcReader;
  private readonly installer: InstallerProcessSelection | undefined;
  private readonly identities: { phase: string; current: ProcessIdentity | null }[] = [];
  private readonly anchors: { phase: string; current: ProcessAnchor }[] = [];
  private readonly passes: SampleFieldsEvidence[] = [];
  private phase = "selection";
  private disposition: SamplingObservation["disposition"] = "refused";
  private lookupFailure: SamplingObservation["lookupFailure"];

  constructor(
    selected: ProcessIdentity,
    reader: ProcReader,
    installer?: InstallerProcessSelection,
  ) {
    this.selected = { ...selected };
    this.reader = reader;
    this.installer = installer;
  }
  observation(
    value?: ProcessSample,
    error?: string,
    failures?: SamplingObservation["failures"],
  ): SamplingObservation {
    return {
      selected: this.selected,
      disposition: this.disposition,
      phase: this.phase,
      identities: this.identities,
      anchors: this.anchors,
      passes: this.passes,
      ...(this.lookupFailure === undefined ? {} : { lookupFailure: this.lookupFailure }),
      ...(error === undefined ? {} : { error }),
      ...(failures === undefined ? {} : { failures }),
      ...(value === undefined ? {} : { sample: value }),
    };
  }
  refused(error: unknown): SamplingObservation {
    this.disposition = "refused";
    return this.observation(
      undefined,
      error instanceof Error ? error.message : "Unknown process sampling error.",
      failureEvidence(error),
    );
  }
  private fresh(label: string): ProcessIdentity | undefined {
    this.phase = label;
    const current = identity(this.selected.pid, this.reader);
    this.identities.push({ phase: this.phase, current: current ?? null });
    if (current === undefined) {
      this.disposition = "absent";
      return undefined;
    }
    if (current.pid !== this.selected.pid || current.start !== this.selected.start) {
      throw new Error("Selected process identity was replaced; the binding is refused.");
    }
    if (current.state === "Z" || current.state === "X") {
      this.disposition = "terminal";
      return undefined;
    }
    return current;
  }
  private read(field: ProcField): Buffer | undefined {
    this.phase = "read-" + field;
    let failure: ProcLookupError;
    try {
      return this.reader.read(this.selected.pid, field);
    } catch (error) {
      if (
        !(error instanceof ProcLookupError) ||
        error.pid !== this.selected.pid ||
        error.field !== field
      ) {
        throw error;
      }
      this.lookupFailure = { field, code: error.code };
      if (!["ENOENT", "EACCES", "EPERM", "ESRCH"].includes(error.code ?? "")) {
        throw error;
      }
      failure = error;
    }
    // This fresh stat is outside the target-read try/catch. Unknown, reused or
    // still-live identities cannot turn a denied read into a harmless absence.
    const current = this.fresh("after-" + field + "-lookup-error");
    if (current === undefined) {
      return undefined;
    }
    if (field === "exe" && failure.code === "ENOENT" && this.recheckExeExit()) {
      return undefined;
    }
    throw failure;
  }
  private recheckExeExit(): boolean {
    // Linux may drop the executable before publishing terminal stat. Only
    // actual absence or terminal state of the original PID/start is admissible.
    const pause = new Int32Array(new SharedArrayBuffer(4));
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      Atomics.wait(pause, 0, 0, 5);
      if (this.fresh("after-exe-enoent-recheck-" + attempt) === undefined) {
        return true;
      }
    }
    return false;
  }
  private anchor(label: string): ProcessAnchor | undefined {
    const before = this.fresh(label + "-stat-before");
    if (before === undefined) {
      return undefined;
    }
    const raw = this.read("status");
    if (raw === undefined) {
      return undefined;
    }
    this.phase = label + "-status-parse";
    const uid = effectiveUID(raw);
    const after = this.fresh(label + "-stat-after");
    if (after === undefined) {
      return undefined;
    }
    if (!lineage(before, after)) {
      this.disposition = "incoherent";
      return undefined;
    }
    const current = { ...after, effectiveUID: uid };
    this.anchors.push({ phase: label, current });
    return current;
  }
  private fieldsForPass(before: ProcessAnchor, pass: number): ProcessFields | undefined {
    const argv = this.read("cmdline");
    if (argv === undefined) {
      return undefined;
    }
    this.phase = "pass-" + pass + "-argv-parse";
    const args = argumentsFrom(argv);
    const installer = this.installer;
    // Preserve original no-installer validation order: malformed environment
    // must refuse before later executable/cwd lookups can become terminal.
    let originalEnvironment: Readonly<Record<string, string>> | undefined;
    if (installer === undefined) {
      const env = this.read("environ");
      if (env === undefined) {
        return undefined;
      }
      this.phase = "pass-" + pass + "-environment-parse";
      originalEnvironment = environmentFrom(env);
    }
    const executable = this.read("exe");
    if (executable === undefined) {
      return undefined;
    }
    this.phase = "pass-" + pass + "-executable-parse";
    const executablePath = path(executable, "exe");
    const cwd = this.read("cwd");
    if (cwd === undefined) {
      return undefined;
    }
    const cwdPath = path(cwd, "cwd");
    const eligible =
      installer === undefined ||
      isPotentialInstaller(before, args, executablePath, cwdPath, installer);
    // Every original PID/start remains bound to settlement, including an
    // excluded non-witness. Exact installer access failures stay fatal.
    const environment = installer !== undefined && eligible ? this.read("environ") : undefined;
    if (installer !== undefined && eligible && environment === undefined) {
      return undefined;
    }
    this.phase = "pass-" + pass + "-environment-parse";
    const selectedEnvironment =
      originalEnvironment ?? (environment === undefined ? {} : environmentFrom(environment));
    this.phase = "pass-" + pass + "-fields-parse";
    return {
      executable: executablePath,
      cwd: cwdPath,
      arguments: args,
      selectedEnvironment,
      ...(eligible ? {} : { environmentScope: "non-witness-no-environ" as const }),
    };
  }

  observe(): ProcessSample | undefined {
    let previousFields: ProcessFields | undefined;
    let previousAnchor: ProcessAnchor | undefined;
    for (const pass of [1, 2]) {
      const before = this.anchor("pass-" + pass + "-before");
      if (before === undefined) {
        return undefined;
      }
      if (
        !lineage(this.selected, before) ||
        (previousAnchor && !sameAnchor(previousAnchor, before))
      ) {
        this.disposition = "incoherent";
        return undefined;
      }
      const observed = this.fieldsForPass(before, pass);
      if (observed === undefined) {
        return undefined;
      }
      this.passes.push(fieldEvidence(observed));
      const after = this.anchor("pass-" + pass + "-after");
      if (after === undefined) {
        return undefined;
      }
      if (
        !sameAnchor(before, after) ||
        (previousFields && JSON.stringify(previousFields) !== JSON.stringify(observed))
      ) {
        this.disposition = "incoherent";
        return undefined;
      }
      previousFields = observed;
      previousAnchor = after;
    }
    if (previousFields === undefined || previousAnchor === undefined) {
      throw new Error("Process sampling did not complete both field passes.");
    }
    this.phase = "complete";
    this.disposition = "sample";
    return { ...previousAnchor, ...previousFields, observedAt: new Date().toISOString() };
  }
}

/**
 * Observe two bounded coherent passes, not an atomic process image.
 * Terminal observations are non-witnesses; the later PID/start settlement still owns death.
 */
export function sample(
  selected: ProcessIdentity,
  retain: (observation: SamplingObservation) => void,
  reader: ProcReader = nativeProcReader,
  installer?: InstallerProcessSelection,
): ProcessSample | undefined {
  const observation = new ProcessSampling(selected, reader, installer);
  let value: ProcessSample | undefined;
  try {
    value = observation.observe();
  } catch (error) {
    // Retention is never inside the terminal-classification catch. If it too fails,
    // preserve both errors and refuse the capture rather than masking the read.
    try {
      retain(observation.refused(error));
    } catch (retentionError) {
      throw new AggregateError([error, retentionError], "Process sampling and retention failed.", {
        cause: retentionError,
      });
    }
    throw error;
  }
  retain(observation.observation(value));
  return value;
}
