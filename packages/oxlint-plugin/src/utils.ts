// Shared AST helpers for the rules in this folder.
//
// Oxlint plugin AST nodes are passed in untyped. Each helper narrows from
// `unknown` so rule files can call them without per-call type ceremony or
// shared type-import boilerplate.

import type { ESTree, Ranged, Scope, Variable } from "@oxlint/plugins";

export type AstNode = Ranged & { type: string } & Record<string, unknown>;

type FilenameContext = {
  filename?: string;
  getFilename?: () => string;
};

export const filenameForContext = (context: FilenameContext): string =>
  (context.filename ?? context.getFilename?.() ?? "").replaceAll("\\", "/");

export const isAstNode = (node: unknown): node is AstNode =>
  typeof node === "object" &&
  node !== null &&
  "type" in node &&
  typeof node.type === "string" &&
  "range" in node;

export const isIdentifier = (
  node: unknown,
  name?: string,
): node is AstNode & { type: "Identifier"; name: string } => {
  if (!isAstNode(node) || node.type !== "Identifier") {
    return false;
  }
  if (typeof node.name !== "string") {
    return false;
  }
  return name === undefined || node.name === name;
};

export type SourceComment = { range: [number, number]; value: string };

export const isSourceComment = (value: unknown): value is SourceComment =>
  typeof value === "object" &&
  value !== null &&
  "value" in value &&
  typeof value.value === "string" &&
  "range" in value &&
  Array.isArray(value.range) &&
  value.range.length === 2 &&
  value.range.every((offset) => typeof offset === "number");

export const lineStartOf = (text: string, offset: number): number =>
  text.lastIndexOf("\n", offset - 1) + 1;

export const lineEndOf = (text: string, offset: number): number => {
  const end = text.indexOf("\n", offset);
  return end === -1 ? text.length : end;
};

export const isStringLiteral = (
  node: unknown,
): node is AstNode & { type: "Literal"; value: string } =>
  isAstNode(node) && node.type === "Literal" && typeof node.value === "string";

// Callers with a computed key must distinguish a name from a variable.
export const getPropertyName = (node: unknown): string | null => {
  if (isIdentifier(node)) {
    return node.name;
  }
  if (isStringLiteral(node)) {
    return node.value;
  }
  return null;
};

export const staticStringValue = (node: unknown): string | null => {
  const expression = unwrapExpression(node);
  if (expression === null) return null;
  node = expression;
  if (isStringLiteral(node)) return node.value;
  if (
    !isAstNode(node) ||
    node.type !== "TemplateLiteral" ||
    !Array.isArray(node.expressions) ||
    node.expressions.length !== 0 ||
    !Array.isArray(node.quasis)
  )
    return null;
  const quasi = node.quasis.at(0);
  if (!isAstNode(quasi)) return null;
  const value = quasi.value;
  const cooked =
    typeof value === "object" && value !== null
      ? Reflect.get(value, "cooked")
      : undefined;
  return typeof cooked === "string" ? cooked : null;
};

export const objectPropertyName = (node: unknown): string | null => {
  if (!isAstNode(node) || node.type !== "Property") {
    return null;
  }
  return node.computed === true
    ? staticStringValue(node.key)
    : getPropertyName(node.key);
};

export const memberPropertyName = (node: unknown): string | null => {
  if (!isAstNode(node) || node.type !== "MemberExpression") {
    return null;
  }
  if (node.computed !== true) {
    return getPropertyName(node.property);
  }
  return staticStringValue(node.property);
};

export const invokedCallee = (node: unknown): AstNode | null => {
  if (!isAstNode(node) || node.type !== "CallExpression") {
    return null;
  }
  const callee = unwrapExpression(node.callee);
  if (!isAstNode(callee)) {
    return null;
  }
  if (
    callee.type === "SequenceExpression" &&
    Array.isArray(callee.expressions)
  ) {
    return unwrapExpression(callee.expressions.at(-1));
  }
  if (
    callee.type === "MemberExpression" &&
    (memberPropertyName(callee) === "call" ||
      memberPropertyName(callee) === "apply")
  ) {
    return unwrapExpression(callee.object);
  }
  return callee;
};

// Match `<object>.<property>` member access where both halves are
// Identifiers and the access is not computed.
export const isMemberAccess = (
  node: unknown,
  object: string,
  property: string,
): boolean =>
  isAstNode(node) &&
  node.type === "MemberExpression" &&
  node.computed === false &&
  isIdentifier(node.object, object) &&
  isIdentifier(node.property, property);

