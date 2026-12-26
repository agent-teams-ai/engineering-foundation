/** The only ambient process inputs Stack reads; callers receive plain values. */
export function invokingPackageManager(): string | undefined {
  return process.env["npm_execpath"];
}

/** The ambient environment without NODE_PATH, which package manager shims point at the repository. */
export function isolatedEnvironment(): Record<string, string> {
  return Object.fromEntries(
    Object.entries(process.env).flatMap(([name, value]) =>
      name.toUpperCase() === "NODE_PATH" || value === undefined ? [] : [[name, value] as const],
    ),
  );
}
