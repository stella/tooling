// Tests wait on the work they exercise, not on the clock.
//
// A test that sleeps to let work finish guesses how long the work takes: too
// short and it fails on a loaded machine, too long and every run pays for the
// guess. Wait on the work's own completion signal instead (the promise it
// returns, a `Promise.withResolvers` it settles, an event it emits), or drive
// fake timers. Real time is sometimes the behaviour under test (a sleep
// helper, a rate limiter's pacing, an idle timeout); such a site says so in a
// `// real-time: <reason>` comment on its line or directly above its
// statement.
//
// The rules apply to every file they are enabled for; scope them to test
// files in the configuration.
//
// Module options name a package or a file. A package name
// ("@playwright/test") matches an import with exactly that specifier. A
// path (`.`, `..`, a value starting with `./` or `../`, or an absolute one)
// resolves against the directory oxlint runs in (`context.cwd`; a rule is
// not told where its configuration file is) and matches every relative
// import (`.` and `..` included) that resolves to the same file, trying
// `.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, `.cjs` and
// `/index.*`, and reading a `.js` specifier as its `.ts` source.
// A path that resolves to no file is a configuration error.
//
// no-real-time-wait
//   Globals and imports are followed through never-reassigned aliases and
//   destructuring (`const { sleep } = Bun`, `const { setTimeout: delay } =
//   timers`), and globals through `globalThis`, `global`, `window` and
//   `self`.
//   Flagged:
//     Bun.sleep(n), Bun.sleepSync(n), `sleep` / `sleepSync` imported from "bun"
//     setTimeout / setInterval imported from "node:timers/promises" or
//       "timers/promises", and their `scheduler.wait(n)`
//     `promisify(setTimeout)` from "node:util"
//     <receiver>.waitForTimeout(n) (Playwright pages, frames, locators)
//     new Promise((resolve) => setTimeout(resolve, n)): the global
//       `setTimeout` called anywhere in the executor's own body. A local
//       `sleep` helper built this way is reported once, at its definition.
//     a global `setTimeout` or `setInterval` (also as a member of
//       `globalThis`, `window` or `self`) whose handle is discarded: its
//       callback runs after a real delay that the test then waits out
//     a helper listed in the `sleepModules` option
//   Allowed:
//     a timer whose handle is kept (`const timer = setTimeout(...)`), such as
//       a guard the test clears
//     a `setTimeout`-built wait (the promise form, a discarded global timer,
//       a `sleepModules` helper) in a file that installs fake timers
//       (`jest.useFakeTimers()` or `vi.useFakeTimers()`, also destructured,
//       or a `fakeTimerInstallers` function), where the test advances the
//       clock itself
//     a site with a `// real-time: <reason>` comment
//   Options:
//     `sleepModules: [{ module, name }]`, sleep helpers built on the global
//       `setTimeout` (so fake timers drive them); `name: "default"` names a
//       default export
//     `fakeTimerInstallers: [{ module, name }]` (default `[{ module:
//       "@stll/test-kit", name: "useFakeTimers" }]`), functions that install
//       fake timers for the test process
//
// no-polling-loop
//   Flagged: a `for`, `while` or `do`-`while` loop that waits on the clock or
//     the scheduler on each pass and keeps going until a predicate holds:
//       for (let i = 0; i < 100 && !done(); i++) await sleep(5);
//       while (true) { if (ready()) break; await Bun.sleep(10); }
//       while (!seen) await new Promise((r) => setImmediate(r));
//     A wait is any `no-real-time-wait` form, a scheduler tick (`await
//     Promise.resolve()`, a promise settled from `setImmediate`,
//     `queueMicrotask` or `requestAnimationFrame`, `setImmediate` from
//     `timers/promises`), or a call to a function of the same file that
//     waits, anywhere in the loop's body, test or update (callbacks included:
//     `await act(async () => sleep(5))` waits too). The loop polls when a
//     conditional `break`/`return`/`throw` in its body, or a test other than
//     `true` or a bare counter the loop advances, decides when it stops.
//   Allowed: a fixed-count flush (`for (let i = 0; i < 3; i++) await tick()`)
//     and a loop with a `// real-time: <reason>` comment. The fix is to
//     await the signal that makes the predicate true.
//   Options: `sleepModules`, as for no-real-time-wait.
//
// no-unreasoned-timeout
//   A raised timeout or a retry hides a wait that should be event-driven: the
//   test passes on a fast machine and grows slower or flakier with load.
//   Flagged without a `// timeout: <reason>` or `// quarantine: #<issue>`
//   comment:
//     a `bun:test` test or hook (named, aliased or namespace import, through
//       `.each`, `.if`, `.serial` and the other modifiers) whose timeout
//       argument (`test(title, fn, 30_000)`, `beforeAll(fn, 30_000)`, or a
//       `{ timeout }` option) is above the default or cannot be read
//       statically, and a `{ retry }` option above zero
//     `setDefaultTimeout(n)` and `jest.setTimeout(n)` from `bun:test` above
//       the default or unreadable
//     Playwright `test.setTimeout(n)`, `testInfo.setTimeout(n)`,
//       `test.info().setTimeout(n)`, `test.slow()`, and
//       `test.describe.configure({ timeout, retries })`
//   Allowed: a timeout at or below the default, and a call to a helper listed
//     in `allowedTimeoutHelpers`, which owns its budget.
//   Options:
//     `defaultTimeoutMs` (default 5000, Bun's per-test default)
//     `allowedTimeoutHelpers: [{ module, name }]`
//     `fixtureFactories: [{ module, name }]`, factories whose returned
//       object's `beforeAll(setup, timeout)` forwards its timeout to the test
//       runner; that `beforeAll` is checked like `bun:test`'s, also through
//       aliases and destructuring
//     `playwrightTestModules` (default ["@playwright/test"]), the modules
//       whose `test` export is Playwright's
//
// no-literal-wait-timeout
//   Testing Library condition waits run under the suite's shared hang guard,
//   so every per-call timeout is redundant. Playwright waits instead keep
//   explicit, reviewable budgets as named constants; only bare numeric values
//   and numeric expressions are rejected there.
//   Flagged:
//     `waitFor`, `waitForElementToBeRemoved`, and `findBy*` / `findAllBy*`
//       calls (on any receiver, imported, or global) with any `timeout`
//       option, unless `// real-time: <reason>` says why the subject
//       outlasts the hang guard
//     Playwright `expect.poll`, `toPass`, and retrying (web-first)
//       assertions with a bare numeric `timeout` option (including numeric
//       expressions); generic matchers such as `toEqual` compare values
//   Options: `playwrightExpectModules` (default ["@playwright/test"]), the
//     modules whose `expect` export is Playwright's.

import type { Plugin } from "@oxlint/plugins";

import { definePlugin } from "./plugin.ts";
import {
  type ConfiguredExport,
  type ConfiguredModule,
  type ImportedBinding,
  includesExport,
  includesModule,
  type JsonSchema,
  moduleExportListSchema,
  optionsRecord,
  readModuleExportList,
  readModuleList,
  readNonNegativeInteger,
  stringListSchema,
} from "./rule-options.ts";
import {
  aliasInitializer,
  isTrustedGlobal,
  isTrustedGlobalPath,
  trustedGlobalName,
  trustedGlobalPath,
} from "./trusted-names.ts";
import {
  EXPRESSION_WRAPPER_TYPES,
  getPropertyName,
  isAstNode,
  isIdentifier,
  isIdentifierReference,
  isSourceComment,
  lineEndOf,
  lineStartOf,
  memberPropertyName,
  resolveImportedExpressionForEnforcement,
  resolveVariable,
  unwrapExpression,
} from "./utils.ts";
import type { AstNode, ScopeContext, SourceComment } from "./utils.ts";