// Match `CallExpression` whose callee is an Identifier with the given name.
export const isCallTo = (node: unknown, name: string): boolean =>
  isAstNode(node) &&
  node.type === "CallExpression" &&
  isIdentifier(node.callee, name);

// Resolve the dot-notation name of a callee: an Identifier, or a
// non-computed MemberExpression chain (e.g. `t.String`, `Schema.is`,
// `process.stderr.write`). Returns null when the chain is computed
// or the property name itself can't be resolved.
//
// If the chain is rooted at a non-Identifier expression (e.g. `foo().bar`),
// returns the bare property name ("bar") rather than null. Callers that
// match the result against a fixed allowlist must consider whether they
// need to distinguish `foo().createSafeHandler` from `createSafeHandler`.
export const getCalleeName = (callee: unknown): string | null => {
  if (isIdentifier(callee)) {
    return callee.name;
  }
  if (!isAstNode(callee) || callee.type !== "MemberExpression") {
    return null;
  }
  if (callee.computed !== false) {
    return null;
  }
  const objectName = getCalleeName(callee.object);
  const propertyName = getPropertyName(callee.property);
  if (propertyName === null) {
    return null;
  }
  return objectName === null ? propertyName : `${objectName}.${propertyName}`;
};

// Parser wrappers with no value transformation of their own.
export const EXPRESSION_WRAPPER_TYPES = [
  "ParenthesizedExpression",
  "ChainExpression",
  "TSNonNullExpression",
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSTypeAssertion",
  "TSInstantiationExpression",
] as const;

// Keep the parser's other expression-bearing contexts intact.
export const unwrapExpression = (node: unknown): AstNode | null => {
  while (isAstNode(node)) {
    const { type } = node;
    if (
      !(EXPRESSION_WRAPPER_TYPES satisfies readonly ESTree.Node["type"][]).some(
        (wrapper) => wrapper === type,
      )
    )
      return node;
    node = node.expression;
  }
  return null;
};

export type LiteralArgumentResolution =
  | { status: "known"; args: unknown[] }
  | { status: "opaque"; args: unknown[]; spread: unknown; tail: unknown[] };

// Expand literal array spreads and retain unresolved spread nodes in sequence.
// Positional readers use only `args`, the prefix before the first barrier;
// source inspectors can still inspect later entries in `tail`.
export const resolveLiteralArraySpreads = (
  args: unknown[],
): LiteralArgumentResolution => {
  const expanded: unknown[] = [];
  const append = (argument: unknown): void => {
    if (!isAstNode(argument) || argument.type !== "SpreadElement") {
      expanded.push(argument);
      return;
    }
    const expression = unwrapExpression(argument.argument);
    if (
      expression?.type !== "ArrayExpression" ||
      !Array.isArray(expression.elements)
    ) {
      expanded.push(argument);
      return;
    }
    for (const element of expression.elements) append(element);
  };
  for (const argument of args) append(argument);
  const barrierIndex = expanded.findIndex(
    (argument) => isAstNode(argument) && argument.type === "SpreadElement",
  );
  if (barrierIndex === -1) return { status: "known", args: expanded };
  const spread = expanded.at(barrierIndex);
  return {
    status: "opaque",
    args: expanded.slice(0, barrierIndex),
    spread,
    tail: expanded.slice(barrierIndex + 1),
  };
};

// Resolve an ImportSpecifier's imported binding name (Identifier.name or
// string-Literal.value). Returns null when the specifier shape is unexpected.
export const getImportedName = (specifier: unknown): string | null => {
  if (!isAstNode(specifier) || specifier.type !== "ImportSpecifier") {
    return null;
  }
  const imported = specifier.imported;
  if (isIdentifier(imported)) {
    return imported.name;
  }
  if (isStringLiteral(imported)) {
    return imported.value;
  }
  return null;
};

// Resolve an ImportSpecifier's local binding name. This differs from
// getImportedName for aliased imports such as `import { source as local }`.
export const getImportLocalName = (specifier: unknown): string | null => {
  if (!isAstNode(specifier) || specifier.type !== "ImportSpecifier") {
    return null;
  }
  return isIdentifier(specifier.local) ? specifier.local.name : null;
};

export const FUNCTION_NODE_TYPES: ReadonlySet<string> = new Set([
  "ArrowFunctionExpression",
  "FunctionDeclaration",
  "FunctionExpression",
]);

// An Identifier the parser emitted as a value reference (it carries a range,
// which synthetic name nodes do not).
export const isIdentifierReference = (
  node: unknown,
): node is ESTree.IdentifierReference =>
  isIdentifier(node) && Array.isArray(node.range);

