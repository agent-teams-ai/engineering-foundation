import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

/** Read one deliberately selected code example; never execute arbitrary Markdown. */
export async function sdkDocumentedExample(
  id: "check-generated" | "service-consumer",
): Promise<string> {
  const source = await readFile(
    new URL("../docs/reference/universal-sdk.md", import.meta.url),
    "utf8",
  );
  const start = `<!-- sdk-example:${id} -->\n\n\`\`\`ts\n`;
  const end = `\n\`\`\`\n\n<!-- /sdk-example:${id} -->`;
  const parts = source.split(start);
  assert.equal(parts.length, 2, `Expected one ${id} example in the authoring guide.`);
  const body = parts[1];
  const finish = body.indexOf(end);
  assert.ok(finish > 0, `Missing ${id} example end.`);
  const program = body.slice(0, finish);
  assert.ok(Buffer.byteLength(program) < 32_768, "SDK example exceeds its reviewed bound.");
  return program + "\n";
}
