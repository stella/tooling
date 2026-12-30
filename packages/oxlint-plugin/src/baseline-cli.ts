#!/usr/bin/env node
// stll-lint-baseline check --base <ref> [--config <path>] [--allow-increase]
//
// Enforces the two properties the lint run cannot see on its own:
// - The baseline only shrinks. A row added since the merge base with <ref>,
//   or a count raised since then, fails unless the run passes
//   --allow-increase and the row's reason differs from the base's beyond
//   whitespace (a new row's reason always does), so every increase carries a
//   stated reason in the same diff. The base rows come from the baseline the
//   merge base's own config names, so moving the file keeps its history.
//   Both configs are read without running them (see config-baseline.ts).
// - Every row's rule runs on its file. The check lints the baseline's files
//   with the repository's oxlint config while the plugin reports a probe per
//   rule and file (see BASELINE_PROBE_ENV), so overrides, ignores and nested
//   configs resolve exactly as in the real run. A row whose rule never
//   starts on its file can neither fail nor go stale, so it fails here.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import {
  BASELINE_PROBE_ENV,
  BASELINE_PROBE_MESSAGE,
  parseBaselineRows,
} from "./baseline.ts";
import { git, runGit } from "./changed-lines.ts";
import { readConfiguredBaseline } from "./config-baseline.ts";
import { isRecord } from "./rule-options.ts";

const USAGE =
  "usage: stll-lint-baseline check --base <ref> [--config <path> | --file <path>] [--allow-increase]";
const LINT_TIMEOUT_MS = 600_000;

type CheckArguments = {
  base: string;
  config: string | undefined;
  file: string | undefined;
  allowIncrease: boolean;
};

type ParsedArguments = { type: "help" } | ({ type: "check" } & CheckArguments);

const parseArguments = (argv: readonly string[]): ParsedArguments => {
  if (argv.includes("--help") || argv.includes("-h")) return { type: "help" };
  const [command, ...rest] = argv;
  if (command !== "check") throw new Error(USAGE);
  let base: string | undefined;
  let config: string | undefined;
  let file: string | undefined;
  let allowIncrease = false;
  for (let index = 0; index < rest.length; index++) {
    const flag = rest[index];
    if (flag === "--allow-increase") {
      allowIncrease = true;
      continue;
    }
    const value = rest[index + 1];
    if (
      (flag !== "--base" && flag !== "--config" && flag !== "--file") ||
      value === undefined ||
      value === "" ||
      value.startsWith("-")
    )
      throw new Error(
        `${USAGE}\n(${flag} needs a value not starting with "-")`,
      );
    index += 1;
    if (flag === "--base") base = value;
    else if (flag === "--config") config = value;
    else file = value;
  }
  if (base === undefined || (config !== undefined && file !== undefined))
    throw new Error(USAGE);
  return { type: "check", base, config, file, allowIncrease };
};

const repositoryLint = (root: string, config: ConfigFile | undefined) => {
  const configArgs = config === undefined ? [] : ["-c", config.absolute];
  return (args: readonly string[], env: Record<string, string>) => {
    const result = spawnSync(
      "bun",
      ["lint", "--no-script", ...configArgs, ...args],
      {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, ...env },
        maxBuffer: 2 ** 30,
        timeout: LINT_TIMEOUT_MS,
      },
    );
    if (result.error !== undefined)
      throw new Error(`bun lint ${args.join(" ")}: ${result.error.message}`);
    // Diagnostics exit 1; anything else is a configuration or runtime error.
    if (result.status !== 0 && result.status !== 1)
      throw new Error(
        `bun lint ${args.join(" ")} exited ${String(result.status)}: ${result.stderr.trim()}`,
      );
    return result.stdout;
  };
};

const parseJson = (label: string, text: string): unknown => {
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error(`${label} printed no JSON: ${text.slice(0, 500)}`, {
      cause: error,
    });
  }
};

type BaseRows = ReadonlyMap<string, { count: number; reason: string }>;

const rowKey = (rule: string, file: string) => `${rule}\0${file}`;

// Reasons compare by their words: reflowing or padding one states nothing new.
const normalizeReason = (reason: string) =>
  reason.trim().replaceAll(/\s+/gu, " ");

type BaseRowsOptions = {
  root: string;
  base: string;
  /** The config the run uses; the merge base's is found the same way. */
  config: ConfigFile | undefined;
};

