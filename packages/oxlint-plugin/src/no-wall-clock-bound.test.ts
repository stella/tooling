import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import plugin from "./no-wall-clock-bound.ts";

const root = path.resolve(import.meta.dir, "../../..");
const RULE = "no-wall-clock-bound";
const RULE_ID = `${RULE}/${RULE}`;
const FIXTURES = "packages/oxlint-plugin/fixtures";

const oxlint = (cwd: string, args: string[]) => {
  const result = Bun.spawnSync({
    cmd: [process.execPath, "lint", "--no-script", ...args],
    cwd,
    stderr: "pipe",
    stdout: "pipe",
  });
  const report: unknown = JSON.parse(result.stdout.toString());
  return { exitCode: result.exitCode, report };
};

// Every case the fixtures must flag carries a disable directive, so a rule
// that stops flagging one leaves an unused directive and fails the run. The
// non-test fixture shows the rule stays out of production files.
test("reports every wall-clock fixture case and nothing else", () => {
  expect(
    oxlint(root, [
      "-c",
      "oxlint.config.ts",
      "--format",
      "json",
      "--report-unused-disable-directives-severity=error",
      "--deny-warnings",
      `${FIXTURES}/__tests__/no-wall-clock-bound.fixture.ts`,
      `${FIXTURES}/__tests__/no-wall-clock-bound-temporal-modules.fixture.ts`,
      `${FIXTURES}/no-wall-clock-bound-nontest.fixture.ts`,
      `${FIXTURES}/no-wall-clock-bound-time.ts`,
    ]),
  ).toEqual({
    exitCode: 0,
    report: expect.objectContaining({ diagnostics: [] }),
  });
});

// --- Behaviour ---------------------------------------------------------------

type LintCase = { source: string; file: string; options: unknown };
type Diagnostic = { filename: string; line: number };

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null;

const diagnosticsOf = (report: unknown): Diagnostic[] => {
  const diagnostics = isRecord(report) ? report.diagnostics : undefined;
  if (!Array.isArray(diagnostics)) {
    throw new Error(`unexpected oxlint report ${JSON.stringify(report)}`);
  }
  return diagnostics.map((diagnostic: unknown) => {
    const labels = isRecord(diagnostic) ? diagnostic.labels : undefined;
    const label: unknown = Array.isArray(labels) ? labels.at(0) : undefined;
    const span = isRecord(label) ? label.span : undefined;
    if (
      !isRecord(diagnostic) ||
      typeof diagnostic.filename !== "string" ||
      diagnostic.code !== `${RULE}(${RULE})` ||
      !isRecord(span) ||
      typeof span.line !== "number"
    ) {
      throw new Error(`unexpected diagnostic ${JSON.stringify(diagnostic)}`);
    }
    return { filename: diagnostic.filename, line: span.line };
  });
};

// Lints every registered case in one oxlint run against the built plugin,
// each source in its own directory so cases may share a file name.
const cases: LintCase[] = [];
let workspace: string | null = null;
let linted: Diagnostic[] | null = null;

const caseFile = (index: number, { file }: LintCase) =>
  path.join(`case-${index}`, file);

const lintAll = (): Diagnostic[] => {
  if (linted !== null) {
    return linted;
  }
  const dir = mkdtempSync(path.join(tmpdir(), "oxlint-wall-clock-"));
  workspace = dir;
  for (const [index, lintCase] of cases.entries()) {
    const file = path.join(dir, caseFile(index, lintCase));
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, lintCase.source);
  }
  writeFileSync(
    path.join(dir, "oxlint.json"),
    JSON.stringify({
      categories: { correctness: "off" },
      jsPlugins: [
        path.join(root, "packages/oxlint-plugin/dist/no-wall-clock-bound.mjs"),
      ],
      overrides: cases.map((lintCase, index) => ({
        files: [caseFile(index, lintCase)],
        rules: {
          [RULE_ID]:
            lintCase.options === undefined
              ? "error"
              : ["error", lintCase.options],
        },
      })),
    }),
  );
  const { report } = oxlint(dir, [
    "-c",
    "oxlint.json",
    "--format",
    "json",
    "--disable-nested-config",
    ".",
  ]);
  linted = diagnosticsOf(report);
  return linted;
};

