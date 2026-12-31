// Core template class scanner for `.astro` and `.vue` markup.
//
// Framework parsers (`@stll/oxlint-plugin/template-classes/astro` and
// `@stll/oxlint-plugin/template-classes/vue`) extract class attributes and
// parser diagnostics; this module evaluates JS class expressions with
// `oxc-parser`, runs the shared PR A utility matchers, and tallies results
// against `baseline.ts` via `baseline-tally.ts`.
//
// Inline `style="..."` attributes and `<style>` blocks are Stylelint's (with
// `postcss-html`); template hits use `template-classes/*` rule IDs in their
// own baseline file.

import { readFileSync } from "node:fs";
import path from "node:path";
import { parseSync } from "oxc-parser";

import {
  normalizeRepoPath,
  tallyBaselineFindings,
  type TallyError,
  type TallyFileInput,
  type TallyFinding,
  type TallyViolation,
} from "./baseline-tally.ts";
import { hasCapitalsClass } from "./css-capitals.ts";
import { isAdhocLoaderUtility } from "./no-adhoc-loader.ts";
import { isRawBackdropFilterUtility } from "./no-raw-backdrop-filter.ts";
import { isRawEasingUtility } from "./no-raw-easing.ts";
import { isRawShadowUtility } from "./no-raw-shadow.ts";
import { isThinnedNeutralUtility } from "./no-thinned-neutral.ts";
import { isOffScaleTextUtility } from "./text-scale.ts";
import { findAllMatchingUtilities } from "./ui-style-matcher.ts";

export type TemplateClassCheck = {
  /** Rule id matching baseline rows, e.g. `"template-classes/text-scale"`. */
  rule: string;
  /** Matches a single base utility (after variant and `!` stripping). */
  matchesUtility?: (baseUtility: string) => boolean;
  /** Matches a full class attribute string (for multi-token rules). */
  matchesClassValue?: (classes: string) => boolean;
  /** Repository-relative paths exempt from this check. */
  ownerFiles?: readonly string[];
};

export type TemplateClassValue = {
  kind: "text" | "expression";
  text: string;
  /** Byte/character offset in `source` where `text` starts. */
  offset: number;
};

export type TemplateParseError = {
  line: number;
  message: string;
};

export type TemplateParseOutput = {
  values: readonly TemplateClassValue[];
  errors: readonly TemplateParseError[];
};

export type TemplateParser = (
  source: string,
  file: string,
) => Promise<TemplateParseOutput> | TemplateParseOutput;

export type TemplateFinding = TallyFinding;

export const defaultTemplateClassChecks: readonly TemplateClassCheck[] = [
  {
    rule: "template-classes/no-css-capitals",
    matchesClassValue: hasCapitalsClass,
  },
  {
    rule: "template-classes/no-raw-backdrop-filter",
    matchesUtility: isRawBackdropFilterUtility,
  },
  {
    rule: "template-classes/no-raw-shadow",
    matchesUtility: isRawShadowUtility,
  },
  {
    rule: "template-classes/text-scale",
    matchesUtility: isOffScaleTextUtility,
  },
  {
    rule: "template-classes/no-raw-easing",
    matchesUtility: isRawEasingUtility,
  },
  {
    rule: "template-classes/no-adhoc-loader",
    matchesUtility: isAdhocLoaderUtility,
  },
  {
    rule: "template-classes/no-thinned-neutral",
    matchesUtility: isThinnedNeutralUtility,
  },
];

export const lineNumberAt = (source: string, offset: number): number => {
  let line = 1;
  for (let index = 0; index < offset && index < source.length; index += 1) {
    if (source.charCodeAt(index) === 10) {
      line += 1;
    }
  }
  return line;
};

type ClassChunk = { offset: number; text: string };

const NON_APPLYING_METHODS: ReadonlySet<string> = new Set([
  "contains",
  "endsWith",
  "includes",
  "indexOf",
  "lastIndexOf",
  "remove",
  "startsWith",
  "toBe",
  "toContain",
  "toEqual",
  "toHaveClass",
  "toMatch",
]);

