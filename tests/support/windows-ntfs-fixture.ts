import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, unlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, win32 } from "node:path";

const volumeCommand = [
  "$ErrorActionPreference='Stop'",
  "$ProgressPreference='SilentlyContinue'",
  "[Console]::InputEncoding=[Text.UTF8Encoding]::new($false)",
  "[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false)",
  "$path=[Console]::In.ReadToEnd()",
  "$volumes=@(Get-Volume -FilePath $path -ErrorAction Stop)",
  "if($volumes.Count -ne 1){throw 'Expected exactly one fixture volume'}",
  "[Console]::Write([string]$volumes[0].FileSystem)",
].join("; ");

/** These two fixture owners require an explicitly admitted NTFS profile on Windows. */
export async function createWindowsNtfsFixture(
  prefix: "foundation-bun-strict-" | "quality-closure-fixture-",
): Promise<string> {
  assert.ok(
    ["foundation-bun-strict-", "quality-closure-fixture-"].includes(prefix),
    "NTFS fixture prefix is not admitted",
  );
  if (process.platform !== "win32") {
    return mkdtemp(join(tmpdir(), prefix));
  }
  const localAppData = process.env["LOCALAPPDATA"];
  const systemRoot = process.env["SystemRoot"];
  assert.ok(typeof localAppData === "string", "NTFS fixture requires LOCALAPPDATA on Windows");
  assert.ok(typeof systemRoot === "string", "NTFS fixture requires SystemRoot on Windows");
  assert.match(localAppData, /^[A-Za-z]:[\\/]/u, "NTFS fixture requires a local absolute parent");
  assert.match(
    systemRoot,
    /^[A-Za-z]:[\\/]/u,
    "NTFS fixture requires a local absolute system root",
  );
  const root = await mkdtemp(win32.join(localAppData, "Temp", prefix));
  try {
    const path = win32.join(root, "filesystem-profile-probe");
    await writeFile(path, "", { flag: "wx", mode: 0o600 });
    const probe = spawnSync(
      win32.join(systemRoot, "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
      ["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", volumeCommand],
      {
        cwd: root,
        input: path,
        encoding: "utf8",
        shell: false,
        windowsHide: true,
        timeout: 15_000,
        killSignal: "SIGKILL",
        maxBuffer: 4096,
      },
    );
    if (probe.error !== undefined) {
      throw probe.error;
    }
    assert.equal(
      probe.status,
      0,
      `NTFS fixture volume query failed: ${probe.stderr.slice(0, 1024)}`,
    );
    assert.equal(probe.signal, null, "NTFS fixture volume query must terminate normally");
    assert.equal(probe.stdout.trim(), "NTFS", "Windows fixture requires NTFS");
    await unlink(path);
    return root;
  } catch (error) {
    try {
      await rm(root, { recursive: true, force: true });
    } catch (cleanup) {
      throw new AggregateError([error, cleanup], "NTFS fixture admission and cleanup failed", {
        cause: cleanup,
      });
    }
    throw error;
  }
}
