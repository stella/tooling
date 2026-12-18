// Changed-lines scope: a rule listed in `settings.stll.changedLines.rules`
// reports only on lines that differ from the merge base with `base`, so a
// repository can adopt it without first fixing every existing violation.
//
//   settings: {
//     stll: {
//       changedLines: {
//         rules: ["bun-test-hygiene/no-focused-tests"],
//         base: "origin/main",
//         alwaysEnforce: ["fixtures/"],
//       },
//     },
//   }
//
// `STLL_LINT_BASE` overrides `base`. `STLL_LINT_FULL_SCOPE` widens the listed
// rules to every line: `all`, or one listed rule id. The scope has no expiry:
// the consuming repository owns any deadline for moving a rule to full scope.
//
// Reads fail closed. A missing base, a shallow clone without a merge base or
// malformed settings throw instead of treating lines as unchanged. Untracked
// files, files outside the checkout and `alwaysEnforce` path prefixes are
// checked on every line.

import { spawnSync } from "node:child_process";
import { lstatSync } from "node:fs";
import path from "node:path";

import { isRecord } from "./rule-options.ts";
import { readStllSettings } from "./settings.ts";

type ChangedLinesSettings = {
  rules: ReadonlySet<string>;
  base: string | undefined;
  alwaysEnforce: readonly string[];
};

const FULL_SCOPE_ALL = "all";
const GIT_TIMEOUT_MS = 60_000;

const isStringList = (value: unknown): value is readonly string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const settingsError = (detail: string) =>
  new Error(`settings.stll.changedLines ${detail}`);

/** The changed-lines settings, or undefined when the scope is not configured. */
export const readChangedLinesSettings = (
  settings: unknown,
): ChangedLinesSettings | undefined => {
  const scope = readStllSettings(settings).changedLines;
  if (scope === undefined) return undefined;
  if (!isRecord(scope)) throw settingsError("must be an object");
  const known = new Set(["rules", "base", "alwaysEnforce"]);
  const unknown = Object.keys(scope).filter((key) => !known.has(key));
  if (unknown.length > 0)
    throw settingsError(`has unknown keys: ${unknown.join(", ")}`);
  const { rules, base, alwaysEnforce = [] } = scope;
  if (!isStringList(rules) || rules.length === 0)
    throw settingsError("rules must list one or more rule ids");
  if (
    base !== undefined &&
    (typeof base !== "string" || base === "" || base.startsWith("-"))
  )
    throw settingsError('base must be a git ref, not starting with "-"');
  if (!isStringList(alwaysEnforce))
    throw settingsError("alwaysEnforce must list repository-relative paths");
  return { rules: new Set(rules), base, alwaysEnforce };
};

type ChangedLines = {
  lines: ReadonlyMap<string, ReadonlySet<number>>;
  untracked: ReadonlySet<string>;
};

const OCTAL_ESCAPE = /^[0-7]{3}/u;
const SIMPLE_ESCAPES: Record<string, number> = {
  a: 7,
  b: 8,
  t: 9,
  n: 10,
  v: 11,
  f: 12,
  r: 13,
  '"': 34,
  "\\": 92,
};

// Git C-quotes a path that holds a quote, a backslash or a control character
// (and, without core.quotePath=false, any non-ASCII byte as octal).
const unquoteGitPath = (quoted: string): string => {
  const bytes: number[] = [];
  const body = quoted.slice(1, -1);
  for (let index = 0; index < body.length; index++) {
    const character = body.charAt(index);
    if (character !== "\\") {
      bytes.push(...Buffer.from(character, "utf8"));
      continue;
    }
    const rest = body.slice(index + 1);
    const octal = OCTAL_ESCAPE.exec(rest)?.[0];
    if (octal !== undefined) {
      bytes.push(Number.parseInt(octal, 8));
      index += 3;
      continue;
    }
    const escaped = SIMPLE_ESCAPES[rest.charAt(0)];
    if (escaped === undefined)
      throw new Error(`Unreadable path in git diff: ${quoted}`);
    bytes.push(escaped);
    index += 1;
  }
  return Buffer.from(bytes).toString("utf8");
};

