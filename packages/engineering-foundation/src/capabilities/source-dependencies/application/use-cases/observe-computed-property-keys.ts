import type {
  ClassifiedSourceFile,
  ComputedKeySyntax,
  ObservedSourceDependencyEdge,
  StaticImportBinding,
} from "../model/source-workspace.js";

/**
 * A factory-argument observation records a literal input and carries no runtime-value guarantee.
 * Only the consumer can attest an exact factory implementation and define an admission policy.
 */
export type SourceComputedPropertyKey = {
  readonly path: string;
  /** UTF-16 key expression offsets in the observed source text. */
  readonly start: number;
  readonly end: number;
} & (
  | { readonly kind: "unresolved" }
  | {
      readonly kind: "factory-argument";
      readonly declaration: { readonly path: string; readonly name: string };
      readonly factory: { readonly specifier: string; readonly name: string };
      readonly field: string;
      readonly argument: string;
    }
);

export interface SourceComputedPropertyKeys {
  /** Computed keys in object literals. Member access and destructuring are outside this surface. */
  readonly keys: readonly SourceComputedPropertyKey[];
  readonly parseFailures: readonly string[];
}

function importedEdges(edges: readonly ObservedSourceDependencyEdge[]) {
  const files = new Map<string, Map<number, ObservedSourceDependencyEdge>>();
  for (const edge of edges) {
    if (edge.kind !== "static") {
      continue;
    }
    const imports = files.get(edge.fromPath) ?? new Map<number, ObservedSourceDependencyEdge>();
    imports.set(edge.start, edge);
    files.set(edge.fromPath, imports);
  }
  return (from: string, binding: StaticImportBinding): ObservedSourceDependencyEdge | undefined => {
    const edge = files.get(from)?.get(binding.start);
    return edge?.specifier === binding.specifier ? edge : undefined;
  };
}

export function observeKeys(
  files: readonly ClassifiedSourceFile[],
  edges: readonly ObservedSourceDependencyEdge[],
): readonly SourceComputedPropertyKey[] {
  const imports = importedEdges(edges);
  const byPath = new Map(files.map((file) => [file.path, file.parsed.computedPropertySyntax]));
  const keys: SourceComputedPropertyKey[] = [];
  function observe(path: string, key: ComputedKeySyntax): SourceComputedPropertyKey {
    const location = { path, start: key.start, end: key.end };
    const missing = Object.freeze({ ...location, kind: "unresolved" } as const);
    if (key.member === undefined) {
      return missing;
    }
    const { binding, field } = key.member;
    const target = imports(path, binding)?.resolution;
    if (target?.kind !== "local-file") {
      return missing;
    }
    const declaration = byPath
      .get(target.path)
      ?.factoryExports.find(({ name }) => name === binding.name);
    if (declaration === undefined) {
      return missing;
    }
    const factory = imports(target.path, declaration.factory);
    const argument = declaration.stringArguments.get(field);
    if (factory?.resolution.kind !== "external-package" || argument === undefined) {
      return missing;
    }
    return Object.freeze({
      ...location,
      kind: "factory-argument",
      declaration: Object.freeze({ path: target.path, name: binding.name }),
      factory: Object.freeze({ specifier: factory.specifier, name: declaration.factory.name }),
      field,
      argument,
    });
  }
  for (const file of files) {
    for (const key of file.parsed.computedPropertySyntax?.keys ?? []) {
      keys.push(observe(file.path, key));
    }
  }
  return keys;
}
