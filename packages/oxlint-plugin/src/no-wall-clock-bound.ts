// Tests do not check measured wall-clock time.
//
// An assertion on how long work took, or on how a fresh clock read compares
// with a stored time, passes on an idle machine and fails on a loaded runner.
// Count the work for a performance check, drive a controlled clock, or await
// a deferred for ordering.
//
// Applies to test files: `*.test.*`, `*.spec.*` and anything under
// `__tests__/`.
//
// Timings the rule tracks through locals, reassignments, `+x`,
// `getTime()`/`valueOf()`, Temporal `epoch*` properties and `Math.abs`,
// `ceil`, `floor`, `round`, `trunc`, `min` and `max`:
//   instant: a clock read: `Date.now()`, `Date()`, `new Date()`,
//     `performance.now()` (also from `node:perf_hooks`), `Temporal.Now.*()`,
//     `Bun.nanoseconds()`, `process.hrtime.bigint()`, through aliases,
//     destructuring, `globalThis`, `.bind`, `.call` and `.apply`; an instant
//     shifted by a constant stays an instant
//   date: a time read from data: `new Date(value)`, `Date.parse`, `Date.UTC`,
//     `Temporal.Instant.from*`, `Temporal.ZonedDateTime.from`
//   deadline: a date shifted by a constant
//   elapsed: the difference between an instant and an instant or a date, and
//     arithmetic on an elapsed time; also an object property the file assigns
//     an elapsed time to (`{ elapsedMs: performance.now() - started }`),
//     wherever the file reads that property
//   ratio: one timing divided by another
//
// Flagged:
//   an ordering matcher (`toBeLessThan`, `toBeLessThanOrEqual`,
//     `toBeGreaterThan`, `toBeGreaterThanOrEqual`, `toBeCloseTo`,
//     `toBeWithin`, through `.not`, `.resolves`, `.rejects`) whose actual or
//     expected value is an elapsed time, or that compares a deadline with an
//     instant
//   `expect(a < b)` and the other comparison operators on the same sides
//   `toBeGreaterThan(Date.now())` and `toBeGreaterThanOrEqual(...)` with an
//     instant read in the expected value itself: the clock is read after the
//     actual value was set, so the check races it
//   a ratio of two timings anywhere in a test file
//   `Promise.race` with a timer among its contenders: `Bun.sleep`, a promise
//     built on the global `setTimeout`, or `delay`, `setTimeout` or `sleep`
//     from `node:timers/promises`, `timers/promises` or `@stll/test-kit`
// Allowed:
//   a stored value checked against an instant captured before the work
//     (`expect(issuedAt).toBeGreaterThanOrEqual(startedAt)`), equality and
//     other matchers, differences between dates, and clocks a test creates
//
// `expect` is the global, or `expect` imported from `bun:test`,
// `@jest/globals`, `vitest` or `@playwright/test` (also `expect.soft`).
//
// Options: `temporalModules` (default ["temporal-polyfill"]), the modules
//   whose `Temporal` export reads the wall clock. A package name matches an
//   import with exactly that specifier; a path (`./` or `../`, or absolute)
//   resolves against the directory oxlint runs in and matches every import
//   that resolves to the same file.

import type { Plugin, Variable } from "@oxlint/plugins";

import { definePlugin } from "./plugin.ts";
import {
  type ConfiguredModule,
  includesModule,
  type JsonSchema,
  optionsRecord,
  readModuleList,
  stringListSchema,
} from "./rule-options.ts";
import { isTestFile } from "./test-rule-utils.ts";
import { aliasInitializer, trustedGlobalName } from "./trusted-names.ts";
import {
  type AstNode,
  getPropertyName,
  isAstNode,
  isIdentifierReference,
  memberPropertyName,
  resolveImportedExpressionForEnforcement,
  resolveVariable,
  type ScopeContext,
  stableInitializer,
  staticStringValue,
  unwrapExpression,
} from "./utils.ts";

const RULE = "no-wall-clock-bound";

// --- Options -----------------------------------------------------------------

