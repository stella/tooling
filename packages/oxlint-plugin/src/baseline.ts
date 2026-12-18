// Baseline: a repository adopts a rule while existing hits remain by listing
// them per rule and file, with a count and a reason.
//
//   settings: { stll: { baseline: { file: "lint-baseline.json" } } }
//
//   [
//     {
//       "rule": "test-timing/no-real-time-wait",
//       "file": "src/queue.test.ts",
//       "count": 2,
//       "reason": "Waits on a real timer until the queue exposes a drain signal."
//     }
//   ]
//
// A listed file may keep up to `count` hits of the rule; each further hit is
// reported. A file with fewer hits than its row is reported as well, so a
// count can only go down and always equals the hits that remain. `file` and
// the setting are relative to the repository root; rows are sorted by rule,
// then file.
//
// Reads fail closed: a missing or malformed file, a row for a file that no
// longer exists, a row naming a rule its plugin does not define, and a rule
// that is also scoped to changed lines all fail the run.

import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { readChangedLinesSettings } from "./changed-lines.ts";
import { isRecord } from "./rule-options.ts";
import { readStllSettings } from "./settings.ts";

// `stll-lint-baseline check` lints the baseline's files with this set to
// learn which rules run on which file, through oxlint's own override, ignore
// and nested-config resolution: each rule reports the probe message, followed
// by the baseline file it reads, once per file it starts on.
export const BASELINE_PROBE_ENV = "STLL_LINT_BASELINE_PROBE";
export const BASELINE_PROBE_MESSAGE = "stll-lint-baseline probe";

/** Rule id -> repository-relative file -> hits the file may keep. */
type Baseline = ReadonlyMap<string, ReadonlyMap<string, number>>;

const ROW_KEYS = ["rule", "file", "count", "reason"] as const;
const RULE_ID = /^[^/\s]+\/[^/\s]+$/u;

const baselineError = (source: string, detail: string, cause?: unknown) =>
  new Error(`Lint baseline ${source} ${detail}`, { cause });

// A leading "-" would read as an option where the path reaches a command
// line (oxlint's file list, git).
const isRepositoryPath = (file: string) =>
  file !== "" &&
  !file.startsWith("-") &&
  !path.isAbsolute(file) &&
  !file.includes("\\") &&
  file.split("/").every((part) => part !== "" && part !== "." && part !== "..");

/** The baseline path from `settings.stll.baseline`, or undefined. */
export const readBaselineSetting = (settings: unknown): string | undefined => {
  const baseline = readStllSettings(settings).baseline;
  if (baseline === undefined) return undefined;
  if (
    !isRecord(baseline) ||
    Object.keys(baseline).some((key) => key !== "file") ||
    typeof baseline.file !== "string" ||
    !isRepositoryPath(baseline.file)
  )
    throw new Error(
      'settings.stll.baseline must be { file: "<repository-relative path>" }, not starting with "-"',
    );
  return baseline.file;
};

const parseRow = (source: string, value: unknown, index: number) => {
  const where = `row ${index + 1}`;
  if (!isRecord(value))
    throw baselineError(source, `${where} is not an object`);
  const unknown = Object.keys(value).filter(
    (key) => !ROW_KEYS.some((known) => known === key),
  );
  if (unknown.length > 0)
    throw baselineError(
      source,
      `${where} has unknown keys: ${unknown.join(", ")}`,
    );
  const { rule, file, count, reason } = value;
  if (typeof rule !== "string" || !RULE_ID.test(rule))
    throw baselineError(source, `${where} needs a "<plugin>/<rule>" rule id`);
  if (typeof file !== "string" || !isRepositoryPath(file))
    throw baselineError(
      source,
      `${where} needs a repository-relative file, not starting with "-"`,
    );
  if (typeof count !== "number" || !Number.isInteger(count) || count < 1)
    throw baselineError(source, `${where} needs a positive integer count`);
  if (typeof reason !== "string" || reason.trim() === "")
    throw baselineError(source, `${where} needs a reason`);
  return { rule, file, count, reason };
};

type BaselineRow = {
  rule: string;
  file: string;
  count: number;
  reason: string;
};

type ParseBaselineOptions = {
  /** The baseline path, for messages. */
  source: string;
  text: string;
  /** Whether a repository-relative file exists. */
  fileExists: (file: string) => boolean;
};

