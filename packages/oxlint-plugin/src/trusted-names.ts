// The one place a rule trusts a name it reads from the source.
//
// A rule that keys on `process`, `Promise`, `setTimeout` or `Bun` must not
// accept a local, a parameter or an import that happens to share the name.
// A name is trusted here only as a global the file does not declare
// (unresolved, or a built-in the scope analysis lists without a definition);
// imports are trusted by their declaration through
// `resolveImportedExpressionForEnforcement`, never by their local name.
// Locals are followed to every value they can hold. Every lookup names its
// polarity: a check that reports matches when any value matches, and a
// check that allows or suppresses matches only when every value matches,
// nothing is unknown and no call arguments are pre-bound.
// src/trusted-names.test.ts keeps every other name read out of the rules.

import type { ESTree } from "@oxlint/plugins";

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

/** Whether `identifier` names a binding declared outside its own function. */
export const isBoundOutsideFunction = (
  context: ScopeContext,
  identifier: ESTree.IdentifierReference,
): boolean => {
  const binding = resolveVariable(context, identifier);
  return (
    binding !== null &&
    binding.scope.variableScope !==
      context.sourceCode.getScope(identifier).variableScope
  );
};

export const REFERENCE_ROOT = { global: "global", import: "import" } as const;

/** Where a trusted reference starts: the global object, or an import. */
export type ReferenceRoot =
  | { type: typeof REFERENCE_ROOT.global }
  | { type: typeof REFERENCE_ROOT.import; source: string; imported: string };

/**
 * Whether `boundArguments` is the exact count, or a lower bound because a
 * `.bind` spread an array of unknown length (`f.bind(null, ...rest)`).
 */
export const BOUND_COUNT = { exact: "exact", atLeast: "atLeast" } as const;
export type BoundCount = (typeof BOUND_COUNT)[keyof typeof BOUND_COUNT];

/**
 * A trusted root and the properties read off it. `boundArguments` counts the
 * arguments `.bind` fixed ahead of the call's own (`Date.bind(null, value)`
 * has one); `boundCount` says whether that count is exact.
 */
export type TrustedReference = {
  root: ReferenceRoot;
  path: readonly string[];
  boundArguments: number;
  boundCount: BoundCount;
};

/** Whether `.bind` may have fixed arguments ahead of the call's own. */
export const mayHaveBoundArguments = ({
  boundArguments,
  boundCount,
}: TrustedReference): boolean =>
  boundArguments > 0 || boundCount === BOUND_COUNT.atLeast;

const memberOf = (
  owner: TrustedReference,
  key: string,
): TrustedReference | null => {
  const { root, path } = owner;
  if (mayHaveBoundArguments(owner)) {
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
            boundCount: BOUND_COUNT.exact,
          };
        }
        break;
      default:
        root satisfies never;
    }
  }
  return {
    root,
    path: [...path, key],
    boundArguments: 0,
    boundCount: BOUND_COUNT.exact,
  };
};

/**
 * Every trusted reference a value can be, and whether some value it can hold
 * is none (`opaque`): a parameter, a call result, a computed key.
 */
