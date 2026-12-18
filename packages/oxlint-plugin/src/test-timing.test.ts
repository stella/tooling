import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import path from "node:path";

import config from "../../../oxlint.config.ts";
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

type SetUpFile = { filename: string; text: string };

// Runs a rule's per-file setup with `options`, as oxlint does before each file
// it lints from the repository root, and returns its prefilter's verdict.
const setUp = (
  name: string,
  options: unknown[],
  {
    filename = path.join(root, FIXTURES, "case.fixture.ts"),
    text = "",
  }: Partial<SetUpFile> = {},
) => {
  const context = Object.create(null);
  Object.defineProperties(context, {
    cwd: { value: root },
    filename: { value: filename },
    options: { value: options },
    sourceCode: { value: { text, getAllComments: () => [] } },
  });
  return ruleNamed(name).createOnce(context).before?.() !== false;
};

// The options the root config gives `rule` on `file`: the last matching
// override wins, as in oxlint.
const configuredOptions = (file: string, rule: string): unknown[] => {
  let options: unknown[] = [];
  for (const override of config.overrides ?? []) {
    const setting: unknown = override.rules?.[rule];
    if (
      setting === undefined ||
      !override.files.some((pattern) => new Bun.Glob(pattern).match(file))
    )
      continue;
    options = Array.isArray(setting) ? setting.slice(1) : [];
  }
  return options;
};

// A rule's prefilter skips a file before any visitor runs, so a missed name
// hides every case in it. Each fixture is as small as the forms it covers,
// and every fixture with a case its rule must flag passes that prefilter.
test("every fixture with a flagged case passes its rule's prefilter", () => {
  const kept = [
    ...new Bun.Glob("*.fixture.ts").scanSync(path.join(root, FIXTURES)),
  ]
    .toSorted((left, right) => left.localeCompare(right))
    .flatMap((name) => {
      const file = `${FIXTURES}/${name}`;
      const text = readFileSync(path.join(root, file), "utf8");
      const rules = new Set(
        [...text.matchAll(/oxlint-disable-next-line test-timing\/([a-z-]+)/gu)]
          .map(([, rule]) => rule)
          .filter((rule) => rule !== undefined),
      );
      return [...rules].map((rule) => ({
        file,
        rule,
        kept: setUp(rule, configuredOptions(file, `test-timing/${rule}`), {
          filename: path.join(root, file),
          text,
        }),
      }));
    });
  expect(kept.length).toBeGreaterThan(10);
  expect(kept.filter((entry) => !entry.kept)).toEqual([]);
});

describe("options", () => {
  test.each([
    ["no-real-time-wait", { sleepModules: [{ module: "pkg", name: "sleep" }] }],
    [
      "no-real-time-wait",
      { fakeTimerInstallers: [{ module: "pkg", name: "installClock" }] },
    ],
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
      "no-real-time-wait",
      "`fakeTimerInstallers` entries must be { module, name }",
      { fakeTimerInstallers: [{ module: "pkg" }] },
    ],
    [
      "no-polling-loop",
      "unknown option fakeTimerInstallers",
      { fakeTimerInstallers: [] },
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
