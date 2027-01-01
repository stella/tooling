// Shared patterns, option readers and AST visitors for UI style ownership
// rules. Each rule supplies its utility matcher, style-property set and
// messages; the parsing and context checks live here once.

import type {
  Context,
  ESTree,
  Plugin,
  Ranged,
  Rule,
  RuleOptionsSchema,
  VisitorWithHooks,
} from "@oxlint/plugins";
import path from "node:path";

import { classBaseName, jsxName } from "./markup.ts";
import { definePlugin } from "./plugin.ts";
import { optionsRecord, readPathList } from "./rule-options.ts";
import {
  filenameForContext,
  isAstNode,
  isStringLiteral,
  memberPropertyName,
  objectPropertyName,
  unwrapExpression,
} from "./utils.ts";

// --- Shared CSS & Tailwind patterns -----------------------------------------
// Both the Oxlint rules and the Stylelint plugins read from these constants so
// JS/TSX and CSS checks cannot drift.

const CSS_KEYWORDS = "none|inherit|initial|unset|revert|revert-layer";
const SINGLE_VAR_TOKEN = "var\\(\\s*--[a-z0-9_-]+\\s*\\)";
const VAR_TOKEN_LIST = `${SINGLE_VAR_TOKEN}(?:\\s*,\\s*${SINGLE_VAR_TOKEN})*`;
const OPTIONAL_IMPORTANT = "(?:\\s*!important)?";

/** CSS `backdrop-filter` value that is not `none` or a CSS-wide keyword. */
export const RAW_BACKDROP_FILTER_VALUE: RegExp = new RegExp(
  `^(?!\\s*(?:${CSS_KEYWORDS})${OPTIONAL_IMPORTANT}\\s*$).+`,
  "isu",
);

/** CSS `box-shadow` value that is not `none`, a keyword, or token(s) only. */
export const RAW_SHADOW_VALUE: RegExp = new RegExp(
  `^(?!\\s*(?:${CSS_KEYWORDS}|${VAR_TOKEN_LIST})${OPTIONAL_IMPORTANT}\\s*$).+`,
  "isu",
);

/** CSS `font-size` written as a literal `px`, `rem`, or `em` length. */
export const RAW_FONT_SIZE_VALUE: RegExp =
  /^[+-]?(?:\d+|\d*\.\d+)(?:px|rem|em)$/iu;

/** CSS easing written as a raw `cubic-bezier(...)` function. */
export const RAW_EASING_VALUE: RegExp = /cubic-bezier\s*\(/iu;

// --- Utility token & CSS declaration helpers --------------------------------

/** Strip Tailwind's leading (v3) or trailing (v4) important modifier. */
export const stripImportant = (utility: string): string =>
  utility.replace(/^!|!$/gu, "");

/**
 * Normalize a Tailwind arbitrary bracket value: underscores outside CSS custom
 * property names (`--foo_bar`) become spaces, and `\_` unescapes to `_`.
 */
export const normalizeArbitraryValue = (inner: string): string =>
  inner
    .replaceAll(/--[a-z0-9_-]+|\\_|_/giu, (match) => {
      if (match.startsWith("--")) {
        return match;
      }
      return match === "\\_" ? "_" : " ";
    })
    .trim();

/** Whether an arbitrary bracket inner value is only CSS custom properties. */
export const isTokenOnlyValue = (inner: string): boolean => {
  const cleaned = normalizeArbitraryValue(inner);
  return new RegExp(`^(?:${CSS_KEYWORDS}|${VAR_TOKEN_LIST})$`, "iu").test(
    cleaned,
  );
};

export type UtilityMatch = {
  token: string;
  start: number;
  end: number;
};

/** Return every matching utility token in `value` with its character span. */
export const findAllMatchingUtilities = (
  value: string,
  matchesUtility: (baseUtility: string) => boolean,
): UtilityMatch[] => {
  const matches: UtilityMatch[] = [];
  for (const match of value.matchAll(/\S+/gu)) {
    const token = match[0];
    const base = stripImportant(classBaseName(token));
    if (matchesUtility(base)) {
      matches.push({
        token,
        start: match.index,
        end: match.index + token.length,
      });
    }
  }
  return matches;
};

// --- Context classification -------------------------------------------------

const COMPARISON_OPERATORS: ReadonlySet<string> = new Set([
  "==",
  "!=",
  "===",
  "!==",
  "<",
  "<=",
  ">",
  ">=",
  "in",
  "instanceof",
]);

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
  "toContainEqual",
  "toEqual",
  "toHaveAttribute",
  "toHaveClass",
  "toHaveStyle",
  "toMatch",
  "toMatchObject",
  "toStrictEqual",
]);