const REAL_TIME_WAIT_RULE = "no-real-time-wait";
const POLLING_LOOP_RULE = "no-polling-loop";
const TIMEOUT_RULE = "no-unreasoned-timeout";
const LITERAL_WAIT_TIMEOUT_RULE = "no-literal-wait-timeout";

const PLAYWRIGHT_MODULE = "@playwright/test";

// --- Options -----------------------------------------------------------------

const SLEEP_MODULES_OPTION = "sleepModules";

const sleepOptionsSchema: JsonSchema[] = [
  {
    type: "object",
    properties: { [SLEEP_MODULES_OPTION]: moduleExportListSchema },
    additionalProperties: false,
  },
];

// Option paths resolve against the directory oxlint runs in: a rule is not
// told where its configuration file is.
type OptionInput = { raw: unknown; cwd: string };

const readSleepModules = (rule: string, { raw, cwd }: OptionInput) =>
  readModuleExportList(
    { label: `test-timing/${rule}: \`${SLEEP_MODULES_OPTION}\``, cwd },
    optionsRecord(`test-timing/${rule}`, raw, [SLEEP_MODULES_OPTION])[
      SLEEP_MODULES_OPTION
    ],
  );

const FAKE_TIMER_INSTALLERS_OPTION = "fakeTimerInstallers";
const DEFAULT_FAKE_TIMER_INSTALLERS = [
  { module: "@stll/test-kit", name: "useFakeTimers" },
];

const realTimeWaitSchema: JsonSchema[] = [
  {
    type: "object",
    properties: {
      [SLEEP_MODULES_OPTION]: moduleExportListSchema,
      [FAKE_TIMER_INSTALLERS_OPTION]: moduleExportListSchema,
    },
    additionalProperties: false,
  },
];

type RealTimeWaitOptions = {
  sleeps: readonly ConfiguredExport[];
  fakeTimerInstallers: readonly ConfiguredExport[];
};

const readRealTimeWaitOptions = ({
  raw,
  cwd,
}: OptionInput): RealTimeWaitOptions => {
  const label = `test-timing/${REAL_TIME_WAIT_RULE}`;
  const options = optionsRecord(label, raw, [
    SLEEP_MODULES_OPTION,
    FAKE_TIMER_INSTALLERS_OPTION,
  ]);
  return {
    sleeps: readModuleExportList(
      { label: `${label}: \`${SLEEP_MODULES_OPTION}\``, cwd },
      options[SLEEP_MODULES_OPTION],
    ),
    fakeTimerInstallers: readModuleExportList(
      { label: `${label}: \`${FAKE_TIMER_INSTALLERS_OPTION}\``, cwd },
      options[FAKE_TIMER_INSTALLERS_OPTION] ?? DEFAULT_FAKE_TIMER_INSTALLERS,
    ),
  };
};

const TIMEOUT_OPTION = {
  allowedTimeoutHelpers: "allowedTimeoutHelpers",
  defaultTimeoutMs: "defaultTimeoutMs",
  fixtureFactories: "fixtureFactories",
  playwrightTestModules: "playwrightTestModules",
} as const;

const BUN_DEFAULT_TIMEOUT_MS = 5000;

type TimeoutOptions = {
  allowedTimeoutHelpers: readonly ConfiguredExport[];
  defaultTimeoutMs: number;
  fixtureFactories: readonly ConfiguredExport[];
  playwrightTestModules: readonly ConfiguredModule[];
};

const readTimeoutOptions = ({ raw, cwd }: OptionInput): TimeoutOptions => {
  const label = `test-timing/${TIMEOUT_RULE}`;
  const options = optionsRecord(label, raw, Object.values(TIMEOUT_OPTION));
  return {
    allowedTimeoutHelpers: readModuleExportList(
      { label: `${label}: \`${TIMEOUT_OPTION.allowedTimeoutHelpers}\``, cwd },
      options[TIMEOUT_OPTION.allowedTimeoutHelpers],
    ),
    defaultTimeoutMs: readNonNegativeInteger(
      `${label}: \`${TIMEOUT_OPTION.defaultTimeoutMs}\``,
      options[TIMEOUT_OPTION.defaultTimeoutMs],
      BUN_DEFAULT_TIMEOUT_MS,
    ),
    fixtureFactories: readModuleExportList(
      { label: `${label}: \`${TIMEOUT_OPTION.fixtureFactories}\``, cwd },
      options[TIMEOUT_OPTION.fixtureFactories],
    ),
    playwrightTestModules: readModuleList(
      { label: `${label}: \`${TIMEOUT_OPTION.playwrightTestModules}\``, cwd },
      options[TIMEOUT_OPTION.playwrightTestModules],
      [PLAYWRIGHT_MODULE],
    ),
  };
};

const PLAYWRIGHT_EXPECT_OPTION = "playwrightExpectModules";

const readPlaywrightExpectModules = ({
  raw,
  cwd,
}: OptionInput): readonly ConfiguredModule[] => {
  const label = `test-timing/${LITERAL_WAIT_TIMEOUT_RULE}`;
  return readModuleList(
    { label: `${label}: \`${PLAYWRIGHT_EXPECT_OPTION}\``, cwd },
    optionsRecord(label, raw, [PLAYWRIGHT_EXPECT_OPTION])[
      PLAYWRIGHT_EXPECT_OPTION
    ],
    [PLAYWRIGHT_MODULE],
  );
};

// --- Tagged reason comments --------------------------------------------------

/**
 * A comment that opens with one of `tags` and a colon, then says something:
 * at least one word of three letters, so `// real-time: x` or a bare tag is
 * not a reason.
 */
const taggedComment = (tags: readonly string[]): RegExp =>
  new RegExp(`^\\s*(?:${tags.join("|")}):\\s*(?=.*\\p{L}{3})`, "u");

const REAL_TIME_REASON = taggedComment(["real-time"]);

// The statement `node` belongs to: itself when it is one, else the nearest
// enclosing statement or declaration.
const enclosingStatement = (node: AstNode): AstNode => {
  let current: AstNode = node;
  while (!/(?:Statement|Declaration)$/u.test(current.type)) {
    const parent = current.parent;
    if (!isAstNode(parent) || parent.type === "Program") {
      return current;
    }
    current = parent;
  }
  return current;
};

type TaggedLookup = {
  comments: readonly SourceComment[];
  node: unknown;
  pattern: RegExp;
  text: string;
};

const taggedOnLineOf = (
  { comments, pattern, text }: TaggedLookup,
  offset: number,
): boolean => {
  const start = lineStartOf(text, offset);
  const end = lineEndOf(text, offset);
  return comments.some(
    (comment) =>
      comment.range[0] >= start &&
      comment.range[0] < end &&
      pattern.test(comment.value),
  );
};

// A matching comment on the node's own line or its statement's first line, or
// in the unbroken run of own-line comments directly above the statement.
const hasTaggedComment = (lookup: TaggedLookup): boolean => {
  const { comments, node, pattern, text } = lookup;
  if (!isAstNode(node)) {
    return false;
  }
  const statement = enclosingStatement(node);
  if (
    taggedOnLineOf(lookup, node.range[0]) ||
    taggedOnLineOf(lookup, statement.range[0])
  ) {
    return true;
  }
  let boundary = lineStartOf(text, statement.range[0]);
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
    if (pattern.test(comment.value)) {
      return true;
    }
    boundary = commentLineStart;
  }
  return false;
};

const hasTaggedCommentInAncestors = (lookup: TaggedLookup): boolean => {
  let node = lookup.node;
  while (isAstNode(node)) {
    if (hasTaggedComment({ ...lookup, node })) {
      return true;
    }
    node = node.parent;
  }
  return false;
};

type CommentSource = {
  sourceCode: { getAllComments: () => readonly unknown[]; text: string };
};

const sourceComments = (context: CommentSource): readonly SourceComment[] =>
  context.sourceCode.getAllComments().filter(isSourceComment);

// --- Local bindings ----------------------------------------------------------

