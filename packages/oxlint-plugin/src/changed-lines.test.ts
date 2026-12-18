import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  changedLinesScopeAllows,
  mapChangedLines,
  parseChangedLines,
  readChangedLines,
  readChangedLinesSettings,
} from "./changed-lines.ts";

const lines = (diff: string) =>
  Object.fromEntries(
    [...parseChangedLines(diff)].map(([file, numbers]) => [file, [...numbers]]),
  );

describe("parseChangedLines", () => {
  test("collects new-side lines per file, with and without counts", () => {
    const diff = [
      "diff --git a/src/a.ts b/src/a.ts",
      "--- a/src/a.ts",
      "+++ b/src/a.ts",
      "@@ -2 +2 @@ context",
      "-old",
      "+new",
      "@@ -9,0 +10,3 @@",
      "diff --git a/b.ts b/b.ts",
      "--- a/b.ts",
      "+++ b/b.ts",
      "@@ -4,2 +3,0 @@",
    ].join("\n");
    expect(lines(diff)).toEqual({ "src/a.ts": [2, 10, 11, 12], "b.ts": [] });
  });

  test("a deleted file contributes no lines", () => {
    const diff = [
      "diff --git a/gone.ts b/gone.ts",
      "--- a/gone.ts",
      "+++ /dev/null",
      "@@ -1,3 +0,0 @@",
    ].join("\n");
    expect(lines(diff)).toEqual({});
  });

  test("decodes C-quoted paths", () => {
    const diff = [
      'diff --git "a/tab\\there.ts" "b/tab\\there.ts"',
      '+++ "b/tab\\there.ts"',
      "@@ -0,0 +1 @@",
      'diff --git "a/\\303\\251t\\303\\251.ts" "b/\\303\\251t\\303\\251.ts"',
      '+++ "b/\\303\\251t\\303\\251.ts"',
      "@@ -0,0 +1 @@",
    ].join("\n");
    expect(lines(diff)).toEqual({ "tab\there.ts": [1], "été.ts": [1] });
  });

  test("an unreadable hunk header fails instead of dropping lines", () => {
    expect(() =>
      parseChangedLines("diff --git a/a.ts b/a.ts\n+++ b/a.ts\n@@ garbage @@"),
    ).toThrow("Unreadable hunk header");
  });

  test("an added line starting with '++ ' is not a file header", () => {
    const diff = [
      "diff --git a/a.ts b/a.ts",
      "--- a/a.ts",
      "+++ b/a.ts",
      "@@ -0,0 +1,2 @@",
      "+++ b/other.ts",
      "+++ /dev/null",
      "@@ -7 +8 @@",
      "-old",
      "+new",
    ].join("\n");
    expect(lines(diff)).toEqual({ "a.ts": [1, 2, 8] });
  });

  test("reads a diff with CRLF line endings", () => {
    const diff = [
      "diff --git a/a.ts b/a.ts",
      "--- a/a.ts",
      "+++ b/a.ts",
      "@@ -0,0 +3,2 @@",
      "+one",
      "+two",
    ].join("\r\n");
    expect(lines(diff)).toEqual({ "a.ts": [3, 4] });
  });
});

describe("readChangedLinesSettings", () => {
  test("absent settings leave every rule on full scope", () => {
    expect(readChangedLinesSettings({})).toBeUndefined();
    expect(readChangedLinesSettings({ stll: {} })).toBeUndefined();
  });

  test("malformed settings fail closed", () => {
    for (const changedLines of [
      "rule",
      {},
      { rules: [] },
      { rules: ["a/b"], base: "" },
      { rules: ["a/b"], base: "--all" },
      { rules: ["a/b"], alwaysEnforce: "fixtures/" },
      { rules: ["a/b"], expiresAt: "2027-01-01" },
    ])
      expect(() =>
        readChangedLinesSettings({ stll: { changedLines } }),
      ).toThrow("settings.stll.changedLines");
    expect(() => readChangedLinesSettings({ stll: [] })).toThrow(
      "settings.stll must be an object",
    );
  });
});