const CLASS_TRANSFORM_METHODS: ReadonlySet<string> = new Set([
  "concat",
  "filter",
  "flat",
  "flatMap",
  "join",
  "map",
  "replace",
  "replaceAll",
  "slice",
  "toString",
  "trim",
  "trimEnd",
  "trimStart",
]);

const memberMethodName = (callee: Record<string, unknown>): string | null => {
  if (callee.type !== "MemberExpression") {
    return null;
  }
  const prop = callee.property as Record<string, unknown> | undefined;
  if (
    callee.computed !== true &&
    prop?.type === "Identifier" &&
    typeof prop.name === "string"
  ) {
    return prop.name;
  }
  if (
    callee.computed === true &&
    prop?.type === "Literal" &&
    typeof prop.value === "string"
  ) {
    return prop.value;
  }
  return null;
};

const collectCallbackReturn = (
  fnNode: unknown,
  baseOffset: number,
  out: ClassChunk[],
): void => {
  if (fnNode === null || typeof fnNode !== "object") {
    return;
  }
  const fn = fnNode as Record<string, unknown>;
  if (
    fn.type !== "ArrowFunctionExpression" &&
    fn.type !== "FunctionExpression"
  ) {
    return;
  }
  const body = fn.body as Record<string, unknown> | undefined;
  if (body === undefined || body === null) {
    return;
  }
  if (body.type !== "BlockStatement") {
    collectExpressionStrings(body, baseOffset, out);
    return;
  }
  const statements = Array.isArray(body.body) ? body.body : [];
  if (statements.length === 1) {
    const stmt = statements[0] as Record<string, unknown> | undefined;
    if (stmt?.type === "ReturnStatement") {
      collectExpressionStrings(stmt.argument, baseOffset, out);
    }
  }
};

/**
 * Walk parsed class expressions downward to collect string values and object
 * keys that contribute classes. This stays separate from `ui-style-matcher.ts`
 * because `oxc-parser`'s `parseSync` AST has no `.parent` pointers, whereas
 * Oxlint's visitor walks upward from each literal via `node.parent`.
 */