afterAll(() => {
  if (workspace !== null) {
    rmSync(workspace, { recursive: true, force: true });
  }
});

type CaseOptions = { file?: string; options?: unknown };

/** Registers `source`; the returned function lints it and lists the lines reported. */
const lint = (
  source: string,
  { file = "x.test.ts", options }: CaseOptions = {},
) => {
  const index = cases.push({ source, file, options }) - 1;
  const target = caseFile(index, { source, file, options });
  return (): number[] =>
    lintAll()
      .filter(({ filename }) => path.normalize(filename) === target)
      .map(({ line }) => line)
      .toSorted((a, b) => a - b);
};

const ELAPSED_ASSERTION =
  "expect(performance.now() - start).toBeLessThan(100);";

describe(RULE, () => {
  const shifted = lint(
    [
      'import { expect } from "bun:test";',
      "const start = performance.now();",
      "const end = performance.now();",
      "expect(end - (start + 1000)).toBeLessThan(100);",
      "expect(end - (start - 1000)).toBeLessThan(100);",
      "expect(end - (1000 + start)).toBeLessThan(100);",
      "expect(1000 + start).toBe(1000 + start);",
    ].join("\n"),
  );
  test("reads an instant shifted by a constant as an instant", () => {
    expect(shifted()).toEqual([4, 5, 6]);
  });

  const orderedMatchers = lint(
    [
      'import { expect } from "bun:test";',
      "const start = performance.now();",
      ELAPSED_ASSERTION,
      "expect(performance.now() - start).toBeLessThanOrEqual(100);",
      "expect(performance.now() - start).not.toBeGreaterThan(100);",
      "expect(performance.now() - start).resolves.toBeGreaterThanOrEqual(100);",
    ].join("\n"),
  );
  test("rejects all ordered elapsed matchers, including modifiers", () => {
    expect(orderedMatchers()).toEqual([3, 4, 5, 6]);
  });

  const expectedArguments = [
    "toBeLessThan(elapsed)",
    "toBeLessThanOrEqual(elapsed)",
    "toBeGreaterThan(elapsed)",
    "toBeGreaterThanOrEqual(elapsed)",
    "toBeCloseTo(elapsed)",
    "toBeWithin(elapsed, 200)",
    "toBeWithin(0, elapsed)",
  ].map((matcher) => ({
    matcher,
    lines: lint(
      [
        'import { expect } from "bun:test";',
        "const elapsed = performance.now() - performance.now();",
        `expect(100).${matcher};`,
      ].join("\n"),
    ),
  }));
  test.each(expectedArguments)(
    "rejects elapsed time in the expected argument: $matcher",
    ({ lines }) => {
      expect(lines()).toEqual([3]);
    },
  );

  const approximate = lint(
    [
      "const elapsed = Date.now() - Date.now();",
      "expect(elapsed).toBeCloseTo(100);",
      "expect(elapsed).toBeWithin(0, 100);",
    ].join("\n"),
  );
  test("rejects elapsed actual values in approximate and range matchers", () => {
    expect(approximate()).toEqual([2, 3]);
  });

  const assertionImports = lint(
    [
      'import * as testing from "bun:test";',
      'import { expect as check } from "@playwright/test";',
      "const start = performance.now();",
      "const elapsed = performance.now() - start;",
      "const verify = check;",
      "testing.expect(100).not.toBeGreaterThan(elapsed);",
      "verify(100).resolves.toBeWithin(0, elapsed);",
      "check(100).rejects.toBeCloseTo(elapsed);",
    ].join("\n"),
  );
  test("follows assertion imports, aliases, and modifiers for elapsed expected bounds", () => {
    expect(assertionImports()).toEqual([6, 7, 8]);
  });

  const ordinaryBounds = lint(
    [
      "const elapsed = 10 - 5;",
      "expect(100).toBeLessThan(elapsed);",
      "expect(100).toBeLessThanOrEqual(elapsed);",
      "expect(100).toBeGreaterThan(elapsed);",
      "expect(100).toBeGreaterThanOrEqual(elapsed);",
      "expect(100).toBeCloseTo(elapsed);",
      "expect(100).toBeWithin(0, elapsed);",
      "expect(elapsed).toBeCloseTo(5);",
      "expect(elapsed).toBeWithin(0, 100);",
      "const localExpect = (expect) => {",
      "  const duration = Date.now() - Date.now();",
      "  expect(100).toBeLessThan(duration);",
      "  expect(100).toBeLessThanOrEqual(duration);",
      "  expect(100).toBeGreaterThan(duration);",
      "  expect(100).toBeGreaterThanOrEqual(duration);",
      "  expect(100).toBeCloseTo(duration);",
      "  expect(100).toBeWithin(0, duration);",
      "  expect(duration).toBeCloseTo(100);",
      "  expect(duration).toBeWithin(0, 100);",
      "};",
      "void localExpect;",
    ].join("\n"),
  );
  test("accepts ordinary numeric bounds and shadowed expect for every timing matcher", () => {
    expect(ordinaryBounds()).toEqual([]);
  });

  const aliases = lint(
    [
      'import { expect as check } from "bun:test";',
      "const { now: read } = globalThis.performance;",
      "const started = read();",
      "const startAlias = started;",
      "let ended; ended = read();",
      "const elapsed = ended - startAlias;",
      "const seconds = elapsed / 1000;",
      "const verify = check;",
      "verify(seconds).toBeLessThan(1);",
      "expect(new globalThis.Date() - new Date()).toBeGreaterThan(0);",
      "expect(Temporal.Now.instant() - Temporal.Now.instant()).toBeLessThan(1);",
    ].join("\n"),
  );
  test("follows clock, timestamp, elapsed, and expect aliases", () => {
    expect(aliases()).toEqual([9, 10, 11]);
  });

  const destructuredReaders = lint(
    [
      "let read; ({ now: read } = Date);",
      "const start = read();",
      "expect(read() - start).toBeLessThan(100);",
      "let nested; ({ performance: { now: nested } } = globalThis);",
      "expect(nested() - nested()).toBeGreaterThan(0);",
      "const ratio = (read() - start) / (nested() - nested());",
    ].join("\n"),
  );
  test("tracks elapsed assertions through assigned destructured clock readers", () => {
    expect(destructuredReaders()).toEqual([3, 5, 6]);
  });

  const conversions = lint(
    [
      "const start = new Date().getTime();",
      "const end = new Date();",
      "expect(end.valueOf() - start).toBeLessThan(100);",
      "expect(new Date(0).getTime() - new Date(0).getTime()).toBeLessThan(1);",
    ].join("\n"),
  );
  test("follows numeric conversions of ambient Date values", () => {
    expect(conversions()).toEqual([3]);
  });

  const ratios = lint(
    [
      "const start = Date.now();",
      "const first = Date.now() - start;",
      "const second = performance.now() - performance.now();",
      "const ratio = first / second;",
      "expect(first / second).toBeLessThan(2);",
      "const rawRatio = Date.now() / performance.now();",
      "const ordinaryDivision = first / 1000;",
      "void [ratio, rawRatio, ordinaryDivision];",
    ].join("\n"),
  );
  test("reports ratios of timings even outside assertions", () => {
    expect(ratios()).toEqual([4, 5, 6]);
  });

  const shadowed = lint(
    [
      "const elapsed = 10 - 5;",
      "expect(elapsed).toBeLessThan(100);",
      "expect(Date.now() - Date.now()).toBe(0);",
      "expect(new Date(0) - new Date(0)).toBeLessThan(1);",
      "const localClock = (performance) => expect(performance.now() - performance.now()).toBeLessThan(1);",
      "const localDate = (Date) => expect(Date.now() - Date.now()).toBeLessThan(1);",
      "const localGlobal = (globalThis) => expect(globalThis.Date.now() - globalThis.Date.now()).toBeLessThan(1);",
      "const localTemporal = (Temporal) => expect(Temporal.Now.instant() - Temporal.Now.instant()).toBeLessThan(1);",
      "const localExpect = (expect) => expect(Date.now() - Date.now()).toBeLessThan(1);",
      "const a = b; const b = a; expect(a - b).toBeLessThan(1);",
      "void [localClock, localDate, localGlobal, localTemporal, localExpect];",
    ].join("\n"),
  );
  test("accepts shadowed clocks and expect, fixed dates, and ordinary assertions", () => {
    expect(shadowed()).toEqual([]);
  });

  const namespaces = lint(
    [
      'import * as testing from "bun:test";',
      'import { expect as check } from "@playwright/test";',
      "testing.expect(Date.now() - Date.now()).toBeLessThan(100);",
      "check(Date.now() - Date.now()).toBeGreaterThan(0);",
    ].join("\n"),
  );
  test("recognizes namespace and Playwright assertion imports", () => {
    expect(namespaces()).toEqual([3, 4]);
  });

  const createdClocks = lint(
    [
      'import { createTestClock } from "@stll/test-kit";',
      "const clock = createTestClock();",
      "const start = clock.now();",
      "expect(clock.now() - start).toBeLessThan(100);",
      "const ratio = clock.now() / clock.now();",
      "void ratio;",
    ].join("\n"),
  );
  test("accepts deterministic test-kit clocks", () => {
    expect(createdClocks()).toEqual([]);
  });

  const scopeSource = "expect(Date.now() - Date.now()).toBeLessThan(100);";
  const productionFile = lint(scopeSource, { file: "x.ts" });
  const propertyTest = lint(scopeSource, { file: "x.property.test.ts" });
  const specFile = lint(scopeSource, { file: "x.spec.ts" });
  test("limits checks to test files", () => {
    expect(productionFile()).toEqual([]);
    expect(propertyTest()).toEqual([1]);
    expect(specFile()).toEqual([1]);
  });
});