const FUNCTION_TYPES: ReadonlySet<string> = new Set([
  "ArrowFunctionExpression",
  "FunctionDeclaration",
  "FunctionExpression",
]);

const isFunctionNode = (node: unknown): node is AstNode =>
  isAstNode(node) && FUNCTION_TYPES.has(node.type);

// The name a local binding or a statement label is written under, to match a
// loop counter with its updates and a labelled `break` with its label. It
// never decides that a name is a global or a framework export.
const bindingName = (node: unknown): string | null =>
  isIdentifier(node) ? node.name : null;

// The function a callee names when this file declares it: a function
// declaration, or a binding assigned once to a function expression.
const localFunction = (
  context: ScopeContext,
  callee: unknown,
): AstNode | null => {
  const expression = unwrapExpression(callee);
  if (isFunctionNode(expression)) {
    return expression;
  }
  if (!isIdentifierReference(expression)) {
    return null;
  }
  const variable = resolveVariable(context, expression);
  const definition = variable?.defs.at(0);
  if (definition?.type === "FunctionName") {
    const declaration: unknown = definition.node;
    return isFunctionNode(declaration) ? declaration : null;
  }
  const initializer = unwrapExpression(aliasInitializer(context, expression));
  return isFunctionNode(initializer) ? initializer : null;
};

type ParameterPosition = { fn: AstNode; index: number };

// The function and position of the plain parameter `node` refers to.
const parameterPosition = (
  context: ScopeContext,
  node: unknown,
): ParameterPosition | null => {
  const expression = unwrapExpression(node);
  if (!isIdentifierReference(expression)) {
    return null;
  }
  const variable = resolveVariable(context, expression);
  const definition = variable?.defs.at(0);
  if (
    variable === null ||
    variable.defs.length !== 1 ||
    definition?.type !== "Parameter"
  ) {
    return null;
  }
  const fn: unknown = definition.node;
  if (!isFunctionNode(fn) || !Array.isArray(fn.params)) {
    return null;
  }
  const index = fn.params.indexOf(definition.name);
  return index === -1 ? null : { fn, index };
};

type DeclaredBinding = { init: AstNode; key: string | null };

// What a never-reassigned local is declared from: the initializer, and the
// property key when it is destructured (`const { beforeAll: setup } = x`).
const declaredBinding = (
  context: ScopeContext,
  node: unknown,
): DeclaredBinding | null => {
  const expression = unwrapExpression(node);
  if (!isIdentifierReference(expression)) {
    return null;
  }
  const variable = resolveVariable(context, expression);
  const definition = variable?.defs.at(0);
  if (
    variable === null ||
    variable.defs.length !== 1 ||
    definition?.type !== "Variable" ||
    variable.references.some(
      (reference) => reference.isWrite() && !reference.init,
    )
  ) {
    return null;
  }
  const declarator: unknown = definition.node;
  if (!isAstNode(declarator) || !isAstNode(declarator.init)) {
    return null;
  }
  if (isIdentifier(declarator.id)) {
    return { init: declarator.init, key: null };
  }
  const pattern = declarator.id;
  if (
    !isAstNode(pattern) ||
    pattern.type !== "ObjectPattern" ||
    !Array.isArray(pattern.properties)
  ) {
    return null;
  }
  const property: unknown = pattern.properties.find(
    (candidate) =>
      isAstNode(candidate) &&
      candidate.type === "Property" &&
      candidate.computed !== true &&
      candidate.value === definition.name,
  );
  const key = isAstNode(property) ? getPropertyName(property.key) : null;
  return key === null ? null : { init: declarator.init, key };
};

// --- Waits -------------------------------------------------------------------

// Every node under `root` that runs when `root` runs: nested functions are
// skipped, since their bodies run on their own schedule.
const ownNodes = (root: unknown): AstNode[] => {
  const out: AstNode[] = [];
  const pending: unknown[] = [root];
  while (pending.length > 0) {
    const current = pending.pop();
    if (Array.isArray(current)) {
      pending.push(...current);
      continue;
    }
    if (!isAstNode(current)) {
      continue;
    }
    out.push(current);
    if (current !== root && FUNCTION_TYPES.has(current.type)) {
      continue;
    }
    for (const [key, value] of Object.entries(current)) {
      if (key !== "parent" && typeof value === "object") {
        pending.push(value);
      }
    }
  }
  return out;
};

// The runtime global `name`, however the file spells it: `name`,
// `globalThis.name` (or `global`, `window`, `self`), an alias or a
// destructured binding of either.
const isGlobalFunction = (
  context: ScopeContext,
  node: unknown,
  name: string,
): boolean => isTrustedGlobalPath(context, node, [name]);

/** A real-clock wait: how it is spelled, and whether fake timers drive it. */
type Wait = { pattern: string; fakeable: boolean };

// `importer` is the linted file, against which relative imports resolve.
type WaitLookup = {
  context: ScopeContext;
  importer: string;
  sleeps: readonly ConfiguredExport[];
};

const PROMISE_GLOBAL = "Promise";

const TIMER_PROMISE_MODULES: ReadonlySet<string> = new Set([
  "node:timers/promises",
  "timers/promises",
]);

// Imported functions that resolve after a real delay, by module. None of them
// runs on the global `setTimeout`, so fake timers do not drive them.
const SLEEP_EXPORTS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["node:timers/promises", new Set(["setTimeout", "setInterval"])],
  ["timers/promises", new Set(["setTimeout", "setInterval"])],
  ["bun", new Set(["sleep", "sleepSync"])],
]);

const BUN_GLOBAL = "Bun";
const BUN_SLEEPS: ReadonlySet<string> = new Set(["sleep", "sleepSync"]);

const GLOBAL_TIMERS = ["setTimeout", "setInterval"] as const;

const SCHEDULER = "scheduler";
const SCHEDULER_WAIT = "wait";
const WAIT_FOR_TIMEOUT = "waitForTimeout";

const DEFAULT_EXPORT = "default";

const UTIL_MODULES: ReadonlySet<string> = new Set(["node:util", "util"]);
const PROMISIFY = "promisify";
// The timer `promisify` turns into a promise through its custom
// implementation, which is `timers/promises`' and so ignores fake timers.
const PROMISIFIED_TIMER = "setTimeout";

// `promisify` from node:util, imported by name or read off the module.
const isPromisify = (context: ScopeContext, callee: unknown): boolean => {
  const binding = resolveImportedExpressionForEnforcement(context, callee);
  if (binding !== null) {
    return binding.imported === PROMISIFY && UTIL_MODULES.has(binding.source);
  }
  const expression = unwrapExpression(callee);
  if (
    !isAstNode(expression) ||
    expression.type !== "MemberExpression" ||
    memberPropertyName(expression) !== PROMISIFY
  ) {
    return false;
  }
  const owner = resolveImportedExpressionForEnforcement(
    context,
    expression.object,
  );
  return owner?.imported === DEFAULT_EXPORT && UTIL_MODULES.has(owner.source);
};

// `promisify(setTimeout)`, called in place or through a never-reassigned
// local it was assigned to.
const isPromisifiedTimer = (
  context: ScopeContext,
  callee: AstNode,
): boolean => {
  const call =
    callee.type === "CallExpression"
      ? callee
      : unwrapExpression(aliasInitializer(context, callee));
  return (
    isAstNode(call) &&
    call.type === "CallExpression" &&
    Array.isArray(call.arguments) &&
    isPromisify(context, call.callee) &&
    isGlobalFunction(context, call.arguments.at(0), PROMISIFIED_TIMER)
  );
};