const TEMPORAL_MODULES_OPTION = "temporalModules";
const DEFAULT_TEMPORAL_MODULES = ["temporal-polyfill"];

const optionsSchema: JsonSchema[] = [
  {
    type: "object",
    properties: { [TEMPORAL_MODULES_OPTION]: stringListSchema },
    additionalProperties: false,
  },
];

type OptionInput = { raw: unknown; cwd: string };

const readTemporalModules = ({
  raw,
  cwd,
}: OptionInput): readonly ConfiguredModule[] =>
  readModuleList(
    { label: `${RULE}: \`${TEMPORAL_MODULES_OPTION}\``, cwd },
    optionsRecord(RULE, raw, [TEMPORAL_MODULES_OPTION])[
      TEMPORAL_MODULES_OPTION
    ],
    DEFAULT_TEMPORAL_MODULES,
  );

// `importer` is the linted file, against which relative imports resolve.
type Lookup = {
  context: ScopeContext;
  importer: string;
  temporalModules: readonly ConfiguredModule[];
};

// --- Global paths ------------------------------------------------------------

// Globals the rule follows, as the dotted path a reference reaches
// (`globalThis.performance.now` is `performance.now`).
const GLOBAL_ROOTS = new Set([
  "Bun",
  "Date",
  "Math",
  "Promise",
  "Temporal",
  "globalThis",
  "performance",
  "process",
  "setTimeout",
]);
const GLOBAL_OBJECT_ALIASES = new Set(["globalThis", "self", "window"]);
const GLOBAL_OBJECT = "globalThis";
const PERF_HOOKS = "perf_hooks";
const PERF_HOOKS_MODULES = new Set(["node:perf_hooks", PERF_HOOKS]);
const PERFORMANCE = "performance";
const TEMPORAL = "Temporal";
const NAMESPACE_IMPORTS = new Set(["*", "default"]);

type MemberPathOptions = { base: string; property: string };

const memberPath = ({ base, property }: MemberPathOptions): string => {
  if (base === GLOBAL_OBJECT) {
    return GLOBAL_OBJECT_ALIASES.has(property) ? GLOBAL_OBJECT : property;
  }
  return base === PERF_HOOKS && property === PERFORMANCE
    ? PERFORMANCE
    : `${base}.${property}`;
};

// The global path an imported binding stands for: `Temporal` from a
// configured module, and `performance` from `node:perf_hooks`.
const importedPaths = (lookup: Lookup, node: unknown): string[] => {
  const binding = resolveImportedExpressionForEnforcement(lookup.context, node);
  if (binding === null) {
    return [];
  }
  if (
    binding.imported === TEMPORAL &&
    includesModule(lookup.temporalModules, binding.source, lookup.importer)
  ) {
    return [TEMPORAL];
  }
  if (!PERF_HOOKS_MODULES.has(binding.source)) {
    return [];
  }
  if (binding.imported === PERFORMANCE) {
    return [PERFORMANCE];
  }
  return NAMESPACE_IMPORTS.has(binding.imported) ? [PERF_HOOKS] : [];
};

type BindingSource = { source: unknown; properties: string[] };
// `properties` is the member path from the source to the binding, or null
// when a computed key hides it; `fallbacks` are defaults on the way.
type BindingPaths = { properties: string[] | null; fallbacks: BindingSource[] };