const CLASS_COMPOSERS: ReadonlySet<string> = new Set([
  "cn",
  "cva",
  "clsx",
  "cx",
  "twMerge",
  "twJoin",
  "tv",
]);
const CLASS_PROP = /^class$|class(?:Name|Names|es|List)$/iu;
const NON_CLASS_JSX_ATTR = /^(?:title|alt|placeholder|aria-.+|data-.+)$/iu;
const CLASS_CONSTANT = /class(?:_?names?|es)?$/iu;

const CLASS_CARRIERS: ReadonlySet<string> = new Set([
  "ArrayExpression",
  "ConditionalExpression",
  "JSXExpressionContainer",
  "LogicalExpression",
  "ObjectExpression",
  "ParenthesizedExpression",
  "Property",
  "TemplateLiteral",
  "TSAsExpression",
  "TSSatisfiesExpression",
]);

const VALUE_CARRIERS: ReadonlySet<string> = new Set([
  "ConditionalExpression",
  "LogicalExpression",
  "ParenthesizedExpression",
  "TemplateLiteral",
  "TSAsExpression",
  "TSSatisfiesExpression",
]);

export type StringContext =
  | { kind: "class" }
  | { kind: "style"; property: string }
  | { kind: "comparison" }
  | { kind: "property-key" }
  | { kind: "unknown" };

/** Classify how a string literal or template chunk is used in the AST. */
export const classifyStringUse = (
  node: ESTree.Node,
  styleProperties: ReadonlySet<string>,
): StringContext => {
  let valueOnly = true;
  let child: ESTree.Node = node;
  let isPropertyKey = false;

  for (
    let ancestor: ESTree.Node | null = node.parent;
    ancestor !== null;
    child = ancestor, ancestor = ancestor.parent
  ) {
    if (ancestor.type === "SwitchCase") {
      return { kind: "comparison" };
    }
    if (ancestor.type === "BinaryExpression") {
      if (COMPARISON_OPERATORS.has(ancestor.operator)) {
        return { kind: "comparison" };
      }
      if (ancestor.operator === "+") {
        continue;
      }
      return { kind: "unknown" };
    }
    if (ancestor.type === "JSXAttribute") {
      const attrName = jsxName(ancestor.name) ?? "";
      if (CLASS_PROP.test(attrName)) {
        return { kind: "class" };
      }
      if (NON_CLASS_JSX_ATTR.test(attrName)) {
        return { kind: "comparison" };
      }
      return { kind: "unknown" };
    }
    if (ancestor.type === "CallExpression") {
      if (
        ancestor.callee.type === "Identifier" &&
        CLASS_COMPOSERS.has(ancestor.callee.name)
      ) {
        return { kind: "class" };
      }
      const method =
        ancestor.callee.type === "MemberExpression"
          ? memberPropertyName(ancestor.callee)
          : null;
      return method !== null && NON_APPLYING_METHODS.has(method)
        ? { kind: "comparison" }
        : { kind: "unknown" };
    }
    if (ancestor.type === "VariableDeclarator") {
      return ancestor.id.type === "Identifier" &&
        CLASS_CONSTANT.test(ancestor.id.name)
        ? { kind: "class" }
        : { kind: "unknown" };
    }
    if (ancestor.type === "AssignmentExpression") {
      const property =
        ancestor.left.type === "MemberExpression"
          ? memberPropertyName(ancestor.left)
          : null;
      return valueOnly && property !== null && styleProperties.has(property)
        ? { kind: "style", property }
        : { kind: "unknown" };
    }
    if (ancestor.type === "Property") {
      if (ancestor.key === child) {
        isPropertyKey = true;
        valueOnly = false;
        continue;
      }
      const name = objectPropertyName(ancestor);
      if (valueOnly && name !== null && styleProperties.has(name)) {
        return { kind: "style", property: name };
      }
      if (name !== null && CLASS_PROP.test(name)) {
        return { kind: "class" };
      }
      valueOnly = false;
      continue;
    }
    if (!VALUE_CARRIERS.has(ancestor.type)) {
      valueOnly = false;
    }
    if (!CLASS_CARRIERS.has(ancestor.type)) {
      return isPropertyKey ? { kind: "property-key" } : { kind: "unknown" };
    }
  }
  return isPropertyKey ? { kind: "property-key" } : { kind: "unknown" };
};

