// The one place a rule trusts a name it reads from the source.
//
// A rule that keys on `process`, `Promise`, `setTimeout` or `Bun` must not
// accept a local, a parameter or an import that happens to share the name.
// A name is trusted here only as a global the file does not declare
// (unresolved, or a built-in the scope analysis lists without a definition);
// imports are trusted by their declaration through
// `resolveImportedExpressionForEnforcement`, never by their local name.
// src/trusted-names.test.ts keeps every other name read out of the rules.

import {
  getPropertyName,
  isAstNode,
  isIdentifierReference,
  memberPropertyName,
  resolveVariable,
  stableInitializer,
  unwrapExpression,
} from "./utils.ts";
import type { AstNode, ScopeContext } from "./utils.ts";

/** The name `node` refers to when it is a global the file does not declare. */
export const trustedGlobalName = (
  context: ScopeContext,
  node: unknown,
): string | null => {
  const expression = unwrapExpression(node);
  if (!isIdentifierReference(expression)) {
    return null;
  }
  const variable = resolveVariable(context, expression);
  return variable === null || variable.defs.length === 0
    ? expression.name
    : null;
};

export const isTrustedGlobal = (
  context: ScopeContext,
  node: unknown,
  name: string,
): boolean => trustedGlobalName(context, node) === name;

// The initialiser of a never-reassigned local `node` names, to follow an alias
// back to the trusted name it was built from.
export const aliasInitializer = (
  context: ScopeContext,
  node: unknown,
): AstNode | null => {
  const expression = unwrapExpression(node);
  if (!isIdentifierReference(expression)) {
    return null;
  }
  const variable = resolveVariable(context, expression);
  return variable === null ? null : stableInitializer(variable);
};

// Names of the global object itself: their members are the globals.
const GLOBAL_OBJECTS: ReadonlySet<string> = new Set([
  "globalThis",
  "global",
  "window",
  "self",
]);

const globalMember = (
  owner: readonly string[] | null,
  key: string | null,
): readonly string[] | null => {
  if (owner === null || key === null) {
    return null;
  }
  return owner.length === 0 && GLOBAL_OBJECTS.has(key) ? [] : [...owner, key];
};

/**
 * The global a value is, as a property path from the global object, or null
 * when it is anything else: `["Bun", "sleep"]` for `Bun.sleep`,
 * `globalThis.Bun.sleep`, `const s = Bun.sleep` and `const { sleep } = Bun`;
 * `[]` for the global object. Aliases and destructuring are followed through
 * never-reassigned locals; any other local, parameter or import is not a
 * global.
 */
export const trustedGlobalPath = (
  context: ScopeContext,
  node: unknown,
  seen: Set<unknown> = new Set(),
): readonly string[] | null => {
  const expression = unwrapExpression(node);
  if (!isAstNode(expression) || seen.has(expression)) {
    return null;
  }
  seen.add(expression);
  if (expression.type === "MemberExpression") {
    return globalMember(
      trustedGlobalPath(context, expression.object, seen),
      memberPropertyName(expression),
    );
  }
  if (!isIdentifierReference(expression)) {
    return null;
  }
  const variable = resolveVariable(context, expression);
  if (variable === null || variable.defs.length === 0) {
    return GLOBAL_OBJECTS.has(expression.name) ? [] : [expression.name];
  }
  const alias = stableInitializer(variable);
  if (alias !== null) {
    return trustedGlobalPath(context, alias, seen);
  }
  // `const { sleep } = Bun`, `const { setTimeout: wait } = globalThis`.
  const definition = variable.defs.at(0);
  const declarator: unknown = definition?.node;
  if (
    variable.defs.length !== 1 ||
    definition?.type !== "Variable" ||
    variable.references.some(
      (reference) => reference.isWrite() && !reference.init,
    ) ||
    !isAstNode(declarator) ||
    declarator.type !== "VariableDeclarator" ||
    !isAstNode(declarator.id) ||
    declarator.id.type !== "ObjectPattern" ||
    !Array.isArray(declarator.id.properties)
  ) {
    return null;
  }
  const property: unknown = declarator.id.properties.find(
    (candidate) =>
      isAstNode(candidate) &&
      candidate.type === "Property" &&
      candidate.computed !== true &&
      candidate.value === definition.name,
  );
  return isAstNode(property)
    ? globalMember(
        trustedGlobalPath(context, declarator.init, seen),
        getPropertyName(property.key),
      )
    : null;
};

/** Whether `node` is the global at `path` (see `trustedGlobalPath`). */
export const isTrustedGlobalPath = (
  context: ScopeContext,
  node: unknown,
  path: readonly string[],
): boolean => {
  const found = trustedGlobalPath(context, node);
  return (
    found !== null &&
    found.length === path.length &&
    found.every((part, index) => part === path[index])
  );
};