const softAssertions = lint(
  [
    'import { expect } from "@playwright/test";',
    "expect(+new Date() - +new Date()).toBeLessThan(100);",
    "expect.soft(Date.now() - Date.now()).toBeLessThan(100);",
    "let check; check = expect;",
    "check(Date.now() - Date.now()).toBeLessThan(100);",
    "expect(+new Date(0) - +new Date(0)).toBeLessThan(100);",
    "const local = (expect) => expect.soft(Date.now() - Date.now()).toBeLessThan(100);",
  ].join("\n"),
);
test("detects unary Date conversion, soft assertions and assigned assertion aliases", () => {
  expect(softAssertions()).toEqual([2, 3, 5]);
});

const booleanComparisons = ["<", "<=", ">", ">=", "===", "!=="].map(
  (operator) => ({
    operator,
    lines: lint(
      [
        "const elapsed = Date.now() - Date.now();",
        `expect(elapsed ${operator} 100).toBe(true);`,
        `expect(100 ${operator} elapsed).not.toBe(false);`,
        `expect(5 ${operator} 100).toBe(true);`,
        `const compare = (expect) => expect(elapsed ${operator} 100).toBe(true);`,
      ].join("\n"),
    ),
  }),
);
test.each(booleanComparisons)(
  "detects Boolean elapsed comparisons using $operator",
  ({ lines }) => {
    expect(lines()).toEqual([2, 3]);
  },
);

