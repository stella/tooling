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
  NAMESPACE_IMPORT,
  resolveImportedExpressionForEnforcement,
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

export const REFERENCE_ROOT = { global: "global", import: "import" } as const;

/** Where a trusted reference starts: the global object, or an import. */
export type ReferenceRoot =
  | { type: typeof REFERENCE_ROOT.global }
  | { type: typeof REFERENCE_ROOT.import; source: string; imported: string };

/** A trusted root and the properties read off it. */
export type TrustedReference = {
  root: ReferenceRoot;
  path: readonly string[];
};

const memberOf = (
  owner: TrustedReference | null,
  key: string | null,
): TrustedReference | null => {
  if (owner === null || key === null) {
    return null;
  }
  const { root, path } = owner;
  if (path.length === 0) {
    switch (root.type) {
      case REFERENCE_ROOT.global:
        if (GLOBAL_OBJECTS.has(key)) {
          return owner;
        }
        break;
      case REFERENCE_ROOT.import:
        // A namespace import's member is the module's export.
        if (root.imported === NAMESPACE_IMPORT) {
          return {
            root: {
              type: REFERENCE_ROOT.import,
              source: root.source,
              imported: key,
            },
            path: [],
          };
        }
        break;
      default:
        root satisfies never;
    }
  }
  return { root, path: [...path, key] };
};

/**
 * What a value is, as a trusted root and a property path from it, or null
 * when it is anything else. The root is the global object (`Bun.sleep`,
 * `globalThis.Bun.sleep`) or an import (`jest.useFakeTimers` with `jest`
 * from "bun:test"; a namespace member is the export itself). Aliases
 * (`const s = Bun.sleep`) and destructuring (`const { sleep } = Bun`) are
 * followed through never-reassigned locals; any other local or parameter is
 * not trusted.
 */
export const resolveTrustedReference = (
  context: ScopeContext,
  node: unknown,
  seen: Set<unknown> = new Set(),
): TrustedReference | null => {
  const expression = unwrapExpression(node);
  if (!isAstNode(expression) || seen.has(expression)) {
    return null;
  }
  seen.add(expression);
  if (expression.type === "MemberExpression") {
    return memberOf(
      resolveTrustedReference(context, expression.object, seen),
      memberPropertyName(expression),
    );
  }
  if (!isIdentifierReference(expression)) {
    return null;
  }
  const variable = resolveVariable(context, expression);
  if (variable === null || variable.defs.length === 0) {
    return {
      root: { type: REFERENCE_ROOT.global },
      path: GLOBAL_OBJECTS.has(expression.name) ? [] : [expression.name],
    };
  }
  const definition = variable.defs.at(0);
  if (definition?.type === "ImportBinding") {
    const binding = resolveImportedExpressionForEnforcement(
      context,
      expression,
    );
    return binding === null
      ? null
      : { root: { type: REFERENCE_ROOT.import, ...binding }, path: [] };
  }
  const alias = stableInitializer(variable);
  if (alias !== null) {
    return resolveTrustedReference(context, alias, seen);
  }
  // `const { sleep } = Bun`, `const { useFakeTimers } = jest`.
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
    ? memberOf(
        resolveTrustedReference(context, declarator.init, seen),
        getPropertyName(property.key),
      )
    : null;
};

/**
 * The global a value is, as a property path from the global object, or null
 * when it is anything else: `["Bun", "sleep"]` for `Bun.sleep`,
 * `globalThis.Bun.sleep`, `const s = Bun.sleep` and `const { sleep } = Bun`;
 * `[]` for the global object.
 */
export const trustedGlobalPath = (
  context: ScopeContext,
  node: unknown,
): readonly string[] | null => {
  const reference = resolveTrustedReference(context, node);
  return reference?.root.type === REFERENCE_ROOT.global ? reference.path : null;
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