const PROSE_CONNECTOR =
  /\b(?:avoid|instead\s+of|never|prefer|replace|should|sparingly|use|with)\b/iu;
const SENTENCE_END = /[.?:](?:\s|$)/u;
const PROSE_QUOTES = /["'`]/u;
const CAPITALIZED_LEAD = /^[A-Z][a-z]+\s/u;

/**
 * Whether an unattributed string reads as prose rather than a Tailwind class
 * list. Because all five rules match unmistakable CSS utility syntax
 * (`text-[13px]`, `shadow-[...]`, `backdrop-blur-*`, `ease-[...]`,
 * `animate-spin`), skipping prose sentences avoids maintaining a brittle
 * allowlist of plain display utilities like `table`.
 */
export const isProseSentence = (value: string): boolean => {
  const trimmed = value.trim();
  if (!/\s/u.test(trimmed)) {
    return false;
  }
  return (
    PROSE_QUOTES.test(trimmed) ||
    CAPITALIZED_LEAD.test(trimmed) ||
    SENTENCE_END.test(trimmed) ||
    PROSE_CONNECTOR.test(trimmed)
  );
};

// --- Composed style-value extraction ----------------------------------------

const MAX_STYLE_COMBINATIONS = 16;
const UNKNOWN_PART = "\uE000";

type StyleValue = { text: string; hasStatic: boolean };

const UNKNOWN_STYLE_VALUE: StyleValue = {
  text: UNKNOWN_PART,
  hasStatic: false,
};

/**
 * Turn unknown-part sentinels into neutral stand-ins before matching:
 * - inside `var(...)`: part of a valid custom-property name
 * - alone between start/end/comma/space: an allowed token (`var(--_)`)
 * - whole value made only of placeholders/commas/spaces: empty (skip)
 * - elsewhere (e.g. `0 1px ${c}`, `blur(${n}px)`): `"0"`
 */
const materializeStyleValue = (raw: string): string => {
  const trimmed = raw.trim();
  if (trimmed === "" || /^[\uE000,\s]+$/u.test(trimmed)) {
    return "";
  }
  return trimmed
    .replaceAll(/var\(\s*\uE000\s*\)/giu, "var(--_)")
    .replaceAll(/var\(\s*--[^)]*\)/giu, (segment) =>
      segment.replaceAll(UNKNOWN_PART, "0"),
    )
    .replaceAll(/(^|,)\s*\uE000(?=\s*(?:,|$))/gu, "$1 var(--_)")
    .replaceAll(UNKNOWN_PART, "0")
    .trim();
};