// A `new Promise(executor)` whose executor, when it runs, calls one of the
// global `timers`, e.g. `new Promise((resolve) => setTimeout(resolve, 5))`.
const promiseScheduledBy = (
  context: ScopeContext,
  node: AstNode,
  timers: readonly string[],
): string | null => {
  if (
    node.type !== "NewExpression" ||
    !isTrustedGlobal(context, node.callee, PROMISE_GLOBAL) ||
    !Array.isArray(node.arguments)
  ) {
    return null;
  }
  const executor = unwrapExpression(node.arguments.at(0));
  if (!isFunctionNode(executor)) {
    return null;
  }
  for (const inner of ownNodes(executor.body)) {
    if (inner.type !== "CallExpression") {
      continue;
    }
    const timer = timers.find((name) =>
      isGlobalFunction(context, inner.callee, name),
    );
    if (timer !== undefined) {
      return timer;
    }
  }
  return null;
};

const wrapsExpression = (parent: unknown, child: AstNode): parent is AstNode =>
  isAstNode(parent) &&
  parent.expression === child &&
  EXPRESSION_WRAPPER_TYPES.some((wrapper) => wrapper === parent.type);

// Whether a call's value is thrown away: an expression statement or `void`.
const discardsResult = (call: AstNode): boolean => {
  let current: AstNode = call;
  let parent = call.parent;
  while (wrapsExpression(parent, current)) {
    current = parent;
    parent = parent.parent;
  }
  return (
    isAstNode(parent) &&
    (parent.type === "ExpressionStatement" ||
      (parent.type === "UnaryExpression" && parent.operator === "void"))
  );
};

// Whether `call` runs in the own body of a promise executor that is itself
// reported, so the wait is reported once, at the promise.
const inScheduledPromise = (context: ScopeContext, call: AstNode): boolean => {
  let fn = call.parent;
  while (isAstNode(fn) && !FUNCTION_TYPES.has(fn.type)) {
    fn = fn.parent;
  }
  const promise = isAstNode(fn) ? fn.parent : null;
  return (
    isAstNode(fn) &&
    isAstNode(promise) &&
    Array.isArray(promise.arguments) &&
    unwrapExpression(promise.arguments.at(0)) === fn &&
    promiseScheduledBy(context, promise, ["setTimeout"]) !== null
  );
};

// The real-clock wait a call or `new` expression performs, or null.
const realTimeWait = (
  { context, importer, sleeps }: WaitLookup,
  node: unknown,
): Wait | null => {
  if (!isAstNode(node)) {
    return null;
  }
  if (node.type === "NewExpression") {
    return promiseScheduledBy(context, node, ["setTimeout"]) === null
      ? null
      : { pattern: "new Promise(setTimeout)", fakeable: true };
  }
  if (node.type !== "CallExpression") {
    return null;
  }
  const callee = unwrapExpression(node.callee);
  if (!isAstNode(callee)) {
    return null;
  }
  const timer = GLOBAL_TIMERS.find((name) =>
    isGlobalFunction(context, callee, name),
  );
  if (timer !== undefined) {
    return discardsResult(node) && !inScheduledPromise(context, node)
      ? { pattern: timer, fakeable: true }
      : null;
  }
  const globalPath = trustedGlobalPath(context, callee);
  const bunSleep = globalPath?.length === 2 ? globalPath.at(1) : undefined;
  if (
    globalPath?.at(0) === BUN_GLOBAL &&
    bunSleep !== undefined &&
    BUN_SLEEPS.has(bunSleep)
  ) {
    return { pattern: `${BUN_GLOBAL}.${bunSleep}`, fakeable: false };
  }
  if (isPromisifiedTimer(context, callee)) {
    return { pattern: `${PROMISIFY}(${PROMISIFIED_TIMER})`, fakeable: false };
  }
  if (callee.type === "MemberExpression") {
    const property = memberPropertyName(callee);
    if (property === WAIT_FOR_TIMEOUT) {
      return { pattern: WAIT_FOR_TIMEOUT, fakeable: false };
    }
    if (property === SCHEDULER_WAIT) {
      const owner = resolveImportedExpressionForEnforcement(
        context,
        callee.object,
      );
      if (
        owner?.imported === SCHEDULER &&
        TIMER_PROMISE_MODULES.has(owner.source)
      ) {
        return {
          pattern: `${owner.source}#${SCHEDULER}.${SCHEDULER_WAIT}`,
          fakeable: false,
        };
      }
    }
  }
  const binding = resolveImportedExpressionForEnforcement(context, callee);
  if (binding === null) {
    return null;
  }
  const pattern = `${binding.source}#${binding.imported}`;
  if (SLEEP_EXPORTS.get(binding.source)?.has(binding.imported) === true) {
    return { pattern, fakeable: false };
  }
  return includesExport(sleeps, binding, importer)
    ? { pattern, fakeable: true }
    : null;
};

const FAKE_TIMER_FRAMEWORKS: ReadonlyMap<string, ReadonlySet<string>> = new Map(
  [
    ["bun:test", new Set(["jest"])],
    ["@jest/globals", new Set(["jest"])],
    ["vitest", new Set(["vi", "vitest"])],
  ],
);
const FAKE_TIMER_GLOBALS = ["jest", "vi"] as const;
const FAKE_TIMER_INSTALL = "useFakeTimers";

type MethodReference = { owner: unknown; method: string | null };

// The object and method a callee reads: `owner.method`, or a local bound to
// one (`const { method } = owner`, `const m = owner.method`).
const methodReference = (
  context: ScopeContext,
  callee: AstNode,
): MethodReference | null => {
  if (callee.type === "MemberExpression") {
    return { owner: callee.object, method: memberPropertyName(callee) };
  }
  const binding = declaredBinding(context, callee);
  if (binding === null) {
    return null;
  }
  if (binding.key !== null) {
    return { owner: binding.init, method: binding.key };
  }
  const init = unwrapExpression(binding.init);
  return isAstNode(init) && init.type === "MemberExpression"
    ? { owner: init.object, method: memberPropertyName(init) }
    : null;
};

type FakeTimerLookup = {
  context: ScopeContext;
  importer: string;
  installers: readonly ConfiguredExport[];
};

// `jest.useFakeTimers()`, `vi.useFakeTimers()` (also destructured or
// aliased), or a `fakeTimerInstallers` function: the file replaces the
// global timers, so a `setTimeout`-built wait in it runs when the test
// advances them.
const installsFakeTimers = (
  { context, importer, installers }: FakeTimerLookup,
  node: unknown,
): boolean => {
  if (!isAstNode(node) || node.type !== "CallExpression") {
    return false;
  }
  const callee = unwrapExpression(node.callee);
  if (!isAstNode(callee)) {
    return false;
  }
  if (
    includesExport(
      installers,
      resolveImportedExpressionForEnforcement(context, callee),
      importer,
    )
  ) {
    return true;
  }
  const reference = methodReference(context, callee);
  if (reference?.method !== FAKE_TIMER_INSTALL) {
    return false;
  }
  const owner = resolveImportedExpressionForEnforcement(
    context,
    reference.owner,
  );
  if (owner !== null) {
    return (
      FAKE_TIMER_FRAMEWORKS.get(owner.source)?.has(owner.imported) === true
    );
  }
  return FAKE_TIMER_GLOBALS.some((name) =>
    isTrustedGlobal(context, reference.owner, name),
  );
};

// Every name `realTimeWait` matches by. Each form it reports spells one of
// them in the file: the call itself, or the alias, destructuring or import
// it reaches the wait through.
const WAIT_NAMES: readonly string[] = [
  ...GLOBAL_TIMERS,
  BUN_GLOBAL,
  ...BUN_SLEEPS,
  ...[...SLEEP_EXPORTS.values()].flatMap((names) => Array.from(names)),
  SCHEDULER,
  WAIT_FOR_TIMEOUT,
];

// A default export is called under the name its import gives it, so any
// default import may bring in a default-exported sleep helper; the other
// spellings (`import { default as nap }`, `helpers.default`) name it.
const DEFAULT_IMPORT = /\bimport\s+[\p{L}_$][\p{L}\p{N}_$]*\s*(?:,|from\b)/u;

