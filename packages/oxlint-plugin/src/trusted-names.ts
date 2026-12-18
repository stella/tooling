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
  isIdentifierReference,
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
