import { describe, expect, test } from "bun:test";
import path from "node:path";

import plugin from "./test-timing.ts";

const root = path.resolve(import.meta.dir, "../../..");
const FIXTURES = "packages/oxlint-plugin/fixtures/__tests__/test-timing";

// Every case these fixtures must flag carries a disable directive, so a rule
// that stops flagging one leaves an unused directive and fails the run. The
// root oxlint.config.ts enables one rule per fixture, with its options.
test("reports every test-timing fixture case and nothing else", () => {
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
      FIXTURES,
      "packages/oxlint-plugin/fixtures/__tests__/no-wall-clock-bound.fixture.ts",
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

const ruleNamed = (name: string) => {
  const rule = plugin.rules[name];
  if (rule === undefined || !("createOnce" in rule)) {
    throw new Error(`expected a createOnce rule ${name}`);
  }
  return rule;
};

const HELPERS = `${FIXTURES}/helpers`;

// Runs a rule's per-file setup with `options`, as oxlint does before each file
// it lints from the repository root.
const setUp = (name: string, options: unknown[]) => {
  const context = Object.create(null);
  Object.defineProperties(context, {
    cwd: { value: root },
    filename: { value: path.join(root, FIXTURES, "case.fixture.ts") },
    options: { value: options },
    sourceCode: { value: { text: "", getAllComments: () => [] } },
  });
  ruleNamed(name).createOnce(context).before?.();
};

describe("options", () => {
  test.each([
    ["no-real-time-wait", { sleepModules: [{ module: "pkg", name: "sleep" }] }],
    [
      "no-real-time-wait",
      { sleepModules: [{ module: `./${HELPERS}/sleep.js`, name: "sleep" }] },
    ],
    ["no-polling-loop", { sleepModules: [] }],
    [
      "no-unreasoned-timeout",
      {
        allowedTimeoutHelpers: [{ module: "pkg", name: "budget" }],
        defaultTimeoutMs: 0,
        fixtureFactories: [{ module: "pkg", name: "createState" }],
        playwrightTestModules: [path.join(root, HELPERS, "test")],
      },
    ],
    ["no-literal-wait-timeout", { playwrightExpectModules: ["pkg"] }],
  ])("%s accepts well-formed options", (name, options) => {
    expect(() => setUp(name, [options])).not.toThrow();
    expect(() => setUp(name, [])).not.toThrow();
  });

  test.each([
    ["no-real-time-wait", "options must be an object", "sleep"],
    ["no-real-time-wait", "unknown option sleeps", { sleeps: [] }],
    [
      "no-real-time-wait",
      "entries must be { module, name }",
      { sleepModules: [{ module: "pkg" }] },
    ],
    [
      "no-polling-loop",
      "entries must be { module, name }",
      { sleepModules: [{ module: "pkg", name: "sleep", fakeable: true }] },
    ],
    [
      "no-polling-loop",
      "must be an array",
      { sleepModules: { module: "pkg", name: "sleep" } },
    ],
    [
      "no-unreasoned-timeout",
      "must be a non-negative integer",
      { defaultTimeoutMs: "5000" },
    ],
    [
      "no-unreasoned-timeout",
      "must be a non-negative integer",
      { defaultTimeoutMs: -1 },
    ],
    [
      "no-unreasoned-timeout",
      "entries must be { module, name }",
      { allowedTimeoutHelpers: [{ module: "", name: "budget" }] },
    ],
    [
      "no-unreasoned-timeout",
      "must be an array of non-empty strings",
      { playwrightTestModules: "@playwright/test" },
    ],
    [
      "no-literal-wait-timeout",
      "must be an array of non-empty strings",
      { playwrightExpectModules: [""] },
    ],
    ["no-literal-wait-timeout", "unknown option timeout", { timeout: 1 }],
    [
      "no-real-time-wait",
      '"./missing/sleep" resolves to no file',
      { sleepModules: [{ module: "./missing/sleep", name: "sleep" }] },
    ],
    [
      "no-unreasoned-timeout",
      '"../missing/budget" resolves to no file',
      { allowedTimeoutHelpers: [{ module: "../missing/budget", name: "b" }] },
    ],
    [
      "no-unreasoned-timeout",
      "resolves to no file",
      { playwrightTestModules: [path.join(root, HELPERS, "missing")] },
    ],
    [
      "no-literal-wait-timeout",
      `"./${HELPERS}" resolves to no file`,
      { playwrightExpectModules: [`./${HELPERS}`] },
    ],
  ])("%s rejects malformed options: %s", (name, message, options) => {
    expect(() => setUp(name, [options])).toThrow(message);
  });
});