// The prefilter of a wait rule: whether the file text can hold a wait. A
// file skipped here is never visited, so the names come from the tables the
// rule matches with, never from a hand-kept list.
const mentionsWait = (
  text: string,
  names: readonly string[],
  sleeps: readonly ConfiguredExport[],
): boolean =>
  names.some((name) => text.includes(name)) ||
  sleeps.some(({ imported }) =>
    imported === DEFAULT_EXPORT
      ? DEFAULT_IMPORT.test(text) || text.includes(DEFAULT_EXPORT)
      : text.includes(imported),
  );

// --- Polling loops -----------------------------------------------------------

const TICK_SCHEDULERS = [
  "queueMicrotask",
  "requestAnimationFrame",
  "setImmediate",
] as const;

const TICK_EXPORTS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["node:timers/promises", new Set(["setImmediate"])],
  ["timers/promises", new Set(["setImmediate"])],
]);

// A yield to the scheduler rather than to the work.
const isSchedulerTick = (context: ScopeContext, node: AstNode): boolean => {
  if (node.type === "NewExpression") {
    return promiseScheduledBy(context, node, TICK_SCHEDULERS) !== null;
  }
  if (node.type !== "CallExpression") {
    return false;
  }
  const callee = unwrapExpression(node.callee);
  if (
    isAstNode(callee) &&
    callee.type === "MemberExpression" &&
    memberPropertyName(callee) === "resolve" &&
    isTrustedGlobal(context, callee.object, PROMISE_GLOBAL)
  ) {
    // `await Promise.resolve()` yields a tick; `Promise.resolve(value)` is a
    // value a fake hands back.
    return (
      Array.isArray(node.arguments) &&
      node.arguments.length === 0 &&
      isAstNode(node.parent) &&
      node.parent.type === "AwaitExpression"
    );
  }
  const binding = resolveImportedExpressionForEnforcement(context, callee);
  return (
    binding !== null &&
    TICK_EXPORTS.get(binding.source)?.has(binding.imported) === true
  );
};

const ACT_MODULES: ReadonlySet<string> = new Set([
  "react",
  "react-dom/test-utils",
  "@testing-library/react",
]);

const invokesCallback = (context: ScopeContext, callee: unknown): boolean => {
  const binding = resolveImportedExpressionForEnforcement(context, callee);
  return binding?.imported === "act" && ACT_MODULES.has(binding.source);
};

// Whether running `root` waits on the clock or the scheduler, directly, in a
// callback it passes, or through a function of this file it calls.
const waitsOnClock = (
  lookup: WaitLookup,
  root: unknown,
  seen = new Set<AstNode>(),
): boolean =>
  ownNodes(root).some((node) => {
    if (
      realTimeWait(lookup, node) !== null ||
      isSchedulerTick(lookup.context, node)
    ) {
      return true;
    }
    if (node.type !== "CallExpression") {
      return false;
    }
    const invoked = [
      node.callee,
      ...(invokesCallback(lookup.context, node.callee) &&
      Array.isArray(node.arguments)
        ? node.arguments.slice(0, 1)
        : []),
    ];
    return invoked.some((callee) => {
      const helper = localFunction(lookup.context, callee);
      if (helper === null || seen.has(helper)) {
        return false;
      }
      seen.add(helper);
      return waitsOnClock(lookup, helper.body, seen);
    });
  });

const LOOP_PATTERNS: ReadonlyMap<string, string> = new Map([
  ["DoWhileStatement", "do-while"],
  ["ForStatement", "for"],
  ["WhileStatement", "while"],
]);

// Only a break whose target encloses this loop can stop this loop. A break
// captured by an inner loop, switch or label leaves the outer flush running.
const breakExitsLoop = (node: AstNode, loop: AstNode): boolean => {
  const label = bindingName(node.label);
  let current = node.parent;
  while (isAstNode(current)) {
    if (label !== null) {
      if (
        current.type === "LabeledStatement" &&
        bindingName(current.label) === label
      ) {
        let enclosing: unknown = loop;
        while (isAstNode(enclosing)) {
          if (enclosing === current) {
            return true;
          }
          enclosing = enclosing.parent;
        }
        return false;
      }
    } else if (
      LOOP_PATTERNS.has(current.type) ||
      current.type === "ForOfStatement" ||
      current.type === "ForInStatement" ||
      current.type === "SwitchStatement"
    ) {
      return current === loop;
    }
    current = current.parent;
  }
  return false;
};

const hasConditionalExit = (loop: AstNode): boolean =>
  ownNodes(loop.body).some((node) => {
    if (
      node.type !== "ReturnStatement" &&
      node.type !== "ThrowStatement" &&
      (node.type !== "BreakStatement" || !breakExitsLoop(node, loop))
    ) {
      return false;
    }
    let current = node.parent;
    while (isAstNode(current) && current !== loop) {
      if (current.type === "IfStatement") {
        return true;
      }
      current = current.parent;
    }
    return false;
  });

const COUNTER_OPERATORS: ReadonlySet<string> = new Set(["<", "<=", ">", ">="]);

const advancesCounter = (positions: unknown, name: string): boolean =>
  ownNodes(positions).some(
    (node) =>
      (node.type === "UpdateExpression" &&
        bindingName(unwrapExpression(node.argument)) === name) ||
      (node.type === "AssignmentExpression" &&
        (node.operator === "+=" || node.operator === "-=") &&
        bindingName(unwrapExpression(node.left)) === name),
  );

// A bound read without waiting: `3`, `max`, `items.length`,
// `action.intervals`, `Number(count) + 2`.
const isCountBound = (node: unknown): boolean =>
  isAstNode(node) &&
  ownNodes(node).every((inner) => inner.type !== "AwaitExpression");

// `i < 3`, `attempt <= max + 1`: a counter the loop itself advances, compared
// with a bound it reads without waiting. Such a loop runs a fixed number of
// passes whatever the system under test does.
const isCounterTest = (loop: AstNode): boolean => {
  const test = unwrapExpression(loop.test);
  if (
    !isAstNode(test) ||
    test.type !== "BinaryExpression" ||
    typeof test.operator !== "string" ||
    !COUNTER_OPERATORS.has(test.operator)
  ) {
    return false;
  }
  const positions = [
    loop.body,
    loop.type === "ForStatement" ? loop.update : null,
  ];
  return [
    [test.left, test.right],
    [test.right, test.left],
  ].some(([counter, bound]) => {
    const name = bindingName(unwrapExpression(counter));
    return (
      name !== null && isCountBound(bound) && advancesCounter(positions, name)
    );
  });
};

const isTrueLiteral = (node: unknown): boolean => {
  const test = unwrapExpression(node);
  return isAstNode(test) && test.type === "Literal" && test.value === true;
};

// Whether a predicate, not a pass count, decides when the loop stops.
const stopsOnPredicate = (loop: AstNode): boolean =>
  hasConditionalExit(loop) ||
  (isAstNode(loop.test) && !isTrueLiteral(loop.test) && !isCounterTest(loop));

// Every name `waitsOnClock` matches by: the waits and the scheduler ticks.
// It also follows `act` callbacks and functions of the file, whose waits
// spell these names in the same file.
const POLL_NAMES: readonly string[] = [
  ...WAIT_NAMES,
  ...TICK_SCHEDULERS,
  ...[...TICK_EXPORTS.values()].flatMap((names) => Array.from(names)),
  PROMISE_GLOBAL,
];

// --- Raised timeouts ---------------------------------------------------------

const BUN_TEST_MODULE = "bun:test";

const TIMEOUT_REASON = new RegExp(
  `${taggedComment(["timeout"]).source}|^\\s*quarantine:\\s*#\\d+`,
  "u",
);

// Where a `bun:test` export takes its timeout: the argument index of the
// number or `{ timeout }` option.
const BUN_TIMEOUT_ARGUMENT: ReadonlyMap<string, number> = new Map([
  ["afterAll", 1],
  ["afterEach", 1],
  ["beforeAll", 1],
  ["beforeEach", 1],
  ["it", 2],
  ["test", 2],
]);

