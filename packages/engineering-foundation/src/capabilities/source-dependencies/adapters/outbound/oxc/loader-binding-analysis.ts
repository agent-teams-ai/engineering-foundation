import {
  Visitor,
  type CallExpression,
  type Expression,
  type Node,
  type ParseResult,
  type Program,
} from "oxc-parser";
import type {
  ComputedKeySyntax,
  ComputedPropertySyntax,
  FactoryExportSyntax,
  StaticImportBinding,
} from "../../../application/model/source-workspace.js";

import { LoaderLexicalScopes } from "./loader-lexical-scopes.js";
import {
  builtinOrigin,
  memberOrigin,
  propertyName,
  unwrapExpression,
  type LexicalBinding,
  type LexicalScope,
  type LoaderOrigin,
} from "./loader-syntax.js";

function isImportMetaUrl(expression: Expression): boolean {
  const value = unwrapExpression(expression);
  return (
    value.type === "MemberExpression" &&
    propertyName(value.property, value.computed) === "url" &&
    value.object.type === "MetaProperty" &&
    value.object.meta.name === "import" &&
    value.object.property.name === "meta"
  );
}

function opaqueOrigins(origins: readonly LoaderOrigin[]): readonly LoaderOrigin[] {
  return origins.map((origin) => ({ ...origin, opaque: true }));
}

function originKey(origin: LoaderOrigin): string {
  return `${origin.kind}:${origin.opaque === true}`;
}

/** Finite provenance analysis, not an interpreter or flow-sensitive points-to analysis. */
export class LoaderBindingAnalysis {
  readonly #scopes: LoaderLexicalScopes;
  readonly #origins = new WeakMap<LexicalBinding, readonly LoaderOrigin[]>();
  readonly #dependents = new WeakMap<LexicalBinding, Set<LexicalBinding>>();
  readonly #pending = new Set<LexicalBinding>();
  #current: LexicalBinding | undefined;

  constructor(program: Program, path: string) {
    this.#scopes = new LoaderLexicalScopes(program, path);
  }

  unmodifiedBinding(name: string, at: Node): LexicalBinding | undefined {
    return this.#scopes.unmodifiedBinding(name, at);
  }

  callOrigins(call: CallExpression): readonly LoaderOrigin[] {
    return this.#calleeOrigins(call.callee, this.#scopes.scope(call));
  }