/** Validated rows, in file order. */
export const parseBaselineRows = ({
  source,
  text,
  fileExists,
}: ParseBaselineOptions): readonly BaselineRow[] => {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw baselineError(source, "is not valid JSON", error);
  }
  if (!Array.isArray(parsed))
    throw baselineError(source, "must be a JSON array of rows");
  const rows: BaselineRow[] = [];
  for (const [index, value] of parsed.entries()) {
    const row = parseRow(source, value, index);
    const previous = rows.at(-1);
    if (
      previous !== undefined &&
      (row.rule < previous.rule ||
        (row.rule === previous.rule && row.file <= previous.file))
    )
      throw baselineError(
        source,
        `row ${index + 1} (${row.rule}, ${row.file}) is out of order or repeated: sort rows by rule, then file`,
      );
    if (!fileExists(row.file))
      throw baselineError(
        source,
        `row ${index + 1} names ${row.file}, which does not exist: remove the row`,
      );
    rows.push(row);
  }
  return rows;
};

/** Validated rows, grouped by rule and file. */
export const parseBaseline = (options: ParseBaselineOptions): Baseline => {
  const baseline = new Map<string, Map<string, number>>();
  for (const { rule, file, count } of parseBaselineRows(options)) {
    const files = baseline.get(rule) ?? new Map<string, number>();
    files.set(file, count);
    baseline.set(rule, files);
  }
  return baseline;
};

const baselines = new Map<string, Baseline>();

/** The baseline at a repository-relative path, read once per process. */
const cachedBaseline = (root: string, source: string): Baseline => {
  const absolute = path.join(root, source);
  const cached = baselines.get(absolute);
  if (cached !== undefined) return cached;
  if (!existsSync(absolute))
    throw baselineError(
      source,
      `does not exist in ${root}: create it or remove settings.stll.baseline`,
    );
  const baseline = parseBaseline({
    source,
    text: readFileSync(absolute, "utf8"),
    fileExists: (file) => existsSync(path.join(root, file)),
  });
  baselines.set(absolute, baseline);
  return baseline;
};

type CheckPluginRowsOptions = {
  baseline: Baseline;
  source: string;
  pluginName: string;
  ruleNames: ReadonlySet<string>;
  changedLines: ReturnType<typeof readChangedLinesSettings>;
};

// Each rule adopts through one mechanism: a baselined rule on changed-lines
// scope would accept old hits twice over.
const checkPluginRows = ({
  baseline,
  source,
  pluginName,
  ruleNames,
  changedLines,
}: CheckPluginRowsOptions): void => {
  for (const rule of baseline.keys()) {
    const [plugin = "", name = ""] = rule.split("/");
    if (plugin !== pluginName) continue;
    if (!ruleNames.has(name))
      throw baselineError(
        source,
        `names ${rule}, which ${pluginName} does not define`,
      );
    if (changedLines?.rules.has(rule) === true)
      throw baselineError(
        source,
        `lists ${rule}, which settings.stll.changedLines also scopes: keep one`,
      );
  }
};

const checkedPlugins = new Set<string>();

/** One rule's hits in one file, against the file's row. */
export type BaselineTally = {
  /** Counts a hit; true while the hit is within the row's count. */
  accept: () => boolean;
  /** The message for a row above the file's hits, or null. */
  stale: () => string | null;
};

type BaselineTallyOptions = {
  settings: unknown;
  pluginName: string;
  ruleNames: ReadonlySet<string>;
  ruleId: string;
  /** Absolute path of the linted file. */
  filename: string;
  repositoryRoot: (cwd: string) => string;
  cwd: string;
};

/** A tally for one rule and file, or null when no baseline is configured. */
export const baselineTally = ({
  settings,
  pluginName,
  ruleNames,
  ruleId,
  filename,
  repositoryRoot,
  cwd,
}: BaselineTallyOptions): BaselineTally | null => {
  const source = readBaselineSetting(settings);
  if (source === undefined) return null;
  const root = repositoryRoot(cwd);
  const baseline = cachedBaseline(root, source);
  // Nested configs and overrides give files their own settings, so the
  // check is memoized per effective changed-lines scope, not per plugin.
  const changedLines = readChangedLinesSettings(settings);
  const checked = [
    path.join(root, source),
    pluginName,
    ...[...(changedLines?.rules ?? [])].toSorted((left, right) =>
      left.localeCompare(right),
    ),
  ].join("\0");
  if (!checkedPlugins.has(checked)) {
    checkPluginRows({ baseline, source, pluginName, ruleNames, changedLines });
    checkedPlugins.add(checked);
  }
  const file = path.relative(root, filename).replaceAll(path.sep, "/");
  const allowed = baseline.get(ruleId)?.get(file) ?? 0;
  let hits = 0;
  return {
    accept: () => {
      hits += 1;
      return hits <= allowed;
    },
    stale: () =>
      hits >= allowed
        ? null
        : `${source} lets this file keep ${allowed} ${ruleId} hit(s), but ${hits} remain: ${hits === 0 ? "remove the row" : `lower its count to ${hits}`}.`,
  };
};