const FIXTURE_SETUP = "beforeAll";

type TimeoutLookup = {
  context: ScopeContext;
  importer: string;
  options: TimeoutOptions;
};

// A configured fixture factory's `beforeAll`, which forwards its timeout to
// the test runner, followed through aliases, members and destructuring.
const fixtureBinding = (
  lookup: TimeoutLookup,
  input: unknown,
  seen = new Set<unknown>(),
): "fixture" | "beforeAll" | null => {
  const node = unwrapExpression(input);
  if (!isAstNode(node) || seen.has(node)) {
    return null;
  }
  seen.add(node);
  if (node.type === "CallExpression") {
    return includesExport(
      lookup.options.fixtureFactories,
      resolveImportedExpressionForEnforcement(lookup.context, node.callee),
      lookup.importer,
    )
      ? "fixture"
      : null;
  }
  if (node.type === "MemberExpression") {
    return memberPropertyName(node) === FIXTURE_SETUP &&
      fixtureBinding(lookup, node.object, seen) === "fixture"
      ? "beforeAll"
      : null;
  }
  const declared = declaredBinding(lookup.context, node);
  if (declared === null) {
    return null;
  }
  const source = fixtureBinding(lookup, declared.init, seen);
  if (declared.key === null) {
    return source;
  }
  return source === "fixture" && declared.key === FIXTURE_SETUP
    ? "beforeAll"
    : null;
};

// The import a member/call chain reaches first, from the outside in:
// `test` in `test.each(table)`, `bt.test` in `bt.test.serial`.
const chainImport = (context: ScopeContext, node: unknown) => {
  let current = unwrapExpression(node);
  while (isAstNode(current)) {
    const binding = resolveImportedExpressionForEnforcement(context, current);
    if (binding !== null) {
      return binding;
    }
    if (current.type === "MemberExpression") {
      current = unwrapExpression(current.object);
    } else if (current.type === "CallExpression") {
      current = unwrapExpression(current.callee);
    } else {
      return null;
    }
  }
  return null;
};

// The `bun:test` export a call's callee chain reaches through member and call
// modifiers (`test.each(table)`, `test.if(condition)`, `bt.test.serial`).
const bunTestExport = (
  context: ScopeContext,
  callee: unknown,
): string | null => {
  const binding = chainImport(context, callee);
  return binding?.source === BUN_TEST_MODULE ? binding.imported : null;
};

const ARITHMETIC: Readonly<Record<string, (a: number, b: number) => number>> = {
  "*": (a, b) => a * b,
  "+": (a, b) => a + b,
  "-": (a, b) => a - b,
  "/": (a, b) => a / b,
};

// The number an expression always evaluates to, or null when it cannot be
// read statically: literals, never-reassigned bindings, and arithmetic over
// them.
const staticNumber = (
  context: ScopeContext,
  node: unknown,
  seen = new Set<unknown>(),
): number | null => {
  const expression = unwrapExpression(node);
  if (!isAstNode(expression) || seen.has(expression)) {
    return null;
  }
  seen.add(expression);
  if (expression.type === "Literal") {
    return typeof expression.value === "number" ? expression.value : null;
  }
  if (isIdentifierReference(expression)) {
    return staticNumber(context, aliasInitializer(context, expression), seen);
  }
  if (
    expression.type === "BinaryExpression" &&
    typeof expression.operator === "string"
  ) {
    const apply = Object.hasOwn(ARITHMETIC, expression.operator)
      ? ARITHMETIC[expression.operator]
      : undefined;
    const left = staticNumber(context, expression.left, seen);
    const right = staticNumber(context, expression.right, seen);
    return apply === undefined || left === null || right === null
      ? null
      : apply(left, right);
  }
  return null;
};

const isAllowedTimeoutHelper = (
  { context, importer, options }: TimeoutLookup,
  node: unknown,
): boolean => {
  const expression = unwrapExpression(node);
  return (
    isAstNode(expression) &&
    expression.type === "CallExpression" &&
    includesExport(
      options.allowedTimeoutHelpers,
      resolveImportedExpressionForEnforcement(context, expression.callee),
      importer,
    )
  );
};

// Whether a timeout value raises the budget above the default, or cannot be
// read and so may.
const raisesTimeout = (lookup: TimeoutLookup, node: unknown): boolean => {
  if (isAllowedTimeoutHelper(lookup, node)) {
    return false;
  }
  const value = staticNumber(lookup.context, node);
  return value === null || value > lookup.options.defaultTimeoutMs;
};

const optionValue = (options: AstNode, key: string): unknown => {
  if (!Array.isArray(options.properties)) {
    return undefined;
  }
  for (const property of options.properties) {
    if (
      isAstNode(property) &&
      property.type === "Property" &&
      property.computed !== true &&
      getPropertyName(property.key) === key
    ) {
      return property.value;
    }
  }
  return undefined;
};

type RaisedTimeout = { node: unknown; pattern: string };

// The raised timeout or retry a `bun:test` timeout argument carries.
const raisedBunTimeout = (
  lookup: TimeoutLookup,
  argument: unknown,
  exportName: string,
): RaisedTimeout | null => {
  const value = unwrapExpression(argument);
  if (!isAstNode(value)) {
    return null;
  }
  if (value.type !== "ObjectExpression") {
    return raisesTimeout(lookup, value)
      ? { node: value, pattern: `${exportName} timeout` }
      : null;
  }
  const timeout = optionValue(value, "timeout");
  if (timeout !== undefined && raisesTimeout(lookup, timeout)) {
    return { node: timeout, pattern: `${exportName} timeout` };
  }
  const retry = optionValue(value, "retry");
  const retries = retry === undefined ? 0 : staticNumber(lookup.context, retry);
  return retries === 0
    ? null
    : { node: retry ?? value, pattern: `${exportName} retry` };
};

const PLAYWRIGHT_ROOT = { test: "test", testInfo: "testInfo" } as const;
type PlaywrightRoot = (typeof PLAYWRIGHT_ROOT)[keyof typeof PLAYWRIGHT_ROOT];

// The innermost reference a member/call chain starts from.
const chainRootReference = (node: unknown): AstNode | null => {
  let current = unwrapExpression(node);
  while (isAstNode(current)) {
    if (current.type === "MemberExpression") {
      current = unwrapExpression(current.object);
    } else if (current.type === "CallExpression") {
      current = unwrapExpression(current.callee);
    } else {
      return isIdentifierReference(current) ? current : null;
    }
  }
  return null;
};

// What a chain starts at: Playwright's `test` export, or the `testInfo`
// argument a Playwright test or hook passes its callback second.
const playwrightRoot = (
  lookup: TimeoutLookup,
  node: unknown,
): PlaywrightRoot | null => {
  const { context, importer, options } = lookup;
  const binding = chainImport(context, node);
  if (binding !== null) {
    return binding.imported === PLAYWRIGHT_ROOT.test &&
      includesModule(options.playwrightTestModules, binding.source, importer)
      ? PLAYWRIGHT_ROOT.test
      : null;
  }
  const parameter = parameterPosition(context, chainRootReference(node));
  const call = parameter?.fn.parent;
  return parameter?.index === 1 &&
    isAstNode(call) &&
    call.type === "CallExpression" &&
    Array.isArray(call.arguments) &&
    call.arguments.some(
      (argument) => unwrapExpression(argument) === parameter.fn,
    ) &&
    playwrightRoot(lookup, call.callee) === PLAYWRIGHT_ROOT.test
    ? PLAYWRIGHT_ROOT.testInfo
    : null;
};

