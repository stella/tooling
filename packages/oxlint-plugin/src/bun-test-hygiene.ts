// Test-run hygiene for suites written against `bun:test`.
//
// Oxlint's jest and vitest rules recognise their own frameworks' imports and
// globals, not `bun:test`, so a committed `test.only` or an unexplained
// `test.skip` in a Bun suite passes lint. These rules resolve each test
// function through its import (named, aliased, or a namespace member such as
// `bt.test`) and only consider calls that reach a `bun:test` export. Modifier
// detection (`.only`, `.skip`, `.todo`) fails closed: any property chain that
// starts at a `bun:test` export, or at a name the file neither declares nor
// imports, counts, also after the modifier is stored or passed around.
//
// no-focused-tests
//   Flagged wherever referenced: test.only, it.only, describe.only,
//            test["only"], test.only.each(table), test.if(condition).only
//
// no-disabled-tests
//   Flagged without a reason comment on the same line or directly above:
//            every `.skip`/`.skipIf`/`.todo`/`.todoIf` access on a test
//            function chain, plus bun:test's xtest(...), xit(...), and
//            xdescribe(...) exports.
//   Allowed: a conditional skip, whose condition is its reason:
//            `.skipIf(condition)`, `.todoIf(condition)`, or a disabled
//            registration in a branch of `if (condition)` (also a ternary or
//            logical arm). A literal condition (`true`, `1`) is no reason.
//   Options: `strict: true` rejects every disabled registration, with or
//            without a reason, conditional or not.
//            `strict: { envGates: ["NAME"] }` is strict too, except that a
//            describe block disabled by `describe.skipIf(condition)`, or by
//            `describe.skip` in a branch of `if (condition)`, is accepted when
//            the condition is built only from environment reads, NAME among
//            them, and skips only while one of them is missing:
//            `!databaseUrl || !runGate`, `!(a && b)`, `X === undefined`. An
//            else branch needs the opposite (`if (runGate) ... else`). `??`,
//            literals and other operands are not accepted.
//
// no-forced-database-drop
//   Flagged: SQL string and template literals that use DROP DATABASE with
//            the FORCE option outside quoted values and comments.
//
// no-identical-title
//   Flagged: two tests (or two describe blocks) with the same static title in
//            the same block. Titles built from expressions and `.each` format
//            strings are not compared, and each branch of a conditional is a
//            block of its own, so the skipped and the real registration of
//            one suite may share a title.
//
// no-promise-matchers
//   Flagged: expect(promise).rejects.*, expect(promise).resolves.*, also
//            after `.not`, on the `bun:test` `expect` (named, aliased, or a
//            namespace member).
//            An `expect(...).rejects` that is not awaited can settle after the
//            test ends, so its failure lands on a later test or is lost.
//   Allowed: `expect(await promise)...` for a resolved value, and
//            `expect(await rejectionOf(promise))...` (from
//            `@stll/test-kit`) for a rejection. Another
//            framework's `expect` (Playwright) is not considered.
//
// no-global-testing-library-screen
//   Flagged: binding `screen` from a `@testing-library/*` package, by import or
//            by destructuring `await import("@testing-library/...")`.
//   `screen` is bound to the `document` that was global when Testing Library
//   first loaded. When several DOM test files each register their own window
//   in one process, `screen` queries another file's document. Tests query
//   through the object `render()` returns instead.
//
// require-module-mock-reset
//   Every test using a module-scope standalone `mock(...)` binding must be
//   enclosed by a `beforeEach` or `afterEach` that restores its default state:
//   `mock()` needs `mockReset()`; `mock(implementation)` needs `mockReset()`
//   followed by a default implementation; and a mock whose implementation is
//   never overridden may use `mockClear()`. A parent describe's hook covers
//   nested suites, but not sibling suites. A spy must be created in a
//   `beforeEach` or a test (never at module scope) and be restored by
//   `mock.restore()` in an enclosing `afterEach`, or by the creating test's
//   own `finally`: restoring a spy detaches it for the rest of the file.
//
// require-fetch-after-all
//   A globalThis.fetch assignment in beforeAll must have another assignment
//   in afterAll at the same describe or file scope. A preload cannot hook the
//   end of a describe block, so the static pairing keeps sibling describes
//   from inheriting a replacement as their baseline. The rule checks direct
//   assignments only; it does not prove which value is restored.
//
// no-wait-for-under-fake-timers
//   Testing Library's retrying queries (`waitFor`, `findBy*`,
//   `waitForElementToBeRemoved`) advance a fake clock by their poll interval.
//   A test whose assertion becomes true through asynchronous work can
//   therefore race its own application timeout. Tests drive the fake clock in
//   `act`, then use a synchronous query or assertion. The rule follows
//   fake-timer installations (see fake-timers.ts) in a test callback and in
//   enclosing `beforeAll`/`beforeEach` callbacks, in hook execution order,
//   and takes the clock state at the wait: the last installation, or the
//   last real-timer restoration that is a direct statement of the test (or
//   of a `beforeEach`), before the wait decides. Changes after the wait do
//   not count, except an installation later in a loop around the wait,
//   which the next pass runs under. It fails closed: a restoration in a
//   nested block and installations in exclusive branches count as possibly
//   leaving fake timers active. Installations and restorations are those
//   fake-timers.ts recognises, with its `fakeTimerInstallers` and
//   `realTimerHelpers` options; a local function of the same name is none.
//   The rule skips a file that spells neither a retrying query nor an
//   installation, from the same tables.

import { type Plugin } from "@oxlint/plugins";

import {
  FAKE_TIMER_OPTION,
  type FakeTimerOption,
  installsFakeTimers,
  mentionsFakeTimerInstall,
  readFakeTimerOption,
  type RealTimerLookup,
  restoresRealTimers,
} from "./fake-timers.ts";
import { definePlugin } from "./plugin.ts";
import { moduleExportListSchema, optionsRecord } from "./rule-options.ts";
import {
  aliasInitializer,
  directTrustedReference,
  isTrustedGlobal,
  POLARITY,
  REFERENCE_ROOT,
  type TrustedReference as ResolvedReference,
} from "./trusted-names.ts";
import {
  getPropertyName,
  isAstNode,
  isIdentifier,
  isIdentifierReference,
  isSourceComment,
  isStringLiteral,
  lineEndOf,
  lineStartOf,
  memberPropertyName,
  resolveImportedExpressionForEnforcement,
  staticStringValue,
  unwrapExpression,
} from "./utils.ts";
import type { AstNode, ScopeContext, SourceComment } from "./utils.ts";

const BUN_TEST_MODULE = "bun:test";
const EXPECT_EXPORT = "expect";

const HOOK_EXPORT = {
  afterAll: "afterAll",
  afterEach: "afterEach",
  beforeAll: "beforeAll",
  beforeEach: "beforeEach",
} as const;
type HookExport = (typeof HOOK_EXPORT)[keyof typeof HOOK_EXPORT];
const FILE_HOOK_EXPORTS: ReadonlySet<string> = new Set(
  Object.values(HOOK_EXPORT),
);

const MOCK_EXPORT = "mock";
const SPY_EXPORT = "spyOn";
const MODULE_MOCK_EXPORTS = new Set([MOCK_EXPORT, SPY_EXPORT]);
const MODULE_MOCK_MEMBER = "module";
const RESTORE_ALL_METHOD = "restore";
const RESTORE_METHOD = "mockRestore";
const RESET_METHOD = "mockReset";
const CLEAR_METHOD = "mockClear";
// What a `finally` block restores when it calls `mock.restore()`.
const ALL_SPIES = "*";
const MOCK_DEFAULT_METHODS = new Set([
  "mockImplementation",
  "mockReturnValue",
  "mockResolvedValue",
  "mockRejectedValue",
]);
const MOCK_OVERRIDE_METHODS = new Set([
  ...MOCK_DEFAULT_METHODS,
  "mockImplementationOnce",
  "mockReturnValueOnce",
  "mockResolvedValueOnce",
  "mockRejectedValueOnce",
]);

const GLOBAL_THIS = "globalThis";
const FETCH_PROPERTY = "fetch";

const TESTING_LIBRARY_SCOPE = "@testing-library/";
const SCREEN_EXPORT = "screen";

// Modules whose fake-timer objects (`jest`, `vi`) and hooks the fake-timer
// rule follows; an unresolved global of the same name counts as well.
const TEST_FRAMEWORK_MODULES = new Set([
  BUN_TEST_MODULE,
  "vitest",
  "@jest/globals",
]);
// Testing Library's retrying queries: these waits and every `findBy*`.
const RETRYING_WAITS: ReadonlySet<string> = new Set([
  "waitFor",
  "waitForElementToBeRemoved",
]);
const FIND_QUERY_PREFIX = "findBy";
const FIND_QUERY = new RegExp(`^${FIND_QUERY_PREFIX}[A-Z]`, "u");
const isRetryingQuery = (name: string) =>
  RETRYING_WAITS.has(name) || FIND_QUERY.test(name);
