// Elevation shadows come from named scale steps or design tokens, never
// hand-written box-shadow lengths.
//
// Flagged:
//   <div className="shadow-[0_4px_12px_rgba(0,0,0,0.12)]">
//   <div className="drop-shadow-[0_2px_4px_black]">
//   <div className="[box-shadow:0_1px_2px_black]">
//   <div style={{ boxShadow: "0 4px 12px rgba(0, 0, 0, 0.12)" }}>
// Allowed:
//   <div className="shadow-sm">
//   <div className="shadow-(--elevation-card)">
//   <div className="shadow-[var(--elevation-card)]">
//   <div className="shadow-[color:#abc] shadow-[#123456]">
//   <div className="[box-shadow:var(--a),_var(--b)]">
//   <div style={{ boxShadow: "var(--elevation-card)" }}>
//   <div style={{ boxShadow: "none" }}>
//
// Options:
//   ownerFiles: paths (relative to oxlint's cwd or absolute) allowed to define
//   raw shadows.

import type { Plugin, Rule } from "@oxlint/plugins";

import {
  createUiStyleRule,
  isTokenOnlyValue,
  normalizeArbitraryValue,
  RAW_SHADOW_VALUE,
} from "./ui-style-matcher.ts";

const RULE_NAME = "no-raw-shadow";

const ARBITRARY_SHADOW = /^(?:drop-|inset-)?shadow-\[([^\]]+)\]$/u;
const ARBITRARY_BOX_SHADOW = /^\[box-shadow:([^\]]+)\]$/iu;

// Colour-only shadow utilities (e.g. `shadow-[#123456]`, `shadow-[color:#abc]`,
// `shadow-[color-mix(in_oklab,var(--a)_50%,transparent)]`) set shadow colour
// rather than box-shadow geometry; `no-raw-colors` owns them.
const SHADOW_COLOR_ONLY =
  /^(?:color:|#[0-9a-f]{3,8}$|(?:rgb|rgba|hsl|hsla|hwb|lab|lch|oklab|oklch|color-mix)\(.+\)$|transparent$|currentcolor$)/iu;

const SHADOW_STYLE_PROPERTIES: ReadonlySet<string> = new Set([
  "boxShadow",
  "box-shadow",
]);

export const isRawShadowUtility = (baseUtility: string): boolean => {
  const shadowMatch = ARBITRARY_SHADOW.exec(baseUtility);
  if (shadowMatch !== null) {
    const rawInner = shadowMatch[1] ?? "";
    if (SHADOW_COLOR_ONLY.test(rawInner.trim())) {
      return false;
    }
    return !isTokenOnlyValue(rawInner);
  }
  const propMatch = ARBITRARY_BOX_SHADOW.exec(baseUtility);
  if (propMatch !== null) {
    const value = normalizeArbitraryValue(propMatch[1] ?? "");
    return value !== "" && RAW_SHADOW_VALUE.test(value);
  }
  return false;
};

const built = createUiStyleRule({
  ruleName: RULE_NAME,
  messageId: "rawShadow",
  message:
    "Do not write raw box-shadow or drop-shadow values. Use a named shadow step (`shadow-xs`..`shadow-2xl`) or a shadow token (`shadow-(--token)` / `shadow-[var(--token)]`).",
  prefilterTokens: ["shadow-[", "box-shadow", "boxShadow"],
  matchesUtility: isRawShadowUtility,
  styleProperties: SHADOW_STYLE_PROPERTIES,
  matchesStyleValue: (value) =>
    value.trim() !== "" && RAW_SHADOW_VALUE.test(value),
});

export const ruleMeta: NonNullable<Rule["meta"]> = built.ruleMeta;
export const createVisitors = built.createVisitors;
const plugin: Plugin = built.plugin;
export default plugin;
