// Stylelint plugins and configuration helper built from the same value
// patterns as the UI style Oxlint rules. Each style kind is its own rule
// (`stll/no-raw-backdrop-filter`, `stll/no-raw-shadow`, `stll/text-scale`,
// `stll/no-raw-easing`) built with Stylelint's public `createPlugin` and
// `utils.report` APIs.
//
// This subpath requires the optional `stylelint` peer dependency and is
// intentionally not re-exported from `@stll/oxlint-plugin`'s main entry so
// Oxlint-only consumers do not need `stylelint` installed.
//
// CSS baseline rows live in a separate baseline file from Oxlint's baseline
// (for example `stylelint-baseline.json`), checked with
// `checkStylelintBaseline` and `stll-lint-baseline check --base <ref> --file stylelint-baseline.json`.

import stylelint, { type Plugin, type Rule } from "stylelint";

import {
  normalizeRepoPath,
  tallyBaselineFindings,
  type TallyError,
  type TallyFileInput,
  type TallyFinding,
  type TallyViolation,
} from "./baseline-tally.ts";
import {
  RAW_BACKDROP_FILTER_VALUE,
  RAW_EASING_VALUE,
  RAW_FONT_SIZE_VALUE,
  RAW_SHADOW_VALUE,
} from "./ui-style-matcher.ts";

export const STYLELINT_RULE_NAMES = {
  backdropFilter: "stll/no-raw-backdrop-filter",
  shadow: "stll/no-raw-shadow",
  fontSize: "stll/text-scale",
  easing: "stll/no-raw-easing",
} as const;

type DeclRuleSpec = {
  ruleName: string;
  property: RegExp;
  disallowedValue: RegExp;
  message: (prop: string, value: string) => string;
};

const createDeclPlugin = ({
  ruleName,
  property,
  disallowedValue,
  message,
}: DeclRuleSpec): Plugin => {
  const messages = stylelint.utils.ruleMessages(ruleName, {
    rejected: (prop: string, value: string) => message(prop, value),
  });
  const ruleFunction: Rule = (primary) => (root, result) => {
    const validOptions = stylelint.utils.validateOptions(result, ruleName, {
      actual: primary,
      possible: [true],
    });
    if (!validOptions) {
      return;
    }
    root.walkDecls(property, (decl) => {
      if (disallowedValue.test(decl.value)) {
        stylelint.utils.report({
          result,
          ruleName,
          message: messages.rejected(decl.prop, decl.value),
          node: decl,
          word: decl.value,
        });
      }
    });
  };
  ruleFunction.ruleName = ruleName;
  ruleFunction.messages = messages;
  return stylelint.createPlugin(ruleName, ruleFunction);
};

export const uiStylesStylelintPlugins: readonly Plugin[] = [
  createDeclPlugin({
    ruleName: STYLELINT_RULE_NAMES.backdropFilter,
    property: /^(?:-webkit-)?backdrop-filter$/iu,
    disallowedValue: RAW_BACKDROP_FILTER_VALUE,
    message: (prop, value) =>
      `Do not apply raw backdrop filters outside surface owner files ("${prop}: ${value}").`,
  }),
  createDeclPlugin({
    ruleName: STYLELINT_RULE_NAMES.shadow,
    property: /^box-shadow$/iu,
    disallowedValue: RAW_SHADOW_VALUE,
    message: (prop, value) =>
      `Do not write raw box-shadow values ("${prop}: ${value}"). Use a shadow token (\`var(--token)\`) or \`none\`.`,
  }),
  createDeclPlugin({
    ruleName: STYLELINT_RULE_NAMES.fontSize,
    property: /^font-size$/iu,
    disallowedValue: RAW_FONT_SIZE_VALUE,
    message: (prop, value) =>
      `Do not write raw font-size lengths ("${prop}: ${value}"). Use a typography token.`,
  }),
  createDeclPlugin({
    ruleName: STYLELINT_RULE_NAMES.easing,
    property: /^(?:transition|animation)(?:-timing-function)?$/iu,
    disallowedValue: RAW_EASING_VALUE,
    message: (prop, value) =>
      `Do not write raw cubic-bezier() curves ("${prop}: ${value}"). Use a named easing or an easing token.`,
  }),
];