const RULE = "plugin/rule";
const ROOT = "/repo";
const scope = ({
  line = 3,
  ...overrides
}: {
  settings?: unknown;
  ruleId?: string;
  filename?: string;
  line?: number;
  env?: Record<string, string>;
}) =>
  changedLinesScopeAllows({
    settings: {
      stll: {
        changedLines: {
          rules: [RULE],
          base: "origin/main",
          alwaysEnforce: ["fixtures/"],
        },
      },
    },
    ruleId: RULE,
    filename: `${ROOT}/src/a.ts`,
    cwd: ROOT,
    line: () => line,
    env: {},
    repositoryRoot: () => ROOT,
    changedLines: ({ base }) => {
      expect(base).toBe(overrides.env?.STLL_LINT_BASE ?? "origin/main");
      return {
        lines: new Map([["src/a.ts", new Set([3])]]),
        untracked: new Set(["src/new.ts"]),
      };
    },
    ...overrides,
  });

describe("changedLinesScopeAllows", () => {
  test("a listed rule reports only on changed lines", () => {
    expect(scope({ line: 3 })).toBe(true);
    expect(scope({ line: 4 })).toBe(false);
    expect(scope({ filename: `${ROOT}/src/unchanged.ts` })).toBe(false);
  });

  test("unlisted rules, untracked files, prefixes and outside files keep full scope", () => {
    expect(scope({ ruleId: "plugin/other", line: 4 })).toBe(true);
    expect(scope({ settings: {}, line: 4 })).toBe(true);
    expect(scope({ filename: `${ROOT}/src/new.ts`, line: 99 })).toBe(true);
    expect(scope({ filename: `${ROOT}/fixtures/x.ts`, line: 99 })).toBe(true);
    expect(scope({ filename: "/elsewhere/x.ts", line: 99 })).toBe(true);
  });

  test("the environment overrides the base and widens the scope", () => {
    expect(scope({ env: { STLL_LINT_BASE: "upstream/main" } })).toBe(true);
    expect(scope({ env: { STLL_LINT_FULL_SCOPE: "all" }, line: 4 })).toBe(true);
    expect(scope({ env: { STLL_LINT_FULL_SCOPE: RULE }, line: 4 })).toBe(true);
    expect(() =>
      scope({ env: { STLL_LINT_FULL_SCOPE: "plugin/unknown" } }),
    ).toThrow("STLL_LINT_FULL_SCOPE names no rule");
    expect(() => scope({ env: { STLL_LINT_BASE: "--all" } })).toThrow(
      'STLL_LINT_BASE must be a git ref, not starting with "-"',
    );
  });

  test("a missing base fails closed", () => {
    expect(() =>
      scope({ settings: { stll: { changedLines: { rules: [RULE] } } } }),
    ).toThrow("needs a base");
  });
});

// A fresh repository, isolated from the machine's git configuration.
const gitEnv = {
  ...process.env,
  GIT_CONFIG_GLOBAL: "/dev/null",
  GIT_CONFIG_NOSYSTEM: "1",
  GIT_AUTHOR_NAME: "test",
  GIT_AUTHOR_EMAIL: "test@example.invalid",
  GIT_COMMITTER_NAME: "test",
  GIT_COMMITTER_EMAIL: "test@example.invalid",
};
const git = (cwd: string, ...args: string[]) => {
  const result = spawnSync("git", args, { cwd, env: gitEnv, encoding: "utf8" });
  expect(result.stderr).not.toContain("fatal");
  expect(result.status).toBe(0);
};

