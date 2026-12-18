import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { parseBaseline, readBaselineSetting } from "./baseline.ts";

const FOCUS_RULE = "bun-test-hygiene/no-focused-tests";
const CLOCK_RULE = "no-wall-clock-in-tests/no-wall-clock-in-tests";
const REASON = "Existing focused test, kept until the suite is split.";

const row = (rule: string, file: string, count: number) => ({
  rule,
  file,
  count,
  reason: REASON,
});

describe("parseBaseline", () => {
  const parse = (rows: unknown, exists = true) =>
    parseBaseline({
      source: "lint-baseline.json",
      text: JSON.stringify(rows),
      fileExists: () => exists,
    });

  test("groups counts by rule and file", () => {
    const baseline = parse([
      row(FOCUS_RULE, "a.test.ts", 2),
      row(FOCUS_RULE, "b.test.ts", 1),
      row(CLOCK_RULE, "a.test.ts", 3),
    ]);
    expect(baseline.get(FOCUS_RULE)).toEqual(
      new Map([
        ["a.test.ts", 2],
        ["b.test.ts", 1],
      ]),
    );
    expect(baseline.get(CLOCK_RULE)).toEqual(new Map([["a.test.ts", 3]]));
  });

  test("malformed rows fail closed", () => {
    const cases: [unknown, string][] = [
      [{}, "must be a JSON array of rows"],
      [[1], "row 1 is not an object"],
      [[{ ...row(FOCUS_RULE, "a.ts", 1), line: 3 }], "unknown keys: line"],
      [[row("no-focused-tests", "a.ts", 1)], '"<plugin>/<rule>" rule id'],
      [[row(FOCUS_RULE, "/abs/a.ts", 1)], "repository-relative file"],
      [[row(FOCUS_RULE, "../a.ts", 1)], "repository-relative file"],
      [[row(FOCUS_RULE, "a\\b.ts", 1)], "repository-relative file"],
      [[row(FOCUS_RULE, "a.ts", 0)], "positive integer count"],
      [[row(FOCUS_RULE, "a.ts", 1.5)], "positive integer count"],
      [[{ ...row(FOCUS_RULE, "a.ts", 1), reason: " " }], "needs a reason"],
      [
        [row(FOCUS_RULE, "b.ts", 1), row(FOCUS_RULE, "a.ts", 1)],
        "out of order or repeated",
      ],
      [
        [row(FOCUS_RULE, "a.ts", 1), row(FOCUS_RULE, "a.ts", 2)],
        "out of order or repeated",
      ],
      [
        [row(CLOCK_RULE, "a.ts", 1), row(FOCUS_RULE, "a.ts", 1)],
        "out of order or repeated",
      ],
    ];
    for (const [rows, message] of cases)
      expect(() => parse(rows)).toThrow(message);
  });

  test("invalid JSON and rows for missing files fail closed", () => {
    expect(() =>
      parseBaseline({ source: "b.json", text: "[", fileExists: () => true }),
    ).toThrow("Lint baseline b.json is not valid JSON");
    expect(() => parse([row(FOCUS_RULE, "gone.ts", 1)], false)).toThrow(
      "names gone.ts, which does not exist: remove the row",
    );
  });
});

describe("readBaselineSetting", () => {
  test("reads the file path and rejects anything else", () => {
    expect(readBaselineSetting({})).toBeUndefined();
    expect(readBaselineSetting({ stll: {} })).toBeUndefined();
    expect(
      readBaselineSetting({ stll: { baseline: { file: "b.json" } } }),
    ).toBe("b.json");
    for (const baseline of [
      "b.json",
      { file: "" },
      { file: "/b.json" },
      { file: "../b.json" },
      { file: "b.json", rules: [] },
    ])
      expect(() => readBaselineSetting({ stll: { baseline } })).toThrow(
        "settings.stll.baseline must be",
      );
    expect(() => readBaselineSetting({ stll: { baselines: {} } })).toThrow(
      "settings.stll has unknown keys: baselines",
    );
  });
});