const inPlaceReads = lint(
  [
    'import { expect } from "bun:test";',
    "declare const cooldownUntil: number;",
    "expect(cooldownUntil).toBeGreaterThan(",
    "  Temporal.Now.instant().epochMilliseconds,",
    ");",
    "expect(cooldownUntil).toBeGreaterThanOrEqual(Date.now());",
    "expect(cooldownUntil).toBeGreaterThan(new Date().getTime() + 1);",
    "expect(cooldownUntil).toBeGreaterThan(performance.now());",
    "expect(cooldownUntil).not.toBeGreaterThan(Date.now());",
    "expect(cooldownUntil).toBeLessThan(Date.now());",
  ].join("\n"),
);
test("rejects a value checked against a wall-clock read taken in place", () => {
  expect(inPlaceReads()).toEqual([3, 6, 7, 8]);
});

const capturedInstants = lint(
  [
    'import { expect } from "bun:test";',
    "declare const cooldownUntil: number;",
    "const before = Temporal.Now.instant().epochMilliseconds;",
    "let clock = Temporal.Now.instant().epochMilliseconds;",
    "expect(cooldownUntil).toBeGreaterThan(before);",
    "expect(cooldownUntil).toBeGreaterThan(clock);",
    "expect(cooldownUntil).toBeGreaterThan(new Date(0).getTime());",
  ].join("\n"),
);
test("accepts an instant captured before the work, or a pinned clock", () => {
  expect(capturedInstants()).toEqual([]);
});

