import { isWithin } from "../../feature-model/domain/model.js";
import type {
  LayerRole,
  NodeCheckConfig,
  Republication,
  UseEdge,
} from "../../node-runner/application/run-feature-module-check.js";

export type ProfileRootSelection = Readonly<{
  anchor: string;
  checkedRoots: readonly string[];
  delegatedRoots: readonly Readonly<{ path: string; owner: string }>[];
}>;

export type ProfileCoverage = Readonly<{
  source?: ProfileRootSelection;
  tests?: ProfileRootSelection;
  delegatedUseEdges?: Readonly<{
    policyPath: string;
    capability: "architecture.source-dependencies";
  }>;
}>;

/** One production module of the consumer profile, ready for the on-disk check. */
export type FeatureProfileModule = Readonly<{
  id: string;
  root: string;
  sourceRoot: string;
  testRoots: readonly string[];
  config: NodeCheckConfig;
}>;
export type FeatureProfile = Readonly<{ modules: readonly FeatureProfileModule[] }>;
export type DecodedFeatureProfileModule = FeatureProfileModule &
  Readonly<{ coverage?: ProfileCoverage }>;
export type DecodedFeatureProfile = Readonly<{
  modules: readonly DecodedFeatureProfileModule[];
}>;
export type AdoptedStandard = Readonly<{ id: string; version: string; digest: string }>;

function record(value: unknown, allowed?: readonly string[]): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new TypeError("FMS profile: expected an object.");
  }
  const result: Record<string, unknown> = Object.fromEntries(Object.entries(value));
  const unknown = Object.keys(result).filter((key) => allowed?.includes(key) === false);
  if (unknown.length > 0) {
    throw new TypeError(`FMS profile: unsupported fields: ${unknown.join(", ")}.`);
  }
  return result;
}

function text(value: unknown): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new TypeError("FMS profile: expected nonempty text.");
  }
  return value;
}

function items(value: unknown): readonly unknown[] {
  if (!Array.isArray(value)) {
    throw new TypeError("FMS profile: expected a list.");
  }
  return value;
}

function paths(value: unknown): readonly string[] {
  return items(value).map(text);
}

function role(value: unknown): LayerRole {
  switch (value) {
    case "domain":
    case "application":
    case "contracts":
    case "adapters":
    case "composition":
    case "testing":
      return value;
    default:
      throw new TypeError(`FMS profile: unknown role: ${String(value)}.`);
  }
}

function useEdge(value: unknown): UseEdge {
  const edge = record(value, ["from", "to"]);
  return { from: text(edge["from"]), to: text(edge["to"]) };
}

function republication(value: unknown): Republication {
  const edge = record(value, ["from", "to", "surface"]);
  const surface = edge["surface"];
  if (surface !== "public" && surface !== "composition-contract") {
    throw new TypeError("FMS profile: unsupported republication surface.");
  }
  return { from: text(edge["from"]), to: text(edge["to"]), surface };
}

function structure(module: Record<string, unknown>): NonNullable<NodeCheckConfig["structure"]> {
  const features = items(module["features"]).map((value) => {
    const feature = record(value, ["id", "root", "layers"]);
    return {
      root: text(feature["root"]),
      layers: items(feature["layers"]).map((entry) => {
        const layer = record(entry, ["root", "role"]);
        return { root: text(layer["root"]), role: role(layer["role"]) };
      }),
    };
  });
  return {
    featuresRoots: paths(module["featuresRoots"]),
    featureRoots: features.map((feature) => feature.root),
    roleRoots: features.flatMap((feature) => feature.layers),
  };
}

function surfaces(value: unknown): NonNullable<NodeCheckConfig["surfaces"]> {
  const declared = record(value, [
    "public",
    "internalApi",
    "compositionContract",
    "compositionSurface",
    "testing",
  ]);
  return {
    public: paths(declared["public"]),
    internalApi: paths(declared["internalApi"] ?? []),
    compositionContract: paths(declared["compositionContract"] ?? []),
    compositionSurface: paths(declared["compositionSurface"]),
    testing: paths(declared["testing"] ?? []),
  };
}

/** Test roots join the check only when the profile maps them to feature owners. */
function testOwnership(
  module: Record<string, unknown>,
  testRoots: readonly string[],
): Pick<NodeCheckConfig, "testRoots" | "testFeaturesRoot"> {
  if (module["testFeaturesRoot"] === undefined) {
    return {};
  }
  const testFeaturesRoot = text(module["testFeaturesRoot"]);
  if (!testRoots.some((root) => isWithin(testFeaturesRoot, root))) {
    throw new TypeError("FMS profile: testFeaturesRoot must belong to the module testRoots.");
  }
  return { testRoots, testFeaturesRoot };
}

function portablePath(value: unknown): string {
  const path = text(value);
  if (
    /[\\:\0]/u.test(path) ||
    path
      .split("/")
      .some((part) => part === "" || part === "." || part === ".." || /[. ]$/u.test(part))
  ) {
    throw new TypeError("FMS profile: expected a normalized relative path.");
  }
  return path;
}

