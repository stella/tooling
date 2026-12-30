import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

const CLI = path.join(import.meta.dir, "baseline-cli.ts");
const FOCUS_RULE = "bun-test-hygiene/no-focused-tests";
const TITLE_RULE = "bun-test-hygiene/no-identical-title";
const REASON = "Focused while the suite is split; tracked for removal.";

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

type Row = { rule: string; file: string; count: number; reason: string };
const row = (rule: string, file: string, count: number, reason = REASON) => ({
  rule,
  file,
  count,
  reason,
});

type Config = {
  rules?: Record<string, string>;
  overrides?: { files: string[]; rules: Record<string, string> }[];
  /** The baseline path the config names. */
  baselineFile?: string;
  /** `.oxlintrc.json`, or a module default export in `oxlint.config.ts`. */
  format?: "json" | "module";
};

const focused = 'import { test } from "bun:test";\ntest.only("a", () => {});\n';

type Repository = {
  root: string;
  write: (file: string, text: string) => void;
  baseline: (rows: Row[], file?: string) => void;
  config: (config: Config) => void;
  commit: () => void;
  check: (...flags: string[]) => { status: number | null; output: string };
};

const withRepository = (run: (repository: Repository) => void) => {
  const root = mkdtempSync(path.join(tmpdir(), "baseline-cli-"));
  try {
    git(root, "init", "-q", "-b", "main");
    writeFileSync(path.join(root, "package.json"), "{}\n");
    const write = (file: string, text: string) =>
      writeFileSync(path.join(root, file), text);
    run({
      root,
      write,
      baseline: (rows, file = "baseline.json") =>
        write(file, JSON.stringify(rows)),
      config: ({
        rules = { [FOCUS_RULE]: "error" },
        overrides = [],
        baselineFile = "baseline.json",
        format = "json",
      }) => {
        const config = JSON.stringify({
          jsPlugins: [path.join(import.meta.dir, "bun-test-hygiene.ts")],
          rules,
          overrides,
          settings: { stll: { baseline: { file: baselineFile } } },
        });
        rmSync(path.join(root, ".oxlintrc.json"), { force: true });
        rmSync(path.join(root, "oxlint.config.ts"), { force: true });
        if (format === "json") write(".oxlintrc.json", config);
        else write("oxlint.config.ts", `export default ${config};\n`);
      },
      commit: () => {
        git(root, "add", ".");
        git(root, "commit", "-q", "-m", "change");
      },
      check: (...flags) => {
        const result = spawnSync(
          process.execPath,
          [CLI, "check", "--base", "base", ...flags],
          { cwd: root, env: gitEnv, encoding: "utf8" },
        );
        return { status: result.status, output: result.stdout + result.stderr };
      },
    });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

// A base commit with one focused test kept by a row, on branch `base`.
const withBase = (run: (repository: Repository) => void) =>
  withRepository((repository) => {
    repository.write("a.test.ts", focused);
    repository.write("b.test.ts", focused);
    repository.config({});
    repository.baseline([row(FOCUS_RULE, "a.test.ts", 1)]);
    repository.commit();
    git(repository.root, "branch", "base");
    run(repository);
  });

describe("stll-lint-baseline check", () => {
  test("an unchanged or lowered baseline passes", () => {
    withBase(({ check, baseline, write }) => {
      expect(check()).toMatchObject({ status: 0 });
      write("a.test.ts", 'import { test } from "bun:test";\n');
      baseline([]);
      expect(check()).toMatchObject({ status: 0 });
    });
  });

  test("a new row fails unless the run allows increases", () => {
    withBase(({ check, baseline }) => {
      baseline([
        row(FOCUS_RULE, "a.test.ts", 1),
        row(FOCUS_RULE, "b.test.ts", 1),
      ]);
      const failed = check();
      expect(failed.status).toBe(1);
      expect(failed.output).toContain(
        `${FOCUS_RULE} b.test.ts: the row is new since the merge base`,
      );
      expect(check("--allow-increase")).toMatchObject({ status: 0 });
    });
  });

  test("a raised count needs the allowance and a changed reason", () => {
    withBase(({ check, baseline }) => {
      baseline([row(FOCUS_RULE, "a.test.ts", 2)]);
      expect(check().output).toContain("rose from 1 to 2 since the merge base");
      expect(check().status).toBe(1);
      const sameReason = check("--allow-increase");
      expect(sameReason.status).toBe(1);
      expect(sameReason.output).toContain("with an unchanged reason");
      baseline([
        row(
          FOCUS_RULE,
          "a.test.ts",
          2,
          "A second focused case joins the split.",
        ),
      ]);
      expect(check()).toMatchObject({ status: 1 });
      expect(check("--allow-increase")).toMatchObject({ status: 0 });
    });
  });

  test("a reason changed only in whitespace is unchanged", () => {
    withBase(({ check, baseline }) => {
      baseline([
        row(FOCUS_RULE, "a.test.ts", 2, `  ${REASON.replaceAll(" ", "\n  ")} `),
      ]);
      const result = check("--allow-increase");
      expect(result.status).toBe(1);
      expect(result.output).toContain("with an unchanged reason");
    });
  });

  for (const format of ["json", "module"] as const)
    test(`a moved baseline keeps its rows from the merge base (${format} config)`, () => {
      withRepository(({ root, check, config, baseline, write, commit }) => {
        write("a.test.ts", focused);
        config({ format });
        baseline([row(FOCUS_RULE, "a.test.ts", 1)]);
        commit();
        git(root, "branch", "base");
        rmSync(path.join(root, "baseline.json"));
        mkdirSync(path.join(root, "lint"));
        config({ format, baselineFile: "lint/baseline.json" });
        baseline([row(FOCUS_RULE, "a.test.ts", 1)], "lint/baseline.json");
        expect(check()).toMatchObject({ status: 0 });
        baseline([row(FOCUS_RULE, "a.test.ts", 2)], "lint/baseline.json");
        const raised = check("--allow-increase");
        expect(raised.status).toBe(1);
        expect(raised.output).toContain(
          "rose from 1 to 2 since the merge base with an unchanged reason",
        );
        expect(
          readdirSync(root).filter((file) =>
            file.startsWith(".stll-lint-baseline"),
          ),
        ).toEqual([]);
      });
    });

  test("a module config is read without running it", () => {
    withBase(({ root, check, write }) => {
      write("lint-settings.ts", 'export const file = "baseline.json";\n');
      rmSync(path.join(root, ".oxlintrc.json"));
      write(
        "oxlint.config.ts",
        [
          'import { file } from "./lint-settings.ts";',
          `export default { jsPlugins: [${JSON.stringify(path.join(import.meta.dir, "bun-test-hygiene.ts"))}], rules: { "${FOCUS_RULE}": "error" }, settings: { stll: { baseline: { file } } } };`,
        ].join("\n"),
      );
      const result = check();
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "oxlint.config.ts: settings.stll.baseline.file is not a string literal",
      );
      expect(
        readdirSync(root).filter((file) => file.startsWith(".stll-lint")),
      ).toEqual([]);
    });
  });

  test("a config the merge base lacks adopts nothing while another names a baseline", () => {
    withBase(({ root, check, baseline, write }) => {
      mkdirSync(path.join(root, "lint"));
      write(
        "lint/oxlint.json",
        JSON.stringify({
          jsPlugins: [path.join(import.meta.dir, "bun-test-hygiene.ts")],
          rules: { [FOCUS_RULE]: "error" },
          settings: { stll: { baseline: { file: "baseline.json" } } },
        }),
      );
      baseline([row(FOCUS_RULE, "a.test.ts", 2, "A raised count.")]);
      const result = check("--config", "lint/oxlint.json", "--allow-increase");
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        "At the merge base, .oxlintrc.json names a baseline but lint/oxlint.json does not",
      );
    });
  });

  test("a merge base whose baseline is missing fails closed", () => {
    withRepository(({ root, check, config, baseline, write, commit }) => {
      write("a.test.ts", focused);
      config({});
      commit();
      git(root, "branch", "base");
      baseline([row(FOCUS_RULE, "a.test.ts", 1)]);
      const result = check("--allow-increase");
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        ".oxlintrc.json at the merge base names the baseline baseline.json, which does not exist there",
      );
    });
  });

  test("paths and refs that read as options are refused", () => {
    withBase(({ root, check, baseline, write, commit }) => {
      write("--silent", focused);
      commit();
      baseline([
        row(FOCUS_RULE, "--silent", 1),
        row(FOCUS_RULE, "a.test.ts", 1),
      ]);
      const dashed = check("--allow-increase");
      expect(dashed.status).toBe(1);
      expect(dashed.output).toContain(
        'row 1 needs a repository-relative file, not starting with "-"',
      );
      baseline([row(FOCUS_RULE, "a.test.ts", 1)]);
      const ref = spawnSync(
        process.execPath,
        [CLI, "check", "--base", "--all"],
        { cwd: root, env: gitEnv, encoding: "utf8" },
      );
      expect(ref.status).toBe(1);
      expect(ref.stderr).toContain(
        '--base needs a value not starting with "-"',
      );
    });
  });

  test("a baseline added in this diff counts every row as new", () => {
    withRepository(({ root, check, config, baseline, write, commit }) => {
      write("a.test.ts", focused);
      write(".oxlintrc.json", JSON.stringify({ rules: {} }));
      commit();
      config({});
      git(root, "branch", "base");
      baseline([row(FOCUS_RULE, "a.test.ts", 1)]);
      expect(check().output).toContain("is new since the merge base");
      expect(check("--allow-increase")).toMatchObject({ status: 0 });
    });
  });

  test("a row whose rule does not run on its file fails", () => {
    withBase(({ check, config, baseline }) => {
      baseline([
        row(FOCUS_RULE, "a.test.ts", 1),
        row(TITLE_RULE, "b.test.ts", 1),
      ]);
      const off = check("--allow-increase");
      expect(off.status).toBe(1);
      expect(off.output).toContain(
        `${TITLE_RULE} b.test.ts: the oxlint config does not run this rule on this file`,
      );
      expect(off.output).not.toContain(`${FOCUS_RULE} a.test.ts`);

      config({
        overrides: [{ files: ["a.*"], rules: { [TITLE_RULE]: "error" } }],
      });
      expect(check("--allow-increase").output).toContain(
        `${TITLE_RULE} b.test.ts: the oxlint config does not run this rule`,
      );

      config({
        overrides: [{ files: ["b.*"], rules: { [TITLE_RULE]: "error" } }],
      });
      expect(check("--allow-increase")).toMatchObject({ status: 0 });

      config({
        rules: { [FOCUS_RULE]: "off" },
        overrides: [{ files: ["b.*"], rules: { [TITLE_RULE]: "error" } }],
      });
      expect(check("--allow-increase").output).toContain(
        `${FOCUS_RULE} a.test.ts: the oxlint config does not run this rule`,
      );
    });
  });

  test("a rule that reads another baseline through a nested config fails", () => {
    withBase(({ root, check, baseline, write }) => {
      mkdirSync(path.join(root, "nested"));
      write("nested/c.test.ts", focused);
      write("nested/other.json", "[]");
      write(
        "nested/.oxlintrc.json",
        JSON.stringify({
          jsPlugins: [path.join(import.meta.dir, "bun-test-hygiene.ts")],
          rules: { [FOCUS_RULE]: "error" },
          settings: { stll: { baseline: { file: "nested/other.json" } } },
        }),
      );
      baseline([
        row(FOCUS_RULE, "a.test.ts", 1),
        row(FOCUS_RULE, "nested/c.test.ts", 1),
      ]);
      const result = check("--allow-increase");
      expect(result.status).toBe(1);
      expect(result.output).toContain(
        `${FOCUS_RULE} nested/c.test.ts: the rule reads nested/other.json there, not baseline.json`,
      );
    });
  });

  test("a missing merge base, setting or file fails with what to do", () => {
    withBase(({ root, check, write }) => {
      const result = spawnSync(
        process.execPath,
        [CLI, "check", "--base", "origin/main"],
        { cwd: root, env: gitEnv, encoding: "utf8" },
      );
      expect(result.status).toBe(1);
      expect(result.stderr).toContain("Fetch origin/main with its history");

      rmSync(path.join(root, "baseline.json"));
      expect(check().output).toContain(
        "Lint baseline baseline.json does not exist",
      );

      write(".oxlintrc.json", JSON.stringify({ rules: {} }));
      expect(check().output).toContain(
        ".oxlintrc.json sets no settings.stll.baseline",
      );
    });
  });

  test("--file checks shrink-only counts without reading an oxlint config", () => {
    withBase(({ root, write }) => {
      const checkFile = (file: string, ...extra: string[]) => {
        const result = spawnSync(
          process.execPath,
          [CLI, "check", "--base", "main", "--file", file, ...extra],
          { cwd: root, env: gitEnv, encoding: "utf8" },
        );
        return {
          status: result.status,
          output: result.stdout + result.stderr,
        };
      };

      // Existing baseline file: lowering or removing a row passes; raising fails.
      write("baseline.json", JSON.stringify([row(FOCUS_RULE, "a.test.ts", 1)]));
      expect(checkFile("baseline.json")).toMatchObject({ status: 0 });
      write("baseline.json", "[]");
      expect(checkFile("baseline.json")).toMatchObject({ status: 0 });
      write("baseline.json", JSON.stringify([row(FOCUS_RULE, "a.test.ts", 3)]));
      expect(checkFile("baseline.json").status).toBe(1);
      expect(checkFile("baseline.json", "--allow-increase").status).toBe(1);
      write(
        "baseline.json",
        JSON.stringify([
          row(FOCUS_RULE, "a.test.ts", 3, "Added one case during migration."),
        ]),
      );
      expect(checkFile("baseline.json", "--allow-increase")).toMatchObject({
        status: 0,
      });

      // New baseline file on the branch (first adoption): fails without
      // --allow-increase, passes with --allow-increase (each row has a reason).
      write(
        "ui-baseline.json",
        JSON.stringify([row(FOCUS_RULE, "a.test.ts", 2)]),
      );
      expect(checkFile("ui-baseline.json").status).toBe(1);
      expect(checkFile("ui-baseline.json", "--allow-increase")).toMatchObject({
        status: 0,
      });
    });
  });

  test("usage errors name the command line", () => {
    const result = spawnSync(process.execPath, [CLI, "check"], {
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("usage: stll-lint-baseline check --base");
  });
});
