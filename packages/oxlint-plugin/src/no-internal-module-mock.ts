// Tests mock external packages and runtime builtins, never a module of the
// repository itself.
//
// A module mock replaces the real module for everything that imports it. The
// test then proves that the code under test calls a function of that name
// with those arguments, not that the real module still honours the contract:
// a renamed export, a changed return shape or a new required argument leaves
// the mock, and the test, green. Bun's module registry is also shared by
// every test file in the process. Under Bun 1.5, mocking a module that
// another test file already loaded drops its importers from the registry, so
// a later mock patches a copy the test does not hold
// (https://github.com/oven-sh/bun/issues/51180).
//
// no-internal-module-mock
//   Flagged: a module mock (`mock.module` of "bun:test"; `mock` and
//     `doMock` on the `jest` of "bun:test" or "@jest/globals", the `vi` of
//     "bun:test" or "vitest", `vitest`'s `vitest`, or an undeclared global
//     `jest` or `vi`; Jest's `setMock` and `unstable_mockModule`), also
//     through an alias, a namespace import, a static computed key
//     (`mock["module"]`), an optional call, a local read off it, `.bind`,
//     `.call`, `.apply`, a sequence (`(0, mock.module)`) or a chained call
//     on `jest` or `vi` (`jest.mock(a).mock(b)`), whose module argument
//     names
//       a relative or absolute path;
//       a package that resolves to a directory outside every `node_modules`
//         directory: a workspace package or another linked source directory;
//       anything else that is neither a runtime builtin nor a package
//         installed under a `node_modules` directory above the file (a path
//         alias such as `@/`, a subpath import such as `#internal`, the
//         package's own name), because the rule cannot place it;
//       a value other than a static string, or an argument a `.bind` (on
//         any value the callee may hold) may have fixed, a spread may have
//         moved or `.apply` passes in anything but an array literal, for
//         the same reason.
//   Allowed: runtime builtins (`node:*`, `bun:*`, `bun` and the bare Node
//     builtin names) and packages installed under `node_modules`. They are
//     external boundaries, bounded by their own release contract.
//
// The fix: give the dependency to the code under test as a parameter or a
// factory seam, and pass a plain fake in the test. When the module wraps an
// external boundary, mock the package it calls instead.
//
// The rule checks every file it is enabled for; scope it to test files,
// test helpers and test preloads in the configuration.

import type { Plugin } from "@oxlint/plugins";
import { realpathSync } from "node:fs";
import { isBuiltin } from "node:module";
import path from "node:path";

import { definePlugin } from "./plugin.ts";
import {
  BOUND_COUNT,
  mayHaveBoundArguments,
  POLARITY,
  REFERENCE_ROOT,
  resolveTrustedReferences,
  type TrustedReference,
} from "./trusted-names.ts";
import {
  isAstNode,
  memberPropertyName,
  type ScopeContext,
  staticStringValue,
  unwrapExpression,
} from "./utils.ts";

const RULE = "no-internal-module-mock";
const NODE_MODULES = "node_modules";

// The module-mock methods of each framework object, the modules that export
// those objects (`bun test` provides "vitest" itself), and the objects a
// test runner provides as globals.
const MODULE_MOCK_METHODS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["mock", new Set(["module"])],
  ["jest", new Set(["mock", "doMock", "setMock", "unstable_mockModule"])],
  ["vi", new Set(["mock", "doMock"])],
  ["vitest", new Set(["mock", "doMock"])],
]);
const MODULE_MOCK_OWNER_EXPORTS: ReadonlyMap<
  string,
  ReadonlySet<string>
> = new Map([
  ["bun:test", new Set(["mock", "jest", "vi"])],
  ["@jest/globals", new Set(["jest"])],
  ["vitest", new Set(["vi", "vitest"])],
]);
const MODULE_MOCK_GLOBALS: ReadonlySet<string> = new Set(["jest", "vi"]);

const isModuleMockMethod = (owner: string, method: string | undefined) =>
  method !== undefined && MODULE_MOCK_METHODS.get(owner)?.has(method) === true;

const isModuleMock = ({ root, path: members }: TrustedReference): boolean => {
  switch (root.type) {
    case REFERENCE_ROOT.global: {
      const [owner, method] = members;
      return (
        members.length === 2 &&
        owner !== undefined &&
        MODULE_MOCK_GLOBALS.has(owner) &&
        isModuleMockMethod(owner, method)
      );
    }
    case REFERENCE_ROOT.import:
      return (
        MODULE_MOCK_OWNER_EXPORTS.get(root.source)?.has(root.imported) ===
          true &&
        members.length === 1 &&
        isModuleMockMethod(root.imported, members.at(0))
      );
    default:
      root satisfies never;
      throw new Error(`unknown reference root ${String(root)}`);
  }
};

// The framework objects whose methods return the object itself, so a call
// on one can be chained (`jest.mock(a).mock(b)`). Any method counts: a
// chained module mock is reported whichever method came before it.
const CHAINABLE_OWNERS: ReadonlySet<string> = new Set(["jest", "vi", "vitest"]);