const isStringArray = (value: unknown): value is readonly string[] =>
  Array.isArray(value);

export type UiStylesStylelintOwnerFiles = {
  backdropFilter?: readonly string[];
  shadow?: readonly string[];
  fontSize?: readonly string[];
  easing?: readonly string[];
};

export type UiStylesStylelintOptions = {
  /**
   * Files allowed to define raw values. Pass a flat list to exempt those files
   * from every `stll/*` rule, or an object to exempt per rule.
   */
  ownerFiles?: readonly string[] | UiStylesStylelintOwnerFiles;
  /**
   * Reject literal `px`/`rem`/`em` lengths on `font-size`. Defaults to `true`;
   * set `false` when stylesheets own base typography scales.
   */
  fontSize?: boolean;
};

export type UiStylesStylelintOverride = {
  files: string[];
  rules: Record<string, null>;
};

export type UiStylesStylelintConfig = {
  plugins: Plugin[];
  rules: Record<string, true>;
  overrides: UiStylesStylelintOverride[];
};

/**
 * Build a Stylelint config fragment enforcing backdrop-filter, box-shadow,
 * font-size and easing ownership through dedicated `stll/*` rules. Safe to
 * combine with existing `declaration-property-value-disallowed-list` rules.
 */
export const createUiStylesStylelintConfig = (
  options: UiStylesStylelintOptions = {},
): UiStylesStylelintConfig => {
  const includeFontSize = options.fontSize ?? true;
  const rules: Record<string, true> = {
    [STYLELINT_RULE_NAMES.backdropFilter]: true,
    [STYLELINT_RULE_NAMES.shadow]: true,
    ...(includeFontSize ? { [STYLELINT_RULE_NAMES.fontSize]: true } : {}),
    [STYLELINT_RULE_NAMES.easing]: true,
  };
  const overrides: UiStylesStylelintOverride[] = [];
  const { ownerFiles } = options;

  const normalizeOwnerPattern = (pattern: string): string =>
    pattern.replaceAll("\\", "/").replace(/^\.\//u, "");

  if (isStringArray(ownerFiles)) {
    if (ownerFiles.length > 0) {
      overrides.push({
        files: ownerFiles.map(normalizeOwnerPattern),
        rules: Object.fromEntries(
          Object.keys(rules).map((name) => [name, null]),
        ),
      });
    }
  } else if (ownerFiles !== undefined) {
    const groups: readonly [readonly string[] | undefined, string][] = [
      [ownerFiles.backdropFilter, STYLELINT_RULE_NAMES.backdropFilter],
      [ownerFiles.shadow, STYLELINT_RULE_NAMES.shadow],
      [ownerFiles.fontSize, STYLELINT_RULE_NAMES.fontSize],
      [ownerFiles.easing, STYLELINT_RULE_NAMES.easing],
    ];
    const disabledByFile = new Map<string, Set<string>>();
    for (const [files, ruleName] of groups) {
      if (files === undefined || !(ruleName in rules)) {
        continue;
      }
      for (const rawFile of files) {
        const file = normalizeOwnerPattern(rawFile);
        const set = disabledByFile.get(file) ?? new Set<string>();
        set.add(ruleName);
        disabledByFile.set(file, set);
      }
    }
    for (const [file, disabled] of disabledByFile) {
      overrides.push({
        files: [file],
        rules: Object.fromEntries([...disabled].map((name) => [name, null])),
      });
    }
  }

  return {
    plugins: [...uiStylesStylelintPlugins],
    rules,
    overrides,
  };
};

// --- Baseline enforcement over Stylelint JSON output ------------------------

export type StylelintJsonWarning = {
  line: number;
  rule: string;
  text: string;
};

export type StylelintJsonFileResult = {
  source?: string;
  errored?: boolean;
  ignored?: boolean;
  invalidOptionWarnings?: readonly { text: string }[];
  parseErrors?: readonly { line?: number; text?: string }[];
  warnings: readonly StylelintJsonWarning[];
};

export type StylelintBaselineFinding = TallyFinding;

export type CheckStylelintBaselineOptions = {
  rootDir: string;
  baselineFile: string;
  /** Parsed output of `stylelint --formatter json`. */
  results: readonly StylelintJsonFileResult[];
  /** Prefix added to unprefixed Stylelint rule names (default `"stylelint"`). */
  rulePrefix?: string;
};

const normalizeStylelintRuleId = (rule: string, prefix: string): string =>
  rule.includes("/") ? rule : `${prefix}/${rule}`;

const UNKNOWN_RULE_TEXT = /^Unknown rule\b/iu;

/**
 * Enforce `baseline.ts` counts over `stylelint --formatter json` output.
 * Syntax errors (`CssSyntaxError`, `parseErrors`), unknown rules, and
 * `invalidOptionWarnings` are always reported and can never be absorbed by a
 * baseline row.
 */
export const checkStylelintBaseline = ({
  rootDir,
  baselineFile,
  results,
  rulePrefix = "stylelint",
}: CheckStylelintBaselineOptions): StylelintBaselineFinding[] => {
  const files: TallyFileInput[] = [];
  const seenErrors = new Map<string, TallyError[]>();

  for (const entry of results) {
    const file =
      entry.source === undefined
        ? "<unknown>"
        : normalizeRepoPath(rootDir, entry.source);
    if (entry.source !== undefined) {
      const existingErrors = seenErrors.get(file);
      if (existingErrors !== undefined) {
        existingErrors.push({
          rule: `${rulePrefix}/invalid-option`,
          line: 1,
          text: `${file} appears twice in the results: check one run per row file.`,
          kind: "invalid-option",
        });
        continue;
      }
    }

    const errors: TallyError[] = [];
    if (entry.source !== undefined) {
      seenErrors.set(file, errors);
    }
    for (const invalid of entry.invalidOptionWarnings ?? []) {
      errors.push({
        rule: `${rulePrefix}/invalid-option`,
        line: 1,
        text: invalid.text,
        kind: "invalid-option",
      });
    }
    for (const parseError of entry.parseErrors ?? []) {
      errors.push({
        rule: `${rulePrefix}/parse-error`,
        line: parseError.line ?? 1,
        text: parseError.text ?? "Stylelint parse error",
        kind: "parse-error",
      });
    }

    const violations: TallyViolation[] = [];
    for (const warning of entry.warnings) {
      // Stylelint reports CSS syntax errors (`CssSyntaxError`) and missing
      // plugins (`Unknown rule ...`) inside `warnings`. Treat both as
      // unconditional errors so a baseline row can never hide them.
      if (warning.rule === "CssSyntaxError") {
        errors.push({
          rule: `${rulePrefix}/CssSyntaxError`,
          line: warning.line,
          text: warning.text,
          kind: "parse-error",
        });
        continue;
      }
      if (UNKNOWN_RULE_TEXT.test(warning.text)) {
        errors.push({
          rule: normalizeStylelintRuleId(warning.rule, rulePrefix),
          line: warning.line,
          text: warning.text,
          kind: "invalid-option",
        });
        continue;
      }
      violations.push({
        rule: normalizeStylelintRuleId(warning.rule, rulePrefix),
        line: warning.line,
        text: warning.text,
      });
    }

    files.push({
      file,
      ...(entry.ignored === true ? { ignored: true } : {}),
      violations,
      errors,
    });
  }

  return tallyBaselineFindings({
    rootDir,
    baselineFile,
    files,
    toolLabel: "Stylelint",
  });
};