function rootSelection(
  anchorValue: string,
  checkedValues: readonly unknown[],
  delegatedValues: unknown,
): ProfileRootSelection {
  const anchor = portablePath(anchorValue);
  const checkedRoots = checkedValues.map(portablePath);
  const delegatedRoots = items(delegatedValues).map((value) => {
    const item = record(value, ["path", "owner"]);
    const owner = text(item["owner"]);
    if (!/^[a-z][a-z0-9:.-]*$/u.test(owner)) {
      throw new TypeError("FMS profile: invalid delegated root owner.");
    }
    return { path: portablePath(item["path"]), owner };
  });
  const declared = [...checkedRoots, ...delegatedRoots.map(({ path }) => path)];
  if (
    checkedRoots.length === 0 ||
    new Set(declared).size !== declared.length ||
    declared.some((path) => path.slice(0, path.lastIndexOf("/")) !== anchor)
  ) {
    throw new TypeError(
      "FMS profile: selected roots must be distinct direct children of their anchor.",
    );
  }
  return { anchor, checkedRoots, delegatedRoots };
}

function useEdgePolicy(value: unknown): {
  readonly edges?: readonly UseEdge[];
  readonly delegated?: ProfileCoverage["delegatedUseEdges"];
} {
  if (Array.isArray(value)) {
    return { edges: value.map(useEdge) };
  }
  const item = record(value, ["delegated"]);
  const delegated = record(item["delegated"], ["policyPath", "capability"]);
  if (delegated["capability"] !== "architecture.source-dependencies") {
    throw new TypeError("FMS profile: unsupported delegated use-edge capability.");
  }
  return {
    delegated: {
      policyPath: portablePath(delegated["policyPath"]),
      capability: delegated["capability"],
    },
  };
}

function profileModule(value: unknown, consumerRoot: string): DecodedFeatureProfileModule {
  const module = record(value, [
    "id",
    "role",
    "root",
    "sourceRoot",
    "features",
    "testRoots",
    "testFeaturesRoot",
    "generatedRoots",
    "surfaces",
    "moduleComposition",
    "featuresRoots",
    "mappedFiles",
    "useEdges",
    "republications",
    "sourceSelection",
    "testSelection",
  ]);
  if (module["useEdges"] === undefined) {
    throw new TypeError("FMS profile: every module must declare useEdges, even when empty.");
  }
  const sourceRoot = text(module["sourceRoot"]);
  const testRoots = paths(module["testRoots"]);
  const selectedSource =
    module["sourceSelection"] === undefined
      ? undefined
      : record(module["sourceSelection"], ["checkedRoots", "delegatedRoots"]);
  const source =
    selectedSource === undefined
      ? undefined
      : rootSelection(
          sourceRoot,
          items(selectedSource["checkedRoots"]),
          selectedSource["delegatedRoots"],
        );
  const selectedTests =
    module["testSelection"] === undefined
      ? undefined
      : record(module["testSelection"], ["delegatedRoots"]);
  const tests =
    selectedTests === undefined
      ? undefined
      : rootSelection(text(module["testFeaturesRoot"]), testRoots, selectedTests["delegatedRoots"]);
  const moduleRoot = text(module["root"]);
  for (const selection of [source, tests]) {
    if (
      selection !== undefined &&
      moduleRoot !== "." &&
      !isWithin(selection.anchor, portablePath(moduleRoot))
    ) {
      throw new TypeError("FMS profile: a selection anchor must belong to its module.");
    }
  }
  const { edges, delegated } = useEdgePolicy(module["useEdges"]);
  const coverage = {
    ...(source === undefined ? {} : { source }),
    ...(tests === undefined ? {} : { tests }),
    ...(delegated === undefined ? {} : { delegatedUseEdges: delegated }),
  };
  return {
    id: text(module["id"]),
    root: moduleRoot,
    sourceRoot,
    testRoots,
    ...(Object.keys(coverage).length === 0 ? {} : { coverage }),
    config: {
      consumerRoot,
      sourceRoots: source?.checkedRoots ?? [sourceRoot],
      structure: structure(module),
      surfaces: surfaces(module["surfaces"]),
      mappedFiles: paths(module["mappedFiles"] ?? []),
      moduleComposition: paths(module["moduleComposition"]),
      ...(edges === undefined ? {} : { useEdges: edges }),
      republications: items(module["republications"] ?? []).map(republication),
      ...(tests === undefined
        ? testOwnership(module, testRoots)
        : { testRoots: tests.checkedRoots, testFeaturesRoot: tests.anchor }),
    },
  };
}

/** Decode the facts the native check consumes; the kernel keeps all rule ownership. */
export function decodeFeatureProfile(
  profile: unknown,
  consumerRoot: string,
  installed: AdoptedStandard,
): DecodedFeatureProfile {
  const input = record(profile);
  const adopted = record(input["standard"]);
  if (
    adopted["id"] !== installed.id ||
    adopted["version"] !== installed.version ||
    adopted["digest"] !== installed.digest
  ) {
    throw new TypeError("FMS profile: the adopted standard differs from the installed standard.");
  }
  if (input["schemaVersion"] !== 1) {
    throw new TypeError("FMS profile: unsupported schemaVersion.");
  }
  const modules = items(input["modules"]).map((module) => profileModule(module, consumerRoot));
  if (modules.length === 0) {
    throw new TypeError("FMS profile: declare at least one module.");
  }
  return { modules };
}