// The framework object a call of `reference` returns, when it is a method of
// a chainable one. The returned object carries no bound arguments.
const chainedOwner = ({
  root,
  path: members,
}: TrustedReference): TrustedReference | null => {
  const unbound = { root, boundArguments: 0, boundCount: BOUND_COUNT.exact };
  switch (root.type) {
    case REFERENCE_ROOT.global: {
      const [owner] = members;
      return members.length === 2 &&
        owner !== undefined &&
        MODULE_MOCK_GLOBALS.has(owner)
        ? { ...unbound, path: [owner] }
        : null;
    }
    case REFERENCE_ROOT.import:
      return members.length === 1 &&
        CHAINABLE_OWNERS.has(root.imported) &&
        MODULE_MOCK_OWNER_EXPORTS.get(root.source)?.has(root.imported) === true
        ? { ...unbound, path: [] }
        : null;
    default:
      root satisfies never;
      throw new Error(`unknown reference root ${String(root)}`);
  }
};

const MOCK_TARGET = {
  none: "none",
  argument: "argument",
  hidden: "hidden",
} as const;

// What a call mocks: nothing, the module its argument `node` names, or a
// module the rule cannot read (a `.bind` may have fixed the argument, a
// spread may have moved it, or `.apply` takes a list that is no array
// literal).
type MockTarget =
  | { type: typeof MOCK_TARGET.none }
  | { type: typeof MOCK_TARGET.argument; node: unknown }
  | { type: typeof MOCK_TARGET.hidden };

const CALL_METHOD = "call";
const APPLY_METHOD = "apply";

// `(0, mock.module)` calls `mock.module`.
const lastExpression = (node: unknown): unknown => {
  const expression = unwrapExpression(node);
  return isAstNode(expression) &&
    expression.type === "SequenceExpression" &&
    Array.isArray(expression.expressions)
    ? lastExpression(expression.expressions.at(-1))
    : expression;
};

// Every reference a callee can be (see trusted-names.ts), also read off the
// result of a chainable framework call.
const calleeReferences = (
  context: ScopeContext,
  node: unknown,
): readonly TrustedReference[] => {
  const callee = lastExpression(node);
  const direct = resolveTrustedReferences(context, callee, POLARITY.reports);
  if (!isAstNode(callee) || callee.type !== "MemberExpression") {
    return direct;
  }
  const key = memberPropertyName(callee);
  const receiver = lastExpression(callee.object);
  if (
    key === null ||
    !isAstNode(receiver) ||
    receiver.type !== "CallExpression"
  ) {
    return direct;
  }
  const chained = calleeReferences(context, receiver.callee).flatMap(
    (reference) => {
      const owner = chainedOwner(reference);
      return owner === null ? [] : [{ ...owner, path: [...owner.path, key] }];
    },
  );
  return [...direct, ...chained];
};

// Every module-mock reference a callee can be; one that may carry bound
// arguments hides the module it mocks.
const moduleMocks = (context: ScopeContext, callee: unknown) =>
  calleeReferences(context, callee).filter(isModuleMock);

const isSpread = (node: unknown): boolean =>
  isAstNode(node) && node.type === "SpreadElement";

type MockCall = { callee: unknown; arguments: readonly unknown[] };

// The module a call mocks: `mock.module(id)`, `mock.module.call(owner, id)`
// and `mock.module.apply(owner, [id])`.
const mockTarget = (context: ScopeContext, call: MockCall): MockTarget => {
  const direct = moduleMocks(context, call.callee);
  if (direct.length > 0) {
    return direct.some(mayHaveBoundArguments)
      ? { type: MOCK_TARGET.hidden }
      : { type: MOCK_TARGET.argument, node: call.arguments.at(0) };
  }
  const callee = lastExpression(call.callee);
  if (!isAstNode(callee) || callee.type !== "MemberExpression") {
    return { type: MOCK_TARGET.none };
  }
  const method = memberPropertyName(callee);
  if (method !== CALL_METHOD && method !== APPLY_METHOD) {
    return { type: MOCK_TARGET.none };
  }
  const invoked = moduleMocks(context, callee.object);
  if (invoked.length === 0) {
    return { type: MOCK_TARGET.none };
  }
  // Both take the receiver first; `.call` then the module, `.apply` the
  // list holding it. A spread up to there moves it by an unknown count.
  if (
    invoked.some(mayHaveBoundArguments) ||
    call.arguments.slice(0, 2).some(isSpread)
  ) {
    return { type: MOCK_TARGET.hidden };
  }
  if (method === CALL_METHOD) {
    return { type: MOCK_TARGET.argument, node: call.arguments.at(1) };
  }
  const list = unwrapExpression(call.arguments.at(1));
  return isAstNode(list) &&
    list.type === "ArrayExpression" &&
    Array.isArray(list.elements)
    ? { type: MOCK_TARGET.argument, node: list.elements.at(0) }
    : { type: MOCK_TARGET.hidden };
};

const PLACEMENT = {
  external: "external",
  workspace: "workspace",
  unplaced: "unplaced",
} as const;
type Placement = (typeof PLACEMENT)[keyof typeof PLACEMENT];

