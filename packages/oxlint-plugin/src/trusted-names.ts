// The one place a rule trusts a name it reads from the source.
//
// A rule that keys on `process`, `Promise`, `setTimeout` or `Bun` must not
// accept a local, a parameter or an import that happens to share the name.
// A name is trusted here only as a global the file does not declare
// (unresolved, or a built-in the scope analysis lists without a definition);
// imports are trusted by their declaration through
// `resolveImportedExpressionForEnforcement`, never by their local name.
// Locals are followed to every value they can hold
// (`resolveTrustedReferences`); a rule that needs one answer takes
// `resolveTrustedReference`, which is null unless all of them agree.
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
  staticStringValue,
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

/**
 * A trusted root and the properties read off it. `boundArguments` counts the
 * arguments `.bind` fixed ahead of the call's own (`Date.bind(null, value)`
 * has one).
 */
export type TrustedReference = {
  root: ReferenceRoot;
  path: readonly string[];
  boundArguments: number;
};

const memberOf = (
  owner: TrustedReference,
  key: string,
): TrustedReference | null => {
  const { root, path, boundArguments } = owner;
  if (boundArguments > 0) {
    return null;
  }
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
            boundArguments: 0,
          };
        }
        break;
      default:
        root satisfies never;
    }
  }
  return { root, path: [...path, key], boundArguments: 0 };
};

/**
 * Every trusted reference a value can be, and whether some value it can hold
 * is none (`opaque`): a parameter, a call result, a computed key.
 */
export type TrustedReferences = {
  references: readonly TrustedReference[];
  opaque: boolean;
};

const OPAQUE: TrustedReferences = { references: [], opaque: true };
const NOTHING: TrustedReferences = { references: [], opaque: false };

const merge = (parts: readonly TrustedReferences[]): TrustedReferences => ({
  references: parts.flatMap(({ references }) => references),
  opaque: parts.some(({ opaque }) => opaque),
});

const following = (
  resolved: TrustedReferences,
  properties: readonly string[],
): TrustedReferences => {
  let references: (TrustedReference | null)[] = [...resolved.references];
  for (const property of properties) {
    references = references.map((reference) =>
      reference === null ? null : memberOf(reference, property),
    );
  }
  const kept = references.filter((reference) => reference !== null);
  return {
    references: kept,
    opaque: resolved.opaque || kept.length < references.length,
  };
};

type PatternSource = { source: unknown; properties: string[] };
// `properties` is the member path from the assigned value to the binding,
// or null when a computed key hides it; `fallbacks` are defaults on the way.
type PatternPaths = {
  properties: string[] | null;
  fallbacks: PatternSource[];
};

// Where `binding`, an identifier node, sits in a declaration or assignment
// pattern.
const patternPaths = (
  binding: unknown,
  pattern: unknown,
): PatternPaths | null => {
  if (!isAstNode(pattern)) {
    return null;
  }
  if (pattern.type === "Identifier") {
    return pattern === binding ? { properties: [], fallbacks: [] } : null;
  }
  if (pattern.type === "AssignmentPattern") {
    const found = patternPaths(binding, pattern.left);
    if (found !== null && found.properties !== null) {
      // A default supplies this subtree, so its path starts here.
      found.fallbacks.push({
        source: pattern.right,
        properties: found.properties,
      });
    }
    return found;
  }
  const withProperty = (
    value: unknown,
    property: string | null,
  ): PatternPaths | null => {
    const found = patternPaths(binding, value);
    if (found === null) {
      return null;
    }
    return {
      properties:
        property === null || found.properties === null
          ? null
          : [property, ...found.properties],
      fallbacks: found.fallbacks,
    };
  };
  if (pattern.type === "ArrayPattern" && Array.isArray(pattern.elements)) {
    for (const [index, element] of pattern.elements.entries()) {
      const found = withProperty(element, String(index));
      if (found !== null) {
        return found;
      }
    }
    return null;
  }
  if (pattern.type !== "ObjectPattern" || !Array.isArray(pattern.properties)) {
    return null;
  }
  for (const property of pattern.properties) {
    if (!isAstNode(property) || property.type !== "Property") {
      continue;
    }
    const key =
      property.computed === true
        ? staticStringValue(property.key)
        : getPropertyName(property.key);
    const found = withProperty(property.value, key);
    if (found !== null) {
      return found;
    }
  }
  return null;
};

// The pattern a write reference assigns through: the left side of its
// assignment, or the identifier itself for an update.
const assignmentPattern = (
  identifier: AstNode,
  writeExpr: unknown,
): unknown => {
  let child: unknown = identifier;
  let parent: unknown = identifier.parent;
  while (isAstNode(parent)) {
    if (parent.type === "AssignmentExpression") {
      return parent.left === child && parent.right === writeExpr
        ? parent.left
        : identifier;
    }
    child = parent;
    parent = parent.parent;
  }
  return identifier;
};

const BIND = "bind";
const LOOP_HEADS: ReadonlySet<string> = new Set([
  "ForInStatement",
  "ForOfStatement",
]);