type TrustedReferences = {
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
// `throughRest` marks a binding inside an object rest, which keeps only the
// source's other own enumerable properties.
type PatternPaths = {
  properties: string[] | null;
  fallbacks: PatternSource[];
  throughRest: boolean;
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
    return pattern === binding
      ? { properties: [], fallbacks: [], throughRest: false }
      : null;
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
      throughRest: found.throughRest,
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
    // An object rest copies the source's other own enumerable properties:
    // its members may be the source's, or missing (a sibling key, an
    // inherited or non-enumerable member).
    if (isAstNode(property) && property.type === "RestElement") {
      const found = patternPaths(binding, property.argument);
      if (found !== null) {
        return {
          properties: found.properties,
          fallbacks: found.fallbacks,
          throughRest: true,
        };
      }
      continue;
    }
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

// Assignments whose result is one of the operands: `a ||= b` leaves `a` or
// writes `b`. Any other compound operator (`+=`) computes a new value.
const SELECTING_ASSIGNMENTS: ReadonlySet<string> = new Set([
  "=",
  "||=",
  "&&=",
  "??=",
]);

// The pattern a write reference assigns through: the left side of its
// assignment, or the identifier itself for an update. Null when the write
// stores a computed value (`a += b`, `a++`) rather than its right side.
const assignmentPattern = (
  identifier: AstNode,
  writeExpr: unknown,
): unknown => {
  let child: unknown = identifier;
  let parent: unknown = identifier.parent;
  while (isAstNode(parent)) {
    if (parent.type === "AssignmentExpression") {
      if (
        typeof parent.operator !== "string" ||
        !SELECTING_ASSIGNMENTS.has(parent.operator)
      ) {
        return null;
      }
      return parent.left === child && parent.right === writeExpr
        ? parent.left
        : identifier;
    }
    if (parent.type === "UpdateExpression") {
      return null;
    }
    child = parent;
    parent = parent.parent;
  }
  return identifier;
};

// Nodes between a parameter's binding and the whole parameter.
const PARAMETER_PATTERN_PARTS: ReadonlySet<string> = new Set([
  "AssignmentPattern",
  "ObjectPattern",
  "ArrayPattern",
  "Property",
  "RestElement",
]);

// The whole parameter a parameter binding sits in (`{ a = 1 } = {}` for
// `a`), or null when the binding is not inside one.
const parameterPattern = (binding: unknown): AstNode | null => {
  if (!isAstNode(binding)) {
    return null;
  }
  let current: AstNode = binding;
  while (isAstNode(current.parent)) {
    const { parent } = current;
    if (Array.isArray(parent.params) && parent.params.includes(current)) {
      return current;
    }
    if (!PARAMETER_PATTERN_PARTS.has(parent.type)) {
      return null;
    }
    current = parent;
  }
  return null;
};

const BIND = "bind";
const LOOP_HEADS: ReadonlySet<string> = new Set([
  "ForInStatement",
  "ForOfStatement",
]);

const FOLLOW = { locals: "locals", none: "none" } as const;
type Follow = (typeof FOLLOW)[keyof typeof FOLLOW];

type CollectOptions = { seen: ReadonlySet<unknown>; follow: Follow };

const collect = (
  context: ScopeContext,
  node: unknown,
  { seen, follow }: CollectOptions,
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
    const args = Array.isArray(expression.arguments)
      ? expression.arguments
      : [];
    // A spread fixes an unknown number of arguments: the target is still
    // what gets called, but how many arguments it was given is not known.
    const spread = args.some(
      (argument) => isAstNode(argument) && argument.type === "SpreadElement",
    );
    const fixed = Math.max(
      args.filter(
        (argument) => !isAstNode(argument) || argument.type !== "SpreadElement",
      ).length - 1,
      0,
    );
    const target = collect(context, callee.object, { seen, follow });
    return {
      references: target.references.map((reference) => ({
        ...reference,
        boundArguments: reference.boundArguments + fixed,
        boundCount: spread ? BOUND_COUNT.atLeast : reference.boundCount,
      })),
      opaque: target.opaque || spread,
    };
  }
  if (expression.type === "MemberExpression") {
    const key = memberPropertyName(expression);
    return key === null
      ? OPAQUE
      : following(collect(context, expression.object, { seen, follow }), [key]);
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
          boundCount: BOUND_COUNT.exact,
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
              boundCount: BOUND_COUNT.exact,
            },
          ],
          opaque: false,
        };
  }
  if (follow === FOLLOW.none) {
    return OPAQUE;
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
        collect(context, fallback.source, { seen: nextSeen, follow }),
        fallback.properties,
      ),
    );
    parts.push(
      found.properties === null
        ? OPAQUE
        : following(
            collect(context, source, { seen: nextSeen, follow }),
            found.properties,
          ),
    );
    if (found.throughRest) {
      parts.push(OPAQUE);
    }
    return merge(parts);
  };
  const parts: TrustedReferences[] = variable.defs.map((definition) => {
    if (definition.type === "Parameter") {
      // A caller may pass anything; a default is one more value.
      const pattern = parameterPattern(definition.name);
      const found =
        pattern === null ? null : patternPaths(definition.name, pattern);
      return merge([
        OPAQUE,
        ...(found?.fallbacks ?? []).map((fallback) =>
          following(
            collect(context, fallback.source, { seen: nextSeen, follow }),
            fallback.properties,
          ),
        ),
      ]);
    }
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
    // or `for...in` binding holds whatever the loop yields, and an ambient
    // `declare const` whatever the environment provides.
    const declaration: unknown = declarator.parent;
    return isAstNode(declaration) &&
      (declaration.declare === true ||
        (isAstNode(declaration.parent) &&
          LOOP_HEADS.has(declaration.parent.type)))
      ? OPAQUE
      : NOTHING;
  });
  for (const reference of variable.references) {
    if (
      reference.isWrite() &&
      !reference.init &&
      isAstNode(reference.identifier)
    ) {
      const pattern = assignmentPattern(
        reference.identifier,
        reference.writeExpr,
      );
      parts.push(
        pattern === null
          ? OPAQUE
          : fromPattern(pattern, reference.writeExpr, reference.identifier),
      );
    }
  }
  return merge(parts);
};