const returnedProperties = lint(
  [
    'import { expect } from "bun:test";',
    "const measured = async (run: () => Promise<void>) => {",
    "  const started = performance.now();",
    "  await run();",
    "  return { statements: 3, elapsedMs: performance.now() - started };",
    "};",
    "const timing = { tookMs: 0 };",
    "const begun = Date.now();",
    "timing.tookMs = Date.now() - begun;",
    "const read = await measured(async () => {});",
    "expect(read.elapsedMs).toBeLessThan(1500);",
    "expect(1500 > read.elapsedMs).toBe(true);",
    "expect(timing.tookMs).toBeLessThanOrEqual(100);",
    "expect(read.statements).toBeLessThanOrEqual(15);",
  ].join("\n"),
);
test("follows an elapsed time carried in a returned object's property", () => {
  expect(returnedProperties()).toEqual([11, 12, 13]);
});

const propertyCopies = lint(
  [
    'import { expect } from "bun:test";',
    "const started = performance.now();",
    "const read = { elapsedMs: performance.now() - started };",
    "const other = { elapsedMs: performance.now() - started };",
    "const ms = read.elapsedMs;",
    "expect(ms).toBeLessThan(1500);",
    "expect(read.elapsedMs / 1000).toBeLessThan(2);",
    'expect(read["elapsedMs"]).toBeLessThan(1500);',
    "const summary = { totalMs: read.elapsedMs + 1 };",
    "expect(summary.totalMs).toBeLessThan(1500);",
    "const ratio = other.elapsedMs / read.elapsedMs;",
  ].join("\n"),
);
test("follows an elapsed property through aliases, arithmetic, ratios, static keys and copies", () => {
  expect(propertyCopies()).toEqual([6, 7, 8, 10, 11]);
});

const propertyKeys = lint(
  [
    'import { expect } from "bun:test";',
    "const start = performance.now();",
    "const duration = performance.now() - start;",
    "declare const dynamic: string;",
    "const timings = {",
    "  plain: duration,",
    '  "quoted": duration,',
    '  ["computed"]: duration,',
    "  [`template`]: duration,",
    '  ["wrapped" as const]: duration,',
    "  [dynamic]: duration,",
    "  [`${dynamic}Tail`]: duration,",
    "};",
    "expect(timings.plain).toBeLessThan(12);",
    "expect(timings.quoted).toBeLessThan(12);",
    "expect(timings.computed).toBeLessThan(12);",
    "expect(timings.template).toBeLessThan(12);",
    "expect(timings.wrapped).toBeLessThan(12);",
    "expect(timings.dynamic).toBeLessThan(12);",
    "expect(timings.dynamicTail).toBeLessThan(12);",
  ].join("\n"),
);
test("tracks elapsed values under statically named object properties", () => {
  expect(propertyKeys()).toEqual([14, 15, 16, 17, 18]);
});

const unassignedProperties = lint(
  [
    'import { expect } from "bun:test";',
    "const fixture = { elapsedMs: 40, budget: { elapsedMs: 50 } };",
    "expect(fixture.elapsedMs).toBeLessThan(fixture.budget.elapsedMs);",
  ].join("\n"),
);
test("ignores properties no elapsed time is assigned to", () => {
  expect(unassignedProperties()).toEqual([]);
});

