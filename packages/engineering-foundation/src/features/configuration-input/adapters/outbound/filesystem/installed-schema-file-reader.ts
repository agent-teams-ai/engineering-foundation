import { realpath } from "node:fs";
import { lstat, open, stat } from "node:fs/promises";
import { promisify } from "node:util";
import type { ConfigurationFileReader } from "../../../application/ports/configuration-file-reader.js";

// A stable installed package owns its named members, including pnpm hardlinks.
// The callback resolver follows links without selecting a native hardlink alias
// in another namespace. The shared reader still checks every path and handle.
const installedSchemaOperations = {
  lstat,
  realpath: promisify(realpath),
  stat: (path: string) => stat(path, { bigint: true }),
  async open(path: string, flags: number) {
    const handle = await open(path, flags);
    return {
      close: () => handle.close(),
      read: (buffer: Buffer, offset: number, length: number, position: number | null) =>
        handle.read(buffer, offset, length, position),
      stat: () => handle.stat({ bigint: true }),
    };
  },
};

export function createInstalledSchemaFileReader(
  read: (
    input: Parameters<ConfigurationFileReader["read"]>[0],
    operations: typeof installedSchemaOperations,
  ) => Promise<Uint8Array>,
): ConfigurationFileReader {
  return { read: (input) => read(input, installedSchemaOperations) };
}
