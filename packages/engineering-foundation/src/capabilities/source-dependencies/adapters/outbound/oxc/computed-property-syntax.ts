import { Visitor, type Node, type ParseResult, type Program } from "oxc-parser";
import type {
  ComputedKeySyntax,
  ComputedPropertySyntax,
  FactoryExportSyntax,
  StaticImportBinding,
} from "../../../application/model/source-workspace.js";
import type { LoaderBindingAnalysis } from "./loader-binding-analysis.js";
import { propertyName, type LexicalBinding } from "./loader-syntax.js";

function namedImports(program: Program, scopes: LoaderBindingAnalysis) {
  const result = new Map<LexicalBinding, StaticImportBinding>();
  for (const statement of program.body) {
    if (statement.type !== "ImportDeclaration" || statement.importKind === "type") {
      continue;
    }
    for (const specifier of statement.specifiers) {
      if (specifier.type !== "ImportSpecifier" || specifier.importKind === "type") {
        continue;
      }
      const name = propertyName(specifier.imported, false);
      const binding = scopes.unmodifiedBinding(specifier.local.name, specifier.local);
      if (binding === undefined || name === undefined) {
        continue;
      }
      result.set(binding, {
        name,
        specifier: statement.source.value,
        start: statement.source.start,
      });
    }
  }
  return (reference: Node): StaticImportBinding | undefined => {
    if (reference.type !== "Identifier") {
      return undefined;
    }
    const binding = scopes.unmodifiedBinding(reference.name, reference);
    return binding === undefined ? undefined : result.get(binding);
  };
}

function stringArguments(node: Node): ReadonlyMap<string, string> | undefined {
  if (node.type !== "ObjectExpression") {
    return undefined;
  }
  const properties = new Set<string>();
  const result = new Map<string, string>();
  for (const property of node.properties) {
    if (
      property.type !== "Property" ||
      property.computed ||
      property.kind !== "init" ||
      property.method ||
      property.value.type !== "Literal"
    ) {
      return undefined;
    }
    const name = propertyName(property.key, false);
    if (name === undefined || name === "__proto__" || properties.has(name)) {
      return undefined;
    }
    properties.add(name);
    const value = property.value.value;
    if (typeof value === "string") {
      result.set(name, value);
    } else if (value !== null && typeof value !== "boolean" && typeof value !== "number") {
      return undefined;
    }
  }
  return result;
}

function factoryCall(
  initializer: Node,
  imported: (reference: Node) => StaticImportBinding | undefined,
): Omit<FactoryExportSyntax, "name"> | undefined {
  if (
    initializer.type !== "CallExpression" ||
    initializer.optional ||
    initializer.arguments.length !== 1
  ) {
    return undefined;
  }
  const {
    callee,
    arguments: [argument],
  } = initializer;
  if (
    callee.type !== "CallExpression" ||
    callee.optional ||
    callee.arguments.length !== 0 ||
    argument === undefined
  ) {
    return undefined;
  }
  const factory = imported(callee.callee);
  const strings = stringArguments(argument);
  return factory !== undefined && strings !== undefined
    ? { factory, stringArguments: strings }
    : undefined;
}

function factoryExports(
  parsed: ParseResult,
  scopes: LoaderBindingAnalysis,
  imported: (reference: Node) => StaticImportBinding | undefined,
): FactoryExportSyntax[] {
  const counts = new Map<string, number>();
  for (const { entries } of parsed.module.staticExports) {
    for (const entry of entries) {
      const name = entry.exportName.name;
      if (!entry.isType && name !== null) {
        counts.set(name, (counts.get(name) ?? 0) + 1);
      }
    }
  }
  const result: FactoryExportSyntax[] = [];
  for (const statement of parsed.program.body) {
    if (statement.type !== "ExportNamedDeclaration" || statement.exportKind === "type") {
      continue;
    }
    const declaration = statement.declaration;
    if (
      declaration?.type !== "VariableDeclaration" ||
      declaration.kind !== "const" ||
      declaration.declare === true
    ) {
      continue;
    }
    for (const { id, init } of declaration.declarations) {
      if (
        id.type !== "Identifier" ||
        counts.get(id.name) !== 1 ||
        scopes.unmodifiedBinding(id.name, id) === undefined ||
        init === null
      ) {
        continue;
      }
      const evidence = factoryCall(init, imported);
      if (evidence !== undefined) {
        result.push({ name: id.name, ...evidence });
      }
    }
  }
  return result;
}

/** Record source binding and literal call input only, with no run-time factory assumption. */
export function observeComputedPropertySyntax(
  parsed: ParseResult,
  scopes: LoaderBindingAnalysis,
): ComputedPropertySyntax {
  const imported = namedImports(parsed.program, scopes);
  const keys: ComputedKeySyntax[] = [];
  new Visitor({
    ObjectExpression(node) {
      for (const property of node.properties) {
        if (property.type !== "Property" || !property.computed) {
          continue;
        }
        const { key } = property;
        const binding =
          property.kind === "init" &&
          !property.method &&
          key.type === "MemberExpression" &&
          !key.computed &&
          !key.optional
            ? imported(key.object)
            : undefined;
        const field =
          key.type === "MemberExpression" && key.property.type === "Identifier"
            ? key.property.name
            : undefined;
        const span = { start: key.start, end: key.end };
        keys.push(
          binding === undefined || field === undefined
            ? span
            : { ...span, member: { binding, field } },
        );
      }
    },
  }).visit(parsed.program);
  return { keys, factoryExports: factoryExports(parsed, scopes, imported) };
}