const combineStyleParts = (
  parts: readonly (readonly StyleValue[])[],
): StyleValue[] => {
  const normalized = parts.map((part) =>
    part.length > 0 ? part : [UNKNOWN_STYLE_VALUE],
  );
  let product = 1;
  for (const alts of normalized) {
    product *= alts.length;
    if (product > MAX_STYLE_COMBINATIONS) {
      break;
    }
  }
  if (product <= MAX_STYLE_COMBINATIONS) {
    let acc: StyleValue[] = [{ text: "", hasStatic: false }];
    for (const alts of normalized) {
      const next: StyleValue[] = [];
      for (const prefix of acc) {
        for (const alt of alts) {
          next.push({
            text: prefix.text + alt.text,
            hasStatic: prefix.hasStatic || alt.hasStatic,
          });
        }
      }
      acc = next;
    }
    return acc;
  }
  // Past the cap: keep the first alternative of each part, and also test each
  // alternative of every branching part once in place.
  const base = normalized.map((alts) => alts.at(0) ?? UNKNOWN_STYLE_VALUE);
  const join = (items: readonly StyleValue[]): StyleValue => ({
    text: items.map((item) => item.text).join(""),
    hasStatic: items.some((item) => item.hasStatic),
  });
  const values: StyleValue[] = [join(base)];
  for (const [index, alts] of normalized.entries()) {
    for (let altIndex = 1; altIndex < alts.length; altIndex += 1) {
      const copy = [...base];
      copy[index] = alts[altIndex] ?? UNKNOWN_STYLE_VALUE;
      values.push(join(copy));
    }
  }
  return values;
};

const collectWholeStyleValues = (node: unknown): StyleValue[] => {
  const expr = unwrapExpression(node);
  if (!isAstNode(expr)) {
    return [UNKNOWN_STYLE_VALUE];
  }
  if (isStringLiteral(expr)) {
    return [{ text: expr.value, hasStatic: expr.value.trim() !== "" }];
  }
  if (expr.type === "ConditionalExpression") {
    return [
      ...collectWholeStyleValues(expr.consequent),
      ...collectWholeStyleValues(expr.alternate),
    ];
  }
  if (expr.type === "LogicalExpression") {
    const right = collectWholeStyleValues(expr.right);
    if (expr.operator === "&&") {
      return right;
    }
    return [...collectWholeStyleValues(expr.left), ...right];
  }
  if (
    expr.type === "TemplateLiteral" &&
    Array.isArray(expr.quasis) &&
    Array.isArray(expr.expressions)
  ) {
    const parts: StyleValue[][] = [];
    for (let index = 0; index < expr.quasis.length; index += 1) {
      const quasi = expr.quasis[index];
      if (
        isAstNode(quasi) &&
        typeof quasi.value === "object" &&
        quasi.value !== null
      ) {
        const cooked = Reflect.get(quasi.value, "cooked");
        const raw = Reflect.get(quasi.value, "raw");
        let part = "";
        if (typeof cooked === "string") {
          part = cooked;
        } else if (typeof raw === "string") {
          part = raw;
        }
        parts.push([{ text: part, hasStatic: part.trim() !== "" }]);
      }
      if (index < expr.expressions.length) {
        parts.push(collectWholeStyleValues(expr.expressions[index]));
      }
    }
    return combineStyleParts(parts);
  }
  if (expr.type === "BinaryExpression" && expr.operator === "+") {
    return combineStyleParts([
      collectWholeStyleValues(expr.left),
      collectWholeStyleValues(expr.right),
    ]);
  }
  return [UNKNOWN_STYLE_VALUE];
};

// --- Exact location reporting -----------------------------------------------