const collectExpressionStrings = (
  node: unknown,
  baseOffset: number,
  out: ClassChunk[],
): void => {
  if (node === null || typeof node !== "object") {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      collectExpressionStrings(item, baseOffset, out);
    }
    return;
  }
  const record = node as Record<string, unknown>;
  const type = record.type;
  if (type === "Literal" && typeof record.value === "string") {
    const start = typeof record.start === "number" ? record.start : 0;
    // Subtract 1 for the wrapper `(` and add 1 for the opening quote.
    out.push({
      offset: baseOffset + start,
      text: record.value,
    });
    return;
  }
  if (type === "TemplateElement") {
    const value = record.value as
      { cooked?: unknown; raw?: unknown } | undefined;
    let text: string | undefined;
    if (typeof value?.cooked === "string") {
      text = value.cooked;
    } else if (typeof value?.raw === "string") {
      text = value.raw;
    }
    if (text !== undefined) {
      const start = typeof record.start === "number" ? record.start : 0;
      // Subtract 1 for the wrapper `(` and add 1 for the opening backtick or `}`.
      out.push({ offset: baseOffset + start, text });
    }
    return;
  }
  if (type === "BinaryExpression") {
    if (record.operator === "+") {
      collectExpressionStrings(record.left, baseOffset, out);
      collectExpressionStrings(record.right, baseOffset, out);
    }
    return;
  }
  if (type === "UnaryExpression") {
    return;
  }
  if (type === "ConditionalExpression") {
    collectExpressionStrings(record.consequent, baseOffset, out);
    collectExpressionStrings(record.alternate, baseOffset, out);
    return;
  }
  if (type === "LogicalExpression") {
    if (record.operator !== "&&") {
      collectExpressionStrings(record.left, baseOffset, out);
    }
    collectExpressionStrings(record.right, baseOffset, out);
    return;
  }
  if (type === "Property") {
    const key =
      record.key !== null && typeof record.key === "object"
        ? (record.key as Record<string, unknown>)
        : null;
    if (
      record.computed !== true &&
      key?.type === "Identifier" &&
      typeof key.name === "string"
    ) {
      const start = typeof key.start === "number" ? key.start : 0;
      // Subtract 1 for the wrapper `(` added around the expression.
      out.push({
        offset: baseOffset + Math.max(start - 1, 0),
        text: key.name,
      });
      return;
    }
    collectExpressionStrings(record.key, baseOffset, out);
    return;
  }
  if (type === "CallExpression") {
    const callee =
      record.callee !== null && typeof record.callee === "object"
        ? (record.callee as Record<string, unknown>)
        : null;
    const method = callee !== null ? memberMethodName(callee) : null;
    if (method !== null) {
      if (NON_APPLYING_METHODS.has(method)) {
        return;
      }
      if (CLASS_TRANSFORM_METHODS.has(method)) {
        collectExpressionStrings(callee?.object, baseOffset, out);
        const args = Array.isArray(record.arguments) ? record.arguments : [];
        if (method === "concat") {
          collectExpressionStrings(args, baseOffset, out);
        } else if (method === "map" || method === "flatMap") {
          collectCallbackReturn(args[0], baseOffset, out);
        } else if (method === "replace" || method === "replaceAll") {
          // Only the replacement argument (index 1) contributes classes; the
          // search pattern (index 0) is not a class.
          collectExpressionStrings(args[1], baseOffset, out);
        }
        return;
      }
    }
    collectExpressionStrings(record.arguments, baseOffset, out);
    return;
  }
  if (type === "TemplateLiteral") {
    collectExpressionStrings(record.quasis, baseOffset, out);
    collectExpressionStrings(record.expressions, baseOffset, out);
    return;
  }
  if (
    type === "Program" ||
    type === "ExpressionStatement" ||
    type === "ChainExpression" ||
    type === "ParenthesizedExpression" ||
    type === "ArrayExpression" ||
    type === "ObjectExpression" ||
    type === "SpreadElement" ||
    type === "TSAsExpression" ||
    type === "TSNonNullExpression" ||
    type === "TSSatisfiesExpression"
  ) {
    for (const [key, child] of Object.entries(record)) {
      if (key === "start" || key === "end" || key === "type") {
        continue;
      }
      collectExpressionStrings(child, baseOffset, out);
    }
  }
};

export type ScanTemplateValuesOptions = {
  file: string;
  source: string;
  values: readonly TemplateClassValue[];
  parseErrors?: readonly TemplateParseError[];
  checks?: readonly TemplateClassCheck[];
  extraChecks?: readonly TemplateClassCheck[];
};

const evaluateTemplateValues = ({
  file,
  source,
  values,
  parseErrors = [],
  checks = defaultTemplateClassChecks,
  extraChecks = [],
}: ScanTemplateValuesOptions): TallyFileInput => {
  const errors: TallyError[] = parseErrors.map((err) => ({
    rule: "template-classes/parse-error",
    line: err.line,
    text: err.message,
    kind: "parse-error",
  }));

  const chunks: ClassChunk[] = [];
  for (const item of values) {
    if (item.kind === "text") {
      chunks.push({ offset: item.offset, text: item.text });
      continue;
    }
    const parsed = parseSync("expr.tsx", `(${item.text})`);
    if (parsed.errors.length > 0) {
      errors.push({
        rule: "template-classes/parse-error",
        line: lineNumberAt(source, item.offset),
        text: `Malformed class expression: ${parsed.errors[0]?.message ?? "parse error"}`,
        kind: "parse-error",
      });
      continue;
    }
    collectExpressionStrings(parsed.program, item.offset, chunks);
  }

  const activeChecks = [...checks, ...extraChecks].filter(
    (check) => !(check.ownerFiles ?? []).includes(file),
  );
  const violations: TallyViolation[] = [];

  for (const check of activeChecks) {
    for (const chunk of chunks) {
      if (check.matchesUtility !== undefined) {
        for (const hit of findAllMatchingUtilities(
          chunk.text,
          check.matchesUtility,
        )) {
          violations.push({
            rule: check.rule,
            line: lineNumberAt(source, chunk.offset + hit.start),
            text: hit.token,
          });
        }
      } else if (check.matchesClassValue?.(chunk.text) === true) {
        violations.push({
          rule: check.rule,
          line: lineNumberAt(source, chunk.offset),
          text: chunk.text.trim().slice(0, 90),
        });
      }
    }
  }

  return { file, violations, errors };
};

