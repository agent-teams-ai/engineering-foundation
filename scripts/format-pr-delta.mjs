import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const base = "73c6507ddde0f2f42ed40fd05a1bbcfea5b92618";
const listing = spawnSync("git", ["diff", "--name-only", base + "...HEAD"], {
  encoding: "utf8",
  maxBuffer: 4 * 1024 * 1024,
});
if (listing.status !== 0) {
  process.stderr.write(listing.stderr ?? "");
  process.exit(listing.status ?? 1);
}
const files = listing.stdout.split(/\r?\n/u).filter((path) =>
  /\.(?:[cm]?[jt]s|jsonc?|json5)$/u.test(path),
);
const require = createRequire(import.meta.url);
const stackRoot = dirname(require.resolve("stack-toolchain/package.json"));
const stackRequire = createRequire(join(stackRoot, "package.json"));
const formatter = join(dirname(stackRequire.resolve("oxfmt/package.json")), "bin", "oxfmt");
const formatted = spawnSync(
  process.execPath,
  [formatter, "--write", "--config", join(stackRoot, "presets", "format.json"), "--disable-nested-config", "--", ...files],
  {
  encoding: "utf8",
  maxBuffer: 16 * 1024 * 1024,
});
process.stdout.write(formatted.stdout ?? "");
process.stderr.write(formatted.stderr ?? "");
if (formatted.status !== 0) process.exit(formatted.status ?? 1);
const diff = spawnSync("git", ["diff", "--no-ext-diff", "--", ...files], {
  encoding: "utf8",
  maxBuffer: 16 * 1024 * 1024,
});
process.stdout.write(diff.stdout ?? "");
process.stderr.write(diff.stderr ?? "");
process.exit(diff.status ?? 0);