// Rows of the baseline the merge base's config names. The merge base adopts
// nothing only when none of its configs names a baseline; a config the run
// reads that is missing or silent there while another names one, and a
// named baseline missing there, fail the check.
const baseRows = ({ root, base, config }: BaseRowsOptions): BaseRows => {
  const merged = runGit(root, ["merge-base", base, "HEAD"]);
  if (merged.type === "failed")
    throw new Error(
      `No merge base between ${base} and HEAD. Fetch ${base} with its history (for example actions/checkout with fetch-depth: 0). (${merged.detail})`,
    );
  const mergeBase = merged.stdout.trim();
  const exists = (file: string) =>
    runGit(root, ["cat-file", "-e", `${mergeBase}:${file}`]).type === "ok";
  // Named as git names it, `<merge base>:<path>`, so the extension stays last.
  const settingAt = (file: string) =>
    readConfiguredBaseline(
      `${mergeBase}:${file}`,
      git(root, ["show", `${mergeBase}:${file}`]),
    );
  const primary =
    config === undefined ? CONFIG_NAMES.find(exists) : config.relative;
  const source =
    primary !== undefined && exists(primary) ? settingAt(primary) : undefined;
  if (source === undefined) {
    const named = [...new Set([...CONFIG_NAMES, ...(primary ? [primary] : [])])]
      .filter((file) => file !== primary && exists(file))
      .filter((file) => settingAt(file) !== undefined);
    if (named.length > 0)
      throw new Error(
        `At the merge base, ${named.join(", ")} names a baseline but ${primary ?? "no config"} does not, so increases cannot be checked. Keep settings.stll.baseline in the config the check reads, or land the move without raising rows.`,
      );
    return new Map();
  }
  if (!exists(source))
    throw new Error(
      `${primary} at the merge base names the baseline ${source}, which does not exist there, so increases cannot be checked against it.`,
    );
  const rows = parseBaselineRows({
    source: `${source} at ${base}`,
    text: git(root, ["show", `${mergeBase}:${source}`]),
    fileExists: () => true,
  });
  return new Map(
    rows.map(({ rule, file, count, reason }) => [
      rowKey(rule, file),
      { count, reason },
    ]),
  );
};

// The config files oxlint finds on its own, in the repository root.
const CONFIG_NAMES = [
  ".oxlintrc.json",
  "oxlint.config.ts",
  "oxlint.config.mts",
  "oxlint.config.js",
  "oxlint.config.mjs",
] as const;

type ConfigFile = {
  absolute: string;
  /** Repository-relative, with "/" separators, as git names it. */
  relative: string;
};

const configFile = (root: string, config: string): ConfigFile => {
  const absolute = path.resolve(root, config);
  const relative = path.relative(root, absolute).replaceAll(path.sep, "/");
  if (relative.startsWith("../") || path.isAbsolute(relative))
    throw new Error(`--config ${config} is outside the repository ${root}`);
  return { absolute, relative };
};

// `oxlint --print-config` drops settings it does not know, so the setting is
// read from the config itself, statically (see config-baseline.ts); the
// probe then confirms that every rule reads the same file.
const configuredBaseline = (
  root: string,
  config: ConfigFile | undefined,
): string => {
  const file =
    config?.absolute ??
    CONFIG_NAMES.map((name) => path.join(root, name)).find((candidate) =>
      existsSync(candidate),
    );
  if (file === undefined)
    throw new Error(
      `No oxlint config in ${root} (${CONFIG_NAMES.join(", ")}): pass --config.`,
    );
  const source = readConfiguredBaseline(
    path.relative(root, file),
    readFileSync(file, "utf8"),
  );
  if (source === undefined)
    throw new Error(
      `${path.relative(root, file)} sets no settings.stll.baseline; nothing to check.`,
    );
  return source;
};

// `plugin(rule)` in Bun's Oxlint-format JSON output.
const PLUGIN_RULE_CODE = /^([^()]+)\(([^()]+)\)$/u;

type Probe = { rule: string; file: string; baseline: string };

const probe = (
  lint: ReturnType<typeof repositoryLint>,
  files: readonly string[],
): Probe[] => {
  const report = parseJson(
    "bun lint --format json",
    lint(["--format", "json", "--", ...files], {
      [BASELINE_PROBE_ENV]: "1",
    }),
  );
  const diagnostics =
    isRecord(report) && Array.isArray(report.diagnostics)
      ? report.diagnostics
      : null;
  if (diagnostics === null)
    throw new Error("bun lint --format json printed no diagnostics list");
  const probes: Probe[] = [];
  const prefix = `${BASELINE_PROBE_MESSAGE} `;
  for (const diagnostic of diagnostics) {
    const message = isRecord(diagnostic) ? diagnostic.message : undefined;
    if (typeof message !== "string" || !message.startsWith(prefix)) continue;
    const code = isRecord(diagnostic) ? diagnostic.code : undefined;
    const filename = isRecord(diagnostic) ? diagnostic.filename : undefined;
    const match = typeof code === "string" ? PLUGIN_RULE_CODE.exec(code) : null;
    if (match === null || typeof filename !== "string")
      throw new Error(
        `Unreadable probe diagnostic: ${JSON.stringify(diagnostic)}`,
      );
    probes.push({
      rule: `${match[1]}/${match[2]}`,
      file: filename.replaceAll("\\", "/"),
      baseline: message.slice(prefix.length),
    });
  }
  return probes;
};