/**
 * How a rule uses a match, which decides what an uncertain value counts as:
 * - `reports`: the match is reported, so a value that may be the reference
 *   (any candidate, a pre-bound call included) matches.
 * - `allows`: the match excuses something (a fake clock, a restoration), so
 *   a value matches only when it surely is the reference: every candidate
 *   agrees, none is opaque, and `.bind` fixed no arguments (which would shift
 *   the call's own).
 */
export const POLARITY = { reports: "reports", allows: "allows" } as const;
export type Polarity = (typeof POLARITY)[keyof typeof POLARITY];

/**
 * The trusted references a value can evaluate to, under `polarity`, as a
 * root (the global object, or an import) and a property path from it:
 * `Bun.sleep`, `globalThis.Bun.sleep` and `const { sleep } = Bun` are the
 * global `["Bun", "sleep"]`; `jest.useFakeTimers` with `jest` from
 * "bun:test" is that import's `["useFakeTimers"]`, and a namespace member is
 * the export itself. A local is followed through its declaration pattern
 * (object and array destructuring, defaults, static computed keys) and every
 * later write; `.bind` is seen through. A parameter, a call result, a
 * computed key or a computed write is never trusted: under `reports` it adds
 * nothing, under `allows` it empties the result.
 */
export const resolveTrustedReferences = (
  context: ScopeContext,
  node: unknown,
  polarity: Polarity,
): readonly TrustedReference[] => {
  const { references, opaque } = collect(context, node, {
    seen: new Set(),
    follow: FOLLOW.locals,
  });
  switch (polarity) {
    case POLARITY.reports:
      return references;
    case POLARITY.allows:
      return opaque || references.some(mayHaveBoundArguments) ? [] : references;
    default:
      polarity satisfies never;
      throw new Error(`unknown polarity ${String(polarity)}`);
  }
};

/**
 * The reference `matches` accepts among those a value can evaluate to, under
 * `polarity`: under `reports` any accepted candidate, under `allows` the
 * first candidate when every one is accepted. Null when none qualifies.
 */
export const findTrustedReference = (
  context: ScopeContext,
  node: unknown,
  polarity: Polarity,
  matches: (reference: TrustedReference) => boolean,
): TrustedReference | null => {
  const references = resolveTrustedReferences(context, node, polarity);
  switch (polarity) {
    case POLARITY.reports:
      return references.find(matches) ?? null;
    case POLARITY.allows:
      return references.length > 0 && references.every(matches)
        ? (references[0] ?? null)
        : null;
    default:
      polarity satisfies never;
      throw new Error(`unknown polarity ${String(polarity)}`);
  }
};

/**
 * What a name or member chain is by itself, without following a local to its
 * values: a global, an import, or a member of either; null for a local or
 * anything else. For a rule that walks aliases on its own terms.
 */
export const directTrustedReference = (
  context: ScopeContext,
  node: unknown,
): TrustedReference | null => {
  const { references, opaque } = collect(context, node, {
    seen: new Set(),
    follow: FOLLOW.none,
  });
  return opaque ? null : (references[0] ?? null);
};

const samePath = (left: readonly string[], right: readonly string[]) =>
  left.length === right.length &&
  left.every((part, index) => part === right[index]);

/** Whether `node` is the global at `path` under `polarity`. */
export const isTrustedGlobalPath = (
  context: ScopeContext,
  node: unknown,
  path: readonly string[],
  polarity: Polarity,
): boolean =>
  findTrustedReference(
    context,
    node,
    polarity,
    (reference) =>
      reference.root.type === REFERENCE_ROOT.global &&
      samePath(reference.path, path),
  ) !== null;
