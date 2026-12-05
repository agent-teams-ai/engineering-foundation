import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { lstatSync, realpathSync, writeFileSync, type BigIntStats } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, win32 } from "node:path";

interface RegistryInstallFailureContext {
  readonly cli: string;
  readonly root: string;
  readonly args: readonly string[];
  readonly result: SpawnSyncReturns<string>;
}

const driveFormatLimitation =
  "DriveInfo describes the drive root, not mounted directories, filters, capabilities, or the failed NTSTATUS.";
const driveFormatCommand = [
  "$ErrorActionPreference='Stop'",
  "[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)",
  "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)",
  "$root=[IO.Path]::GetPathRoot([Console]::In.ReadToEnd())",
  "$drive=[IO.DriveInfo]::new($root)",
  "[Console]::Write((@{root=$drive.Name;format=$drive.DriveFormat}|ConvertTo-Json -Compress))",
].join("; ");

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function boundedText(value: string) {
  return { value: value.slice(0, 512), length: value.length, truncated: value.length > 512 };
}

function errorObservation(error: unknown) {
  try {
    return {
      name:
        isRecord(error) && typeof error["name"] === "string"
          ? error["name"].slice(0, 80)
          : typeof error,
      code:
        isRecord(error) && typeof error["code"] === "string"
          ? error["code"].slice(0, 80)
          : undefined,
      message:
        isRecord(error) && typeof error["message"] === "string"
          ? error["message"].slice(0, 512)
          : undefined,
    };
  } catch {
    return { name: "unavailable" };
  }
}

function metadataObservation(metadata: BigIntStats) {
  return {
    kind: metadata.isSymbolicLink()
      ? "symbolic-link"
      : metadata.isDirectory()
        ? "directory"
        : metadata.isFile()
          ? "file"
          : "other",
    dev: String(metadata.dev),
    ino: String(metadata.ino),
    mode: String(metadata.mode),
    nlink: String(metadata.nlink),
    size: String(metadata.size),
  };
}

function observeLockfile(root: string, name: string) {
  try {
    return {
      name,
      status: "observed",
      metadata: metadataObservation(lstatSync(join(root, name), { bigint: true })),
    };
  } catch (error) {
    const observedError = errorObservation(error);
    return {
      name,
      status: observedError.code === "ENOENT" ? "missing" : "unavailable",
      error: observedError,
    };
  }
}

function parseDriveFormat(
  stdout: string,
  physicalRoot: string,
): { root: string; format: string } | undefined {
  try {
    const report: unknown =
      Buffer.byteLength(stdout, "utf8") <= 4096 ? JSON.parse(stdout) : undefined;
    if (
      !isRecord(report) ||
      Object.keys(report).length !== 2 ||
      typeof report["root"] !== "string" ||
      typeof report["format"] !== "string" ||
      report["format"].length === 0 ||
      report["format"].length > 80 ||
      win32.normalize(report["root"]).toLowerCase() !==
        win32.normalize(win32.parse(physicalRoot).root).toLowerCase()
    ) {
      return;
    }
    return { root: report["root"], format: report["format"] };
  } catch {
    return;
  }
}

function observeDriveRootFormat(physicalRoot: string) {
  const limitation = driveFormatLimitation;
  if (process.platform !== "win32") {
    return { status: "unavailable", reason: "not-windows", limitation };
  }
  try {
    const systemRoot = Object.entries(process.env).find(
      ([key]) => key.toLowerCase() === "systemroot",
    )?.[1];
    if (
      typeof systemRoot !== "string" ||
      systemRoot.length === 0 ||
      !win32.isAbsolute(systemRoot) ||
      !win32.isAbsolute(physicalRoot)
    ) {
      return { status: "unavailable", reason: "absolute-windows-path-unavailable", limitation };
    }
    const probe = spawnSync(
      win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", driveFormatCommand],
      {
        input: physicalRoot,
        encoding: "utf8",
        shell: false,
        windowsHide: true,
        timeout: 5000,
        killSignal: "SIGKILL",
        maxBuffer: 4096,
      },
    );
    const stdout = typeof probe.stdout === "string" ? probe.stdout : "";
    const stderr = typeof probe.stderr === "string" ? probe.stderr : "";
    const transport = {
      status: probe.status,
      signal: probe.signal,
      spawnError: probe.error === undefined ? undefined : errorObservation(probe.error),
      stdout: boundedText(stdout),
      stderr: boundedText(stderr),
    };
    if (probe.error !== undefined || probe.status !== 0 || probe.signal !== null) {
      return { status: "unavailable", reason: "probe-failed", transport, limitation };
    }
    const report = parseDriveFormat(stdout, physicalRoot);
    if (report === undefined) {
      return { status: "unavailable", reason: "invalid-output", transport, limitation };
    }
    return {
      status: "observed",
      root: boundedText(report.root),
      format: report.format,
      limitation,
    };
  } catch (error) {
    return { status: "unavailable", error: errorObservation(error), limitation };
  }
}

function observePhysicalRoot(root: string) {
  try {
    const physicalRoot = realpathSync.native(root);
    return {
      status: "observed",
      path: boundedText(physicalRoot),
      driveRootFormat: observeDriveRootFormat(physicalRoot),
    };
  } catch (error) {
    return { status: "unavailable", error: errorObservation(error) };
  }
}

function observeFixture(root: string) {
  try {
    const metadata = lstatSync(root, { bigint: true });
    if (metadata.isSymbolicLink() || !metadata.isDirectory()) {
      return {
        metadata: metadataObservation(metadata),
        status: "not-observed",
        reason: "root-not-physical-directory",
      };
    }
    return {
      status: "observed",
      metadata: metadataObservation(metadata),
      physicalRoot: observePhysicalRoot(root),
      lockfiles: ["bun.lock", "bun.lockb"].map((name) => observeLockfile(root, name)),
    };
  } catch (error) {
    const observedError = errorObservation(error);
    return {
      status: observedError.code === "ENOENT" ? "missing" : "unavailable",
      error: observedError,
    };
  }
}

export function retainRegistryInstallFailureEvidence(context: RegistryInstallFailureContext): void {
  try {
    const { cli, root, args, result } = context;
    const phase = args.includes("--frozen-lockfile") ? "frozen" : "lockfile";
    const stdout = typeof result.stdout === "string" ? result.stdout : "";
    const stderr = typeof result.stderr === "string" ? result.stderr : "";
    const evidence = {
      schemaVersion: 1,
      fixture: basename(root),
      phase,
      status: result.status,
      signal: result.signal,
      spawnErrorCode: errorObservation(result.error).code,
      stdoutLength: stdout.length,
      stderrLength: stderr.length,
      stdout: stdout.slice(0, 4096),
      stderr: stderr.slice(0, 4096),
      observation: "post-failure metadata; non-atomic and not the rejected operation snapshot",
      command: {
        executable: boundedText(cli),
        argv: args.slice(0, 16).map((arg) => boundedText(arg)),
        argvCount: args.length,
        cwd: boundedText(root),
      },
      fixtureMetadata: observeFixture(root),
    };
    writeFileSync(
      join(
        tmpdir(),
        `registry-install-policy-${basename(dirname(root))}-${basename(root)}-${phase}-failure.json`,
      ),
      `${JSON.stringify(evidence)}\n`,
      { encoding: "utf8", flag: "wx", mode: 0o600 },
    );
  } catch {
    // Failure evidence must not replace the original command assertion.
  }
}
