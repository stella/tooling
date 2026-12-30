// Text sizes come from the named Tailwind type scale, not arbitrary px, rem
// or em lengths.
//
// Flagged:
//   <span className="text-[13px]">
//   <span className="sm:text-[0.8125rem]/5">
//   <span className="!text-[1.1em]">
// Allowed:
//   <span className="text-sm">
//   <span className="text-[var(--font-size-body)]">
//   <span className="text-(--font-size-body)">
//   <span className="text-[color:var(--foreground)]">
//
// Options:
//   ownerFiles: paths (relative to oxlint's cwd or absolute) exempt from this
//   rule.

import type { Plugin, Rule } from "@oxlint/plugins";

import { createUiStyleRule, RAW_FONT_SIZE_VALUE } from "./ui-style-matcher.ts";

const RULE_NAME = "text-scale";

const ARBITRARY_TEXT_SIZE = /^text-\[(?:length:)?([^\]]+)\](?:\/\S+)?$/iu;

export const isOffScaleTextUtility = (baseUtility: string): boolean => {
  const match = ARBITRARY_TEXT_SIZE.exec(baseUtility);
  return match !== null && RAW_FONT_SIZE_VALUE.test((match[1] ?? "").trim());
};

const built = createUiStyleRule({
  ruleName: RULE_NAME,
  messageId: "offScaleText",
  message:
    "Do not write arbitrary text sizes (`text-[<length>]`). Use a named step from the type scale (`text-xs`..`text-xl`) or a typography token.",
  prefilterTokens: ["text-["],
  matchesUtility: isOffScaleTextUtility,
});

export const ruleMeta: NonNullable<Rule["meta"]> = built.ruleMeta;
export const createVisitors = built.createVisitors;
const plugin: Plugin = built.plugin;
export default plugin;