// A Playwright test-level timeout or retry change.
const raisedPlaywrightTimeout = (
  lookup: TimeoutLookup,
  call: AstNode,
): RaisedTimeout | null => {
  const callee = unwrapExpression(call.callee);
  if (!isAstNode(callee) || callee.type !== "MemberExpression") {
    return null;
  }
  const root = playwrightRoot(lookup, callee.object);
  if (root === null) {
    return null;
  }
  const method = memberPropertyName(callee);
  if (method === "setTimeout") {
    return { node: call, pattern: `${root}.setTimeout` };
  }
  if (method === "slow" && root === PLAYWRIGHT_ROOT.test) {
    return { node: call, pattern: "test.slow" };
  }
  const options = Array.isArray(call.arguments)
    ? unwrapExpression(call.arguments.at(0))
    : null;
  if (
    method === "configure" &&
    isAstNode(options) &&
    options.type === "ObjectExpression" &&
    (optionValue(options, "timeout") !== undefined ||
      optionValue(options, "retries") !== undefined)
  ) {
    return { node: call, pattern: "test.describe.configure" };
  }
  return null;
};

// The raised timeout a call sets, if any.
const raisedTimeout = (
  lookup: TimeoutLookup,
  call: AstNode,
): RaisedTimeout | null => {
  const args = Array.isArray(call.arguments) ? call.arguments : [];
  const exportName =
    bunTestExport(lookup.context, call.callee) ??
    (fixtureBinding(lookup, call.callee) === "beforeAll"
      ? FIXTURE_SETUP
      : null);
  if (exportName === "setDefaultTimeout") {
    return raisesTimeout(lookup, args.at(0))
      ? { node: call, pattern: "setDefaultTimeout" }
      : null;
  }
  if (exportName === "jest") {
    const callee = unwrapExpression(call.callee);
    return isAstNode(callee) &&
      callee.type === "MemberExpression" &&
      memberPropertyName(callee) === "setTimeout" &&
      raisesTimeout(lookup, args.at(0))
      ? { node: call, pattern: "jest.setTimeout" }
      : null;
  }
  const index =
    exportName === null ? undefined : BUN_TIMEOUT_ARGUMENT.get(exportName);
  if (exportName !== null && index !== undefined) {
    const optionsFirst = unwrapExpression(args.at(1));
    return (
      raisedBunTimeout(lookup, args.at(index), exportName) ??
      (index === 2 &&
      isAstNode(optionsFirst) &&
      optionsFirst.type === "ObjectExpression"
        ? raisedBunTimeout(lookup, optionsFirst, exportName)
        : null)
    );
  }
  return exportName === null ? raisedPlaywrightTimeout(lookup, call) : null;
};

// --- Literal wait timeouts ---------------------------------------------------

// The name a call reaches its function under: a member's property, an
// import's exported name, or a global the file does not declare. A local
// function of the same name never counts.
const calledName = (context: ScopeContext, callee: unknown): string | null => {
  const expression = unwrapExpression(callee);
  if (!isAstNode(expression)) {
    return null;
  }
  if (expression.type === "MemberExpression") {
    return memberPropertyName(expression);
  }
  return (
    resolveImportedExpressionForEnforcement(context, expression)?.imported ??
    trustedGlobalName(context, expression)
  );
};

// A DOM wait may outlast the shared hang guard when its subject runs on the
// real clock; `reasonable` marks the sites that can say so with a reason.
type LiteralWaitTimeout = {
  node: AstNode;
  pattern: string;
  reasonable: boolean;
};

const isBareNumber = (candidate: unknown): boolean => {
  const expression = unwrapExpression(candidate);
  if (!isAstNode(expression)) {
    return false;
  }
  return (
    (expression.type === "Literal" && typeof expression.value === "number") ||
    (expression.type === "BinaryExpression" &&
      typeof expression.operator === "string" &&
      Object.hasOwn(ARITHMETIC, expression.operator) &&
      isBareNumber(expression.left) &&
      isBareNumber(expression.right))
  );
};

const TIMEOUT_MATCH = { any: "any", bareNumber: "bare-number" } as const;
type TimeoutMatch = (typeof TIMEOUT_MATCH)[keyof typeof TIMEOUT_MATCH];

const literalTimeoutOption = (
  options: unknown,
  pattern: string,
  match: TimeoutMatch,
): LiteralWaitTimeout | null => {
  const object = unwrapExpression(options);
  if (!isAstNode(object) || object.type !== "ObjectExpression") {
    return null;
  }
  const node = unwrapExpression(optionValue(object, "timeout"));
  if (!isAstNode(node)) {
    return null;
  }
  switch (match) {
    case TIMEOUT_MATCH.any:
      return { node, pattern, reasonable: true };
    case TIMEOUT_MATCH.bareNumber:
      return isBareNumber(node) ? { node, pattern, reasonable: false } : null;
    default:
      match satisfies never;
      throw new Error(`unknown timeout match ${String(match)}`);
  }
};

// Playwright's retrying assertions, whose last argument is their options.
// Generic matchers such as `toEqual` take an expected value there instead.
const RETRYING_MATCHERS: ReadonlySet<string> = new Set([
  "toBeAttached",
  "toBeChecked",
  "toBeDisabled",
  "toBeEditable",
  "toBeEmpty",
  "toBeEnabled",
  "toBeFocused",
  "toBeHidden",
  "toBeInViewport",
  "toBeOK",
  "toBeVisible",
  "toContainClass",
  "toContainText",
  "toHaveAccessibleDescription",
  "toHaveAccessibleErrorMessage",
  "toHaveAccessibleName",
  "toHaveAttribute",
  "toHaveCSS",
  "toHaveClass",
  "toHaveCount",
  "toHaveId",
  "toHaveJSProperty",
  "toHaveRole",
  "toHaveScreenshot",
  "toHaveText",
  "toHaveTitle",
  "toHaveURL",
  "toHaveValue",
  "toHaveValues",
  "toMatchAriaSnapshot",
  "toPass",
]);

const DOM_WAITS: ReadonlySet<string> = new Set([
  "waitFor",
  "waitForElementToBeRemoved",
]);
const DOM_FIND_QUERY = /^find(?:All)?By\p{Lu}/u;

type ExpectLookup = {
  context: ScopeContext;
  importer: string;
  expectModules: readonly ConfiguredModule[];
};

const isPlaywrightExpect = (
  { importer, expectModules }: ExpectLookup,
  binding: ImportedBinding | null,
): boolean =>
  binding?.imported === "expect" &&
  includesModule(expectModules, binding.source, importer);

const literalWaitTimeout = (
  lookup: ExpectLookup,
  call: AstNode,
): LiteralWaitTimeout | null => {
  const { context } = lookup;
  const args = Array.isArray(call.arguments) ? call.arguments : [];
  const method = calledName(context, call.callee);
  if (method === null) {
    return null;
  }
  if (DOM_WAITS.has(method)) {
    return literalTimeoutOption(args.at(1), method, TIMEOUT_MATCH.any);
  }
  if (DOM_FIND_QUERY.test(method)) {
    return literalTimeoutOption(args.at(2), method, TIMEOUT_MATCH.any);
  }
  const callee = unwrapExpression(call.callee);
  if (!isAstNode(callee) || callee.type !== "MemberExpression") {
    return null;
  }
  if (
    method === "poll" &&
    isPlaywrightExpect(
      lookup,
      resolveImportedExpressionForEnforcement(context, callee.object),
    )
  ) {
    return literalTimeoutOption(
      args.at(1),
      "expect.poll",
      TIMEOUT_MATCH.bareNumber,
    );
  }
  if (
    RETRYING_MATCHERS.has(method) &&
    isPlaywrightExpect(lookup, chainImport(context, callee.object))
  ) {
    // toHaveJSProperty compares any value, objects included, so only a third
    // argument is its options; the other matchers take options last.
    const options = method === "toHaveJSProperty" ? args.at(2) : args.at(-1);
    return literalTimeoutOption(options, method, TIMEOUT_MATCH.bareNumber);
  }
  return null;
};

// --- Rules -------------------------------------------------------------------

type WaitSite = { node: AstNode; wait: Wait };