/** Run the template class checks over parser-extracted values for one file. */
export const scanTemplateValues = (
  options: ScanTemplateValuesOptions,
): TemplateFinding[] => {
  const result = evaluateTemplateValues(options);
  const out: TemplateFinding[] = [];
  for (const err of result.errors) {
    out.push({
      rule: err.rule,
      file: result.file,
      line: err.line,
      text: err.text,
      kind: err.kind,
    });
  }
  for (const v of result.violations) {
    out.push({
      rule: v.rule,
      file: result.file,
      line: v.line,
      text: v.text,
      kind: "violation",
    });
  }
  return out;
};

export type ScanTemplateFilesOptions = {
  /** Repository root used to resolve `files` and `baselineFile`. */
  rootDir: string;
  /** Repository-relative template paths (`.astro`, `.vue`). */
  files: readonly string[];
  /** Framework parser extracting class values and syntax errors. */
  parseFile: TemplateParser;
  checks?: readonly TemplateClassCheck[];
  extraChecks?: readonly TemplateClassCheck[];
  /** Repository-relative path to a `baseline.ts` JSON file, if any. */
  baselineFile?: string;
};

/**
 * Scan template files from disk using `parseFile` and enforce any `baseline.ts`
 * counts. Unreadable files throw; parse errors are never paid for by a row.
 */
export const scanTemplateFiles = async ({
  rootDir,
  files,
  parseFile,
  checks = defaultTemplateClassChecks,
  extraChecks = [],
  baselineFile,
}: ScanTemplateFilesOptions): Promise<TemplateFinding[]> => {
  const normalizeOwnerChecks = (
    list: readonly TemplateClassCheck[],
  ): TemplateClassCheck[] => {
    const out: TemplateClassCheck[] = [];
    for (const check of list) {
      if (check.ownerFiles === undefined) {
        out.push(check);
        continue;
      }
      out.push({
        ...check,
        ownerFiles: check.ownerFiles.map((owner) =>
          normalizeRepoPath(rootDir, owner),
        ),
      });
    }
    return out;
  };

  const normalizedChecks = normalizeOwnerChecks(checks);
  const normalizedExtra = normalizeOwnerChecks(extraChecks);
  const seenFiles = new Set<string>();
  const evaluated: TallyFileInput[] = [];

  for (const file of files) {
    const normalized = normalizeRepoPath(rootDir, file);
    if (seenFiles.has(normalized)) {
      continue;
    }
    seenFiles.add(normalized);
    const source = readFileSync(path.join(rootDir, normalized), "utf8");
    const parsed = await parseFile(source, normalized);
    evaluated.push(
      evaluateTemplateValues({
        file: normalized,
        source,
        values: parsed.values,
        parseErrors: parsed.errors,
        checks: normalizedChecks,
        extraChecks: normalizedExtra,
      }),
    );
  }

  const activeRules = new Set(
    [...normalizedChecks, ...normalizedExtra].map((check) => check.rule),
  );
  return tallyBaselineFindings({
    rootDir,
    baselineFile,
    files: evaluated,
    activeRules,
    toolLabel: "template-classes",
  });
};