export const reportUtilityMatches = (
  context: Context,
  node: ESTree.Node,
  value: string,
  matches: readonly UtilityMatch[],
  shouldCheck: (target: Ranged) => boolean,
  onReport: (
    loc: {
      start: { line: number; column: number };
      end: { line: number; column: number };
    },
    match: UtilityMatch,
  ) => void,
): void => {
  const source = context.sourceCode.getText(node);
  const directIndex = source.indexOf(value);
  let searchFrom = 0;

  for (const match of matches) {
    let startOffset: number;
    let endOffset: number;
    if (directIndex !== -1) {
      startOffset = node.range[0] + directIndex + match.start;
      endOffset = node.range[0] + directIndex + match.end;
    } else {
      const found = source.indexOf(match.token, searchFrom);
      if (found !== -1) {
        startOffset = node.range[0] + found;
        endOffset = startOffset + match.token.length;
        searchFrom = found + match.token.length;
      } else {
        startOffset = node.range[0];
        endOffset = node.range[1];
      }
    }
    if (!shouldCheck({ range: [startOffset, endOffset] })) {
      continue;
    }
    onReport(
      {
        start: context.sourceCode.getLocFromIndex(startOffset),
        end: context.sourceCode.getLocFromIndex(endOffset),
      },
      match,
    );
  }
};

// --- Owner-file options & shared rule builder -------------------------------

const ownerFileEntrySchema = {
  oneOf: [
    { type: "string", minLength: 1 },
    {
      type: "object",
      properties: {
        path: { type: "string", minLength: 1 },
        reason: { type: "string", minLength: 1 },
      },
      required: ["path", "reason"],
      additionalProperties: false,
    },
  ],
} as const;

export const ownerFilesOptionSchema = {
  type: "array",
  items: ownerFileEntrySchema,
} as const;

const ownerFilesSchema: RuleOptionsSchema = [
  {
    type: "object",
    properties: {
      ownerFiles: ownerFilesOptionSchema,
    },
    additionalProperties: false,
  },
];

const extractOwnerFilePaths = (
  label: string,
  value: unknown,
): string[] | undefined => {
  if (value === undefined) {
    return undefined;
  }
  if (!Array.isArray(value)) {
    throw new Error(
      `${label}: expected an array of file paths or { path, reason } entries.`,
    );
  }
  const paths: string[] = [];
  for (const entry of value) {
    if (typeof entry === "string") {
      paths.push(entry);
      continue;
    }
    if (
      typeof entry === "object" &&
      entry !== null &&
      !Array.isArray(entry) &&
      "path" in entry &&
      "reason" in entry &&
      typeof entry.path === "string" &&
      typeof entry.reason === "string"
    ) {
      if (entry.reason.trim().length === 0) {
        throw new Error(
          `${label}: owner entry for "${entry.path}" must include a non-empty reason.`,
        );
      }
      paths.push(entry.path);
      continue;
    }
    throw new Error(
      `${label}: each ownerFiles entry must be a file path string or { path, reason }.`,
    );
  }
  return paths;
};

export const readOwnerFiles = (
  ruleName: string,
  context: Context,
  extraKeys: readonly string[] = [],
): { ownerFiles: ReadonlySet<string>; raw: Record<string, unknown> } => {
  const raw = optionsRecord(ruleName, context.options[0], [
    "ownerFiles",
    ...extraKeys,
  ]);
  const ownerPaths = extractOwnerFilePaths(
    `${ruleName} ownerFiles`,
    raw.ownerFiles,
  );
  const files = readPathList(
    { label: `${ruleName} ownerFiles`, cwd: context.cwd },
    ownerPaths,
    "file",
  );
  return { ownerFiles: new Set(files), raw };
};

export const isOwnerFile = (
  context: Context,
  ownerFiles: ReadonlySet<string>,
): boolean => {
  if (ownerFiles.size === 0) {
    return false;
  }
  return ownerFiles.has(path.resolve(filenameForContext(context)));
};

export type UiStyleRuleSpec = {
  ruleName: string;
  messageId: string;
  message: string;
  /** Cheap substrings checked in `before()` to skip untouched files. */
  prefilterTokens: readonly string[];
  /** Matches a single utility after variant and `!` stripping. */
  matchesUtility: (baseUtility: string) => boolean;
  /** Style object / element.style property names this rule guards. */
  styleProperties?: ReadonlySet<string>;
  /** Tests a composed style property value when `styleProperties` matches. */
  matchesStyleValue?: (value: string, property: string) => boolean;
};