const DESTINATION_PREFIX = "b/";
const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,(\d+))? @@/u;

// Git ends a `---`/`+++` path that contains a space, quoted or not, with one
// tab, so a reader can tell the path from trailing text.
const PATH_DELIMITER = "\t";

const destinationPath = (header: string): string | undefined => {
  const delimited = header.slice("+++ ".length);
  const raw = delimited.endsWith(PATH_DELIMITER)
    ? delimited.slice(0, -PATH_DELIMITER.length)
    : delimited;
  if (raw === "/dev/null") return undefined;
  const unquoted = raw.startsWith('"') ? unquoteGitPath(raw) : raw;
  if (!unquoted.startsWith(DESTINATION_PREFIX))
    throw new Error(`Unexpected destination in git diff: ${header}`);
  return unquoted.slice(DESTINATION_PREFIX.length);
};

/** New-side line numbers of each file in a `git diff --unified=0`. */
export const parseChangedLines = (
  diff: string,
): ReadonlyMap<string, ReadonlySet<number>> => {
  const files = new Map<string, Set<number>>();
  let current: Set<number> | undefined;
  // File headers end at a file's first hunk; after it, a line starting with
  // "+++ " is an added line whose text starts with "++ ".
  let inFileHeader = false;
  for (const line of diff.split(/\r?\n/u)) {
    if (line.startsWith("diff --git ")) {
      current = undefined;
      inFileHeader = true;
    } else if (inFileHeader && line.startsWith("+++ ")) {
      const file = destinationPath(line);
      current = undefined;
      if (file !== undefined) {
        current = new Set();
        files.set(file, current);
      }
    } else if (line.startsWith("@@ ")) {
      inFileHeader = false;
      const match = HUNK_HEADER.exec(line);
      if (match === null)
        throw new Error(`Unreadable hunk header in git diff: ${line}`);
      if (current === undefined) continue;
      const start = Number(match[1]);
      const count = match[2] === undefined ? 1 : Number(match[2]);
      for (let number = start; number < start + count; number++)
        current.add(number);
    }
  }
  return files;
};

type GitResult =
  { type: "ok"; stdout: string } | { type: "failed"; detail: string };

export const runGit = (cwd: string, args: readonly string[]): GitResult => {
  const result = spawnSync("git", args, {
    cwd,
    encoding: "utf8",
    maxBuffer: 2 ** 30,
    stdio: ["ignore", "pipe", "pipe"],
    timeout: GIT_TIMEOUT_MS,
  });
  if (result.status === 0) return { type: "ok", stdout: result.stdout };
  // A spawn that failed or timed out leaves only `error`.
  const detail = result.error?.message ?? result.stderr.trim();
  return { type: "failed", detail: `git ${args.join(" ")}: ${detail}` };
};

export const git = (cwd: string, args: readonly string[]): string => {
  const result = runGit(cwd, args);
  if (result.type === "failed") throw new Error(result.detail);
  return result.stdout;
};

/**
 * `parseChangedLines` for a diff of the working tree at `root`. A path read
 * wrongly would leave its lines unchanged and silently drop their
 * diagnostics, so every changed path must name a file on disk.
 */
export const mapChangedLines = (
  root: string,
  diff: string,
): ReadonlyMap<string, ReadonlySet<number>> => {
  const lines = parseChangedLines(diff);
  for (const file of lines.keys())
    if (
      lstatSync(path.join(root, file), { throwIfNoEntry: false }) === undefined
    )
      throw new Error(
        `Changed-lines lint scope read ${JSON.stringify(file)} from git diff, but no such file exists in ${root}. Set STLL_LINT_FULL_SCOPE=all and report the path.`,
      );
  return lines;
};

type ReadChangedLinesOptions = { root: string; base: string };

/**
 * Lines that differ between the working tree and its merge base with `base`,
 * uncommitted edits included, plus the untracked files.
 */