const baseRowsFromFile = (
  root: string,
  base: string,
  relativeFile: string,
): BaseRows => {
  const merged = runGit(root, ["merge-base", base, "HEAD"]);
  if (merged.type === "failed")
    throw new Error(
      `No merge base between ${base} and HEAD. Fetch ${base} with its history (for example actions/checkout with fetch-depth: 0). (${merged.detail})`,
    );
  const mergeBase = merged.stdout.trim();
  // Distinguish "file absent in merge-base tree" (first adoption) from a git
  // error (which `git(...)` throws instead of silently treating as empty).
  if (
    git(root, [
      "ls-tree",
      "--name-only",
      mergeBase,
      "--",
      relativeFile,
    ]).trim() === ""
  )
    return new Map();
  const rows = parseBaselineRows({
    source: `${relativeFile} at ${base}`,
    text: git(root, ["show", `${mergeBase}:${relativeFile}`]),
    fileExists: () => true,
  });
  return new Map(
    rows.map(({ rule, file, count, reason }) => [
      rowKey(rule, file),
      { count, reason },
    ]),
  );
};

const check = ({
  base,
  config: configArgument,
  file: fileArgument,
  allowIncrease,
}: CheckArguments): string[] => {
  const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]).trim();
  const standalone =
    fileArgument === undefined ? undefined : configFile(root, fileArgument);
  const config =
    configArgument === undefined ? undefined : configFile(root, configArgument);
  const source =
    standalone !== undefined
      ? standalone.relative
      : configuredBaseline(root, config);
  const absolute = path.join(root, source);
  if (!existsSync(absolute))
    throw new Error(`Lint baseline ${source} does not exist in ${root}`);
  const rows = parseBaselineRows({
    source,
    text: readFileSync(absolute, "utf8"),
    fileExists: (file) => existsSync(path.join(root, file)),
  });
  const previous =
    standalone !== undefined
      ? baseRowsFromFile(root, base, standalone.relative)
      : baseRows({ root, base, config });
  const failures: string[] = [];
  for (const { rule, file, count, reason } of rows) {
    const before = previous.get(rowKey(rule, file));
    if (before !== undefined && count <= before.count) continue;
    const change =
      before === undefined
        ? "is new since the merge base"
        : `rose from ${before.count} to ${count} since the merge base`;
    if (!allowIncrease)
      failures.push(
        `${rule} ${file}: the row ${change}. Fix the hits instead, or state why in the row's reason and rerun with --allow-increase.`,
      );
    else if (
      before !== undefined &&
      normalizeReason(before.reason) === normalizeReason(reason)
    )
      failures.push(
        `${rule} ${file}: the row ${change} with an unchanged reason. Say why the count rises in its reason.`,
      );
  }
  if (standalone !== undefined) {
    return failures;
  }
  const lint = repositoryLint(root, config);
  const files = [...new Set(rows.map(({ file }) => file))];
  const probes = files.length === 0 ? [] : probe(lint, files);
  for (const { rule, file, baseline } of probes)
    if (baseline !== source)
      failures.push(
        `${rule} ${file}: the rule reads ${baseline === "" ? "no baseline" : baseline} there, not ${source}. Set settings.stll.baseline once, in the root config.`,
      );
  const seen = new Set(probes.map(({ rule, file }) => rowKey(rule, file)));
  for (const { rule, file } of rows)
    if (!seen.has(rowKey(rule, file)))
      failures.push(
        `${rule} ${file}: the oxlint config does not run this rule on this file, so the row can never fail or go stale. Enable the rule for the file or remove the row.`,
      );
  return failures;
};

const main = () => {
  const args = parseArguments(process.argv.slice(2));
  if (args.type === "help") {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  const failures = check(args);
  if (failures.length > 0) {
    process.stderr.write(`${failures.join("\n")}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write("stll-lint-baseline: baseline checked\n");
};

// The command's boundary: every failure prints what to do and exits 1.
try {
  main();
} catch (error: unknown) {
  process.stderr.write(
    `stll-lint-baseline: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
}