const withRepository = (run: (root: string) => void) => {
  const root = mkdtempSync(path.join(tmpdir(), "changed-lines-"));
  try {
    git(root, "init", "-q", "-b", "main");
    run(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

describe("readChangedLines", () => {
  test("reads committed, uncommitted and untracked changes since the merge base", () => {
    withRepository((root) => {
      writeFileSync(path.join(root, "a.ts"), "1\n2\n3\n4\n");
      writeFileSync(path.join(root, "gone.ts"), "x\n");
      git(root, "add", ".");
      git(root, "commit", "-q", "-m", "base");
      git(root, "branch", "base");
      writeFileSync(path.join(root, "a.ts"), "1\ntwo\n3\n4\n");
      git(root, "rm", "-q", "gone.ts");
      git(root, "commit", "-q", "-am", "edit");
      writeFileSync(path.join(root, "a.ts"), "1\ntwo\n3\n4\nfive\n");
      writeFileSync(path.join(root, "new.ts"), "n\n");

      const changes = readChangedLines({ root, base: "base" });

      expect(Object.fromEntries(changes.lines)).toEqual({
        "a.ts": new Set([2, 5]),
      });
      expect([...changes.untracked]).toEqual(["new.ts"]);
    });
  });

  test("reads paths with spaces, quotes and non-ASCII characters", () => {
    withRepository((root) => {
      const names = [
        "space name.ts",
        "\u017elutý.ts",
        'sp ace"quote.ts',
        'q"uote.ts',
      ];
      for (const name of names) writeFileSync(path.join(root, name), "1\n2\n");
      git(root, "add", ".");
      git(root, "commit", "-q", "-m", "base");
      git(root, "branch", "base");
      for (const name of names)
        writeFileSync(path.join(root, name), "1\ntwo\n");

      const changes = readChangedLines({ root, base: "base" });

      expect(Object.fromEntries(changes.lines)).toEqual(
        Object.fromEntries(names.map((name) => [name, new Set([2])])),
      );
    });
  });

  test("a diff path that names no file fails closed", () => {
    withRepository((root) => {
      writeFileSync(path.join(root, "a.ts"), "1\n");
      const diff = (file: string) =>
        `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n@@ -1 +1 @@\n`;
      expect(Object.fromEntries(mapChangedLines(root, diff("a.ts")))).toEqual({
        "a.ts": new Set([1]),
      });
      expect(() => mapChangedLines(root, diff("missing.ts"))).toThrow(
        'read "missing.ts" from git diff, but no such file exists',
      );
    });
  });

  test("a base without a merge base fails closed with what to fetch", () => {
    withRepository((root) => {
      writeFileSync(path.join(root, "a.ts"), "1\n");
      git(root, "add", ".");
      git(root, "commit", "-q", "-m", "only");
      expect(() => readChangedLines({ root, base: "origin/main" })).toThrow(
        "Fetch origin/main with its history",
      );
    });
  });
});

describe("definePlugin under oxlint", () => {
  const repositoryRoot = path.resolve(import.meta.dir, "../../..");
  const lint = (root: string, env: Record<string, string> = {}) => {
    const result = spawnSync(
      process.execPath,
      [
        "--bun",
        path.join(repositoryRoot, "node_modules/.bin/oxlint"),
        "-c",
        ".oxlintrc.json",
        "--format",
        "json",
        "focus.test.ts",
      ],
      { cwd: root, env: { ...gitEnv, ...env }, encoding: "utf8" },
    );
    const report: unknown = JSON.parse(result.stdout);
    expect(report).toMatchObject({ diagnostics: expect.any(Array) });
    return [...result.stdout.matchAll(/"line": (\d+)/gu)].map(([, line]) =>
      Number(line),
    );
  };

  test("a rule listed in settings.stll.changedLines reports only changed lines", () => {
    withRepository((root) => {
      writeFileSync(
        path.join(root, ".oxlintrc.json"),
        JSON.stringify({
          jsPlugins: [path.join(import.meta.dir, "bun-test-hygiene.ts")],
          rules: { "bun-test-hygiene/no-focused-tests": "error" },
          settings: {
            stll: {
              changedLines: {
                rules: ["bun-test-hygiene/no-focused-tests"],
                base: "base",
              },
            },
          },
        }),
      );
      const header = 'import { test } from "bun:test";\n';
      writeFileSync(
        path.join(root, "focus.test.ts"),
        `${header}test.only("old", () => {});\n`,
      );
      git(root, "add", ".");
      git(root, "commit", "-q", "-m", "base");
      git(root, "branch", "base");
      writeFileSync(
        path.join(root, "focus.test.ts"),
        `${header}test.only("old", () => {});\ntest.only("new", () => {});\n`,
      );

      expect(lint(root)).toEqual([3]);
      expect(lint(root, { STLL_LINT_FULL_SCOPE: "all" })).toEqual([2, 3]);
    });
  });
});