const destructuringReads = lint(
  [
    'import { expect } from "bun:test";',
    "declare const record: { count: number };",
    "declare const other: { count: number };",
    "const started = performance.now();",
    "let elapsed = performance.now() - started;",
    "({ count: elapsed } = record);",
    "expect(other.count).toBeLessThan(10);",
  ].join("\n"),
);
test("a destructuring pattern reads a property, it never marks one elapsed", () => {
  expect(destructuringReads()).toEqual([]);
});

const assigningFile = lint(
  [
    'import { expect } from "bun:test";',
    "const started = performance.now();",
    "const r = { elapsedMs: performance.now() - started };",
    "expect(r.elapsedMs).toBeLessThan(10);",
  ].join("\n"),
);
const readingFile = lint(
  [
    'import { expect } from "bun:test";',
    "declare const r: { elapsedMs: number };",
    "expect(r.elapsedMs).toBeLessThan(10);",
  ].join("\n"),
);
test("keeps elapsed property names to the file that assigns them", () => {
  expect(assigningFile()).toEqual([4]);
  expect(readingFile()).toEqual([]);
});

const epochProperties = lint(
  [
    'import { expect } from "bun:test";',
    "const start = Temporal.Now.instant().epochMilliseconds;",
    "expect(Temporal.Now.instant().epochMilliseconds - start).toBeLessThan(100);",
  ].join("\n"),
);
test("reads a Temporal epoch property as an instant", () => {
  expect(epochProperties()).toEqual([3]);
});

// Each module is named in `temporalModules`; the default names only
// "temporal-polyfill".
const temporalImports = ["@stll/time", "temporal-polyfill/full"].map(
  (source) => ({
    source,
    lines: lint(
      [
        'import { expect } from "bun:test";',
        `import { Temporal } from "${source}";`,
        "declare const cooldownUntil: number;",
        "const clock = Temporal.Now.instant().epochMilliseconds;",
        "expect(cooldownUntil).toBeGreaterThan(Temporal.Now.instant().epochMilliseconds);",
        "expect(cooldownUntil).toBeGreaterThan(clock);",
      ].join("\n"),
      { options: { temporalModules: [source] } },
    ),
  }),
);
test.each(temporalImports)(
  "reads Temporal imported from $source as the wall clock",
  ({ lines }) => {
    expect(lines()).toEqual([5]);
  },
);

const storedDateAges = lint(
  [
    'import { expect } from "bun:test";',
    "declare const data: { recordedAt: string; expiresAt: string };",
    "const now = Date.now();",
    "const recorded = new Date(data.recordedAt).getTime();",
    "const age = now - recorded;",
    "expect(age).toBeLessThan(90 * 86_400_000);",
    "expect(Date.now() - Date.parse(data.recordedAt)).toBeLessThan(1);",
    "expect(Date.UTC(2027, 0, 1) - Date.now()).toBeGreaterThan(0);",
    "expect(+new Date(data.expiresAt) - now > 0).toBe(true);",
    "const deadline = new Date(data.expiresAt).getTime() + 1000;",
    "expect(deadline - Temporal.Now.instant().epochMilliseconds).toBeGreaterThan(0);",
  ].join("\n"),
);
test("rejects the age of, or time left to, a stored date read against the clock", () => {
  expect(storedDateAges()).toEqual([6, 7, 8, 9, 11]);
});

const dateDifferences = lint(
  [
    'import { expect } from "bun:test";',
    "declare const data: { from: string; to: string };",
    "const from = new Date(data.from).getTime();",
    "expect(new Date(data.to).getTime() - from).toBeLessThan(86_400_000);",
    "expect(Date.parse(data.to) - Date.parse(data.from)).toBeGreaterThan(0);",
    "expect(from + 1000).toBeGreaterThan(from);",
    "const local = (Date) => expect(Date.now() - new Date(1).getTime()).toBeLessThan(1);",
    "void local;",
  ].join("\n"),
);
test("accepts differences between dates, shifted dates, and a shadowed Date", () => {
  expect(dateDifferences()).toEqual([]);
});

