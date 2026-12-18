#!/usr/bin/env node
// stll-lint-baseline check --base <ref> [--config <path>] [--allow-increase]
//
// Enforces the two properties the lint run cannot see on its own:
// - The baseline only shrinks. A row added since the merge base with <ref>,
//   or a count raised since then, fails unless the run passes
//   --allow-increase and the row's reason differs from the base's (a new
//   row's reason always does), so every increase carries a stated reason in
//   the same diff.
// - Every row's rule runs on its file. The check lints the baseline's files
//   with the repository's oxlint config while the plugin reports a probe per
//   rule and file (see BASELINE_PROBE_ENV), so overrides, ignores and nested
//   configs resolve exactly as in the real run. A row whose rule never
//   starts on its file can neither fail nor go stale, so it fails here.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { pathToFileURL } from "node:url";

import {
  BASELINE_PROBE_ENV,
  BASELINE_PROBE_MESSAGE,
  parseBaselineRows,
  readBaselineSetting,
} from "./baseline.ts";
import { git, runGit } from "./changed-lines.ts";
import { isRecord } from "./rule-options.ts";

const USAGE =
  "usage: stll-lint-baseline check --base <ref> [--config <path>] [--allow-increase]";
const OXLINT_TIMEOUT_MS = 600_000;

type CheckArguments = {
  base: string;
  config: string | undefined;
  allowIncrease: boolean;
};

type ParsedArguments = { type: "help" } | ({ type: "check" } & CheckArguments);

const parseArguments = (argv: readonly string[]): ParsedArguments => {
  if (argv.includes("--help") || argv.includes("-h")) return { type: "help" };
  const [command, ...rest] = argv;
  if (command !== "check") throw new Error(USAGE);
  let base: string | undefined;
  let config: string | undefined;
  let allowIncrease = false;
  for (let index = 0; index < rest.length; index++) {
    const flag = rest[index];
    if (flag === "--allow-increase") {
      allowIncrease = true;
      continue;
    }
    const value = rest[index + 1];
    if ((flag !== "--base" && flag !== "--config") || value === undefined)
      throw new Error(USAGE);
    index += 1;
    if (flag === "--base") base = value;
    else config = value;
  }
  if (base === undefined || base === "") throw new Error(USAGE);
  return { type: "check", base, config, allowIncrease };
};

type Oxlint = (args: readonly string[], env?: Record<string, string>) => string;