const EMPTY_SET: ReadonlySet<string> = new Set();

export type UiStyleRuleBundle = {
  ruleMeta: NonNullable<Rule["meta"]>;
  createVisitors: (
    context: Context,
    shouldCheck?: (node: Ranged) => boolean,
  ) => VisitorWithHooks;
  plugin: Plugin;
};

export const createUiStyleRule = (spec: UiStyleRuleSpec): UiStyleRuleBundle => {
  const styleProperties = spec.styleProperties ?? EMPTY_SET;

  const ruleMeta: NonNullable<Rule["meta"]> = {
    type: "problem",
    messages: {
      [spec.messageId]: spec.message,
    },
    schema: ownerFilesSchema,
  };

  const createVisitors = (
    context: Context,
    shouldCheck: (node: Ranged) => boolean = () => true,
  ): VisitorWithHooks => {
    let ownerFiles: ReadonlySet<string> = EMPTY_SET;

    const checkStyleExpression = (expr: unknown, property: string) => {
      if (spec.matchesStyleValue === undefined || !isAstNode(expr)) {
        return;
      }
      const values = collectWholeStyleValues(expr);
      const hasRaw = values.some((entry) => {
        if (!entry.hasStatic) {
          return false;
        }
        const value = materializeStyleValue(entry.text);
        return (
          value !== "" && spec.matchesStyleValue?.(value, property) === true
        );
      });
      if (hasRaw && shouldCheck(expr)) {
        context.report({
          loc: {
            start: context.sourceCode.getLocFromIndex(expr.range[0]),
            end: context.sourceCode.getLocFromIndex(expr.range[1]),
          },
          messageId: spec.messageId,
        });
      }
    };

    const checkString = (node: ESTree.Node, value: string) => {
      if (value === "") {
        return;
      }
      const use = classifyStringUse(node, styleProperties);
      if (
        use.kind === "comparison" ||
        use.kind === "property-key" ||
        use.kind === "style"
      ) {
        return;
      }
      const matches = findAllMatchingUtilities(value, spec.matchesUtility);
      if (matches.length === 0) {
        return;
      }
      if (use.kind === "unknown" && isProseSentence(value)) {
        return;
      }
      reportUtilityMatches(
        context,
        node,
        value,
        matches,
        shouldCheck,
        (loc) => {
          context.report({ loc, messageId: spec.messageId });
        },
      );
    };

    return {
      before() {
        ownerFiles = readOwnerFiles(spec.ruleName, context).ownerFiles;
        if (isOwnerFile(context, ownerFiles)) {
          return false;
        }
        const text = context.sourceCode.text;
        return (
          text.includes("\\") ||
          spec.prefilterTokens.some((token) => text.includes(token))
        );
      },
      Property(node) {
        const name = objectPropertyName(node);
        if (name !== null && styleProperties.has(name)) {
          checkStyleExpression(node.value, name);
        }
      },
      AssignmentExpression(node) {
        const name =
          node.left.type === "MemberExpression"
            ? memberPropertyName(node.left)
            : null;
        if (name !== null && styleProperties.has(name)) {
          checkStyleExpression(node.right, name);
        }
      },
      Literal(node) {
        if (typeof node.value === "string") {
          checkString(node, node.value);
        }
      },
      TemplateElement(node) {
        checkString(node, node.value.cooked ?? node.value.raw);
      },
    };
  };

  const plugin: Plugin = definePlugin({
    meta: { name: spec.ruleName },
    rules: {
      [spec.ruleName]: { meta: ruleMeta, createOnce: createVisitors },
    },
  });

  return { ruleMeta, createVisitors, plugin };
};
