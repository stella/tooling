// Backdrop blur and saturation belong to one surface owner; controls and
// panels stay solid.
//
// Flagged:
//   <div className="backdrop-blur-md">
//   <div className="sm:backdrop-saturate-150">
//   <div className="[backdrop-filter:blur(8px)]">
//   <div style={{ backdropFilter: "blur(8px)" }}>
// Allowed:
//   <div className="backdrop-blur-none">
//   <div className="supports-[backdrop-filter]:bg-background/90">
//   <div className="supports-[backdrop-filter:blur(0)]:bg-white/90">
//   <div style={{ backdropFilter: "none" }}>
//
// Options:
//   ownerFiles: paths (relative to oxlint's cwd or absolute) allowed to draw
//   backdrop filters.

import type { Plugin, Rule } from "@oxlint/plugins";

import {
  createUiStyleRule,
  normalizeArbitraryValue,
  RAW_BACKDROP_FILTER_VALUE,
} from "./ui-style-matcher.ts";

const RULE_NAME = "no-raw-backdrop-filter";

const BACKDROP_UTILITY = /^backdrop-(?:blur|saturate)(?:-(?!none$).+)?$/u;
const ARBITRARY_BACKDROP = /^\[(?:-webkit-)?backdrop-filter:([^\]]+)\]$/iu;

const BACKDROP_STYLE_PROPERTIES: ReadonlySet<string> = new Set([
  "backdropFilter",
  "WebkitBackdropFilter",
  "webkitBackdropFilter",
  "backdrop-filter",
  "-webkit-backdrop-filter",
]);

export const isRawBackdropFilterUtility = (baseUtility: string): boolean => {
  if (BACKDROP_UTILITY.test(baseUtility)) {
    return true;
  }
  const match = ARBITRARY_BACKDROP.exec(baseUtility);
  if (match === null) {
    return false;
  }
  const value = normalizeArbitraryValue(match[1] ?? "");
  return value !== "" && RAW_BACKDROP_FILTER_VALUE.test(value);
};

const built = createUiStyleRule({
  ruleName: RULE_NAME,
  messageId: "rawBackdropFilter",
  message:
    "Do not apply raw backdrop filters outside the designated surface owner files. Use a solid surface token or the shared glass component.",
  prefilterTokens: [
    "backdrop-blur",
    "backdrop-saturate",
    "backdrop-filter",
    "backdropFilter",
    "BackdropFilter",
  ],
  matchesUtility: isRawBackdropFilterUtility,
  styleProperties: BACKDROP_STYLE_PROPERTIES,
  matchesStyleValue: (value) =>
    value.trim() !== "" && RAW_BACKDROP_FILTER_VALUE.test(value),
});

export const ruleMeta: NonNullable<Rule["meta"]> = built.ruleMeta;
export const createVisitors = built.createVisitors;
const plugin: Plugin = built.plugin;
export default plugin;
