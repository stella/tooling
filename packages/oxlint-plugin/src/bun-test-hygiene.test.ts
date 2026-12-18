import { describe, expect, test } from "bun:test";
import path from "node:path";

import plugin from "./bun-test-hygiene.ts";

// Every case these fixtures must flag carries a disable directive, so a rule
// that stops flagging one leaves an unused directive and fails the run.
const FIXTURES = [
  "packages/oxlint-plugin/fixtures/bun-test-hygiene.fixture.ts",
  "packages/oxlint-plugin/fixtures/no-vacuous-throw-assertion.fixture.ts",
  "packages/oxlint-plugin/fixtures/__tests__/no-disabled-tests-env-gate.fixture.ts",
  "packages/oxlint-plugin/fixtures/__tests__/no-disabled-tests-env-gate-imported-process.fixture.ts",
  "packages/oxlint-plugin/fixtures/__tests__/no-disabled-tests-strict.fixture.ts",
  "packages/oxlint-plugin/fixtures/__tests__/no-focused-tests-globals.fixture.ts",
  "packages/oxlint-plugin/fixtures/__tests__/no-global-testing-library-screen.fixture.ts",
  "packages/oxlint-plugin/fixtures/__tests__/no-wait-for-under-fake-timers.fixture.ts",
  "packages/oxlint-plugin/fixtures/__tests__/no-wait-for-under-fake-timers-namespace.fixture.ts",
  "packages/oxlint-plugin/fixtures/__tests__/no-wait-for-under-fake-timers-lookalike.fixture.ts",
  "packages/oxlint-plugin/fixtures/__tests__/fake-timers",
  "packages/oxlint-plugin/fixtures/__tests__/require-fetch-after-all.fixture.ts",
  "packages/oxlint-plugin/fixtures/__tests__/require-module-mock-reset",
];

test("reports every test hygiene fixture case and nothing else", () => {
  const root = path.resolve(import.meta.dir, "../../..");
  const result = Bun.spawnSync({
    cmd: [
      process.execPath,
      "--bun",
      path.join(root, "node_modules/.bin/oxlint"),
      "-c",
      "oxlint.config.ts",
      "--format",
      "json",
      "--report-unused-disable-directives-severity=error",
      "--deny-warnings",
      ...FIXTURES,
    ],
    cwd: root,
    stderr: "pipe",
    stdout: "pipe",
  });
  const report: unknown = JSON.parse(result.stdout.toString());

  expect({ exitCode: result.exitCode, report }).toEqual({
    exitCode: 0,
    report: expect.objectContaining({ diagnostics: [] }),
  });
});

// Runs a rule's per-file setup with `options`, as oxlint does before each file
// it lints from the repository root.
const setUp = (name: string, options: unknown[]) => {
  const rule = plugin.rules[name];
  if (rule === undefined || !("createOnce" in rule)) {
    throw new Error(`expected a createOnce rule ${name}`);
  }
  const root = path.resolve(import.meta.dir, "../../..");
  const context = Object.create(null);
  Object.defineProperties(context, {
    cwd: { value: root },
    filename: { value: path.join(root, "case.test.ts") },
    options: { value: options },
    sourceCode: { value: { text: "", getAllComments: () => [] } },
  });
  rule.createOnce(context).before?.();
};

describe("no-wait-for-under-fake-timers options", () => {
  const RULE = "no-wait-for-under-fake-timers";

  test("accepts well-formed real-timer helpers", () => {
    expect(() => setUp(RULE, [])).not.toThrow();
    expect(() =>
      setUp(RULE, [{ realTimerHelpers: [{ module: "pkg", name: "restore" }] }]),
    ).not.toThrow();
  });

  test.each([
    ["unknown option helpers", { helpers: [] }],
    ["entries must be { module, name }", { realTimerHelpers: [{ name: "r" }] }],
    [
      '"./missing" resolves to no file',
      {
        realTimerHelpers: [{ module: "./missing", name: "restore" }],
      },
    ],
  ])("rejects malformed options: %s", (message, options) => {
    expect(() => setUp(RULE, [options])).toThrow(message);
  });
});