const collect = (
  context: ScopeContext,
  node: unknown,
  seen: ReadonlySet<unknown>,
): TrustedReferences => {
  const expression = unwrapExpression(node);
  if (!isAstNode(expression)) {
    return OPAQUE;
  }
  if (expression.type === "CallExpression") {
    // `f.bind(thisArg, ...fixed)` calls `f`.
    const callee = unwrapExpression(expression.callee);
    if (
      !isAstNode(callee) ||
      callee.type !== "MemberExpression" ||
      memberPropertyName(callee) !== BIND
    ) {
      return OPAQUE;
    }
    const fixed = Array.isArray(expression.arguments)
      ? Math.max(expression.arguments.length - 1, 0)
      : 0;
    const target = collect(context, callee.object, seen);
    return {
      references: target.references.map((reference) => ({
        ...reference,
        boundArguments: reference.boundArguments + fixed,
      })),
      opaque: target.opaque,
    };
  }
  if (expression.type === "MemberExpression") {
    const key = memberPropertyName(expression);
    return key === null
      ? OPAQUE
      : following(collect(context, expression.object, seen), [key]);
  }
  if (!isIdentifierReference(expression)) {
    return OPAQUE;
  }
  const variable = resolveVariable(context, expression);
  if (variable === null || variable.defs.length === 0) {
    return {
      references: [
        {
          root: { type: REFERENCE_ROOT.global },
          path: GLOBAL_OBJECTS.has(expression.name) ? [] : [expression.name],
          boundArguments: 0,
        },
      ],
      opaque: false,
    };
  }
  if (variable.defs.some((definition) => definition.type === "ImportBinding")) {
    const binding = resolveImportedExpressionForEnforcement(
      context,
      expression,
    );
    return binding === null
      ? OPAQUE
      : {
          references: [
            {
              root: { type: REFERENCE_ROOT.import, ...binding },
              path: [],
              boundArguments: 0,
            },
          ],
          opaque: false,
        };
  }
  // A cycle (`a = a`) adds no value the other writes do not.
  if (seen.has(variable)) {
    return NOTHING;
  }
  const nextSeen = new Set(seen).add(variable);
  // A local holds its initializer and every value written to it later: a
  // closure or a conditional write can keep an earlier value.
  const fromPattern = (
    pattern: unknown,
    source: unknown,
    binding: unknown,
  ): TrustedReferences => {
    const found = patternPaths(binding, pattern);
    if (found === null) {
      return OPAQUE;
    }
    const parts = found.fallbacks.map((fallback) =>
      following(
        collect(context, fallback.source, nextSeen),
        fallback.properties,
      ),
    );
    parts.push(
      found.properties === null
        ? OPAQUE
        : following(collect(context, source, nextSeen), found.properties),
    );
    return merge(parts);
  };
  const parts: TrustedReferences[] = variable.defs.map((definition) => {
    const declarator: unknown = definition.node;
    if (
      definition.type !== "Variable" ||
      !isAstNode(declarator) ||
      declarator.type !== "VariableDeclarator"
    ) {
      return OPAQUE;
    }
    if (declarator.init !== null && declarator.init !== undefined) {
      return fromPattern(declarator.id, declarator.init, definition.name);
    }
    // `let clock;` holds nothing callable until a write below; a `for...of`
    // or `for...in` binding holds whatever the loop yields.
    const declaration: unknown = declarator.parent;
    return isAstNode(declaration) &&
      isAstNode(declaration.parent) &&
      LOOP_HEADS.has(declaration.parent.type)
      ? OPAQUE
      : NOTHING;
  });
  for (const reference of variable.references) {
    if (
      reference.isWrite() &&
      !reference.init &&
      isAstNode(reference.identifier)
    ) {
      parts.push(
        fromPattern(
          assignmentPattern(reference.identifier, reference.writeExpr),
          reference.writeExpr,
          reference.identifier,
        ),
      );
    }
  }
  return merge(parts);
};

/**
 * Every trusted reference a value can evaluate to, as a root (the global
 * object, or an import) and a property path from it: `Bun.sleep`,
 * `globalThis.Bun.sleep` and `const { sleep } = Bun` are the global
 * `["Bun", "sleep"]`; `jest.useFakeTimers` with `jest` from "bun:test" is
 * that import's `["useFakeTimers"]`, and a namespace member is the export
 * itself. A local is followed through its declaration pattern (object and
 * array destructuring, defaults, static computed keys) and every later
 * write; `.bind` is seen through. A parameter, a call result or a computed
 * key is never trusted and makes the result `opaque`.
 */
export const resolveTrustedReferences = (
  context: ScopeContext,
  node: unknown,
): TrustedReferences => collect(context, node, new Set());

const sameReference = (left: TrustedReference, right: TrustedReference) =>
  left.boundArguments === right.boundArguments &&
  left.path.length === right.path.length &&
  left.path.every((part, index) => part === right.path[index]) &&
  (left.root.type === REFERENCE_ROOT.global
    ? right.root.type === REFERENCE_ROOT.global
    : right.root.type === REFERENCE_ROOT.import &&
      left.root.source === right.root.source &&
      left.root.imported === right.root.imported);

/**
 * The one trusted reference a value is, or null when it can be anything else
 * or several things, or `.bind` fixed arguments (which shift the call's own).
 */
export const resolveTrustedReference = (
  context: ScopeContext,
  node: unknown,
): TrustedReference | null => {
  const { references, opaque } = resolveTrustedReferences(context, node);
  const [first] = references;
  return !opaque &&
    first !== undefined &&
    first.boundArguments === 0 &&
    references.every((reference) => sameReference(reference, first))
    ? first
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