// The repository's own oxlint, run by this runtime so a TypeScript config
// loads as it does in the repository's lint script.
const repositoryOxlint = (root: string, config: string | undefined): Oxlint => {
  const require = createRequire(path.join(root, "package.json"));
  let manifestPath: string;
  try {
    manifestPath = require.resolve("oxlint/package.json");
  } catch (error) {
    throw new Error(`oxlint is not installed in ${root}: add it first`, {
      cause: error,
    });
  }
  const manifest: unknown = JSON.parse(readFileSync(manifestPath, "utf8"));
  const bin = isRecord(manifest) ? manifest.bin : undefined;
  const relative = isRecord(bin) ? bin.oxlint : bin;
  if (typeof relative !== "string")
    throw new Error(`${manifestPath} names no oxlint bin`);
  const entry = path.join(path.dirname(manifestPath), relative);
  const configArgs = config === undefined ? [] : ["-c", config];
  return (args, env = {}) => {
    const result = spawnSync(
      process.execPath,
      [entry, ...configArgs, ...args],
      {
        cwd: root,
        encoding: "utf8",
        env: { ...process.env, ...env },
        maxBuffer: 2 ** 30,
        timeout: OXLINT_TIMEOUT_MS,
      },
    );
    if (result.error !== undefined)
      throw new Error(`oxlint ${args.join(" ")}: ${result.error.message}`);
    // Diagnostics exit 1; anything else is a configuration or runtime error.
    if (result.status !== 0 && result.status !== 1)
      throw new Error(
        `oxlint ${args.join(" ")} exited ${String(result.status)}: ${result.stderr.trim()}`,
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

const baseRows = (root: string, base: string, source: string): BaseRows => {
  const merged = runGit(root, ["merge-base", base, "HEAD"]);
  if (merged.type === "failed")
    throw new Error(
      `No merge base between ${base} and HEAD. Fetch ${base} with its history (for example actions/checkout with fetch-depth: 0). (${merged.detail})`,
    );
  const object = `${merged.stdout.trim()}:${source}`;
  if (runGit(root, ["cat-file", "-e", object]).type === "failed")
    return new Map();
  const rows = parseBaselineRows({
    source: `${source} at ${base}`,
    text: git(root, ["show", object]),
    fileExists: () => true,
  });
  return new Map(
    rows.map(({ rule, file, count, reason }) => [
      rowKey(rule, file),
      { count, reason },
    ]),
  );
};

// `plugin(rule)` in oxlint's JSON output.
const PLUGIN_RULE_CODE = /^([^()]+)\(([^()]+)\)$/u;

// The config files oxlint finds on its own, in the repository root.
const CONFIG_NAMES = [
  ".oxlintrc.json",
  "oxlint.config.ts",
  "oxlint.config.mts",
  "oxlint.config.js",
  "oxlint.config.mjs",
] as const;

// `oxlint --print-config` drops settings it does not know, so the setting is
// read from the config itself; the probe then confirms that every rule reads
// the same file.
const configuredBaseline = async (
  root: string,
  config: string | undefined,
): Promise<string> => {
  const file =
    config === undefined
      ? CONFIG_NAMES.map((name) => path.join(root, name)).find((candidate) =>
          existsSync(candidate),
        )
      : path.resolve(root, config);
  if (file === undefined)
    throw new Error(
      `No oxlint config in ${root} (${CONFIG_NAMES.join(", ")}): pass --config.`,
    );
  const loaded: unknown = file.endsWith(".json")
    ? parseJson(file, readFileSync(file, "utf8"))
    : (await import(pathToFileURL(file).href)).default;
  const source = readBaselineSetting(
    isRecord(loaded) ? loaded.settings : undefined,
  );
  if (source === undefined)
    throw new Error(
      `${path.relative(root, file)} sets no settings.stll.baseline; nothing to check.`,
    );
  return source;
};

type Probe = { rule: string; file: string; baseline: string };

const probe = (oxlint: Oxlint, files: readonly string[]): Probe[] => {
  const report = parseJson(
    "oxlint --format json",
    oxlint(["--format", "json", ...files], { [BASELINE_PROBE_ENV]: "1" }),
  );
  const diagnostics =
    isRecord(report) && Array.isArray(report.diagnostics)
      ? report.diagnostics
      : null;
  if (diagnostics === null)
    throw new Error("oxlint --format json printed no diagnostics list");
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

const check = async ({
  base,
  config,
  allowIncrease,
}: CheckArguments): Promise<string[]> => {
  const root = git(process.cwd(), ["rev-parse", "--show-toplevel"]).trim();
  const source = await configuredBaseline(root, config);
  const oxlint = repositoryOxlint(root, config);
  const absolute = path.join(root, source);
  if (!existsSync(absolute))
    throw new Error(`Lint baseline ${source} does not exist in ${root}`);
  const rows = parseBaselineRows({
    source,
    text: readFileSync(absolute, "utf8"),
    fileExists: (file) => existsSync(path.join(root, file)),
  });
  const previous = baseRows(root, base, source);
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
    else if (before !== undefined && before.reason === reason)
      failures.push(
        `${rule} ${file}: the row ${change} with an unchanged reason. Say why the count rises in its reason.`,
      );
  }
  const files = [...new Set(rows.map(({ file }) => file))];
  const probes = files.length === 0 ? [] : probe(oxlint, files);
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

const main = async () => {
  const args = parseArguments(process.argv.slice(2));
  if (args.type === "help") {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  const failures = await check(args);
  if (failures.length > 0) {
    process.stderr.write(`${failures.join("\n")}\n`);
    process.exitCode = 1;
    return;
  }
  process.stdout.write("stll-lint-baseline: baseline checked\n");
};

main().catch((error: unknown) => {
  process.stderr.write(
    `stll-lint-baseline: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