// Where `binding`, an identifier node, sits in a declaration or assignment
// pattern.
const bindingPaths = (
  binding: unknown,
  pattern: unknown,
): BindingPaths | null => {
  if (!isAstNode(pattern)) {
    return null;
  }
  if (pattern.type === "Identifier") {
    return pattern === binding ? { properties: [], fallbacks: [] } : null;
  }
  if (pattern.type === "AssignmentPattern") {
    const found = bindingPaths(binding, pattern.left);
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
  ): BindingPaths | null => {
    const found = bindingPaths(binding, value);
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

const INVOCATION = { call: "call", construct: "construct" } as const;
type Invocation = (typeof INVOCATION)[keyof typeof INVOCATION];

type PathsOptions = { seen: ReadonlySet<Variable>; invocation: Invocation };

/**
 * The global paths `input` can evaluate to. A local is followed through its
 * declaration and every later write: a closure or a conditional assignment
 * can keep an earlier value when a later write replaces it.
 */
const globalPaths = (
  lookup: Lookup,
  input: unknown,
  { seen, invocation }: PathsOptions,
): string[] => {
  const node = unwrapExpression(input);
  if (node === null) {
    return [];
  }
  const imported = importedPaths(lookup, node);
  if (imported.length > 0) {
    return imported;
  }
  if (node.type === "CallExpression") {
    const callee = unwrapExpression(node.callee);
    // `Date.bind(null, value)` constructs a stored date, not a clock read.
    return callee?.type === "MemberExpression" &&
      memberPropertyName(callee) === "bind"
      ? globalPaths(lookup, callee.object, { seen, invocation }).filter(
          (path) =>
            invocation === INVOCATION.call ||
            path !== "Date" ||
            !Array.isArray(node.arguments) ||
            node.arguments.length <= 1,
        )
      : [];
  }
  if (node.type === "MemberExpression") {
    const property = memberPropertyName(node);
    if (property === null) {
      return [];
    }
    return globalPaths(lookup, node.object, { seen, invocation }).map((base) =>
      memberPath({ base, property }),
    );
  }
  if (!isIdentifierReference(node)) {
    return [];
  }
  const global = trustedGlobalName(lookup.context, node);
  if (global !== null) {
    if (GLOBAL_OBJECT_ALIASES.has(global)) {
      return [GLOBAL_OBJECT];
    }
    return GLOBAL_ROOTS.has(global) ? [global] : [];
  }
  const variable = resolveVariable(lookup.context, node);
  if (variable === null || seen.has(variable)) {
    return [];
  }
  const nextSeen = new Set(seen).add(variable);
  const result: string[] = [];
  type AppendOptions = { pattern: unknown; source: unknown; binding: unknown };
  const append = ({ pattern, source, binding }: AppendOptions) => {
    const found = bindingPaths(binding, pattern);
    if (found === null) {
      return;
    }
    const candidates = [...found.fallbacks];
    if (found.properties !== null) {
      candidates.push({ source, properties: found.properties });
    }
    for (const candidate of candidates) {
      for (const base of globalPaths(lookup, candidate.source, {
        seen: nextSeen,
        invocation,
      })) {
        let resolved = base;
        for (const property of candidate.properties) {
          resolved = memberPath({ base: resolved, property });
        }
        result.push(resolved);
      }
    }
  };
  for (const definition of variable.defs) {
    if (definition.node.type === "VariableDeclarator") {
      append({
        pattern: definition.node.id,
        source: definition.node.init,
        binding: definition.name,
      });
    }
  }
  for (const reference of variable.references) {
    if (
      reference.isWrite() &&
      !reference.init &&
      isAstNode(reference.identifier)
    ) {
      append({
        pattern: assignmentPattern(reference.identifier, reference.writeExpr),
        source: reference.writeExpr,
        binding: reference.identifier,
      });
    }
  }
  return result;
};

// Global paths a callee can invoke, seen through `.call` and `.apply`.
const callablePaths = (
  lookup: Lookup,
  input: unknown,
  invocation: Invocation = INVOCATION.call,
): string[] =>
  globalPaths(lookup, input, { seen: new Set(), invocation }).map((path) =>
    path.replace(/\.(?:call|apply)$/u, ""),
  );

// --- Local values ------------------------------------------------------------

type WrittenValues = { variable: Variable; values: unknown[] };

/**
 * The values a local reference can hold: its initializer when it is never
 * reassigned, then every value written to it. Null for a global.
 */
const writtenValues = (
  context: ScopeContext,
  node: unknown,
): WrittenValues | null => {
  if (!isIdentifierReference(node)) {
    return null;
  }
  const variable = resolveVariable(context, node);
  if (variable === null || variable.defs.length === 0) {
    return null;
  }
  return {
    variable,
    values: [
      stableInitializer(variable),
      ...variable.references.flatMap((reference) =>
        reference.isWrite() ? [reference.writeExpr] : [],
      ),
    ],
  };
};

// --- Timings -----------------------------------------------------------------

// `instant` reads the clock; `date` is a time read from data (a fixture's
// recorded date), which the clock moves away from as the calendar advances;
// `deadline` is such a date shifted by a fixed amount, which the clock passes.
const TIMING = {
  instant: "instant",
  date: "date",
  deadline: "deadline",
  elapsed: "elapsed",
  ratio: "ratio",
} as const;
type Timing = (typeof TIMING)[keyof typeof TIMING] | null;

const POINTS_IN_TIME = new Set<Timing>([
  TIMING.instant,
  TIMING.date,
  TIMING.deadline,
]);

/** A clock read or a stored date keeps its kind through a conversion. */
const pointInTime = (timing: Timing): Timing =>
  POINTS_IN_TIME.has(timing) ? timing : null;

const ARITHMETIC = new Set(["+", "-", "*", "/"]);

type BinaryTimingOptions = { left: Timing; right: Timing; operator: unknown };

// The timing a constant offset is applied to: `t + 1`, `t - 1`, `1 + t`.
const shiftedTiming = ({
  left,
  right,
  operator,
}: BinaryTimingOptions): Timing => {
  if (right === null && (operator === "+" || operator === "-")) {
    return left;
  }
  return left === null && operator === "+" ? right : null;
};

const binaryTiming = ({
  left,
  right,
  operator,
}: BinaryTimingOptions): Timing => {
  if (left === TIMING.ratio || right === TIMING.ratio) {
    return TIMING.ratio;
  }
  if (operator === "/" && left !== null && right !== null) {
    return TIMING.ratio;
  }
  // Between two clock reads, or between the clock and a date: an age or a
  // time left, which grows or shrinks with the calendar.
  if (
    operator === "-" &&
    POINTS_IN_TIME.has(left) &&
    POINTS_IN_TIME.has(right) &&
    (left === TIMING.instant || right === TIMING.instant)
  ) {
    return TIMING.elapsed;
  }
  // A clock read shifted by a fixed amount is still a clock read; a stored
  // date shifted by one is a deadline.
  const shifted = shiftedTiming({ left, right, operator });
  if (shifted === TIMING.instant) {
    return TIMING.instant;
  }
  if (shifted === TIMING.date || shifted === TIMING.deadline) {
    return TIMING.deadline;
  }
  return ARITHMETIC.has(String(operator)) &&
    (left === TIMING.elapsed || right === TIMING.elapsed)
    ? TIMING.elapsed
    : null;
};

// Compared sides that race the clock: an elapsed time, or a deadline against a
// clock read, which is an age check with its bound moved across the
// comparison (`recordedAt + 90 days > Date.now()`).
const racesClock = (timings: readonly Timing[]): boolean =>
  timings.includes(TIMING.elapsed) ||
  (timings.includes(TIMING.deadline) && timings.includes(TIMING.instant));

const CLOCK_READS = new Set([
  "Bun.nanoseconds",
  "Date",
  "Date.now",
  "performance.now",
  "process.hrtime.bigint",
]);
const TEMPORAL_NOW = /^Temporal\.Now\.[^.]+$/u;

// Calls that read a time from data rather than from the clock.
const STORED_DATE_READS =
  /^(?:Date\.(?:parse|UTC)|Temporal\.(?:Instant\.(?:from|fromEpochMilliseconds|fromEpochNanoseconds)|ZonedDateTime\.from))$/u;

// Temporal instants expose their epoch as properties, not methods.
const EPOCH_PROPERTIES = new Set([
  "epochMilliseconds",
  "epochNanoseconds",
  "epochSeconds",
]);
const NUMERIC_CONVERSIONS = new Set(["getTime", "valueOf"]);

// Rounding keeps a timing's kind; `min` and `max` keep an elapsed time or a
// ratio among their arguments.
const ROUNDING = new Set([
  "Math.abs",
  "Math.ceil",
  "Math.floor",
  "Math.round",
  "Math.trunc",
]);
const EXTREMES = new Set(["Math.max", "Math.min"]);

const callArguments = (node: AstNode): unknown[] =>
  Array.isArray(node.arguments) ? node.arguments : [];

// A clock read: `Date.now()`, `new Date()` and the other CLOCK_READS forms.
const isAmbientRead = (lookup: Lookup, input: unknown): boolean => {
  const node = unwrapExpression(input);
  if (node?.type === "NewExpression") {
    return (
      callArguments(node).length === 0 &&
      callablePaths(lookup, node.callee, INVOCATION.construct).includes("Date")
    );
  }
  return (
    node?.type === "CallExpression" &&
    callablePaths(lookup, node.callee).some(
      (path) => CLOCK_READS.has(path) || TEMPORAL_NOW.test(path),
    )
  );
};

/**
 * The values a date is read from: `new Date(value)`, `Date.parse(text)`,
 * `Date.UTC(...)` and Temporal's `Instant.from(text)` family.
 * `new Date()` reads the clock instead.
 */
const storedDateArguments = (
  lookup: Lookup,
  node: AstNode | null,
): unknown[] | null => {
  if (
    (node?.type !== "NewExpression" && node?.type !== "CallExpression") ||
    callArguments(node).length === 0
  ) {
    return null;
  }
  const reads =
    node.type === "NewExpression"
      ? callablePaths(lookup, node.callee, INVOCATION.construct).includes(
          "Date",
        )
      : callablePaths(lookup, node.callee).some((path) =>
          STORED_DATE_READS.test(path),
        );
  return reads ? callArguments(node) : null;
};

// The member a zero-argument conversion call reads: `date.getTime()`.
const convertedObject = (node: AstNode | null): unknown => {
  if (node?.type !== "CallExpression" || callArguments(node).length > 0) {
    return null;
  }
  const callee = unwrapExpression(node.callee);
  return callee?.type === "MemberExpression" &&
    NUMERIC_CONVERSIONS.has(memberPropertyName(callee) ?? "")
    ? callee.object
    : null;
};

type TimingContext = {
  lookup: Lookup;
  elapsedProperties: () => ReadonlySet<string>;
};

const timingOf = (
  timing: TimingContext,
  input: unknown,
  seen: ReadonlySet<Variable> = new Set(),
): Timing => {
  const { lookup } = timing;
  const node = unwrapExpression(input);
  if (isAmbientRead(lookup, node)) {
    return TIMING.instant;
  }
  const next = (value: unknown) => timingOf(timing, value, seen);
  const dateArguments = storedDateArguments(lookup, node);
  if (dateArguments !== null) {
    // A date built from a clock read is that clock read, and one built
    // from a deadline is that deadline.
    const built = new Set(dateArguments.map(next));
    if (built.has(TIMING.instant)) {
      return TIMING.instant;
    }
    return built.has(TIMING.deadline) ? TIMING.deadline : TIMING.date;
  }
  const local = writtenValues(lookup.context, node);
  if (local !== null) {
    if (seen.has(local.variable)) {
      return null;
    }
    const nextSeen = new Set(seen).add(local.variable);
    for (const value of local.values) {
      const written = timingOf(timing, value, nextSeen);
      if (written !== null) {
        return written;
      }
    }
    return null;
  }
  const converted = convertedObject(node);
  if (converted !== null) {
    return pointInTime(next(converted));
  }
  if (node?.type === "CallExpression") {
    const paths = callablePaths(lookup, node.callee);
    const argumentTimings = callArguments(node).map(next);
    if (paths.some((path) => ROUNDING.has(path))) {
      return argumentTimings.at(0) ?? null;
    }
    if (paths.some((path) => EXTREMES.has(path))) {
      return (
        [TIMING.ratio, TIMING.elapsed].find((kind) =>
          argumentTimings.includes(kind),
        ) ?? null
      );
    }
    return null;
  }
  if (node?.type === "MemberExpression") {
    // A Temporal epoch property of an instant or date keeps its kind; a
    // property the file assigned an elapsed time to is elapsed.
    const property = memberPropertyName(node) ?? "";
    const of = EPOCH_PROPERTIES.has(property)
      ? pointInTime(next(node.object))
      : null;
    if (of !== null) {
      return of;
    }
    return timing.elapsedProperties().has(property) ? TIMING.elapsed : null;
  }
  if (node?.type === "UnaryExpression" && node.operator === "+") {
    return next(node.argument);
  }
  if (node?.type !== "BinaryExpression") {
    return null;
  }
  return binaryTiming({
    left: next(node.left),
    right: next(node.right),
    operator: node.operator,
  });
};

// An instant read in place, not one captured earlier: a captured instant
// (or a pinned fixture clock) is the deterministic form of the same check.
const readsClockInPlace = (lookup: Lookup, input: unknown): boolean => {
  const node = unwrapExpression(input);
  if (isAmbientRead(lookup, node)) {
    return true;
  }
  if (node?.type === "MemberExpression") {
    return (
      EPOCH_PROPERTIES.has(memberPropertyName(node) ?? "") &&
      readsClockInPlace(lookup, node.object)
    );
  }
  const converted = convertedObject(node);
  if (converted !== null) {
    return readsClockInPlace(lookup, converted);
  }
  if (node?.type === "UnaryExpression" && node.operator === "+") {
    return readsClockInPlace(lookup, node.argument);
  }
  return (
    node?.type === "BinaryExpression" &&
    (node.operator === "+" || node.operator === "-") &&
    (readsClockInPlace(lookup, node.left) ||
      (node.operator === "+" && readsClockInPlace(lookup, node.right)))
  );
};

// --- Elapsed properties ------------------------------------------------------

// The property name a node gives an elapsed time to: an object literal's
// property or a member assignment. A destructuring pattern's properties read
// values, they do not assign them, so `parentType` must be an object literal.
type AssignedNameOptions = {
  node: AstNode;
  parentType: string | null;
  timing: (node: unknown) => Timing;
};

const elapsedNameAssigned = ({
  node,
  parentType,
  timing,
}: AssignedNameOptions): string | null => {
  if (
    node.type === "Property" &&
    parentType === "ObjectExpression" &&
    node.computed !== true &&
    timing(node.value) === TIMING.elapsed
  ) {
    return getPropertyName(node.key);
  }
  if (node.type !== "AssignmentExpression") {
    return null;
  }
  const target = unwrapExpression(node.left);
  const assigned =
    target?.type === "MemberExpression" ? memberPropertyName(target) : null;
  return assigned !== null && timing(node.right) === TIMING.elapsed
    ? assigned
    : null;
};

type CollectElapsedNamesOptions = {
  root: unknown;
  names: Set<string>;
  timing: (node: unknown) => Timing;
};

const collectElapsedNames = ({
  root,
  names,
  timing,
}: CollectElapsedNamesOptions) => {
  const pending: [unknown, string | null][] = [[root, null]];
  for (let entry = pending.pop(); entry !== undefined; entry = pending.pop()) {
    const [current, parentType] = entry;
    if (Array.isArray(current)) {
      for (const item of current) {
        pending.push([item, parentType]);
      }
      continue;
    }
    // Syntax nodes nest only in nodes and arrays of them.
    if (!isAstNode(current)) {
      continue;
    }
    const assigned = elapsedNameAssigned({ node: current, parentType, timing });
    if (assigned !== null) {
      names.add(assigned);
    }
    for (const [key, value] of Object.entries(current)) {
      if (key !== "parent" && typeof value === "object") {
        pending.push([value, current.type]);
      }
    }
  }
};

/**
 * Property names the file assigns an elapsed time to:
 * `{ elapsedMs: performance.now() - t }` returned by a helper and asserted as
 * `result.elapsedMs` elsewhere. A name counts file-wide, wherever an object
 * carries it. Lookups made while collecting see the names found so far, so
 * collection repeats until no pass adds one: `{ total: first.elapsedMs }`
 * counts too.
 */
const elapsedPropertyNames = (
  root: unknown,
  timing: (names: ReadonlySet<string>, node: unknown) => Timing,
): ReadonlySet<string> => {
  const names = new Set<string>();
  let size = -1;
  while (size !== names.size) {
    size = names.size;
    collectElapsedNames({ root, names, timing: (node) => timing(names, node) });
  }
  return names;
};

// --- Assertions --------------------------------------------------------------

const EXPECT = "expect";
const EXPECT_MODULES = new Set([
  "@jest/globals",
  "@playwright/test",
  "bun:test",
  "vitest",
]);
const SOFT = "soft";
const NOT = "not";
const COMPARISONS = new Set(["<", "<=", ">", ">=", "==", "===", "!=", "!=="]);
const ORDERED_MATCHERS = new Set([
  "toBeLessThan",
  "toBeLessThanOrEqual",
  "toBeGreaterThan",
  "toBeGreaterThanOrEqual",
  "toBeCloseTo",
  "toBeWithin",
]);
// Ordering matchers that pass only while the actual value lies after the
// expected one: a wall-clock read inside the expected argument is taken after
// the value was set, so the assertion loses the race on a slow run.
const AFTER_MATCHERS = new Set(["toBeGreaterThan", "toBeGreaterThanOrEqual"]);

const isExpect = (
  context: ScopeContext,
  input: unknown,
  seen: ReadonlySet<Variable> = new Set(),
): boolean => {
  const node = unwrapExpression(input);
  const binding = resolveImportedExpressionForEnforcement(context, node);
  if (binding !== null) {
    return EXPECT_MODULES.has(binding.source) && binding.imported === EXPECT;
  }
  if (node?.type === "MemberExpression" && memberPropertyName(node) === SOFT) {
    return isExpect(context, node.object, seen);
  }
  if (trustedGlobalName(context, node) === EXPECT) {
    return true;
  }
  const local = writtenValues(context, node);
  if (local === null || seen.has(local.variable)) {
    return false;
  }
  const nextSeen = new Set(seen).add(local.variable);
  return local.values.some((value) => isExpect(context, value, nextSeen));
};

// --- Timer races -------------------------------------------------------------

const TIMER_MODULES = new Set([
  "node:timers/promises",
  "timers/promises",
  "@stll/test-kit",
]);
const TIMER_HELPERS = new Set(["delay", "setTimeout", "sleep"]);
const FUNCTION_TYPES = new Set([
  "ArrowFunctionExpression",
  "FunctionDeclaration",
  "FunctionExpression",
]);

const enclosingFunction = (node: unknown): unknown => {
  let current = isAstNode(node) ? node.parent : null;
  while (isAstNode(current)) {
    if (FUNCTION_TYPES.has(current.type)) {
      return current;
    }
    current = current.parent;
  }
  return null;
};

const containsSetTimeout = (lookup: Lookup, value: unknown): boolean => {
  if (Array.isArray(value)) {
    return value.some((child) => containsSetTimeout(lookup, child));
  }
  if (!isAstNode(value)) {
    return false;
  }
  if (
    value.type === "CallExpression" &&
    callablePaths(lookup, value.callee).includes("setTimeout")
  ) {
    return true;
  }
  return Object.entries(value).some(
    ([key, child]) => key !== "parent" && containsSetTimeout(lookup, child),
  );
};

const isTimer = (lookup: Lookup, input: unknown): boolean => {
  const node = unwrapExpression(input);
  if (node?.type === "NewExpression") {
    return (
      callablePaths(lookup, node.callee, INVOCATION.construct).includes(
        "Promise",
      ) && containsSetTimeout(lookup, node.arguments)
    );
  }
  if (node?.type !== "CallExpression") {
    return false;
  }
  if (callablePaths(lookup, node.callee).includes("Bun.sleep")) {
    return true;
  }
  const binding = resolveImportedExpressionForEnforcement(
    lookup.context,
    node.callee,
  );
  return (
    binding !== null &&
    TIMER_MODULES.has(binding.source) &&
    TIMER_HELPERS.has(binding.imported)
  );
};

// A timer, or a local in the racing function that holds one.
const isRacedTimer = (
  lookup: Lookup,
  value: unknown,
  race: AstNode,
): boolean => {
  if (isTimer(lookup, value)) {
    return true;
  }
  const initializer = aliasInitializer(lookup.context, value);
  return (
    initializer !== null &&
    enclosingFunction(initializer) === enclosingFunction(race) &&
    isTimer(lookup, initializer)
  );
};

const racesTimer = (lookup: Lookup, node: AstNode): boolean => {
  const callee = unwrapExpression(node.callee);
  if (
    callee?.type !== "MemberExpression" ||
    memberPropertyName(callee) !== "race" ||
    !callablePaths(lookup, callee.object).includes("Promise")
  ) {
    return false;
  }
  const contenders = unwrapExpression(callArguments(node).at(0));
  return (
    contenders?.type === "ArrayExpression" &&
    Array.isArray(contenders.elements) &&
    contenders.elements.some((element) => isRacedTimer(lookup, element, node))
  );
};

// --- Rule --------------------------------------------------------------------

type Check = { lookup: Lookup; timing: (node: unknown) => Timing };

const assertsOnWallClock = (
  { lookup, timing }: Check,
  node: AstNode,
): boolean => {
  const { context } = lookup;
  const callee = unwrapExpression(node.callee);
  if (isExpect(context, callee)) {
    const comparison = unwrapExpression(callArguments(node).at(0));
    return (
      comparison?.type === "BinaryExpression" &&
      COMPARISONS.has(String(comparison.operator)) &&
      racesClock([timing(comparison.left), timing(comparison.right)])
    );
  }
  if (callee?.type !== "MemberExpression") {
    return false;
  }
  const matcher = memberPropertyName(callee) ?? "";
  if (!ORDERED_MATCHERS.has(matcher)) {
    return false;
  }
  let negated = false;
  let subject = unwrapExpression(callee.object);
  while (subject?.type === "MemberExpression") {
    negated ||= memberPropertyName(subject) === NOT;
    subject = unwrapExpression(subject.object);
  }
  if (
    subject?.type !== "CallExpression" ||
    !isExpect(context, subject.callee)
  ) {
    return false;
  }
  const expected = callArguments(node);
  const sides = [callArguments(subject).at(0), ...expected];
  return (
    racesClock(sides.map((side) => timing(side))) ||
    (!negated &&
      AFTER_MATCHERS.has(matcher) &&
      expected.some((argument) => readsClockInPlace(lookup, argument)))
  );
};

const plugin: Plugin = definePlugin({
  meta: { name: RULE },
  rules: {
    [RULE]: {
      meta: {
        type: "problem",
        schema: optionsSchema,
        messages: {
          noWallClockBound:
            "A test must not assert on measured wall-clock time, compare " +
            "timings or race a timer: such checks fail on loaded runners. " +
            "Count the work for a performance check; use a controlled clock " +
            "or a deferred for timing and ordering.",
        },
      },
      create(context) {
        const temporalModules = readTemporalModules({
          raw: context.options.at(0),
          cwd: context.cwd,
        });
        if (!isTestFile(context)) {
          return {};
        }
        const lookup: Lookup = {
          context,
          importer: context.filename,
          temporalModules,
        };
        let elapsed: ReadonlySet<string> | null = null;
        const timingWith = (names: ReadonlySet<string>, node: unknown) =>
          timingOf({ lookup, elapsedProperties: () => names }, node);
        const timing = (node: unknown): Timing =>
          timingOf(
            {
              lookup,
              elapsedProperties: () => {
                elapsed ??= elapsedPropertyNames(
                  context.sourceCode.ast,
                  timingWith,
                );
                return elapsed;
              },
            },
            node,
          );
        const check: Check = { lookup, timing };
        return {
          BinaryExpression(binary) {
            const node: unknown = binary;
            if (
              isAstNode(node) &&
              node.operator === "/" &&
              timing(node.left) !== null &&
              timing(node.right) !== null
            ) {
              context.report({ node: binary, messageId: "noWallClockBound" });
            }
          },
          CallExpression(call) {
            const node: unknown = call;
            if (
              isAstNode(node) &&
              (racesTimer(lookup, node) || assertsOnWallClock(check, node))
            ) {
              context.report({ node: call, messageId: "noWallClockBound" });
            }
          },
        };
      },
    },
  },
});

export default plugin;