const plugin: Plugin = definePlugin({
  meta: { name: "test-timing" },
  rules: {
    [REAL_TIME_WAIT_RULE]: {
      meta: {
        type: "problem",
        schema: realTimeWaitSchema,
        messages: {
          wait:
            "`{{pattern}}` waits on the real clock, so this test guesses how " +
            "long the work takes. Await the work's own completion signal (the " +
            "promise it returns, a `Promise.withResolvers` it settles, an " +
            "event) or drive fake timers; when real time is the behaviour " +
            "under test, say so with `// real-time: <reason>`.",
        },
      },
      createOnce(context) {
        let lookup: WaitLookup = { context, importer: "", sleeps: [] };
        let fakeTimerLookup: FakeTimerLookup = {
          context,
          importer: "",
          installers: [],
        };
        let sites: WaitSite[] = [];
        let fakeTimers = false;
        let comments: readonly SourceComment[] | null = null;

        const record = (node: unknown) => {
          const wait = realTimeWait(lookup, node);
          if (wait === null || !isAstNode(node)) {
            return;
          }
          comments ??= sourceComments(context);
          if (
            !hasTaggedComment({
              comments,
              node,
              pattern: REAL_TIME_REASON,
              text: context.sourceCode.text,
            })
          ) {
            sites.push({ node, wait });
          }
        };

        return {
          before() {
            const { sleeps, fakeTimerInstallers } = readRealTimeWaitOptions({
              raw: context.options.at(0),
              cwd: context.cwd,
            });
            lookup = { context, importer: context.filename, sleeps };
            fakeTimerLookup = {
              context,
              importer: context.filename,
              installers: fakeTimerInstallers,
            };
            sites = [];
            fakeTimers = false;
            comments = null;
            return mentionsWait(context.sourceCode.text, WAIT_NAMES, sleeps);
          },
          CallExpression(node) {
            fakeTimers ||= installsFakeTimers(fakeTimerLookup, node);
            record(node);
          },
          NewExpression(node) {
            record(node);
          },
          "Program:exit"() {
            for (const { node, wait } of sites) {
              if (fakeTimers && wait.fakeable) {
                continue;
              }
              context.report({
                node,
                messageId: "wait",
                data: { pattern: wait.pattern },
              });
            }
          },
        };
      },
    },
    [POLLING_LOOP_RULE]: {
      meta: {
        type: "problem",
        schema: sleepOptionsSchema,
        messages: {
          poll:
            "This `{{pattern}}` loop polls: it waits on the clock or the " +
            "scheduler until a condition holds, so it passes or fails with " +
            "the machine's load. Await the signal that makes the condition " +
            "true (the promise the work returns, a `Promise.withResolvers` it " +
            "settles, an event); when real time is the behaviour under test, " +
            "say so with `// real-time: <reason>`.",
        },
      },
      createOnce(context) {
        let lookup: WaitLookup = { context, importer: "", sleeps: [] };
        let comments: readonly SourceComment[] | null = null;

        const check = (loop: unknown) => {
          if (!isAstNode(loop)) {
            return;
          }
          const pattern = LOOP_PATTERNS.get(loop.type);
          if (
            pattern === undefined ||
            !stopsOnPredicate(loop) ||
            !waitsOnClock(lookup, [
              loop.body,
              loop.test,
              loop.type === "ForStatement" ? loop.update : null,
            ])
          ) {
            return;
          }
          comments ??= sourceComments(context);
          if (
            hasTaggedComment({
              comments,
              node: loop,
              pattern: REAL_TIME_REASON,
              text: context.sourceCode.text,
            })
          ) {
            return;
          }
          context.report({ node: loop, messageId: "poll", data: { pattern } });
        };

        return {
          before() {
            lookup = {
              context,
              importer: context.filename,
              sleeps: readSleepModules(POLLING_LOOP_RULE, {
                raw: context.options.at(0),
                cwd: context.cwd,
              }),
            };
            comments = null;
            return mentionsWait(
              context.sourceCode.text,
              POLL_NAMES,
              lookup.sleeps,
            );
          },
          DoWhileStatement: check,
          ForStatement: check,
          WhileStatement: check,
        };
      },
    },
    [TIMEOUT_RULE]: {
      meta: {
        type: "problem",
        schema: [
          {
            type: "object",
            properties: {
              [TIMEOUT_OPTION.allowedTimeoutHelpers]: moduleExportListSchema,
              [TIMEOUT_OPTION.defaultTimeoutMs]: {
                type: "integer",
                minimum: 0,
              },
              [TIMEOUT_OPTION.fixtureFactories]: moduleExportListSchema,
              [TIMEOUT_OPTION.playwrightTestModules]: stringListSchema,
            },
            additionalProperties: false,
          },
        ],
        messages: {
          timeout:
            "`{{pattern}}` raises this test's budget above the default " +
            "({{defaultTimeoutMs}} ms), which hides a wait that should end on " +
            "the work's own signal. Remove it and await the milestone, or " +
            "say why the test needs it with `// timeout: <reason>` (or " +
            "`// quarantine: #<issue>`).",
        },
      },
      createOnce(context) {
        let lookup: TimeoutLookup = {
          context,
          importer: "",
          options: readTimeoutOptions({ raw: undefined, cwd: "" }),
        };
        let comments: readonly SourceComment[] | null = null;

        return {
          before() {
            lookup = {
              context,
              importer: context.filename,
              options: readTimeoutOptions({
                raw: context.options.at(0),
                cwd: context.cwd,
              }),
            };
            comments = null;
          },
          CallExpression(call) {
            const node: unknown = call;
            if (!isAstNode(node)) {
              return;
            }
            const raised = raisedTimeout(lookup, node);
            if (raised === null) {
              return;
            }
            comments ??= sourceComments(context);
            const text = context.sourceCode.text;
            if (
              hasTaggedComment({
                comments,
                node: raised.node,
                pattern: TIMEOUT_REASON,
                text,
              }) ||
              hasTaggedCommentInAncestors({
                comments,
                node,
                pattern: TIMEOUT_REASON,
                text,
              })
            ) {
              return;
            }
            context.report({
              node: call,
              messageId: "timeout",
              data: {
                pattern: raised.pattern,
                defaultTimeoutMs: String(lookup.options.defaultTimeoutMs),
              },
            });
          },
        };
      },
    },
    [LITERAL_WAIT_TIMEOUT_RULE]: {
      meta: {
        type: "problem",
        schema: [
          {
            type: "object",
            properties: { [PLAYWRIGHT_EXPECT_OPTION]: stringListSchema },
            additionalProperties: false,
          },
        ],
        messages: {
          timeout:
            "`{{pattern}}` uses a disallowed per-call timeout. DOM condition " +
            "waits use the suite's shared hang guard unless " +
            "`// real-time: <reason>` says why the subject outlasts it; " +
            "Playwright waits express numeric budgets as named constants.",
        },
      },
      createOnce(context) {
        let lookup: ExpectLookup = {
          context,
          importer: "",
          expectModules: [],
        };
        let comments: readonly SourceComment[] | null = null;
        return {
          before() {
            lookup = {
              context,
              importer: context.filename,
              expectModules: readPlaywrightExpectModules({
                raw: context.options.at(0),
                cwd: context.cwd,
              }),
            };
            comments = null;
          },
          CallExpression(call) {
            const node: unknown = call;
            if (!isAstNode(node)) {
              return;
            }
            const timeout = literalWaitTimeout(lookup, node);
            if (timeout === null) {
              return;
            }
            comments ??= sourceComments(context);
            if (
              timeout.reasonable &&
              hasTaggedCommentInAncestors({
                comments,
                node: timeout.node,
                pattern: REAL_TIME_REASON,
                text: context.sourceCode.text,
              })
            ) {
              return;
            }
            context.report({
              node: timeout.node,
              messageId: "timeout",
              data: { pattern: timeout.pattern },
            });
          },
        };
      },
    },
  },
});

export default plugin;
