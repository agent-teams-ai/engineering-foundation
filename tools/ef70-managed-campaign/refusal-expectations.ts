// Inert retained owner expectations shared by the invoking harness and later evidence admission.
export const contracts = {
  "wrong-controller": {
    operation: "finalize",
    code: "DOCS_CONSUMER_EXECUTION_FAILURE",
    messages: ["externally retained controller requires actual Node24.22.3; no engine fallback."],
  },
  "wrong-target-runtime": {
    operation: "finalize",
    code: "DOCS_CONSUMER_UPGRADE_RUNTIME_INVALID",
    messages: ["Managed migration requires physical Node24.22.3 or Node26.12.1 on Linux/x64."],
  },
  "wrong-manager": {
    operation: "finalize",
    code: "DOCS_CONSUMER_UPGRADE_RUNTIME_INVALID",
    messages: ["Observed pnpm differs from the exact consumer packageManager pin."],
  },
  "lock-digest": {
    operation: "prepare",
    code: "DOCS_CONSUMER_EXECUTION_FAILURE",
    messages: ["Target lock SHA256 differs from the selected bytes."],
  },
  "lock-foreign-scope": {
    operation: "prepare",
    code: "DOCS_CONSUMER_EXECUTION_FAILURE",
    messages: [
      "lock migration changes non-owned policy, importers, dependencies or package graphs.",
    ],
  },
  "foreign-image": {
    operation: "finalize",
    code: "DOCS_CONSUMER_EXECUTION_FAILURE",
    messages: ["current bytes or mode differ at "],
  },
  "pin-bytes": {
    operation: "finalize",
    code: "DOCS_CONSUMER_UPGRADE_SOURCE_CHANGED",
    messages: [
      "Preserved Node 26 pin must retain its exact original bytes.",
      "Preserved Node 26 pin bytes and mode must match the exact committed source image.",
    ],
  },
  "pin-mode": {
    operation: "finalize",
    code: "DOCS_CONSUMER_UPGRADE_SOURCE_CHANGED",
    messages: ["Preserved Node 26 pin bytes and mode must match the exact committed source image."],
  },
  "wrong-root": {
    operation: "finalize",
    code: "DOCS_CONSUMER_EXECUTION_FAILURE",
    messages: ["preparation belongs to another consumer."],
  },
  "build-drift": {
    operation: "finalize",
    code: "DOCS_CONSUMER_EXECUTION_FAILURE",
    messages: ["retain the exact external controller and kernel builds."],
  },
  "stale-preparation-digest": {
    operation: "finalize",
    code: "DOCS_CONSUMER_EXECUTION_FAILURE",
    messages: ["preparation differs from separately selected digest."],
  },
  "stale-current-digest": {
    operation: "restore-committed",
    code: "DOCS_CONSUMER_EXECUTION_FAILURE",
    messages: ["current selection differs from separately retained digest."],
  },
  "host-overlap": {
    operation: "restore-committed",
    code: "DOCS_CONSUMER_EXECUTION_FAILURE",
    messages: ["committed managed postimage changed at "],
  },
  "stale-current-head": {
    operation: "restore-committed",
    code: "DOCS_CONSUMER_EXECUTION_FAILURE",
    messages: ["current target HEAD/tree is stale.", "current target must be clean and committed."],
  },
  "completed-republish": {
    operation: "finalize",
    code: "DOCS_CONSUMER_EXECUTION_FAILURE",
    messages: ["completed selection cannot silently publish again after rollback."],
  },
} as const;
