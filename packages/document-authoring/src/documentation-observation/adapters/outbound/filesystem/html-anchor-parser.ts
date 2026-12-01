import type { DefaultTreeAdapterTypes } from "parse5";

import { parseHtmlFragment } from "./markdown-runtime.js";

export function htmlAnchorIds(source: string): readonly string[] {
  const ids: string[] = [];
  const pending: DefaultTreeAdapterTypes.Node[] = [parseHtmlFragment(source)];
  while (pending.length > 0) {
    const node = pending.pop();
    if (node === undefined) {
      continue;
    }
    if (
      "tagName" in node &&
      node.tagName === "a" &&
      node.namespaceURI.toString() === "http://www.w3.org/1999/xhtml"
    ) {
      for (const attribute of node.attrs) {
        if ((attribute.name === "id" || attribute.name === "name") && attribute.value.length > 0) {
          ids.push(attribute.value);
        }
      }
    }
    if ("childNodes" in node) {
      for (const child of node.childNodes.toReversed()) {
        pending.push(child);
      }
    }
  }
  return ids;
}
