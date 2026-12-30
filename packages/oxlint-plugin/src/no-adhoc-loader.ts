// One loading vocabulary owns spinners and progress indicators. Outside the
// owner file(s), lucide spinner icons, `animate-spin`/`animate-pulse` classes
// and hand-rolled `role="progressbar"` elements create a second vocabulary.
//
// Flagged:
//   <LoaderIcon className="animate-spin" />
//   <Loader2Icon />
//   <div className="size-4 animate-spin" />
//   <div className="bg-muted h-4 animate-pulse" />
//   <div role="progressbar" />
// Allowed:
//   <Loader label="Loading" />
//   <Skeleton className="h-4 w-1/3" />
//
// Options:
//   ownerFiles: paths (relative to oxlint's cwd or absolute) allowed to draw
//     the spinner itself.
//   loaderImport: module specifier named in diagnostics (default
//     "@stll/ui/loader").

import type {
  Context,
  ESTree,
  Plugin,
  Ranged,
  Rule,
  RuleOptionsSchema,
  VisitorWithHooks,
} from "@oxlint/plugins";

import { jsxName } from "./markup.ts";
import { definePlugin } from "./plugin.ts";
import { stringListSchema } from "./rule-options.ts";
import {
  classifyStringUse,
  findAllMatchingUtilities,
  isOwnerFile,
  isProseSentence,
  readOwnerFiles,
  reportUtilityMatches,
} from "./ui-style-matcher.ts";
import { isAstNode, isStringLiteral, staticStringValue } from "./utils.ts";

const RULE_NAME = "no-adhoc-loader";
const DEFAULT_LOADER_IMPORT = "@stll/ui/loader";

const LOADER_ICON_NAMES: ReadonlySet<string> = new Set([
  "Loader2",
  "Loader2Icon",
  "LoaderCircle",
  "LoaderCircleIcon",
  "LoaderIcon",
  "LoaderPinwheel",
  "LoaderPinwheelIcon",
]);

const BANNED_ANIMATE_UTILITY = /^animate-(spin|pulse)$/u;
const EMPTY_STYLE_PROPS: ReadonlySet<string> = new Set();

const OPTIONS_SCHEMA: RuleOptionsSchema = [
  {
    type: "object",
    properties: {
      ownerFiles: stringListSchema,
      loaderImport: { type: "string", minLength: 1 },
    },
    additionalProperties: false,
  },
];

const readLoaderImport = (value: unknown): string => {
  if (value === undefined) {
    return DEFAULT_LOADER_IMPORT;
  }
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(`${RULE_NAME}: loaderImport must be a non-empty string.`);
  }
  return value;
};

const collectRoleValues = (node: unknown, out: string[]): void => {
  if (!isAstNode(node)) {
    return;
  }
  const literal = staticStringValue(node);
  if (literal !== null) {
    out.push(literal);
    return;
  }
  if (isStringLiteral(node)) {
    out.push(node.value);
    return;
  }
  if (node.type === "JSXExpressionContainer") {
    collectRoleValues(node.expression, out);
    return;
  }
  if (
    node.type === "LogicalExpression" ||
    node.type === "ConditionalExpression"
  ) {
    collectRoleValues(node.consequent ?? node.left, out);
    collectRoleValues(node.alternate ?? node.right, out);
  }
};

export const isAdhocLoaderUtility = (baseUtility: string): boolean =>
  BANNED_ANIMATE_UTILITY.test(baseUtility);

export const ruleMeta: NonNullable<Rule["meta"]> = {
  type: "problem",
  messages: {
    loaderIcon:
      "Do not render '{{name}}' as a loading indicator. Use `Loader` from '{{loaderImport}}'.",
    animateUtility:
      "Do not build a loading indicator from 'animate-{{utility}}'. Use `Loader` from '{{loaderImport}}', or `Skeleton` when the content's shape is known.",
    progressbar:
      "Do not hand-roll a progress bar. State progress in `LoaderState`'s detail text, or use `Skeleton` for content with a known shape.",
  },
  schema: OPTIONS_SCHEMA,
};

export const createVisitors = (
  context: Context,
  shouldCheck: (node: Ranged) => boolean = () => true,
): VisitorWithHooks => {
  let loaderImport = DEFAULT_LOADER_IMPORT;
  const allowedLocalNames = new Set<string>();

  const checkAnimateString = (node: ESTree.Node, value: string) => {
    if (!value.includes("animate-")) {
      return;
    }
    const use = classifyStringUse(node, EMPTY_STYLE_PROPS);
    if (use.kind === "comparison" || use.kind === "property-key") {
      return;
    }
    const matches = findAllMatchingUtilities(value, isAdhocLoaderUtility);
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
      (loc, match) => {
        const parsed = /animate-(spin|pulse)/u.exec(match.token);
        if (parsed === null) {
          return;
        }
        context.report({
          loc,
          messageId: "animateUtility",
          data: { utility: parsed[1] ?? "spin", loaderImport },
        });
      },
    );
  };

  return {
    before() {
      const { ownerFiles, raw } = readOwnerFiles(RULE_NAME, context, [
        "loaderImport",
      ]);
      loaderImport = readLoaderImport(raw.loaderImport);
      allowedLocalNames.clear();
      if (isOwnerFile(context, ownerFiles)) {
        return false;
      }
      const text = context.sourceCode.text;
      return (
        text.includes("\\") ||
        text.includes("animate-") ||
        text.includes("progressbar") ||
        text.includes("Loader")
      );
    },
    ImportDeclaration(node) {
      if (node.importKind === "type" || node.source.value !== loaderImport) {
        return;
      }
      for (const specifier of node.specifiers) {
        if (
          specifier.type === "ImportSpecifier" &&
          specifier.importKind === "type"
        ) {
          continue;
        }
        allowedLocalNames.add(specifier.local.name);
      }
    },
    JSXOpeningElement(node) {
      if (
        node.name.type === "JSXIdentifier" &&
        allowedLocalNames.has(node.name.name)
      ) {
        return;
      }
      const name = jsxName(node.name);
      if (name !== null && LOADER_ICON_NAMES.has(name) && shouldCheck(node)) {
        context.report({
          node,
          messageId: "loaderIcon",
          data: { name, loaderImport },
        });
      }
    },
    JSXAttribute(node) {
      if (jsxName(node.name) !== "role") {
        return;
      }
      const values: string[] = [];
      collectRoleValues(node.value, values);
      if (values.includes("progressbar") && shouldCheck(node)) {
        context.report({ node, messageId: "progressbar" });
      }
    },
    Literal(node) {
      if (typeof node.value === "string") {
        checkAnimateString(node, node.value);
      }
    },
    TemplateElement(node) {
      checkAnimateString(node, node.value.cooked ?? node.value.raw);
    },
  };
};

const plugin: Plugin = definePlugin({
  meta: { name: RULE_NAME },
  rules: {
    [RULE_NAME]: { meta: ruleMeta, createOnce: createVisitors },
  },
});

export default plugin;