// A report needs a retrying query, matched by its name, and an
// installation, so a file spelling either one not at all is skipped.
const mentionsRetryingQuery = (text: string) =>
  text.includes(FIND_QUERY_PREFIX) ||
  [...RETRYING_WAITS].some((name) => text.includes(name));
const LOOP_TYPES: ReadonlySet<string> = new Set([
  "DoWhileStatement",
  "ForInStatement",
  "ForOfStatement",
  "ForStatement",
  "WhileStatement",
]);

const FORCED_DATABASE_DROP =
  /(?:^|;)\s*DROP\s+DATABASE\b[^;]*(?:\bWITH\s*)?\(\s*FORCE\b/iu;
const SQL_IDENTIFIER_CHARACTER = /[A-Za-z0-9_$\u0080-\u{10ffff}]/u;
const SQL_DOLLAR_QUOTE =
  /\$(?:[A-Za-z_\u0080-\u{10ffff}][A-Za-z0-9_\u0080-\u{10ffff}]*)?\$/uy;

type SqlMaskState =
  | { type: "code" }
  | { type: "line-comment" }
  | { type: "block-comment"; depth: number }
  | { type: "quoted-identifier" }
  | { type: "quoted-string"; syntax: "standard" | "escaped" }
  | { type: "dollar-quoted"; delimiter: string };

// A quote inside a comment belongs to that comment, and vice versa.
const maskSqlValuesAndComments = (text: string) => {
  const masked: string[] = [];
  let state: SqlMaskState = { type: "code" };
  for (let index = 0; index < text.length; index++) {
    const character = text.charAt(index);
    const next = text.charAt(index + 1);
    switch (state.type) {
      case "line-comment":
        if (character === "\n" || character === "\r") {
          masked.push(character);
          state = { type: "code" };
        }
        continue;
      case "block-comment":
        if (character === "/" && next === "*") {
          state.depth++;
          index++;
        } else if (character === "*" && next === "/") {
          state.depth--;
          index++;
          if (state.depth === 0) {
            state = { type: "code" };
          }
        }
        continue;
      case "quoted-identifier":
        if (character === '"') {
          if (next === '"') {
            index++;
          } else {
            state = { type: "code" };
          }
        }
        continue;
      case "quoted-string":
        if (state.syntax === "escaped" && character === "\\") {
          index++;
        } else if (character === "'") {
          if (next === "'") {
            index++;
          } else {
            state = { type: "code" };
          }
        }
        continue;
      case "dollar-quoted":
        if (text.startsWith(state.delimiter, index)) {
          index += state.delimiter.length - 1;
          state = { type: "code" };
        }
        continue;
      case "code":
        if (character === "-" && next === "-") {
          masked.push(" ");
          state = { type: "line-comment" };
          index++;
          continue;
        }
        if (character === "/" && next === "*") {
          masked.push(" ");
          state = { type: "block-comment", depth: 1 };
          index++;
          continue;
        }
        if (character === '"') {
          masked.push(" __value__ ");
          state = { type: "quoted-identifier" };
          continue;
        }
        if (character === "'") {
          masked.push(" __value__ ");
          state = {
            type: "quoted-string",
            syntax:
              /[eE]/u.test(text.charAt(index - 1)) &&
              !SQL_IDENTIFIER_CHARACTER.test(text.charAt(index - 2))
                ? "escaped"
                : "standard",
          };
          continue;
        }
        if (
          character === "$" &&
          !SQL_IDENTIFIER_CHARACTER.test(text.charAt(index - 1))
        ) {
          SQL_DOLLAR_QUOTE.lastIndex = index;
          const delimiter = SQL_DOLLAR_QUOTE.exec(text)?.at(0);
          if (delimiter !== undefined) {
            masked.push(" __value__ ");
            state = { type: "dollar-quoted", delimiter };
            index += delimiter.length - 1;
            continue;
          }
        }
        masked.push(character);
        continue;
    }
  }
  return masked.join("");
};

const databaseDropText = (node: unknown) => {
  if (isStringLiteral(node)) {
    return node.value;
  }
  if (
    !isAstNode(node) ||
    node.type !== "TemplateLiteral" ||
    !Array.isArray(node.quasis)
  ) {
    return null;
  }
  return node.quasis
    .map((quasi: unknown) => {
      const value = isAstNode(quasi) ? quasi.value : null;
      return typeof value === "object" &&
        value !== null &&
        "cooked" in value &&
        typeof value.cooked === "string"
        ? value.cooked
        : "";
    })
    .join(" __identifier__ ");
};

const TEST_KIND = { describe: "describe", test: "test" } as const;
type TestKind = (typeof TEST_KIND)[keyof typeof TEST_KIND];

// `bun:test` exports that register a test or a block, by what they register.
const TEST_FUNCTIONS: ReadonlyMap<string, TestKind> = new Map([
  ["describe", TEST_KIND.describe],
  ["xdescribe", TEST_KIND.describe],
  ["it", TEST_KIND.test],
  ["test", TEST_KIND.test],
  ["xit", TEST_KIND.test],
  ["xtest", TEST_KIND.test],
]);

// Exports that are the disabled form of a test function themselves.
const DISABLED_FUNCTIONS = new Set(["xdescribe", "xit", "xtest"]);

const PROMISE_MATCHER_PROPERTIES = new Set(["rejects", "resolves"]);
const NEGATION_MODIFIER = "not";

const FOCUS_MODIFIER = "only";
const DISABLE_MODIFIER = {
  skip: "skip",
  skipIf: "skipIf",
  todo: "todo",
  todoIf: "todoIf",
} as const;
const DISABLE_MODIFIERS: ReadonlySet<string> = new Set(
  Object.values(DISABLE_MODIFIER),
);
const EACH_MODIFIER = "each";

const FUNCTION_TYPES = new Set([
  "ArrowFunctionExpression",
  "FunctionDeclaration",
  "FunctionExpression",
]);

// Comments that configure tooling rather than explain anything. The fixture
// harness (scripts/check-oxlint-fixture-counts.ts) rewrites disable directives
// into `fixture-expect` markers, which are directives too.
const DIRECTIVE_COMMENT =
  /^\s*(?:oxlint-|eslint-|@ts-|expect-clean:|fixture-expect\b|prettier-ignore)/u;
const HAS_LETTER = /\p{L}/u;

type TestRegistration = {
  call: AstNode;
  exportName: string;
  kind: TestKind;
  // Member and call modifiers between the export and the registering call,
  // in source order: `test.only.each(table)(...)` has ["only", "each"].
  modifiers: string[];
};

type TestFunctionReference = Omit<TestRegistration, "call">;

// A call is the registering one when nothing further chains off it:
// `test.if(condition)` inside `test.if(condition)("title", fn)` only selects
// a modifier, and reporting both would count the same test twice.
const isOutermostCall = (call: AstNode): boolean => {
  const parent = call.parent;
  if (!isAstNode(parent)) {
    return true;
  }
  if (parent.type === "CallExpression" && parent.callee === call) {
    return false;
  }
  return !(parent.type === "MemberExpression" && parent.object === call);
};

const TRUSTED = { global: "global", bunTest: "bunTest" } as const;

type TrustedReference =
  | { type: typeof TRUSTED.global; globalName: string }
  | { type: typeof TRUSTED.bunTest; imported: string };

// What a name is by itself (see directTrustedReference): a global the file
// does not declare or a `bun:test` export. A local, parameter or other import
// with the same name never is, so it cannot stand in for `process`, `Boolean`
// or `test`.
const frameworkReference = (
  reference: ResolvedReference | null,
): TrustedReference | null => {
  if (reference === null) {
    return null;
  }
  const { root, path } = reference;
  switch (root.type) {
    case REFERENCE_ROOT.global: {
      const [globalName] = path;
      return path.length === 1 && globalName !== undefined
        ? { type: TRUSTED.global, globalName }
        : null;
    }
    case REFERENCE_ROOT.import:
      return path.length === 0 && root.source === BUN_TEST_MODULE
        ? { type: TRUSTED.bunTest, imported: root.imported }
        : null;
    default:
      root satisfies never;
      throw new Error(`unknown reference root ${String(root)}`);
  }
};

const trustedReference = (
  context: ScopeContext,
  node: unknown,
): TrustedReference | null =>
  frameworkReference(directTrustedReference(context, node));

// The `bun:test` registration a call performs, following the callee chain
// through member modifiers (`.only`, `["skip"]`), modifier calls
// (`.if(condition)`, `.each(table)`) and never-reassigned aliases
// (`const x = xit`) down to the imported or global test function.
const testFunctionReference = (
  context: ScopeContext,
  expression: unknown,
): TestFunctionReference | null => {
  const modifiers: string[] = [];
  const followed = new Set<unknown>();
  let current = unwrapExpression(expression);
  while (current !== null) {
    const reference = trustedReference(context, current);
    const exportName =
      reference?.type === TRUSTED.bunTest
        ? reference.imported
        : reference?.globalName;
    const kind =
      exportName === undefined ? undefined : TEST_FUNCTIONS.get(exportName);
    if (exportName !== undefined && kind !== undefined) {
      return { exportName, kind, modifiers };
    }
    const alias =
      reference === null ? aliasInitializer(context, current) : null;
    if (alias !== null && !followed.has(alias)) {
      followed.add(alias);
      current = unwrapExpression(alias);
      continue;
    }
    if (current.type === "MemberExpression") {
      const modifier = memberPropertyName(current);
      if (modifier === null) {
        return null;
      }
      modifiers.unshift(modifier);
      current = unwrapExpression(current.object);
      continue;
    }
    if (current.type !== "CallExpression") {
      return null;
    }
    current = unwrapExpression(current.callee);
  }
  return null;
};

const testRegistration = (
  context: ScopeContext,
  call: unknown,
): TestRegistration | null => {
  if (
    !isAstNode(call) ||
    call.type !== "CallExpression" ||
    !isOutermostCall(call)
  ) {
    return null;
  }
  const reference = testFunctionReference(context, call.callee);
  return reference === null ? null : { call, ...reference };
};

const describeRegistration = ({
  exportName,
  modifiers,
}: TestFunctionReference): string => [exportName, ...modifiers].join(".");

const isReasonComment = (comment: SourceComment): boolean =>
  !DIRECTIVE_COMMENT.test(comment.value) && HAS_LETTER.test(comment.value);

type ReasonLookup = {
  comments: readonly SourceComment[];
  node: AstNode;
  text: string;
};

// A reason is a non-directive comment on the call's first line, or in the
// unbroken run of own-line comments directly above it (directives such as a
// disable comment may sit in that run).
const hasReasonComment = ({ comments, node, text }: ReasonLookup): boolean => {
  const lineStart = lineStartOf(text, node.range[0]);
  const lineEnd = lineEndOf(text, node.range[0]);
  if (
    comments.some(
      (comment) =>
        comment.range[0] >= lineStart &&
        comment.range[0] < lineEnd &&
        isReasonComment(comment),
    )
  ) {
    return true;
  }
  let boundary = lineStart;
  for (const comment of comments.toReversed()) {
    if (comment.range[1] > boundary) {
      continue;
    }
    const gap = text.slice(comment.range[1], boundary);
    const commentLineStart = lineStartOf(text, comment.range[0]);
    if (
      gap.trim() !== "" ||
      gap.split("\n").length > 2 ||
      text.slice(commentLineStart, comment.range[0]).trim() !== ""
    ) {
      return false;
    }
    if (isReasonComment(comment)) {
      return true;
    }
    boundary = commentLineStart;
  }
  return false;
};

// A title the rule can compare: a string literal or a template without
// substitutions.
const staticTitle = (node: unknown): string | null => {
  const title = unwrapExpression(node);
  if (isStringLiteral(title)) {
    return title.value;
  }
  if (
    !isAstNode(title) ||
    title.type !== "TemplateLiteral" ||
    !Array.isArray(title.expressions) ||
    title.expressions.length > 0 ||
    !Array.isArray(title.quasis)
  ) {
    return null;
  }
  const quasi: unknown = title.quasis.at(0);
  if (!isAstNode(quasi)) {
    return null;
  }
  // `TemplateElement.value` is a plain `{ raw, cooked }` record, not a node.
  const value: unknown = quasi.value;
  return typeof value === "object" &&
    value !== null &&
    "cooked" in value &&
    typeof value.cooked === "string"
    ? value.cooked
    : null;
};

// Whether `node` is one of the mutually exclusive arms of its parent.
const isConditionalBranch = (node: AstNode): boolean => {
  const parent = node.parent;
  if (!isAstNode(parent)) {
    return false;
  }
  if (
    parent.type === "IfStatement" ||
    parent.type === "ConditionalExpression"
  ) {
    return parent.consequent === node || parent.alternate === node;
  }
  return parent.type === "LogicalExpression" && parent.right === node;
};

type EnclosingBlock = { node: unknown; conditional: boolean };

// The block a registration belongs to: the nearest enclosing function (a
// describe callback, or a helper), conditional branch, or the file itself.
const enclosingBlock = (node: AstNode): EnclosingBlock => {
  let current: unknown = node;
  while (isAstNode(current)) {
    if (isConditionalBranch(current)) {
      return { node: current, conditional: true };
    }
    const parent = current.parent;
    if (
      isAstNode(parent) &&
      (FUNCTION_TYPES.has(parent.type) || parent.type === "Program")
    ) {
      return { node: parent, conditional: false };
    }
    current = parent;
  }
  return { node: null, conditional: false };
};

const mentionsBunTest = (text: string): boolean =>
  text.includes(BUN_TEST_MODULE);

// Prefilters on the names the modifier rules flag, not on an import: a suite
// may use the globals a preload provides without importing `bun:test`.
const DISABLE_TOKENS = [
  DISABLE_MODIFIER.skip,
  DISABLE_MODIFIER.todo,
  ...DISABLED_FUNCTIONS,
] as const;

const mentionsAny = (text: string, tokens: readonly string[]): boolean =>
  tokens.some((token) => text.includes(token));

const NO_DISABLED_TESTS_MODE = {
  reasoned: "reasoned",
  strict: "strict",
} as const;

type NoDisabledTestsOptions =
  | { mode: typeof NO_DISABLED_TESTS_MODE.reasoned }
  | {
      mode: typeof NO_DISABLED_TESTS_MODE.strict;
      envGates: readonly string[];
    };

const REASONED_OPTIONS: NoDisabledTestsOptions = {
  mode: NO_DISABLED_TESTS_MODE.reasoned,
};

const isOptionRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isEnvGateList = (value: unknown): value is string[] =>
  Array.isArray(value) &&
  value.length > 0 &&
  value.every((name) => typeof name === "string" && name.length > 0);

// `strict: true`, or `strict: { envGates: [...] }`; anything else is a
// configuration error rather than a silent fallback to the default.
const readNoDisabledTestsOptions = (raw: unknown): NoDisabledTestsOptions => {
  if (raw === undefined) {
    return REASONED_OPTIONS;
  }
  const strict = isOptionRecord(raw) ? raw.strict : undefined;
  if (strict === undefined || strict === false) {
    return REASONED_OPTIONS;
  }
  if (strict === true) {
    return { mode: NO_DISABLED_TESTS_MODE.strict, envGates: [] };
  }
  if (
    isOptionRecord(strict) &&
    Object.keys(strict).every((key) => key === "envGates") &&
    isEnvGateList(strict.envGates)
  ) {
    return { mode: NO_DISABLED_TESTS_MODE.strict, envGates: strict.envGates };
  }
  throw new Error(
    "bun-test-hygiene/no-disabled-tests: `strict` must be true, false, or " +
      '{ envGates: ["ENV_NAME", ...] } with at least one variable name.',
  );
};

const CONDITIONAL_DISABLE_MODIFIERS: ReadonlySet<string> = new Set([
  DISABLE_MODIFIER.skipIf,
  DISABLE_MODIFIER.todoIf,
]);

// A literal (`true`, `1`, `!0`) or a missing condition decides nothing, so it
// states no reason for disabling.
const isLiteralCondition = (node: unknown): boolean => {
  const expression = unwrapExpression(node);
  if (expression === null) {
    return true;
  }
  switch (expression.type) {
    case "Literal":
      return true;
    case "TemplateLiteral":
      return (
        Array.isArray(expression.expressions) &&
        expression.expressions.length === 0
      );
    case "UnaryExpression":
      return isLiteralCondition(expression.argument);
    default:
      return false;
  }
};

// The condition choosing the if, ternary or logical branch that holds `node`
// within its function or file.
const branchCondition = (node: AstNode): unknown => {
  const block = enclosingBlock(node);
  const statement = isAstNode(block.node) ? block.node.parent : null;
  if (!block.conditional || !isAstNode(statement)) {
    return null;
  }
  return statement.type === "LogicalExpression"
    ? statement.left
    : statement.test;
};

// A conditional skip states its reason in the condition:
// `.skipIf(condition)`, `.todoIf(condition)`, or a disabled registration in
// a branch of `if (condition)`. A literal condition does not count.
const isDisabledByCondition = (node: AstNode, modifier: string | null) => {
  const call = node.parent;
  if (
    modifier !== null &&
    CONDITIONAL_DISABLE_MODIFIERS.has(modifier) &&
    isAstNode(call) &&
    call.type === "CallExpression" &&
    call.callee === node &&
    Array.isArray(call.arguments) &&
    !isLiteralCondition(call.arguments.at(0))
  ) {
    return true;
  }
  const condition = branchCondition(node);
  return condition !== null && !isLiteralCondition(condition);
};

// The variable `process.env.NAME` or `process.env["NAME"]` reads.
const processEnvName = (
  context: ScopeContext,
  expression: AstNode,
): string | null => {
  if (expression.type !== "MemberExpression") {
    return null;
  }
  const env = unwrapExpression(expression.object);
  return env?.type === "MemberExpression" &&
    memberPropertyName(env) === "env" &&
    isTrustedGlobal(context, env.object, "process")
    ? memberPropertyName(expression)
    : null;
};

type EnvGateLookup = {
  context: ScopeContext;
  envVars: readonly string[];
  // Initialisers being resolved, so a self-referencing chain stops.
  resolving: Set<unknown>;
};

// The initialiser of a never-reassigned variable `node` names.
const stableValueOf = (
  lookup: EnvGateLookup,
  node: AstNode,
): AstNode | null => {
  const init = aliasInitializer(lookup.context, node);
  return init === null || lookup.resolving.has(init) ? null : init;
};

// The variable an environment read names: `process.env.NAME`, or a
// never-reassigned variable initialised with one.
const envReadName = (lookup: EnvGateLookup, node: unknown): string | null => {
  const expression = unwrapExpression(node);
  if (expression === null) {
    return null;
  }
  const direct = processEnvName(lookup.context, expression);
  if (direct !== null) {
    return direct;
  }
  const init = stableValueOf(lookup, expression);
  if (init === null) {
    return null;
  }
  lookup.resolving.add(init);
  const name = envReadName(lookup, init);
  lookup.resolving.delete(init);
  return name;
};

const isUndefinedValue = (lookup: EnvGateLookup, node: unknown): boolean => {
  const expression = unwrapExpression(node);
  if (isIdentifierReference(expression)) {
    return isTrustedGlobal(lookup.context, expression, "undefined");
  }
  return (
    expression?.type === "UnaryExpression" &&
    expression.operator === "void" &&
    isLiteralCondition(expression.argument)
  );
};

const CLAUSE = { run: "run", skip: "skip" } as const;

// `run`: true only when the environment is set (`process.env.X`,
// `X === "true"`); `skip`: true only when it is missing (`!X`,
// `X === undefined`). `gated` records whether a named gate takes part.
type EnvClause = {
  polarity: (typeof CLAUSE)[keyof typeof CLAUSE];
  gated: boolean;
};

const flipped = (clause: EnvClause): EnvClause => ({
  polarity: clause.polarity === CLAUSE.run ? CLAUSE.skip : CLAUSE.run,
  gated: clause.gated,
});

const EQUALITY_OPERATORS = new Set(["===", "=="]);
const INEQUALITY_OPERATORS = new Set(["!==", "!="]);

// `X === "value"`, `X !== ""`, `X === undefined`, either way round.
const comparisonClause = (
  lookup: EnvGateLookup,
  expression: AstNode,
): EnvClause | null => {
  const operator = expression.operator;
  if (
    typeof operator !== "string" ||
    !(EQUALITY_OPERATORS.has(operator) || INEQUALITY_OPERATORS.has(operator))
  ) {
    return null;
  }
  const leftName = envReadName(lookup, expression.left);
  const name = leftName ?? envReadName(lookup, expression.right);
  const other = leftName === null ? expression.left : expression.right;
  if (name === null) {
    return null;
  }
  const value = staticStringValue(other);
  const missing = value === "" || isUndefinedValue(lookup, other);
  if (!missing && (value === null || value.length === 0)) {
    return null;
  }
  // Equal to a non-empty value means set; equal to "" or undefined, missing.
  const equalMeansSet = !missing;
  const polarity =
    EQUALITY_OPERATORS.has(operator) === equalMeansSet
      ? CLAUSE.run
      : CLAUSE.skip;
  return { polarity, gated: lookup.envVars.includes(name) };
};

// Classifies a condition built only from environment reads. Anything else,
// `??`, a bare literal, or a non-environment operand yields null, so it cannot
// be used to skip a strict suite.
const envClause = (lookup: EnvGateLookup, node: unknown): EnvClause | null => {
  const expression = unwrapExpression(node);
  if (expression === null) {
    return null;
  }
  const name = processEnvName(lookup.context, expression);
  if (name !== null) {
    return { polarity: CLAUSE.run, gated: lookup.envVars.includes(name) };
  }
  switch (expression.type) {
    case "Identifier": {
      const init = stableValueOf(lookup, expression);
      if (init === null) {
        return null;
      }
      lookup.resolving.add(init);
      const clause = envClause(lookup, init);
      lookup.resolving.delete(init);
      return clause;
    }
    case "UnaryExpression": {
      if (expression.operator !== "!") {
        return null;
      }
      const inner = envClause(lookup, expression.argument);
      return inner === null ? null : flipped(inner);
    }
    case "BinaryExpression":
      return comparisonClause(lookup, expression);
    case "CallExpression": {
      const callee = unwrapExpression(expression.callee);
      const args = Array.isArray(expression.arguments)
        ? expression.arguments
        : [];
      if (
        !isTrustedGlobal(lookup.context, callee, "Boolean") ||
        args.length !== 1
      ) {
        return null;
      }
      const read = envReadName(lookup, args.at(0));
      return read === null
        ? null
        : { polarity: CLAUSE.run, gated: lookup.envVars.includes(read) };
    }
    case "LogicalExpression": {
      const left = envClause(lookup, expression.left);
      const right = envClause(lookup, expression.right);
      if (expression.operator === "&&") {
        // Set only when every conjunct is set.
        if (left?.polarity === CLAUSE.run && right?.polarity === CLAUSE.run) {
          return { polarity: CLAUSE.run, gated: left.gated || right.gated };
        }
        // Holds only while a gate is missing, whatever the other conjunct.
        if (
          (left?.polarity === CLAUSE.skip && left.gated) ||
          (right?.polarity === CLAUSE.skip && right.gated)
        ) {
          return { polarity: CLAUSE.skip, gated: true };
        }
        return null;
      }
      if (
        expression.operator === "||" &&
        left?.polarity === CLAUSE.skip &&
        right?.polarity === CLAUSE.skip
      ) {
        return { polarity: CLAUSE.skip, gated: left.gated || right.gated };
      }
      return null;
    }
    default:
      return null;
  }
};

// Whether `condition` holds only while a named gate is missing (`skip`), or
// only while every environment it reads, a named gate among them, is set
// (`run`).
const isGatedClause = (
  lookup: EnvGateLookup,
  condition: unknown,
  polarity: EnvClause["polarity"],
): boolean => {
  const clause = envClause(lookup, condition);
  return clause !== null && clause.polarity === polarity && clause.gated;
};

// The condition passed to `.skipIf(condition)` in a registration's callee.
const skipIfCondition = (call: AstNode): unknown => {
  let current = unwrapExpression(call.callee);
  while (current !== null) {
    if (current.type === "MemberExpression") {
      current = unwrapExpression(current.object);
      continue;
    }
    if (current.type !== "CallExpression") {
      return null;
    }
    if (memberPropertyName(current.callee) === DISABLE_MODIFIER.skipIf) {
      return Array.isArray(current.arguments) ? current.arguments.at(0) : null;
    }
    current = unwrapExpression(current.callee);
  }
  return null;
};

const isAllowedDescribeEnvGate = (
  context: ScopeContext,
  registration: TestRegistration,
  envVars: readonly string[],
): boolean => {
  if (
    registration.kind !== TEST_KIND.describe ||
    DISABLED_FUNCTIONS.has(registration.exportName) ||
    registration.modifiers.includes(DISABLE_MODIFIER.todo) ||
    registration.modifiers.includes(DISABLE_MODIFIER.todoIf)
  ) {
    return false;
  }
  const lookup: EnvGateLookup = { context, envVars, resolving: new Set() };
  if (registration.modifiers.includes(DISABLE_MODIFIER.skipIf)) {
    return isGatedClause(
      lookup,
      skipIfCondition(registration.call),
      CLAUSE.skip,
    );
  }
  if (!registration.modifiers.includes(DISABLE_MODIFIER.skip)) {
    return false;
  }
  const block = enclosingBlock(registration.call);
  const statement = isAstNode(block.node) ? block.node.parent : null;
  if (
    !block.conditional ||
    !isAstNode(statement) ||
    statement.type !== "IfStatement"
  ) {
    return false;
  }
  // The consequent runs while the test holds, the else branch while it fails.
  return isGatedClause(
    lookup,
    statement.test,
    statement.consequent === block.node ? CLAUSE.skip : CLAUSE.run,
  );
};

// The registration a modifier access belongs to: the outermost call of
// `describe.skipIf(condition)("title", fn)` for its `describe.skipIf`.
const registrationOfModifier = (
  context: ScopeContext,
  member: AstNode,
): TestRegistration | null => {
  let current = member;
  let parent: unknown = current.parent;
  while (
    isAstNode(parent) &&
    ((parent.type === "MemberExpression" && parent.object === current) ||
      (parent.type === "CallExpression" && parent.callee === current))
  ) {
    current = parent;
    parent = current.parent;
  }
  return testRegistration(context, current);
};

// The identifier a property chain starts at: `test` for `test.skip.each`,
// `test.if(condition).only` and `bt.describe["skip"]`.
const chainRoot = (node: unknown) => {
  let current = unwrapExpression(node);
  while (current !== null) {
    switch (current.type) {
      case "MemberExpression":
        current = unwrapExpression(current.object);
        break;
      case "CallExpression":
        current = unwrapExpression(current.callee);
        break;
      case "TaggedTemplateExpression":
        current = unwrapExpression(current.tag);
        break;
      default:
        return isIdentifierReference(current) ? current : null;
    }
  }
  return null;
};

// Whether a chain may reach a test function. It fails closed: the chain
// counts when it starts at a `bun:test` export, at a name the file neither
// declares nor imports (a preloaded global), or at a never-reassigned local
// initialised from such a chain (`const gated = test.if(ok)`). A chain from
// any other local or another module's export (`store.skip`,
// `REFERENCE_CHECK.skip`) does not.
const startsAtTestFunction = (
  context: ScopeContext,
  node: unknown,
  seen: Set<unknown>,
): boolean => {
  const root = chainRoot(node);
  if (root === null) {
    return false;
  }
  const direct = directTrustedReference(context, root);
  if (frameworkReference(direct) !== null) {
    return true;
  }
  if (direct?.root.type === REFERENCE_ROOT.import) {
    return false;
  }
  const init = aliasInitializer(context, root);
  if (init === null || seen.has(init)) {
    return false;
  }
  seen.add(init);
  return startsAtTestFunction(context, init, seen);
};

// Whether a `.only`/`.skip`/`.todo` access may belong to a test function.
const isTestFunctionChain = (context: ScopeContext, member: AstNode) =>
  startsAtTestFunction(context, member.object, new Set());

const isProgram = (node: unknown): boolean =>
  isAstNode(node) && node.type === "Program";

// The name a local binding is declared or referenced under, for matching a
// module mock or spy with the calls on it, and a retrying query by its name
// (a lookalike is reported too). It never decides that a name is a global, a
// framework export or a real-timer helper; trustedReference and the helper's
// import do.
const bindingName = (node: unknown): string | null =>
  isIdentifier(node) ? node.name : null;

const bunTestExport = (context: ScopeContext, node: unknown): string | null => {
  const binding = resolveImportedExpressionForEnforcement(context, node);
  return binding?.source === BUN_TEST_MODULE ? binding.imported : null;
};

const isModuleMockCreation = (
  context: ScopeContext,
  node: AstNode,
): boolean => {
  const callee = unwrapExpression(node.callee);
  const directExport = bunTestExport(context, callee);
  if (directExport !== null && MODULE_MOCK_EXPORTS.has(directExport)) {
    return true;
  }
  return (
    isAstNode(callee) &&
    callee.type === "MemberExpression" &&
    memberPropertyName(callee) === MODULE_MOCK_MEMBER &&
    bunTestExport(context, callee.object) === MOCK_EXPORT
  );
};

// The call a function is passed to as an argument, if any.
const callReceivingFunction = (fn: AstNode): AstNode | null => {
  const call = fn.parent;
  return isAstNode(call) &&
    call.type === "CallExpression" &&
    Array.isArray(call.arguments) &&
    call.arguments.includes(fn)
    ? call
    : null;
};

const containingFunction = (node: AstNode): AstNode | null => {
  let current: unknown = node.parent;
  while (isAstNode(current)) {
    if (FUNCTION_TYPES.has(current.type)) {
      return current;
    }
    current = current.parent;
  }
  return null;
};

// The call receiving the nearest function that encloses `node`.
const nearestFunctionCall = (node: AstNode): AstNode | null => {
  const fn = containingFunction(node);
  return fn === null ? null : callReceivingFunction(fn);
};

type EnclosingHook = { exportName: string; scope: unknown; call: AstNode };

// The `bun:test` hook whose callback directly encloses `node`.
const enclosingHook = (
  context: ScopeContext,
  node: AstNode,
): EnclosingHook | null => {
  const call = nearestFunctionCall(node);
  if (call === null) {
    return null;
  }
  const exportName = bunTestExport(context, call.callee);
  if (exportName === null || !FILE_HOOK_EXPORTS.has(exportName)) {
    return null;
  }
  return { exportName, scope: enclosingBlock(call).node, call };
};

// Whether a spy is created in a `beforeEach` or a test body, the places an
// enclosing `afterEach` (or the test's own `finally`) can restore it from.
const isSpyInLifecycle = (context: ScopeContext, node: AstNode): boolean => {
  const call = nearestFunctionCall(node);
  if (call === null) {
    return false;
  }
  return (
    bunTestExport(context, call.callee) === HOOK_EXPORT.beforeEach ||
    testRegistration(context, call)?.kind === TEST_KIND.test
  );
};

// What one hook call does to module mocks, in order.
type HookCalls = {
  scope: unknown;
  resets: Set<string>;
  reinstalled: Set<string>;
  clears: Set<string>;
};

type MockDefault = { hasDefault: boolean; isOverridden: boolean };

// Whether a hook leaves `binding` reset with its default before a test.
const keepsDefault = (
  calls: HookCalls,
  binding: string,
  { hasDefault, isOverridden }: MockDefault,
): boolean =>
  (calls.resets.has(binding) &&
    (!hasDefault || calls.reinstalled.has(binding))) ||
  (calls.clears.has(binding) && !isOverridden);

const resetRequirement = ({ hasDefault, isOverridden }: MockDefault) => {
  if (!hasDefault) {
    return "Use mockReset() in an enclosing hook";
  }
  return isOverridden
    ? "Use mockReset() and reinstall its default implementation in the same enclosing hook"
    : "Use mockReset() and reinstall its default implementation, or use mockClear() because nothing overrides it";
};

type TrackedSpy = {
  node: AstNode;
  scopes: unknown[];
  test: AstNode | null;
  binding: string | null;
};

// Whether a spy's own test restores it in a `finally` block.
const restoredByOwnTest = (
  spy: TrackedSpy,
  finallyRestores: ReadonlyMap<AstNode, ReadonlySet<string>>,
): boolean =>
  spy.test !== null &&
  [...(finallyRestores.get(spy.test) ?? [])].some(
    (name) => name === ALL_SPIES || name === spy.binding,
  );

// The callback of the test registration a node runs in, if any.
const enclosingTestCallback = (
  context: ScopeContext,
  node: AstNode,
): AstNode | null => {
  const fn = containingFunction(node);
  const call = fn === null ? null : callReceivingFunction(fn);
  return call !== null &&
    testRegistration(context, call)?.kind === TEST_KIND.test
    ? fn
    : null;
};

// Whether a node sits in the `finally` block of a try statement in its own
// function.
const inFinally = (node: AstNode): boolean => {
  let current: unknown = node;
  while (isAstNode(current) && !FUNCTION_TYPES.has(current.type)) {
    const parent: unknown = current.parent;
    if (
      isAstNode(parent) &&
      parent.type === "TryStatement" &&
      parent.finalizer === current
    ) {
      return true;
    }
    current = parent;
  }
  return false;
};

// The variable a spy is bound to, through chained configuration calls.
const spyBinding = (node: AstNode): string | null => {
  let current: unknown = node;
  while (isAstNode(current)) {
    const parent: unknown = current.parent;
    if (!isAstNode(parent)) {
      return null;
    }
    if (parent.type === "VariableDeclarator") {
      return bindingName(parent.id);
    }
    if (
      parent.type !== "MemberExpression" &&
      parent.type !== "CallExpression"
    ) {
      return null;
    }
    current = parent;
  }
  return null;
};

type CalledMember = { object: AstNode; property: string };

const calledMember = (node: AstNode): CalledMember | null => {
  const callee = unwrapExpression(node.callee);
  if (!isAstNode(callee) || callee.type !== "MemberExpression") {
    return null;
  }
  const object = unwrapExpression(callee.object);
  const property = memberPropertyName(callee);
  return object === null || property === null ? null : { object, property };
};

const isRestoreAll = (context: ScopeContext, member: CalledMember | null) =>
  member?.property === RESTORE_ALL_METHOD &&
  bunTestExport(context, member.object) === MOCK_EXPORT;

// The spy a call restores: one binding for `spy.mockRestore()`, every spy
// for `mock.restore()`.
const restoredSpy = (
  context: ScopeContext,
  member: CalledMember,
): string | null => {
  if (isRestoreAll(context, member)) {
    return ALL_SPIES;
  }
  return member.property === RESTORE_METHOD ? bindingName(member.object) : null;
};

// The describe callbacks enclosing a node, innermost first, then the file.
const enclosingTestScopes = (
  context: ScopeContext,
  node: AstNode,
): unknown[] => {
  const scopes: unknown[] = [];
  let current: unknown = node;
  while (isAstNode(current)) {
    if (current.type === "Program") {
      scopes.push(current);
      break;
    }
    if (FUNCTION_TYPES.has(current.type)) {
      const call = callReceivingFunction(current);
      if (
        call !== null &&
        testRegistration(context, call)?.kind === TEST_KIND.describe
      ) {
        scopes.push(current);
      }
    }
    current = current.parent;
  }
  return scopes;
};

const isGlobalFetchAssignment = (
  context: ScopeContext,
  node: AstNode,
): boolean => {
  const target = unwrapExpression(node.left);
  if (
    !isAstNode(target) ||
    target.type !== "MemberExpression" ||
    memberPropertyName(target) !== FETCH_PROPERTY
  ) {
    return false;
  }
  return isTrustedGlobal(context, target.object, GLOBAL_THIS);
};

const callbackArgument = (node: AstNode): AstNode | undefined =>
  Array.isArray(node.arguments)
    ? node.arguments.find(
        (argument): argument is AstNode =>
          isAstNode(argument) &&
          (argument.type === "ArrowFunctionExpression" ||
            argument.type === "FunctionExpression"),
      )
    : undefined;

const nearestCallback = (
  node: AstNode,
  callbacks: readonly AstNode[],
): AstNode | null => {
  let current: unknown = node.parent;
  while (isAstNode(current)) {
    if (callbacks.includes(current)) {
      return current;
    }
    current = current.parent;
  }
  return null;
};

// The statement of `callback`'s body that contains `node`.
const callbackBodyStatement = (node: AstNode, callback: AstNode): AstNode => {
  let current = node;
  while (isAstNode(current.parent) && current.parent !== callback.body) {
    current = current.parent;
  }
  return current;
};

// The test-framework export an expression names, or the name of an
// unresolved global (`jest`, `beforeEach` provided by a preload).
const testFrameworkExport = (
  context: ScopeContext,
  expression: unknown,
): string | null => {
  const reference = directTrustedReference(context, expression);
  if (reference === null) {
    return null;
  }
  const { root, path } = reference;
  if (root.type === REFERENCE_ROOT.import) {
    return path.length === 0 && TEST_FRAMEWORK_MODULES.has(root.source)
      ? root.imported
      : null;
  }
  const [name] = path;
  return path.length === 1 && name !== undefined ? name : null;
};

const plugin: Plugin = definePlugin({
  meta: { name: "bun-test-hygiene" },
  rules: {
    "require-fetch-after-all": {
      meta: {
        type: "problem",
        messages: {
          missingRestore:
            "A beforeAll replacement of globalThis.fetch must be restored by an afterAll in the same describe block (or at file scope for a top-level hook).",
        },
      },
      createOnce(context) {
        const replacements: { node: AstNode; scope: unknown }[] = [];
        const restoredScopes = new Set<unknown>();
        return {
          before() {
            replacements.length = 0;
            restoredScopes.clear();
            // Both `globalThis.fetch` and `globalThis["fetch"]` reach the
            // assignment check; the prefilter only skips files naming neither.
            const { text } = context.sourceCode;
            return (
              mentionsBunTest(text) &&
              text.includes(GLOBAL_THIS) &&
              text.includes(FETCH_PROPERTY)
            );
          },
          AssignmentExpression(node) {
            if (!isAstNode(node) || !isGlobalFetchAssignment(context, node)) {
              return;
            }
            const hook = enclosingHook(context, node);
            if (hook?.exportName === HOOK_EXPORT.beforeAll) {
              replacements.push({ node, scope: hook.scope });
            } else if (hook?.exportName === HOOK_EXPORT.afterAll) {
              restoredScopes.add(hook.scope);
            }
          },
          "Program:exit"() {
            for (const replacement of replacements) {
              if (!restoredScopes.has(replacement.scope)) {
                context.report({
                  node: replacement.node,
                  messageId: "missingRestore",
                });
              }
            }
          },
        };
      },
    },
    "no-wait-for-under-fake-timers": {
      meta: {
        type: "problem",
        schema: [
          {
            type: "object",
            properties: {
              [FAKE_TIMER_OPTION.installers]: moduleExportListSchema,
              [FAKE_TIMER_OPTION.restorers]: moduleExportListSchema,
            },
            additionalProperties: false,
          },
        ],
        messages: {
          fakeTimerWait:
            "Testing Library retries advance fake timers and can fire application timeouts. Drive the clock explicitly inside `act`, then assert synchronously.",
        },
      },
      createOnce(context) {
        const fakeTimerCalls: AstNode[] = [];
        const realTimerCalls: AstNode[] = [];
        const waits: AstNode[] = [];
        const hooks: { callback: AstNode; kind: HookExport }[] = [];
        const suiteCallbacks: AstNode[] = [];
        const ownerCallbacks: AstNode[] = [];
        let timerLookup: RealTimerLookup = {
          context,
          importer: "",
          installers: [],
          restorers: [],
        };

        const startsBefore = (candidate: AstNode, node: AstNode) =>
          candidate.range[0] < node.range[0];
        const isInside = (node: AstNode, container: AstNode) =>
          container.range[0] <= node.range[0] &&
          node.range[1] <= container.range[1];
        // A restoration counts only as an unconditional statement of the
        // callback body, not inside a branch, loop, or nested function.
        const isDirectStatement = (call: AstNode, callback: AstNode) => {
          let current = call;
          while (
            isAstNode(current.parent) &&
            (current.parent.type === "AwaitExpression" ||
              current.parent.type === "ChainExpression")
          ) {
            current = current.parent;
          }
          if (callback.body === current) {
            return true;
          }
          const statement = current.parent;
          return (
            isAstNode(statement) &&
            statement.type === "ExpressionStatement" &&
            isAstNode(statement.parent) &&
            statement.parent === callback.body
          );
        };
        const directRestorations = (callback: AstNode) =>
          realTimerCalls.filter(
            (call) =>
              isInside(call, callback) && isDirectStatement(call, callback),
          );
        const startsAfter = (
          left: AstNode | undefined,
          right: AstNode | undefined,
        ) =>
          left !== undefined &&
          (right === undefined || left.range[0] > right.range[0]);
        const enclosingLoops = (node: AstNode, callback: AstNode) => {
          const loops: AstNode[] = [];
          let current: unknown = node.parent;
          while (isAstNode(current) && current !== callback) {
            if (LOOP_TYPES.has(current.type)) {
              loops.push(current);
            }
            current = current.parent;
          }
          return loops;
        };
        const callbackSize = (callback: AstNode) =>
          callback.range[1] - callback.range[0];

        return {
          before() {
            fakeTimerCalls.length = 0;
            realTimerCalls.length = 0;
            waits.length = 0;
            hooks.length = 0;
            suiteCallbacks.length = 0;
            ownerCallbacks.length = 0;
            const label = "bun-test-hygiene/no-wait-for-under-fake-timers";
            const options = optionsRecord(
              label,
              context.options.at(0),
              Object.values(FAKE_TIMER_OPTION),
            );
            const read = (option: FakeTimerOption) =>
              readFakeTimerOption(
                { label: `${label}: \`${option}\``, cwd: context.cwd },
                option,
                options[option],
              );
            timerLookup = {
              context,
              importer: context.filename,
              installers: read(FAKE_TIMER_OPTION.installers),
              restorers: read(FAKE_TIMER_OPTION.restorers),
            };
            const { text } = context.sourceCode;
            return (
              mentionsRetryingQuery(text) &&
              mentionsFakeTimerInstall(text, timerLookup.installers)
            );
          },
          CallExpression(node) {
            if (!isAstNode(node)) {
              return;
            }
            const calleeName =
              bindingName(node.callee) ?? memberPropertyName(node.callee);
            if (installsFakeTimers(timerLookup, node, POLARITY.reports)) {
              fakeTimerCalls.push(node);
              return;
            }
            if (restoresRealTimers(timerLookup, node, POLARITY.allows)) {
              realTimerCalls.push(node);
              return;
            }
            const frameworkName = testFrameworkExport(context, node.callee);
            if (
              frameworkName === HOOK_EXPORT.beforeEach ||
              frameworkName === HOOK_EXPORT.beforeAll
            ) {
              const callback = callbackArgument(node);
              if (callback !== undefined) {
                hooks.push({ callback, kind: frameworkName });
                ownerCallbacks.push(callback);
              }
              return;
            }
            const kind =
              testRegistration(context, node)?.kind ??
              (frameworkName === null
                ? undefined
                : TEST_FUNCTIONS.get(frameworkName));
            if (kind !== undefined) {
              const callback = callbackArgument(node);
              if (callback !== undefined) {
                (kind === TEST_KIND.describe
                  ? suiteCallbacks
                  : ownerCallbacks
                ).push(callback);
              }
              return;
            }
            if (calleeName !== null && isRetryingQuery(calleeName)) {
              waits.push(node);
            }
          },
          "Program:exit"() {
            const topLevelFake = fakeTimerCalls.findLast(
              (call) => containingFunction(call) === null,
            );
            for (const wait of waits) {
              const callback = nearestCallback(wait, ownerCallbacks);
              if (callback === null) {
                continue;
              }
              // Outermost suite first, matching hook execution order.
              const enclosingSuites = suiteCallbacks
                .filter((suite) => isInside(wait, suite))
                .toSorted(
                  (left, right) => callbackSize(right) - callbackSize(left),
                );
              const suiteDepth = (hookCallback: AstNode) => {
                const suite = containingFunction(hookCallback);
                return suite === null ? -1 : enclosingSuites.indexOf(suite);
              };
              const applicableHooks = hooks
                .filter(({ callback: hookCallback }) => {
                  const suite = containingFunction(hookCallback);
                  return suite === null || enclosingSuites.includes(suite);
                })
                .toSorted((left, right) => {
                  if (left.kind !== right.kind) {
                    return left.kind === HOOK_EXPORT.beforeAll ? -1 : 1;
                  }
                  const depth =
                    suiteDepth(left.callback) - suiteDepth(right.callback);
                  return depth === 0
                    ? left.callback.range[0] - right.callback.range[0]
                    : depth;
                });
              let inheritedFakeTimers = topLevelFake !== undefined;
              for (const { callback: hookCallback, kind } of applicableHooks) {
                const fake = fakeTimerCalls.findLast((call) =>
                  isInside(call, hookCallback),
                );
                const real =
                  kind === HOOK_EXPORT.beforeEach
                    ? directRestorations(hookCallback).at(-1)
                    : undefined;
                if (fake !== undefined || real !== undefined) {
                  inheritedFakeTimers = startsAfter(fake, real);
                }
              }
              // The clock at the wait is the last change before it: an
              // installation anywhere in the test, or a restoration that is
              // a direct statement of the test. Changes after the wait do
              // not affect it.
              const waitStatement = callbackBodyStatement(wait, callback);
              const lastInstallation = fakeTimerCalls.findLast(
                (call) => isInside(call, callback) && startsBefore(call, wait),
              );
              const lastRestoration = directRestorations(callback).findLast(
                (call) => startsBefore(call, waitStatement),
              );
              const fakeAtWait =
                lastInstallation === undefined && lastRestoration === undefined
                  ? inheritedFakeTimers
                  : startsAfter(lastInstallation, lastRestoration);
              // A loop around the wait carries an installation after it into
              // the next pass.
              const loopCarried = enclosingLoops(wait, callback).some((loop) =>
                fakeTimerCalls.some(
                  (call) => isInside(call, loop) && !startsBefore(call, wait),
                ),
              );
              if (fakeAtWait || loopCarried) {
                context.report({ node: wait, messageId: "fakeTimerWait" });
              }
            }
          },
        };
      },
    },
    "require-module-mock-reset": {
      meta: {
        type: "problem",
        messages: {
          missingReset:
            'Module-level mock "{{binding}}" is not reset for test "{{test}}". {{required}}; `mock.restore()` covers spies only.',
          moduleSpy:
            "A module-level spy is detached as soon as `mock.restore()` runs. Create it in `beforeEach` and restore it with `mock.restore()` in an enclosing `afterEach`.",
          missingSpyRestore:
            "This spy must be restored with `mock.restore()` in an enclosing `afterEach`, or, when the test creates it, by the test's own `finally`; a restore in `beforeEach` detaches it before the test runs.",
        },
      },
      createOnce(context) {
        const moduleMocks = new Map<string, AstNode>();
        const tests: { node: AstNode; title: string }[] = [];
        // Per hook call: what it resets, reinstalls after resetting, and clears.
        const hookCalls = new Map<AstNode, HookCalls>();
        const overriddenMocks = new Set<string>();
        const spies: TrackedSpy[] = [];
        // Per test callback: spies its `finally` blocks restore.
        const finallyRestores = new Map<AstNode, Set<string>>();
        const afterEachRestoreScopes = new Set<unknown>();

        const recordTest = (node: AstNode) => {
          if (testRegistration(context, node)?.kind !== TEST_KIND.test) {
            return;
          }
          tests.push({
            node,
            title:
              staticTitle(
                Array.isArray(node.arguments) ? node.arguments.at(0) : null,
              ) ?? "<dynamic title>",
          });
        };
        // Tracks a module-scope mock binding. A module-scope spy is reported
        // at once (returns true) because no restore keeps it attached.
        const recordModuleMock = (node: AstNode): boolean => {
          if (
            !isProgram(enclosingBlock(node).node) ||
            !isModuleMockCreation(context, node)
          ) {
            return false;
          }
          if (
            bunTestExport(context, unwrapExpression(node.callee)) === SPY_EXPORT
          ) {
            context.report({ node, messageId: "moduleSpy" });
            return true;
          }
          const declarator = node.parent;
          const name =
            isAstNode(declarator) && declarator.type === "VariableDeclarator"
              ? bindingName(declarator.id)
              : null;
          if (name !== null) {
            moduleMocks.set(name, node);
          }
          return false;
        };
        const recordSpyLifecycle = (
          node: AstNode,
          member: CalledMember | null,
        ) => {
          if (
            bunTestExport(context, unwrapExpression(node.callee)) ===
              SPY_EXPORT &&
            isSpyInLifecycle(context, node)
          ) {
            spies.push({
              node,
              scopes: enclosingTestScopes(context, node),
              test: enclosingTestCallback(context, node),
              binding: spyBinding(node),
            });
          }
          if (member === null) {
            return;
          }
          const test = enclosingTestCallback(context, node);
          if (test !== null && inFinally(node)) {
            const restored = restoredSpy(context, member);
            if (restored !== null) {
              const names = finallyRestores.get(test) ?? new Set<string>();
              names.add(restored);
              finallyRestores.set(test, names);
            }
          }
          const hook = enclosingHook(context, node);
          if (
            hook?.exportName === HOOK_EXPORT.afterEach &&
            isRestoreAll(context, member)
          ) {
            afterEachRestoreScopes.add(hook.scope);
          }
        };
        // An implementation override outside the reset hooks.
        const recordOverride = (member: CalledMember | null) => {
          const name = member === null ? null : bindingName(member.object);
          if (
            member !== null &&
            name !== null &&
            MOCK_OVERRIDE_METHODS.has(member.property)
          ) {
            overriddenMocks.add(name);
          }
        };
        const recordHookReset = (hook: EnclosingHook, member: CalledMember) => {
          if (isRestoreAll(context, member)) {
            return;
          }
          const name = bindingName(member.object);
          if (name === null) {
            return;
          }
          const calls = hookCalls.get(hook.call) ?? {
            scope: hook.scope,
            resets: new Set<string>(),
            reinstalled: new Set<string>(),
            clears: new Set<string>(),
          };
          hookCalls.set(hook.call, calls);
          if (member.property === RESET_METHOD) {
            calls.resets.add(name);
          } else if (MOCK_DEFAULT_METHODS.has(member.property)) {
            // Only a reinstall after the reset in this same hook restores the
            // default before the next test.
            if (calls.resets.has(name)) {
              calls.reinstalled.add(name);
            }
          } else if (member.property === CLEAR_METHOD) {
            calls.clears.add(name);
          }
        };

        return {
          before() {
            moduleMocks.clear();
            tests.length = 0;
            hookCalls.clear();
            overriddenMocks.clear();
            spies.length = 0;
            finallyRestores.clear();
            afterEachRestoreScopes.clear();
            return mentionsBunTest(context.sourceCode.text);
          },
          CallExpression(node) {
            if (!isAstNode(node)) {
              return;
            }
            recordTest(node);
            if (recordModuleMock(node)) {
              return;
            }
            const member = calledMember(node);
            recordSpyLifecycle(node, member);
            const hook = enclosingHook(context, node);
            if (hook === null) {
              recordOverride(member);
              return;
            }
            if (member !== null) {
              recordHookReset(hook, member);
            }
          },
          "Program:exit"() {
            for (const spy of spies) {
              if (
                !restoredByOwnTest(spy, finallyRestores) &&
                !spy.scopes.some((scope) => afterEachRestoreScopes.has(scope))
              ) {
                context.report({
                  node: spy.node,
                  messageId: "missingSpyRestore",
                });
              }
            }
            const allHookCalls = [...hookCalls.values()];
            for (const [binding, creation] of moduleMocks) {
              const mockDefault: MockDefault = {
                hasDefault:
                  Array.isArray(creation.arguments) &&
                  creation.arguments.length > 0,
                isOverridden: overriddenMocks.has(binding),
              };
              const uncovered = tests.find(
                ({ node }) =>
                  !enclosingTestScopes(context, node).some((scope) =>
                    allHookCalls.some(
                      (calls) =>
                        calls.scope === scope &&
                        keepsDefault(calls, binding, mockDefault),
                    ),
                  ),
              );
              if (uncovered !== undefined) {
                context.report({
                  node: uncovered.node,
                  messageId: "missingReset",
                  data: {
                    binding,
                    test: uncovered.title,
                    required: resetRequirement(mockDefault),
                  },
                });
              }
            }
          },
        };
      },
    },
    "no-global-testing-library-screen": {
      meta: {
        type: "problem",
        messages: {
          globalScreen:
            "`screen` stays bound to the document of whichever test file " +
            "loaded Testing Library first, so it reads the wrong DOM when " +
            "several DOM test files share a process. Query through the " +
            "object `render()` returns (`const view = render(...)`; " +
            "`view.getByRole(...)`) or `within(view.container)`.",
        },
      },
      createOnce(context) {
        const isTestingLibrarySource = (source: unknown): boolean =>
          isStringLiteral(source) &&
          source.value.startsWith(TESTING_LIBRARY_SCOPE);

        return {
          before() {
            return context.sourceCode.text.includes(TESTING_LIBRARY_SCOPE);
          },
          ImportSpecifier(node) {
            const { parent } = node;
            if (
              isAstNode(parent) &&
              isTestingLibrarySource(parent.source) &&
              getPropertyName(node.imported) === SCREEN_EXPORT
            ) {
              context.report({ node, messageId: "globalScreen" });
            }
          },
          Property(node) {
            const { parent } = node;
            if (
              !isAstNode(parent) ||
              parent.type !== "ObjectPattern" ||
              getPropertyName(node.key) !== SCREEN_EXPORT
            ) {
              return;
            }
            const declarator = parent.parent;
            if (
              !isAstNode(declarator) ||
              declarator.type !== "VariableDeclarator"
            ) {
              return;
            }
            const init = unwrapExpression(declarator.init);
            const loaded =
              init?.type === "AwaitExpression"
                ? unwrapExpression(init.argument)
                : init;
            if (
              loaded?.type === "ImportExpression" &&
              isTestingLibrarySource(loaded.source)
            ) {
              context.report({ node, messageId: "globalScreen" });
            }
          },
        };
      },
    },
    "no-forced-database-drop": {
      meta: {
        type: "problem",
        messages: {
          forcedDrop:
            "Close fixture-owned database clients before a normal DROP DATABASE. FORCE requires backend-termination privileges and can terminate another fixture's sessions.",
        },
      },
      createOnce(context) {
        const report = (
          node: NonNullable<Parameters<typeof context.report>[0]["node"]>,
        ) => {
          const text = databaseDropText(node);
          if (
            text !== null &&
            FORCED_DATABASE_DROP.test(maskSqlValuesAndComments(text))
          ) {
            context.report({ node, messageId: "forcedDrop" });
          }
        };
        return {
          before() {
            return /\bFORCE\b|\\[ux]/iu.test(context.sourceCode.text);
          },
          Literal: report,
          TemplateLiteral: report,
        };
      },
    },
    "no-focused-tests": {
      meta: {
        type: "problem",
        messages: {
          focused:
            "`{{call}}` focuses the run on this test, so every other test in " +
            "the file silently stops running. Remove `.only` before committing.",
        },
      },
      createOnce(context) {
        return {
          before() {
            return context.sourceCode.text.includes(FOCUS_MODIFIER);
          },
          MemberExpression(node) {
            if (
              !isAstNode(node) ||
              memberPropertyName(node) !== FOCUS_MODIFIER ||
              !isTestFunctionChain(context, node)
            ) {
              return;
            }
            context.report({
              node,
              messageId: "focused",
              data: { call: ".only" },
            });
          },
        };
      },
    },
    "no-disabled-tests": {
      meta: {
        type: "problem",
        schema: [
          {
            type: "object",
            properties: {
              strict: {
                anyOf: [
                  { type: "boolean" },
                  {
                    type: "object",
                    properties: {
                      envGates: {
                        type: "array",
                        items: { type: "string", minLength: 1 },
                        minItems: 1,
                      },
                    },
                    required: ["envGates"],
                    additionalProperties: false,
                  },
                ],
              },
            },
            additionalProperties: false,
          },
        ],
        messages: {
          disabled:
            "`{{call}}` disables this test without a stated reason. Add a " +
            "comment on the same line or directly above saying why it is " +
            "disabled and what re-enables it, or remove it.",
          strictDisabled:
            "`{{call}}` disables this test in a suite configured as strict. " +
            "Remove the skip or todo modifier so its assertions always run.",
        },
      },
      createOnce(context) {
        let comments: readonly SourceComment[] | null = null;
        let options: NoDisabledTestsOptions = REASONED_OPTIONS;

        return {
          before() {
            comments = null;
            options = readNoDisabledTestsOptions(context.options.at(0));
            return mentionsAny(context.sourceCode.text, DISABLE_TOKENS);
          },
          MemberExpression(node) {
            const modifier = isAstNode(node) ? memberPropertyName(node) : null;
            if (
              !isAstNode(node) ||
              modifier === null ||
              !DISABLE_MODIFIERS.has(modifier) ||
              !isTestFunctionChain(context, node)
            ) {
              return;
            }
            if (options.mode === NO_DISABLED_TESTS_MODE.strict) {
              const registration =
                options.envGates.length === 0
                  ? null
                  : registrationOfModifier(context, node);
              if (
                registration !== null &&
                isAllowedDescribeEnvGate(
                  context,
                  registration,
                  options.envGates,
                )
              ) {
                return;
              }
              context.report({
                node,
                messageId: "strictDisabled",
                data: { call: `.${modifier}` },
              });
              return;
            }
            if (isDisabledByCondition(node, modifier)) {
              return;
            }
            comments ??= context.sourceCode
              .getAllComments()
              .filter(isSourceComment);
            if (
              hasReasonComment({
                comments,
                node,
                text: context.sourceCode.text,
              })
            ) {
              return;
            }
            context.report({
              node,
              messageId: "disabled",
              data: { call: `.${modifier}` },
            });
          },
          CallExpression(node) {
            const registration = testRegistration(context, node);
            if (
              registration === null ||
              !DISABLED_FUNCTIONS.has(registration.exportName)
            ) {
              return;
            }
            if (options.mode === NO_DISABLED_TESTS_MODE.strict) {
              context.report({
                node,
                messageId: "strictDisabled",
                data: { call: describeRegistration(registration) },
              });
              return;
            }
            if (isDisabledByCondition(registration.call, null)) {
              return;
            }
            comments ??= context.sourceCode
              .getAllComments()
              .filter(isSourceComment);
            if (
              hasReasonComment({
                comments,
                node: registration.call,
                text: context.sourceCode.text,
              })
            ) {
              return;
            }
            context.report({
              node,
              messageId: "disabled",
              data: { call: describeRegistration(registration) },
            });
          },
        };
      },
    },
    "no-promise-matchers": {
      meta: {
        type: "problem",
        messages: {
          promiseMatcher:
            "`expect(...).{{property}}` can settle after the test ends when " +
            "it is not awaited. `await` the promise instead " +
            "(`expect(await promise)...`), or capture the rejection with " +
            "`rejectionOf` from `@stll/test-kit` " +
            "(`expect(await rejectionOf(promise))...`).",
        },
      },
      createOnce(context) {
        return {
          before() {
            return mentionsBunTest(context.sourceCode.text);
          },
          MemberExpression(node) {
            if (!isAstNode(node)) {
              return;
            }
            const property = memberPropertyName(node);
            if (
              property === null ||
              !PROMISE_MATCHER_PROPERTIES.has(property)
            ) {
              return;
            }
            // `expect(p).not.rejects` puts the modifier between the call and
            // the matcher property.
            let subject = unwrapExpression(node.object);
            while (
              isAstNode(subject) &&
              subject.type === "MemberExpression" &&
              memberPropertyName(subject) === NEGATION_MODIFIER
            ) {
              subject = unwrapExpression(subject.object);
            }
            if (!isAstNode(subject) || subject.type !== "CallExpression") {
              return;
            }
            const binding = resolveImportedExpressionForEnforcement(
              context,
              subject.callee,
            );
            if (
              binding?.source !== BUN_TEST_MODULE ||
              binding.imported !== EXPECT_EXPORT
            ) {
              return;
            }
            context.report({
              node,
              messageId: "promiseMatcher",
              data: { property },
            });
          },
        };
      },
    },
    "no-identical-title": {
      meta: {
        type: "problem",
        messages: {
          identicalTitle:
            "Another {{kind}} in this block is already titled '{{title}}'. " +
            "Rename one to say what differs, so a failure names the case " +
            "that failed.",
        },
      },
      createOnce(context) {
        // Titles seen per enclosing block, keyed by kind and title.
        const titlesByBlock = new Map<unknown, Set<string>>();

        return {
          before() {
            titlesByBlock.clear();
            return mentionsBunTest(context.sourceCode.text);
          },
          CallExpression(node) {
            const registration = testRegistration(context, node);
            if (
              registration === null ||
              registration.modifiers.includes(EACH_MODIFIER)
            ) {
              return;
            }
            const { arguments: args } = registration.call;
            const title = staticTitle(
              Array.isArray(args) ? args.at(0) : undefined,
            );
            if (title === null) {
              return;
            }
            const block = enclosingBlock(registration.call).node;
            const seen = titlesByBlock.get(block) ?? new Set<string>();
            titlesByBlock.set(block, seen);
            const key = `${registration.kind}\u0000${title}`;
            if (!seen.has(key)) {
              seen.add(key);
              return;
            }
            context.report({
              node,
              messageId: "identicalTitle",
              data: { kind: registration.kind, title },
            });
          },
        };
      },
    },
  },
});

export default plugin;