export type ScopeContext = {
  sourceCode: { getScope: (node: ESTree.Node) => Scope };
};

export const resolveVariable = (
  context: ScopeContext,
  identifier: ESTree.IdentifierReference,
): Variable | null => {
  let scope: Scope | null = context.sourceCode.getScope(identifier);
  while (scope !== null) {
    const variable = scope.set.get(identifier.name);
    if (variable !== undefined) {
      return variable;
    }
    scope = scope.upper;
  }
  return null;
};

const isSingleAssignment = (variable: Variable): boolean =>
  variable.references.every(
    (reference) => !reference.isWrite() || reference.init,
  );

// The initializer of a variable declared exactly once and never reassigned.
export const stableInitializer = (variable: Variable): AstNode | null => {
  const definition = variable.defs.at(0);
  if (
    variable.defs.length !== 1 ||
    definition?.type !== "Variable" ||
    !isAstNode(definition.node) ||
    definition.node.type !== "VariableDeclarator" ||
    !isIdentifier(definition.node.id) ||
    !isSingleAssignment(variable)
  ) {
    return null;
  }
  return isAstNode(definition.node.init) ? definition.node.init : null;
};

type ImportedBinding = { source: string; imported: string };
/** The `imported` of a namespace import (`import * as ns`). */
export const NAMESPACE_IMPORT = "*";

const memberOfNamespace = (
  base: ImportedBinding | null,
  property: string | null,
): ImportedBinding | null =>
  base?.imported === NAMESPACE_IMPORT && property !== null
    ? { source: base.source, imported: property }
    : null;

const bindingFromVariable = (
  context: ScopeContext,
  variable: Variable,
  seen: Set<unknown>,
): ImportedBinding | null => {
  const definition = variable.defs.at(0);
  if (variable.defs.length !== 1 || definition === undefined) {
    return null;
  }
  const node: unknown = definition.node;
  if (definition.type === "ImportBinding") {
    const declaration: unknown = definition.parent;
    if (
      !isAstNode(node) ||
      node.importKind === "type" ||
      !isAstNode(declaration) ||
      declaration.type !== "ImportDeclaration" ||
      declaration.importKind === "type" ||
      !isStringLiteral(declaration.source)
    ) {
      return null;
    }
    const source = declaration.source.value;
    if (node.type === "ImportNamespaceSpecifier") {
      return { source, imported: NAMESPACE_IMPORT };
    }
    if (node.type === "ImportDefaultSpecifier") {
      return { source, imported: "default" };
    }
    const imported = getImportedName(node);
    return imported === null ? null : { source, imported };
  }
  if (
    definition.type !== "Variable" ||
    !isAstNode(node) ||
    node.type !== "VariableDeclarator" ||
    !isSingleAssignment(variable)
  ) {
    return null;
  }
  if (isIdentifier(node.id)) {
    return resolveImportedExpressionForEnforcement(context, node.init, seen);
  }
  // `const { setTimeout: delay } = timers`, for a namespace import `timers`.
  if (
    !isAstNode(node.id) ||
    node.id.type !== "ObjectPattern" ||
    !Array.isArray(node.id.properties)
  ) {
    return null;
  }
  const property: unknown = node.id.properties.find(
    (candidate) =>
      isAstNode(candidate) &&
      candidate.type === "Property" &&
      candidate.computed !== true &&
      candidate.value === definition.name,
  );
  return isAstNode(property)
    ? memberOfNamespace(
        resolveImportedExpressionForEnforcement(context, node.init, seen),
        getPropertyName(property.key),
      )
    : null;
};

// The module export an expression evaluates to, or null for a local,
// parameter, call result, or unresolved global.
export const resolveImportedExpressionForEnforcement = (
  context: ScopeContext,
  node: unknown,
  seen: Set<unknown> = new Set(),
): ImportedBinding | null => {
  const expression = unwrapExpression(node);
  if (!isAstNode(expression) || seen.has(expression)) {
    return null;
  }
  seen.add(expression);
  if (isIdentifierReference(expression)) {
    const variable = resolveVariable(context, expression);
    return variable === null
      ? null
      : bindingFromVariable(context, variable, seen);
  }
  if (expression.type === "MemberExpression") {
    const base = resolveImportedExpressionForEnforcement(
      context,
      expression.object,
      seen,
    );
    return memberOfNamespace(base, memberPropertyName(expression));
  }
  return null;
};
