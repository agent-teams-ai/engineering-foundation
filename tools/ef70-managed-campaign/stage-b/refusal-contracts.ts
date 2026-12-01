import { isAbsolute, relative, sep } from "node:path";
import { object, requireEqual, string, type JsonRecord } from "../stage-a/io.ts";
import { exactDigest } from "./context.ts";

import { contracts } from "../refusal-expectations.ts";
export { contracts } from "../refusal-expectations.ts";
export type RefusalCase = keyof typeof contracts;
function selectedCase(value: unknown): RefusalCase {
  if (typeof value !== "string" || !Object.hasOwn(contracts, value)) {
    throw new Error("Select one supported actual public-CLI refusal case.");
  }
  return value as RefusalCase;
}
export function keys(value: JsonRecord, permitted: readonly string[], required = permitted): void {
  if (
    Object.keys(value).some((key) => !permitted.includes(key)) ||
    required.some((key) => !Object.hasOwn(value, key))
  ) {
    throw new Error("Unexpected selection keys.");
  }
}
export function external(path: string, roots: readonly string[]): void {
  for (const root of roots) {
    const relation = relative(root, path);
    if (
      relation === "" ||
      (!isAbsolute(relation) && relation !== ".." && !relation.startsWith(`..${sep}`))
    ) {
      throw new Error("Selected evidence must remain outside consumer and controller trees.");
    }
  }
}
export function relativeFile(value: unknown): string {
  const path = string(value, "selected relative fault path");
  if (
    isAbsolute(path) ||
    path.includes("\0") ||
    path.split("/").some((part) => !part || part === "." || part === "..")
  ) {
    throw new Error("Fault path must be one contained repository-relative file.");
  }
  return path;
}
export function wrongDigest(value: unknown, actual: string): string {
  const selected = exactDigest(value, "deliberately mismatched selected digest");
  if (selected === actual) {
    throw new Error("Selected digest is not a mismatch.");
  }
  return selected;
}
export function readRefusalSelection(selection: JsonRecord) {
  keys(
    selection,
    [
      "schemaVersion",
      "operation",
      "refusalCase",
      "fault",
      "sourceRevision",
      "consumerRoot",
      "centralRoot",
      "authorityRevision",
      "candidate",
      "controllerInstallation",
      "node24Executable",
      "node26Executable",
      "corepackEntrypoint",
      "targetLock",
      "completionPath",
      "preparation",
      "currentRevision",
      "currentTree",
      "currentSelectionPath",
      "currentSelectionDigest",
    ],
    [
      "schemaVersion",
      "operation",
      "refusalCase",
      "fault",
      "sourceRevision",
      "consumerRoot",
      "centralRoot",
      "authorityRevision",
      "candidate",
      "controllerInstallation",
      "node24Executable",
      "node26Executable",
      "corepackEntrypoint",
      "targetLock",
      "completionPath",
    ],
  );
  requireEqual(selection["operation"], "refusal", "separate expected-refusal operation");
  const refusalCase = selectedCase(selection["refusalCase"]),
    contract = contracts[refusalCase];
  const fault = object(selection["fault"], "explicit finite fault selection");
  const faultKeys: readonly string[] = [
    "lock-digest",
    "stale-preparation-digest",
    "stale-current-digest",
  ].includes(refusalCase)
    ? ["wrongDigest"]
    : refusalCase === "lock-foreign-scope"
      ? ["changedLock"]
      : refusalCase === "foreign-image" || refusalCase === "host-overlap"
        ? ["path"]
        : refusalCase === "build-drift"
          ? ["path", "original"]
          : refusalCase === "wrong-manager"
            ? ["corepackHome"]
            : [];
  keys(fault, faultKeys);
  return { refusalCase, contract, fault };
}

export type RefusalSelection = ReturnType<typeof readRefusalSelection>;