const RUNTIME_PREFIXES = ["node:", "bun:"] as const;
const RUNTIME_MODULE = "bun";

const isRuntimeBuiltin = (specifier: string): boolean =>
  specifier === RUNTIME_MODULE ||
  RUNTIME_PREFIXES.some((prefix) => specifier.startsWith(prefix)) ||
  isBuiltin(specifier);

const isPathSpecifier = (specifier: string): boolean =>
  specifier === "." ||
  specifier === ".." ||
  specifier.startsWith("./") ||
  specifier.startsWith("../") ||
  path.isAbsolute(specifier);

// The package a bare specifier names (`@scope/name` for `@scope/name/sub`),
// or null when it cannot name one: an empty or dot segment could resolve
// outside the package, and a backslash separates path segments on Windows.
const packageNameOf = (specifier: string): string | null => {
  if (specifier.includes("\\") || specifier.includes("\0")) {
    return null;
  }
  const segments = specifier.split("/");
  if (segments.some((segment) => ["", ".", ".."].includes(segment))) {
    return null;
  }
  const scoped = specifier.startsWith("@");
  if (scoped && segments.length < 2) {
    return null;
  }
  return segments.slice(0, scoped ? 2 : 1).join("/");
};

// The real path of a `node_modules` entry, or null when it is missing or
// cannot be read (a broken link, a link loop): resolution then goes on to
// the parent directory, as Node's and Bun's does.
const readablePath = (candidate: string): string | null => {
  try {
    return realpathSync(candidate);
  } catch {
    return null;
  }
};

// Where a package found from `directory` lives, the way Node and Bun
// resolve it: the nearest readable `node_modules/<name>` up the tree. An
// installed package resolves into a `node_modules` directory (Bun's isolated
// store and global cache included); a workspace package or other linked
// source directory resolves outside every one.
const placePackage = (name: string, directory: string): Placement => {
  const real = readablePath(path.join(directory, NODE_MODULES, name));
  if (real !== null) {
    return real.split(path.sep).includes(NODE_MODULES)
      ? PLACEMENT.external
      : PLACEMENT.workspace;
  }
  const parent = path.dirname(directory);
  return parent === directory ? PLACEMENT.unplaced : placePackage(name, parent);
};

/** Whether `specifier`, mocked from a file in `directory`, is external. */
export const placeSpecifier = (
  specifier: string,
  directory: string,
): Placement => {
  if (isRuntimeBuiltin(specifier)) {
    return PLACEMENT.external;
  }
  if (isPathSpecifier(specifier)) {
    return PLACEMENT.workspace;
  }
  const name = packageNameOf(specifier);
  return name === null
    ? PLACEMENT.unplaced
    : placePackage(name, path.resolve(directory));
};

const SEAM =
  "Give the dependency to the code under test as a parameter or a factory seam and pass a plain fake in the test.";
const SHARED_REGISTRY =
  "Bun's module registry is shared by every test file in the process: under Bun 1.5, mocking a module that another test file already loaded drops its importers from the registry, so a later mock patches a copy the test does not hold (oven-sh/bun#51180).";

const plugin: Plugin = definePlugin({
  meta: { name: RULE },
  rules: {
    [RULE]: {
      meta: {
        type: "problem",
        messages: {
          workspaceMock: `This mock replaces "{{specifier}}", a module of this repository, so the test keeps passing when the real module changes. ${SEAM} ${SHARED_REGISTRY}`,
          unplacedMock: `This mock replaces "{{specifier}}", which is neither a runtime builtin nor a package installed under node_modules, so it may be a module of this repository. Mock only builtins and installed packages. ${SEAM} ${SHARED_REGISTRY}`,
          computedMock: `This mock names its module with a computed value, so the rule cannot tell an installed package from a module of this repository. Name an installed package with a string literal, or: ${SEAM} ${SHARED_REGISTRY}`,
        },
      },
      createOnce(context) {
        return {
          CallExpression(node) {
            const target = mockTarget(context, node);
            switch (target.type) {
              case MOCK_TARGET.none:
                return;
              case MOCK_TARGET.hidden:
                context.report({ node, messageId: "computedMock" });
                return;
              case MOCK_TARGET.argument:
                break;
              default:
                target satisfies never;
                throw new Error(`unknown mock target ${String(target)}`);
            }
            const specifier = staticStringValue(target.node);
            if (specifier === null) {
              context.report({ node, messageId: "computedMock" });
              return;
            }
            const placement = placeSpecifier(
              specifier,
              path.dirname(context.filename),
            );
            switch (placement) {
              case PLACEMENT.external:
                return;
              case PLACEMENT.workspace:
                context.report({
                  node,
                  messageId: "workspaceMock",
                  data: { specifier },
                });
                return;
              case PLACEMENT.unplaced:
                context.report({
                  node,
                  messageId: "unplacedMock",
                  data: { specifier },
                });
                return;
              default:
                placement satisfies never;
                throw new Error(`unknown placement ${String(placement)}`);
            }
          },
        };
      },
    },
  },
});

export default plugin;
