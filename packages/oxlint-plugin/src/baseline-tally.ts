// Shared baseline tally used by both Stylelint (`stylelint-ui-styles.ts`) and
// the template scanner (`template-classes.ts`). Enforces exact counts against
// `baseline.ts` rows while guaranteeing that syntax errors, parse errors, and
// invalid options can never be absorbed by a baseline row.

import { existsSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";

import { parseBaseline } from "./baseline.ts";

export type TallyViolation = {
  rule: string;
  line: number;
  text: string;
};

export type TallyError = {
  rule: string;
  line: number;
  text: string;
  kind: "parse-error" | "invalid-option";
};

export type TallyFileInput = {
  file: string;
  ignored?: boolean;
  violations: readonly TallyViolation[];
  errors: readonly TallyError[];
};

export type TallyFinding = {
  rule: string;
  file: string;
  line: number;
  text: string;
  kind:
    | "violation"
    | "stale-baseline"
    | "unscanned-baseline"
    | "parse-error"
    | "invalid-option";
};

export type TallyBaselineOptions = {
  rootDir: string;
  baselineFile: string | undefined;
  files: readonly TallyFileInput[];
  /** When set, baseline rows naming rules outside this set are flagged. */
  activeRules?: ReadonlySet<string>;
  /** Label used in unscanned-file diagnostics (e.g. "Stylelint"). */
  toolLabel: string;
};

export const normalizeRepoPath = (
  rootDir: string,
  filePath: string,
): string => {
  const resolvedRoot = existsSync(rootDir)
    ? realpathSync(rootDir)
    : path.resolve(rootDir);
  const abs = path.resolve(resolvedRoot, filePath.replaceAll("\\", "/"));
  const resolvedFile = existsSync(abs) ? realpathSync(abs) : abs;
  return path.relative(resolvedRoot, resolvedFile).replaceAll("\\", "/");
};

export const tallyBaselineFindings = ({
  rootDir,
  baselineFile,
  files,
  activeRules,
  toolLabel,
}: TallyBaselineOptions): TallyFinding[] => {
  const resolvedRoot = existsSync(rootDir)
    ? realpathSync(rootDir)
    : path.resolve(rootDir);

  const baseline =
    baselineFile === undefined
      ? null
      : parseBaseline({
          source: baselineFile,
          text: readFileSync(path.join(resolvedRoot, baselineFile), "utf8"),
          fileExists: (file) => existsSync(path.join(resolvedRoot, file)),
        });

  const findings: TallyFinding[] = [];
  const scannedFiles = new Set<string>();
  const ignoredFiles = new Set<string>();

  for (const entry of files) {
    // Parse errors and invalid options are always reported unconditionally
    // and can never be paid for by a baseline row.
    for (const error of entry.errors) {
      findings.push({
        rule: error.rule,
        file: entry.file,
        line: error.line,
        text: error.text,
        kind: error.kind,
      });
    }

    if (entry.ignored === true) {
      ignoredFiles.add(entry.file);
      continue;
    }
    scannedFiles.add(entry.file);

    if (baseline === null) {
      for (const violation of entry.violations) {
        findings.push({
          ...violation,
          file: entry.file,
          kind: "violation",
        });
      }
      continue;
    }

    const counts = new Map<string, number>();
    for (const violation of entry.violations) {
      const next = (counts.get(violation.rule) ?? 0) + 1;
      counts.set(violation.rule, next);
      const allowed = baseline.get(violation.rule)?.get(entry.file) ?? 0;
      if (next > allowed) {
        findings.push({
          ...violation,
          file: entry.file,
          kind: "violation",
        });
      }
    }

    for (const [rule, fileMap] of baseline) {
      if (activeRules !== undefined && !activeRules.has(rule)) {
        continue;
      }
      const allowed = fileMap.get(entry.file) ?? 0;
      if (allowed === 0) {
        continue;
      }
      const actual = counts.get(rule) ?? 0;
      if (actual < allowed) {
        findings.push({
          rule,
          file: entry.file,
          line: 1,
          text: `${baselineFile} lets this file keep ${allowed} ${rule} hit(s), but ${actual} remain: ${actual === 0 ? "remove the row" : `lower its count to ${actual}`}.`,
          kind: "stale-baseline",
        });
      }
    }
  }

  if (baseline !== null) {
    for (const [rule, fileMap] of baseline) {
      for (const file of fileMap.keys()) {
        if (activeRules !== undefined && !activeRules.has(rule)) {
          findings.push({
            rule,
            file,
            line: 1,
            text: `${baselineFile} lists ${rule} for ${file}, which is not an active check: enable the check or remove the row.`,
            kind: "unscanned-baseline",
          });
        } else if (ignoredFiles.has(file)) {
          findings.push({
            rule,
            file,
            line: 1,
            text: `${baselineFile} lists ${rule} for ${file}, which ${toolLabel} ignored: remove the row.`,
            kind: "unscanned-baseline",
          });
        } else if (!scannedFiles.has(file)) {
          findings.push({
            rule,
            file,
            line: 1,
            text: `${baselineFile} lists ${rule} for ${file}, which was not scanned by ${toolLabel}: include the file or remove the row.`,
            kind: "unscanned-baseline",
          });
        }
      }
    }
  }

  return findings;
};