const storedDeadlines = lint(
  [
    'import { expect } from "bun:test";',
    'import { Temporal } from "@stll/time";',
    "declare const data: { recordedAt: string; expiresAt: string };",
    "const NINETY_DAYS = 90 * 86_400_000;",
    "expect(Date.now()).toBeLessThan(Date.parse(data.recordedAt) + NINETY_DAYS);",
    "expect(Date.parse(data.recordedAt) + NINETY_DAYS > Date.now()).toBe(true);",
    "const recorded = Temporal.Instant.from(data.recordedAt);",
    "expect(Temporal.Now.instant().epochMilliseconds - recorded.epochMilliseconds).toBeLessThan(NINETY_DAYS);",
    "const requestedAt = Date.now();",
    "expect(Date.parse(data.expiresAt)).toBeGreaterThanOrEqual(requestedAt + 300_000);",
    "expect(Temporal.Instant.from(data.expiresAt).epochMilliseconds - recorded.epochMilliseconds).toBeGreaterThan(0);",
  ].join("\n"),
  { options: { temporalModules: ["@stll/time"] } },
);
test("rejects a stored date's deadline against the clock and Temporal date reads", () => {
  expect(storedDeadlines()).toEqual([5, 6, 8]);
});

const deadlineDates = lint(
  [
    'import { expect } from "bun:test";',
    "declare const data: { expiresAt: string };",
    "const deadline = Date.parse(data.expiresAt) + 1000;",
    "expect(Date.now()).toBeLessThan(deadline);",
    "expect(Date.now()).toBeLessThan(new Date(deadline).getTime());",
  ].join("\n"),
);
test("reads a date built from a deadline as that deadline", () => {
  expect(deadlineDates()).toEqual([4, 5]);
});

const clockDates = lint(
  [
    'import { expect } from "bun:test";',
    "declare const issuedAt: number;",
    "const startedAt = new Date(Date.now()).getTime();",
    "expect(issuedAt).toBeGreaterThanOrEqual(startedAt);",
    "expect(Date.now() - startedAt).toBeLessThan(100);",
  ].join("\n"),
);
test("reads a date built from a clock read as that clock read", () => {
  expect(clockDates()).toEqual([5]);
});

// --- Options -----------------------------------------------------------------

const ruleNamed = () => {
  const rule = plugin.rules[RULE];
  if (rule === undefined || !("create" in rule) || rule.create === undefined) {
    throw new Error(`expected a create rule ${RULE}`);
  }
  return rule.create;
};

// Runs the rule's per-file setup with `options`, as oxlint does before each
// file it lints from the repository root.
const setUp = (options: unknown[]) => {
  const context = Object.create(null);
  Object.defineProperties(context, {
    cwd: { value: root },
    filename: { value: path.join(root, FIXTURES, "case.ts") },
    options: { value: options },
    sourceCode: { value: { text: "", getAllComments: () => [] } },
  });
  ruleNamed()(context);
};

describe("options", () => {
  test.each([
    { temporalModules: ["temporal-polyfill", "@js-temporal/polyfill"] },
    { temporalModules: [`./${FIXTURES}/no-wall-clock-bound-time.ts`] },
    { temporalModules: [] },
  ])("accepts well-formed options %j", (options) => {
    expect(() => setUp([options])).not.toThrow();
    expect(() => setUp([])).not.toThrow();
  });

  test.each([
    ["options must be an object", "temporal-polyfill"],
    ["unknown option temporal", { temporal: [] }],
    ["must be an array of non-empty strings", { temporalModules: "x" }],
    ["must be an array of non-empty strings", { temporalModules: [""] }],
    [
      '"./missing/time" resolves to no file',
      { temporalModules: ["./missing/time"] },
    ],
  ])("rejects malformed options: %s", (message, options) => {
    expect(() => setUp([options])).toThrow(message);
  });
});