export const readChangedLines = ({
  root,
  base,
}: ReadChangedLinesOptions): ChangedLines => {
  const merged = runGit(root, ["merge-base", base, "HEAD"]);
  if (merged.type === "failed")
    throw new Error(
      `Changed-lines lint scope found no merge base between ${base} and HEAD in ${root}. Fetch ${base} with its history (for example actions/checkout with fetch-depth: 0), or set STLL_LINT_FULL_SCOPE=all. (${merged.detail})`,
    );
  const mergeBase = merged.stdout.trim();
  const diff = git(root, [
    "-c",
    "core.quotePath=false",
    "diff",
    "--no-ext-diff",
    "--no-renames",
    "--no-color",
    "--src-prefix=a/",
    "--dst-prefix=b/",
    "--unified=0",
    mergeBase,
    "--",
  ]);
  const untracked = git(root, [
    "ls-files",
    "--others",
    "--exclude-standard",
    "-z",
  ])
    .split("\0")
    .filter((file) => file !== "");
  return { lines: mapChangedLines(root, diff), untracked: new Set(untracked) };
};

type ChangedLinesScopeOptions = {
  /** `context.settings`. */
  settings: unknown;
  /** `context.id`, `<plugin>/<rule>`. */
  ruleId: string;
  /** Absolute path of the linted file. */
  filename: string;
  /** Directory the lint runs from. */
  cwd: string;
  /** Read only for a rule the scope lists. */
  line: () => number;
  env: Readonly<Record<string, string | undefined>>;
  repositoryRoot: (cwd: string) => string;
  changedLines: (options: ReadChangedLinesOptions) => ChangedLines;
};

const isInsidePrefix = (file: string, prefix: string) =>
  prefix.endsWith("/") ? file.startsWith(prefix) : file === prefix;

/** Whether a rule reports a diagnostic on this line. */
export const changedLinesScopeAllows = ({
  settings,
  ruleId,
  filename,
  cwd,
  line,
  env,
  repositoryRoot,
  changedLines,
}: ChangedLinesScopeOptions): boolean => {
  const scope = readChangedLinesSettings(settings);
  if (scope === undefined || !scope.rules.has(ruleId)) return true;
  const fullScope = env.STLL_LINT_FULL_SCOPE ?? "";
  if (fullScope !== "") {
    if (fullScope !== FULL_SCOPE_ALL && !scope.rules.has(fullScope))
      throw new Error(
        `STLL_LINT_FULL_SCOPE names no rule in settings.stll.changedLines.rules: ${fullScope}`,
      );
    if (fullScope === FULL_SCOPE_ALL || fullScope === ruleId) return true;
  }
  const root = repositoryRoot(cwd);
  const relative = path.relative(root, filename).replaceAll(path.sep, "/");
  if (relative.startsWith("../") || path.isAbsolute(relative)) return true;
  if (scope.alwaysEnforce.some((prefix) => isInsidePrefix(relative, prefix)))
    return true;
  const envBase = env.STLL_LINT_BASE;
  if (envBase?.startsWith("-") === true)
    throw new Error(
      `STLL_LINT_BASE must be a git ref, not starting with "-" (got ${JSON.stringify(envBase)}).`,
    );
  const base = envBase !== undefined && envBase !== "" ? envBase : scope.base;
  if (base === undefined)
    throw new Error(
      "Changed-lines lint scope needs a base: set settings.stll.changedLines.base or STLL_LINT_BASE.",
    );
  const changes = changedLines({ root, base });
  if (changes.untracked.has(relative)) return true;
  return changes.lines.get(relative)?.has(line()) === true;
};

const roots = new Map<string, string>();
const changes = new Map<string, ChangedLines>();

/** Repository root for a directory, read once per process. */
export const cachedRepositoryRoot = (cwd: string): string => {
  const cached = roots.get(cwd);
  if (cached !== undefined) return cached;
  const root = git(cwd, ["rev-parse", "--show-toplevel"]).trim();
  roots.set(cwd, root);
  return root;
};

/** Changed lines for a repository and base, read once per process. */
export const cachedChangedLines = (
  options: ReadChangedLinesOptions,
): ChangedLines => {
  const key = `${options.root}\0${options.base}`;
  const cached = changes.get(key);
  if (cached !== undefined) return cached;
  const read = readChangedLines(options);
  changes.set(key, read);
  return read;
};
