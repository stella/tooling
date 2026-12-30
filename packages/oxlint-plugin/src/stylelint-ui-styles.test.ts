import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import postcssHtml from "postcss-html";
import stylelint from "stylelint";

import {
  checkStylelintBaseline,
  createUiStylesStylelintConfig,
  STYLELINT_RULE_NAMES,
  type StylelintJsonFileResult,
  uiStylesStylelintPlugins,
} from "./stylelint-ui-styles.ts";

const BASELINE_CLI = path.resolve(import.meta.dirname, "baseline-cli.ts");
const STYLELINT_BIN = path.resolve(
  import.meta.dirname,
  "../node_modules/.bin/stylelint",
);
const STYLELINT_DIST_MOD = path.resolve(
  import.meta.dirname,
  "../dist/stylelint-ui-styles.mjs",
);

describe("createUiStylesStylelintConfig and stll/* Stylelint plugins", () => {
  test("each stll/* rule reports raw values and allows tokens under real Stylelint 18.3", async () => {
    const config = createUiStylesStylelintConfig();
    const css = [
      ".bad-backdrop { backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(4px); }",
      ".ok-backdrop { backdrop-filter: none; }",
      ".bad-shadow { box-shadow: 0 4px 12px rgb(0 0 0 / 12%); }",
      ".ok-shadow { box-shadow: var(--a), var(--b); }",
      ".ok-shadow-none { box-shadow: none !important; }",
      ".bad-font { font-size: 13px; }",
      ".ok-font { font-size: var(--text-sm); }",
      ".bad-ease { transition: opacity 150ms cubic-bezier(0.22, 1, 0.36, 1); }",
      ".ok-ease { transition: opacity 150ms ease-out; }",
    ].join("\n");

    const { results } = await stylelint.lint({ code: css, config });
    const warnings = results[0]?.warnings ?? [];
    expect(new Set(warnings.map((w) => w.rule))).toEqual(
      new Set(Object.values(STYLELINT_RULE_NAMES)),
    );
    expect(
      new Set(
        uiStylesStylelintPlugins.map((p) =>
          "ruleName" in p ? p.ruleName : p.default?.ruleName,
        ),
      ),
    ).toEqual(new Set(Object.keys(config.rules)));
    expect(warnings.map((w) => [w.rule, w.line])).toEqual([
      [STYLELINT_RULE_NAMES.backdropFilter, 1],
      [STYLELINT_RULE_NAMES.backdropFilter, 1],
      [STYLELINT_RULE_NAMES.shadow, 3],
      [STYLELINT_RULE_NAMES.fontSize, 6],
      [STYLELINT_RULE_NAMES.easing, 8],
    ]);
  });

  test('Stylelint with postcss-html reports inline style="..." attributes in HTML/Astro/Vue templates', async () => {
    const config = {
      ...createUiStylesStylelintConfig(),
      customSyntax: postcssHtml(),
    };
    const { results } = await stylelint.lint({
      code: '<div style="font-size: 13px; box-shadow: 0 2px 4px black;"></div>',
      config,
    });
    const warnings = results[0]?.warnings ?? [];
    expect(warnings.map((w) => w.rule).toSorted()).toEqual([
      STYLELINT_RULE_NAMES.shadow,
      STYLELINT_RULE_NAMES.fontSize,
    ]);
  });

  test("CssSyntaxError cannot be paid for by a baseline row", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "stylelint-syntax-"));
    try {
      const cssFile = path.join(root, "broken.css");
      writeFileSync(cssFile, ".x { font-size: 13px\n");
      writeFileSync(
        path.join(root, "stylelint-baseline.json"),
        JSON.stringify([
          {
            rule: "stylelint/CssSyntaxError",
            file: "broken.css",
            count: 1,
            reason: "Attempt to hide syntax error.",
          },
        ]),
      );
      const { results } = await stylelint.lint({
        files: [cssFile],
        config: createUiStylesStylelintConfig(),
      });
      const findings = checkStylelintBaseline({
        rootDir: root,
        baselineFile: "stylelint-baseline.json",
        results,
      });
      expect(findings.some((f) => f.kind === "parse-error")).toBe(true);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("reportNeedlessDisables reports an unneeded disable comment for a stll/* rule", async () => {
    const config = {
      ...createUiStylesStylelintConfig(),
      reportNeedlessDisables: true,
    };
    const css = [
      "/* stylelint-disable-next-line stll/no-raw-shadow -- unneeded */",
      ".clean { box-shadow: var(--elevation-card); }",
      "/* stylelint-disable-next-line stll/no-raw-shadow -- needed */",
      ".raw { box-shadow: 0 2px 4px black; }",
    ].join("\n");

    const { results, errored } = await stylelint.lint({ code: css, config });
    expect(errored).toBe(true);
    const warnings = results[0]?.warnings ?? [];
    expect(warnings.map((w) => [w.rule, w.line])).toEqual([
      ["--report-needless-disables", 1],
    ]);
  });

  test("warning-level stll/* rule reports a warning and leaves CLI exit code 0", () => {
    const root = mkdtempSync(path.join(tmpdir(), "stylelint-warn-"));
    try {
      writeFileSync(
        path.join(root, "stylelint.config.mjs"),
        `import { uiStylesStylelintPlugins } from ${JSON.stringify(STYLELINT_DIST_MOD)};
export default {
  plugins: [...uiStylesStylelintPlugins],
  rules: {
    "stll/no-raw-shadow": [true, { severity: "warning" }],
  },
};
`,
      );
      writeFileSync(
        path.join(root, "a.css"),
        ".a { box-shadow: 0 2px 4px black; }\n",
      );
      const run = spawnSync(
        STYLELINT_BIN,
        ["--config", "stylelint.config.mjs", "--formatter", "json", "a.css"],
        { cwd: root, encoding: "utf8" },
      );
      expect(run.status).toBe(0);
      const raw = run.stdout.trim() || run.stderr.trim();
      const parsed = JSON.parse(raw) as {
        errored: boolean;
        warnings: { rule: string; severity: string }[];
      }[];
      expect(parsed[0]?.errored).toBe(false);
      expect(parsed[0]?.warnings.map((w) => [w.rule, w.severity])).toEqual([
        [STYLELINT_RULE_NAMES.shadow, "warning"],
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("config uses dedicated stll/* rules so ownerFiles never touch declaration-property-value-disallowed-list", () => {
    const withoutFont = createUiStylesStylelintConfig({ fontSize: false });
    expect(
      "declaration-property-value-disallowed-list" in withoutFont.rules,
    ).toBe(false);
    expect(STYLELINT_RULE_NAMES.fontSize in withoutFont.rules).toBe(false);
    expect(withoutFont.rules[STYLELINT_RULE_NAMES.shadow]).toBe(true);

    const perRule = createUiStylesStylelintConfig({
      ownerFiles: {
        shadow: ["src/theme.css"],
        fontSize: ["src/theme.css"],
        backdropFilter: ["src/glass.css"],
      },
    });
    const themeOverride = perRule.overrides.find((entry) =>
      entry.files.includes("src/theme.css"),
    );
    expect(themeOverride?.rules).toEqual({
      [STYLELINT_RULE_NAMES.shadow]: null,
      [STYLELINT_RULE_NAMES.fontSize]: null,
    });
  });

  test("checkStylelintBaseline enforces counts, unscanned rows, ignored files, and invalidOptionWarnings", () => {
    const root = mkdtempSync(path.join(tmpdir(), "stylelint-baseline-"));
    try {
      writeFileSync(
        path.join(root, "app.css"),
        ".a { box-shadow: 0 2px 4px black; }\n",
      );
      writeFileSync(path.join(root, "other.css"), ".b {}\n");
      writeFileSync(path.join(root, "ignored.css"), ".c {}\n");

      const results = [
        {
          source: path.join(root, "app.css"),
          warnings: [
            { line: 1, rule: STYLELINT_RULE_NAMES.shadow, text: "raw shadow" },
            {
              line: 2,
              rule: STYLELINT_RULE_NAMES.shadow,
              text: "raw shadow 2",
            },
          ],
        },
        {
          source: path.join(root, "ignored.css"),
          ignored: true,
          warnings: [],
        },
      ];

      const writeBaseline = (rows: unknown[]) =>
        writeFileSync(
          path.join(root, "stylelint-baseline.json"),
          JSON.stringify(rows),
        );

      writeBaseline([
        {
          rule: STYLELINT_RULE_NAMES.shadow,
          file: "app.css",
          count: 2,
          reason: "Existing CSS shadows.",
        },
      ]);
      expect(
        checkStylelintBaseline({
          rootDir: root,
          baselineFile: "stylelint-baseline.json",
          results,
        }),
      ).toEqual([]);

      writeBaseline([
        {
          rule: STYLELINT_RULE_NAMES.shadow,
          file: "app.css",
          count: 1,
          reason: "Too low.",
        },
      ]);
      expect(
        checkStylelintBaseline({
          rootDir: root,
          baselineFile: "stylelint-baseline.json",
          results,
        }).map((f) => f.kind),
      ).toEqual(["violation"]);

      writeBaseline([
        {
          rule: STYLELINT_RULE_NAMES.shadow,
          file: "app.css",
          count: 3,
          reason: "Stale.",
        },
      ]);
      expect(
        checkStylelintBaseline({
          rootDir: root,
          baselineFile: "stylelint-baseline.json",
          results,
        }).map((f) => f.kind),
      ).toEqual(["stale-baseline"]);

      writeBaseline([
        {
          rule: STYLELINT_RULE_NAMES.shadow,
          file: "app.css",
          count: 2,
          reason: "Existing.",
        },
        {
          rule: STYLELINT_RULE_NAMES.shadow,
          file: "ignored.css",
          count: 1,
          reason: "Ignored file.",
        },
        {
          rule: STYLELINT_RULE_NAMES.shadow,
          file: "other.css",
          count: 1,
          reason: "Not scanned.",
        },
      ]);
      expect(
        checkStylelintBaseline({
          rootDir: root,
          baselineFile: "stylelint-baseline.json",
          results,
        }).map((f) => [f.file, f.kind]),
      ).toEqual([
        ["ignored.css", "unscanned-baseline"],
        ["other.css", "unscanned-baseline"],
      ]);

      writeBaseline([
        {
          rule: STYLELINT_RULE_NAMES.shadow,
          file: "app.css",
          count: 2,
          reason: "Existing.",
        },
      ]);
      expect(
        checkStylelintBaseline({
          rootDir: root,
          baselineFile: "stylelint-baseline.json",
          results: [
            {
              source: path.join(root, "app.css"),
              invalidOptionWarnings: [{ text: "Unexpected option" }],
              warnings: results[0]!.warnings,
            },
          ],
        }).map((f) => f.kind),
      ).toEqual(["invalid-option"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("stll-lint-baseline check --base --file prevents raising CSS/template baseline counts", () => {
    const root = mkdtempSync(path.join(tmpdir(), "baseline-cli-file-"));
    try {
      const git = (args: string[]) =>
        spawnSync("git", args, {
          cwd: root,
          encoding: "utf8",
          env: {
            ...process.env,
            GIT_CONFIG_GLOBAL: "/dev/null",
            GIT_AUTHOR_NAME: "Test",
            GIT_AUTHOR_EMAIL: "test@example.com",
            GIT_COMMITTER_NAME: "Test",
            GIT_COMMITTER_EMAIL: "test@example.com",
          },
        });
      expect(git(["init", "-q", "-b", "main"]).status).toBe(0);
      writeFileSync(path.join(root, "app.css"), ".a {}\n");
      writeFileSync(
        path.join(root, "stylelint-baseline.json"),
        JSON.stringify([
          {
            rule: STYLELINT_RULE_NAMES.shadow,
            file: "app.css",
            count: 2,
            reason: "Initial shadows.",
          },
        ]),
      );
      expect(git(["add", "."]).status).toBe(0);
      expect(git(["commit", "-q", "-m", "init"]).status).toBe(0);

      const runCheck = (extra: string[] = []) =>
        spawnSync(
          process.execPath,
          [
            BASELINE_CLI,
            "check",
            "--base",
            "main",
            "--file",
            "stylelint-baseline.json",
            ...extra,
          ],
          { cwd: root, encoding: "utf8" },
        );

      writeFileSync(
        path.join(root, "stylelint-baseline.json"),
        JSON.stringify([
          {
            rule: STYLELINT_RULE_NAMES.shadow,
            file: "app.css",
            count: 1,
            reason: "Initial shadows.",
          },
        ]),
      );
      expect(runCheck().status).toBe(0);

      writeFileSync(
        path.join(root, "stylelint-baseline.json"),
        JSON.stringify([
          {
            rule: STYLELINT_RULE_NAMES.shadow,
            file: "app.css",
            count: 3,
            reason: "Initial shadows.",
          },
        ]),
      );
      expect(runCheck().status).toBe(1);
      expect(runCheck(["--allow-increase"]).status).toBe(1);

      writeFileSync(
        path.join(root, "stylelint-baseline.json"),
        JSON.stringify([
          {
            rule: STYLELINT_RULE_NAMES.shadow,
            file: "app.css",
            count: 3,
            reason: "Added temporary elevation during migration.",
          },
        ]),
      );
      expect(runCheck(["--allow-increase"]).status).toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("Unknown rule from Stylelint without plugin and inactive stll/* rules never look clean", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "stylelint-unknown-rule-"));
    try {
      writeFileSync(
        path.join(root, "app.css"),
        ".a { box-shadow: 0 2px 4px rgba(0, 0, 0, 0.2); }\n",
      );
      writeFileSync(
        path.join(root, "stylelint-baseline.json"),
        JSON.stringify([
          {
            rule: STYLELINT_RULE_NAMES.shadow,
            file: "app.css",
            count: 1,
            reason: "Existing shadow.",
          },
        ]),
      );

      // Run real Stylelint with the stll/* rule configured but without loading the plugin.
      const missingPluginRun = await stylelint.lint({
        files: [path.join(root, "app.css")],
        config: {
          rules: { [STYLELINT_RULE_NAMES.shadow]: true },
        },
        formatter: "json",
      });
      const missingPluginJson = JSON.parse(
        missingPluginRun.report,
      ) as StylelintJsonFileResult[];
      const missingPluginFindings = checkStylelintBaseline({
        rootDir: root,
        baselineFile: "stylelint-baseline.json",
        results: missingPluginJson,
      });
      expect(missingPluginFindings.map((f) => f.kind)).toEqual([
        "invalid-option",
        "stale-baseline",
      ]);
      expect(missingPluginFindings[0]?.text).toMatch(/^Unknown rule\b/iu);

      // Run real Stylelint with no stll/* rules active at all: baseline row must not look clean.
      const inactiveRun = await stylelint.lint({
        files: [path.join(root, "app.css")],
        config: { rules: {} },
        formatter: "json",
      });
      const inactiveJson = JSON.parse(
        inactiveRun.report,
      ) as StylelintJsonFileResult[];
      const inactiveFindings = checkStylelintBaseline({
        rootDir: root,
        baselineFile: "stylelint-baseline.json",
        results: inactiveJson,
      });
      expect(inactiveFindings.map((f) => f.kind)).toEqual(["stale-baseline"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("normalizes relative/backslash paths and rejects repeated sources as an unconditional error", () => {
    const root = mkdtempSync(path.join(tmpdir(), "stylelint-norm-"));
    try {
      writeFileSync(path.join(root, "app.css"), ".a {}\n");
      writeFileSync(
        path.join(root, "stylelint-baseline.json"),
        JSON.stringify([
          {
            rule: STYLELINT_RULE_NAMES.shadow,
            file: "app.css",
            count: 1,
            reason: "Existing shadow.",
          },
        ]),
      );

      // Single entry with ./ prefix normalizes to app.css and matches the row.
      expect(
        checkStylelintBaseline({
          rootDir: root,
          baselineFile: "stylelint-baseline.json",
          results: [
            {
              source: "./app.css",
              warnings: [
                {
                  line: 1,
                  rule: STYLELINT_RULE_NAMES.shadow,
                  text: "raw shadow",
                },
              ],
            },
          ],
        }),
      ).toEqual([]);

      // Repeated source (even with different path spelling) is an unconditional error.
      const duplicateFindings = checkStylelintBaseline({
        rootDir: root,
        baselineFile: "stylelint-baseline.json",
        results: [
          {
            source: "./app.css",
            warnings: [
              {
                line: 1,
                rule: STYLELINT_RULE_NAMES.shadow,
                text: "raw shadow",
              },
            ],
          },
          {
            source: ".\\app.css",
            warnings: [
              {
                line: 1,
                rule: STYLELINT_RULE_NAMES.easing,
                text: "raw easing",
              },
            ],
          },
        ],
      });
      expect(duplicateFindings).toEqual([
        {
          rule: "stylelint/invalid-option",
          file: "app.css",
          line: 1,
          text: "app.css appears twice in the results: check one run per row file.",
          kind: "invalid-option",
        },
      ]);

      const cfg = createUiStylesStylelintConfig({
        ownerFiles: ["./src\\tokens.css"],
      });
      expect(cfg.overrides[0]?.files).toEqual(["src/tokens.css"]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