  #calleeOrigins(value: Expression, scope: LexicalScope): readonly LoaderOrigin[] {
    const callee = unwrapExpression(value);
    return callee.type === "MemberExpression"
      ? this.#expressionOrigins(callee.object, scope).flatMap(
          (object) =>
            memberOrigin(object, propertyName(callee.property, callee.computed), true) ?? [],
        )
      : this.#expressionOrigins(callee, scope);
  }

  #bindingOrigins(binding: LexicalBinding): readonly LoaderOrigin[] {
    if (this.#current !== undefined) {
      const dependents = this.#dependents.get(binding) ?? new Set<LexicalBinding>();
      dependents.add(this.#current);
      this.#dependents.set(binding, dependents);
    }
    if (!this.#origins.has(binding)) {
      this.#origins.set(binding, []);
      this.#refreshBinding(binding);
    }
    if (this.#current === undefined) {
      // Each kind/opacity pair can be added only once. Cycles converge without
      // discarding evidence or repeatedly enumerating paths through alias graphs.
      for (const pending of this.#pending) {
        this.#pending.delete(pending);
        this.#refreshBinding(pending);
      }
    }
    return this.#origins.get(binding) ?? [];
  }

  #refreshBinding(binding: LexicalBinding): void {
    const previous = this.#current;
    this.#current = binding;
    const origins = binding.declaredOrigin === undefined ? [] : [binding.declaredOrigin];
    if (binding.initialBinding !== undefined) {
      origins.push(...this.#bindingOrigins(binding.initialBinding));
    }
    for (const input of binding.inputs) {
      let candidates = this.#expressionOrigins(
        input.expression,
        this.#scopes.scope(input.expression),
      );
      for (const property of input.properties) {
        candidates = candidates.flatMap((candidate) => memberOrigin(candidate, property) ?? []);
      }
      origins.push(...candidates);
    }
    this.#current = previous;
    // Keep every possible loader kind after writes; selecting the last one can hide a load.
    const result = binding.mutable ? opaqueOrigins(origins) : origins;
    const unique = new Map(result.map((origin) => [originKey(origin), origin]));
    const known = this.#origins.get(binding) ?? [];
    if (unique.size !== known.length || known.some((origin) => !unique.has(originKey(origin)))) {
      this.#origins.set(binding, [...unique.values()]);
      for (const dependent of this.#dependents.get(binding) ?? []) {
        this.#pending.add(dependent);
      }
    }
  }

  #expressionOrigins(value: Expression, scope: LexicalScope): readonly LoaderOrigin[] {
    const expression = unwrapExpression(value);
    if (expression.type === "Identifier") {
      const binding = this.#scopes.resolve(expression.name, scope);
      return binding === undefined ? [] : this.#bindingOrigins(binding);
    }
    if (expression.type === "MemberExpression") {
      return this.#expressionOrigins(expression.object, scope).flatMap(
        (object) =>
          memberOrigin(object, propertyName(expression.property, expression.computed)) ?? [],
      );
    }
    if (expression.type === "AssignmentExpression") {
      // Plain assignment evaluates to its RHS, independently of the written
      // binding's opacity. Logical assignments may instead retain the LHS.
      if (expression.operator === "=") {
        return this.#expressionOrigins(expression.right, scope);
      }
      if (
        expression.operator === "||=" ||
        expression.operator === "&&=" ||
        expression.operator === "??="
      ) {
        const left = expression.left;
        const origins =
          left.type === "ArrayPattern" || left.type === "ObjectPattern"
            ? []
            : this.#expressionOrigins(left, scope);
        return opaqueOrigins([...origins, ...this.#expressionOrigins(expression.right, scope)]);
      }
      // Arithmetic and bitwise assignment results are coerced values, not loaders.
      return [];
    }
    if (expression.type === "ConditionalExpression" || expression.type === "LogicalExpression") {
      const branches =
        expression.type === "ConditionalExpression"
          ? [expression.consequent, expression.alternate]
          : [expression.left, expression.right];
      return opaqueOrigins(branches.flatMap((branch) => this.#expressionOrigins(branch, scope)));
    }
    if (expression.type === "SequenceExpression") {
      const last = expression.expressions.at(-1);
      return last === undefined ? [] : this.#expressionOrigins(last, scope);
    }
    return expression.type === "CallExpression"
      ? this.#calleeOrigins(expression.callee, scope).flatMap(
          (callee) => this.#callResultOrigin(expression, callee) ?? [],
        )
      : [];
  }

  #callResultOrigin(expression: CallExpression, callee: LoaderOrigin): LoaderOrigin | undefined {
    const argument = expression.arguments[0];
    if (callee.kind === "bound-loader-factory") {
      return { kind: "loader", opaque: true };
    }
    if (callee.kind === "factory") {
      return {
        kind: "loader",
        ...(callee.opaque === true ||
        argument === undefined ||
        argument.type === "SpreadElement" ||
        !isImportMetaUrl(argument)
          ? { opaque: true }
          : {}),
      };
    }
    if (callee.kind !== "loader" && callee.kind !== "builtin-getter") {
      return undefined;
    }
    if (argument?.type !== "Literal" || typeof argument.value !== "string") {
      return undefined;
    }
    const origin = builtinOrigin(argument.value);
    return origin === undefined
      ? undefined
      : { ...origin, ...(callee.opaque === true ? { opaque: true } : {}) };
  }
}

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
