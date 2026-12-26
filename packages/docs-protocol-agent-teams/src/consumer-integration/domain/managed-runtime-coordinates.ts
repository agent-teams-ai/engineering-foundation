/**
 * Current managed policy coordinates. The packed policy asset remains the authority: its loader
 * refuses any mismatch, so a runtime bump changes the policy source and this one constant.
 */
export const CURRENT_MANAGED_RUNTIME = Object.freeze({
  policyVersion: "3.4.0",
  node: ">=26.15.1 <27",
  pnpm: ">=11.17.0 <13",
  /** Managed consumers start at the patched pnpm 11 release, above the package engine floor. */
  consumerPnpm: ">=11.28.10 <13",
  controllerNodeVersion: "24.22.3",
  qualification: Object.freeze({
    nodeVersion: "26.15.1",
    pnpmVersion: "12.31.0",
    platform: "linux",
    architecture: "x64",
  }),
});

const OLDEST_MANAGED_PNPM = "11.28.10";
const FIRST_UNSUPPORTED_PNPM_MAJOR = 13;
const PACKAGE_MANAGER_PIN = /^pnpm@([0-9]+\.[0-9]+\.[0-9]+)(?:\+sha512\.[A-Za-z0-9+/=]+)?$/u;

type StableVersion = readonly [major: number, minor: number, patch: number];

function stableVersion(value: string): StableVersion | undefined {
  const match = /^(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})\.(0|[1-9][0-9]{0,5})$/u.exec(value);
  return match === null ? undefined : [Number(match[1]), Number(match[2]), Number(match[3])];
}

function isAtLeast(value: StableVersion, floor: StableVersion): boolean {
  for (const index of [0, 1, 2] as const) {
    if (value[index] !== floor[index]) {
      return value[index] > floor[index];
    }
  }
  return true;
}

/** Admits the qualified release and any newer stable release of the same Node major. */
export function admitsManagedNode(observed: string, qualified: string): boolean {
  const value = stableVersion(observed);
  const floor = stableVersion(qualified);
  return (
    value !== undefined && floor !== undefined && value[0] === floor[0] && isAtLeast(value, floor)
  );
}

/** Admits stable pnpm inside the current managed policy range. */
export function admitsManagedPnpm(observed: string): boolean {
  const value = stableVersion(observed);
  return (
    value !== undefined &&
    isAtLeast(value, stableVersion(OLDEST_MANAGED_PNPM)!) &&
    value[0] < FIRST_UNSUPPORTED_PNPM_MAJOR
  );
}

/** Selects the qualified pnpm release unless the consumer already pins a newer admitted one. */
export function selectManagedPnpm(current: string | undefined, qualified: string): string {
  if (current === undefined || !admitsManagedPnpm(current)) {
    return qualified;
  }
  return isAtLeast(stableVersion(current)!, stableVersion(qualified)!) ? current : qualified;
}

/** Returns the exact version of a packageManager pin; ranges and other managers are not pins. */
export function pinnedPnpmVersion(packageManager: unknown): string | undefined {
  return typeof packageManager === "string"
    ? PACKAGE_MANAGER_PIN.exec(packageManager)?.[1]
    : undefined;
}
