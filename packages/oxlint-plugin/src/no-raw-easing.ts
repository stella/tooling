// Motion curves come from named easing utilities or shared tokens, never
// hand-written cubic-bezier() or arbitrary ease-[...] literals.
//
// Flagged:
//   <div className="ease-[cubic-bezier(0.22,1,0.36,1)]">
//   <div className="[transition-timing-function:cubic-bezier(0.22,1,0.36,1)]">
//   <div style={{ transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)" }}>
// Allowed:
//   <div className="ease-out">
//   <div className="ease-(--ease-standard)">
//   <div className="ease-[var(--ease-standard)]">
//   <div style={{ transitionTimingFunction: "var(--ease-standard)" }}>
//
// Options:
//   ownerFiles: paths (relative to oxlint's cwd or absolute) allowed to define
//   raw easing curves.

import type { Plugin, Rule } from "@oxlint/plugins";

import {
  createUiStyleRule,
  isTokenOnlyValue,
  RAW_EASING_VALUE,
} from "./ui-style-matcher.ts";

const RULE_NAME = "no-raw-easing";

const ARBITRARY_EASE = /^ease-\[([^\]]+)\]$/u;
const ARBITRARY_BEZIER_PROP = /^\[[^\]]*cubic-bezier\s*\(/iu;
const CSS_EASING_CHARS = /^[a-zA-Z0-9_.,()/%+*!\s-]+$/u;
const EASING_PROSE_WORD =
  /(?<![a-z0-9-])(?:a|an|are|avoid|be|been|for|here|in|invalid|is|learn|not|of|on|prefer|that|the|there|this|to|use|valid|was|were|with)(?![a-z0-9-])/iu;

const EASING_STYLE_PROPERTIES: ReadonlySet<string> = new Set([
  "transitionTimingFunction",
  "animationTimingFunction",
  "easing",
  "transition-timing-function",
  "animation-timing-function",
  "transition",
  "animation",
]);

export const isRawEasingUtility = (baseUtility: string): boolean => {
  const easeMatch = ARBITRARY_EASE.exec(baseUtility);
  if (easeMatch !== null) {
    return !isTokenOnlyValue(easeMatch[1] ?? "");
  }
  return ARBITRARY_BEZIER_PROP.test(baseUtility);
};

const isRawEasingStyleValue = (value: string): boolean => {
  const trimmed = value.trim();
  return (
    RAW_EASING_VALUE.test(trimmed) &&
    CSS_EASING_CHARS.test(trimmed) &&
    !EASING_PROSE_WORD.test(trimmed)
  );
};

const built = createUiStyleRule({
  ruleName: RULE_NAME,
  messageId: "rawEasing",
  message:
    "Do not write raw `cubic-bezier(...)` or literal `ease-[...]` curves. Use a named easing (`ease-out`, `ease-in-out`, `ease-linear`) or an easing token.",
  prefilterTokens: ["ease-[", "cubic-bezier"],
  matchesUtility: isRawEasingUtility,
  styleProperties: EASING_STYLE_PROPERTIES,
  matchesStyleValue: isRawEasingStyleValue,
});

export const ruleMeta: NonNullable<Rule["meta"]> = built.ruleMeta;
export const createVisitors = built.createVisitors;
const plugin: Plugin = built.plugin;
export default plugin;