describe("settings.stll.baseline under oxlint", () => {
  const repositoryRoot = path.resolve(import.meta.dir, "../../..");
  const header = 'import { test } from "bun:test";\n';
  const focused = (count: number) =>
    header + 'test.only("case", () => {});\n'.repeat(count);

  type LintResult = { status: number | null; lines: number[]; output: string };

  const withRepository = (
    files: Record<string, string>,
    settings: unknown,
    run: (lint: () => LintResult) => void,
  ) => {
    const root = mkdtempSync(path.join(tmpdir(), "baseline-"));
    try {
      const init = spawnSync("git", ["init", "-q", "-b", "main"], {
        cwd: root,
        env: { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null" },
      });
      expect(init.status).toBe(0);
      writeFileSync(
        path.join(root, ".oxlintrc.json"),
        JSON.stringify({
          jsPlugins: [
            path.join(import.meta.dir, "bun-test-hygiene.ts"),
            path.join(import.meta.dir, "no-wall-clock-in-tests.ts"),
          ],
          rules: { [FOCUS_RULE]: "error", [CLOCK_RULE]: "error" },
          settings,
        }),
      );
      for (const [file, text] of Object.entries(files))
        writeFileSync(path.join(root, file), text);
      run(() => {
        const result = spawnSync(
          process.execPath,
          [
            "--bun",
            path.join(repositoryRoot, "node_modules/.bin/oxlint"),
            "-c",
            ".oxlintrc.json",
            "--format",
            "json",
            ...Object.keys(files).filter((file) => file.endsWith(".ts")),
          ],
          { cwd: root, encoding: "utf8" },
        );
        return {
          status: result.status,
          lines: [...result.stdout.matchAll(/"line": (\d+)/gu)].map(
            ([, line]) => Number(line),
          ),
          output: result.stdout + result.stderr,
        };
      });
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  };

  const baselineSettings = { stll: { baseline: { file: "baseline.json" } } };

  test("hits within a row pass; each further hit is reported", () => {
    withRepository(
      {
        "baseline.json": JSON.stringify([row(FOCUS_RULE, "a.test.ts", 2)]),
        "a.test.ts": focused(3),
        "b.test.ts": focused(1),
      },
      baselineSettings,
      (lint) => {
        const result = lint();
        expect(result.status).toBe(1);
        expect(result.lines.toSorted((a, b) => a - b)).toEqual([2, 4]);
        expect(result.output).toContain("a.test.ts");
        expect(result.output).toContain("b.test.ts");
      },
    );
  });

  test("a row above the remaining hits is reported, also when the rule skips the file", () => {
    withRepository(
      {
        "baseline.json": JSON.stringify([
          row(FOCUS_RULE, "fewer.test.ts", 2),
          row(FOCUS_RULE, "none.test.ts", 1),
        ]),
        "fewer.test.ts": focused(1),
        // No `.only` text: the rule's prefilter skips the file.
        "none.test.ts": `${header}test("case", () => {});\n`,
      },
      baselineSettings,
      (lint) => {
        const result = lint();
        expect(result.status).toBe(1);
        expect(result.lines).toEqual([1, 1]);
        expect(result.output).toContain(
          `baseline.json lets this file keep 2 ${FOCUS_RULE} hit(s), but 1 remain: lower its count to 1.`,
        );
        expect(result.output).toContain(
          `baseline.json lets this file keep 1 ${FOCUS_RULE} hit(s), but 0 remain: remove the row.`,
        );
      },
    );
  });

  test("rules built with create are tallied the same way", () => {
    const clock = (count: number) =>
      Array.from(
        { length: count },
        (_, index) => `export const at${index} = Date.now();\n`,
      ).join("");
    withRepository(
      {
        "baseline.json": JSON.stringify([
          row(CLOCK_RULE, "kept.test.ts", 2),
          row(CLOCK_RULE, "stale.test.ts", 2),
        ]),
        "kept.test.ts": clock(2),
        "stale.test.ts": clock(1),
      },
      baselineSettings,
      (lint) => {
        const result = lint();
        expect(result.status).toBe(1);
        expect(result.lines).toEqual([1]);
        expect(result.output).toContain("stale.test.ts");
        expect(result.output).toContain("lower its count to 1");
      },
    );
  });

  test("a nested config that scopes a baselined rule to changed lines fails", () => {
    const root = mkdtempSync(path.join(tmpdir(), "baseline-nested-"));
    const env = {
      ...process.env,
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_AUTHOR_NAME: "test",
      GIT_AUTHOR_EMAIL: "test@example.invalid",
      GIT_COMMITTER_NAME: "test",
      GIT_COMMITTER_EMAIL: "test@example.invalid",
    };
    const git = (...args: string[]) =>
      expect(spawnSync("git", args, { cwd: root, env }).status).toBe(0);
    const config = (stll: unknown) =>
      JSON.stringify({
        jsPlugins: [path.join(import.meta.dir, "bun-test-hygiene.ts")],
        rules: { [FOCUS_RULE]: "error" },
        settings: { stll },
      });
    try {
      git("init", "-q", "-b", "main");
      mkdirSync(path.join(root, "sub"));
      writeFileSync(
        path.join(root, ".oxlintrc.json"),
        config(baselineSettings.stll),
      );
      writeFileSync(
        path.join(root, "sub/.oxlintrc.json"),
        config({
          ...baselineSettings.stll,
          changedLines: { rules: [FOCUS_RULE], base: "main" },
        }),
      );
      writeFileSync(
        path.join(root, "a.test.ts"),
        `${header}test("a", () => {});\n`,
      );
      writeFileSync(path.join(root, "sub/b.test.ts"), focused(1));
      writeFileSync(
        path.join(root, "baseline.json"),
        JSON.stringify([row(FOCUS_RULE, "sub/b.test.ts", 1)]),
      );
      git("add", ".");
      git("commit", "-q", "-m", "base");
      // A new hit on a changed line, next to the one the row keeps.
      writeFileSync(path.join(root, "sub/b.test.ts"), focused(2));
      // `a.test.ts` first reads the baseline under the root config alone.
      const result = spawnSync(
        process.execPath,
        [
          "--bun",
          path.join(repositoryRoot, "node_modules/.bin/oxlint"),
          "--format",
          "json",
          "a.test.ts",
          "sub/b.test.ts",
        ],
        { cwd: root, encoding: "utf8" },
      );
      expect(result.status).toBe(1);
      expect(result.stdout).toContain(
        "which settings.stll.changedLines also scopes: keep one",
      );
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("a missing, malformed or conflicting baseline fails the run", () => {
    const failures: [Record<string, string>, unknown, string][] = [
      [{}, baselineSettings, "Lint baseline baseline.json does not exist"],
      [{ "baseline.json": "{" }, baselineSettings, "is not valid JSON"],
      [
        { "baseline.json": JSON.stringify([row(FOCUS_RULE, "gone.ts", 1)]) },
        baselineSettings,
        "names gone.ts, which does not exist",
      ],
      [
        {
          "baseline.json": JSON.stringify([
            row("bun-test-hygiene/no-such-rule", "a.test.ts", 1),
          ]),
        },
        baselineSettings,
        "names bun-test-hygiene/no-such-rule, which bun-test-hygiene does not define",
      ],
      [
        {
          "baseline.json": JSON.stringify([row(FOCUS_RULE, "a.test.ts", 1)]),
        },
        {
          stll: {
            ...baselineSettings.stll,
            changedLines: { rules: [FOCUS_RULE], base: "main" },
          },
        },
        "which settings.stll.changedLines also scopes",
      ],
    ];
    for (const [files, settings, message] of failures)
      withRepository(
        { ...files, "a.test.ts": focused(1) },
        settings,
        (lint) => {
          const result = lint();
          expect(result.status).not.toBe(0);
          expect(result.output).toContain(message);
        },
      );
  });
});
