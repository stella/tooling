// Hand-thinned shared neutral utilities belong to the shared grey tokens
// (`bg-muted-subtle` / `bg-muted`, `border-border-subtle` / `border-border`,
// `ring-ring-soft`), not ad-hoc opacity modifiers like `bg-muted/40` or
// `border-border/50`.
//
// Flagged:
//   <div className="bg-muted/40">
//   <div className="hover:bg-accent/50">
//   <div className="border-b-border/60 divide-border/50">
//   <input className="focus-visible:ring-ring/24" />
// Allowed:
//   <div className="bg-muted-subtle hover:bg-muted">
//   <div className="border-border-subtle divide-border-subtle">
//   <input className="focus-visible:ring-ring-soft" />
//   <div className="focus-visible:ring-ring/50">
//   <div className="bg-muted-foreground/30">
//
// Options:
//   ownerFiles: paths (strings or `{ path, reason }` entries) exempt from this
//   rule.

import type { Plugin, Rule } from "@oxlint/plugins";

import { createUiStyleRule } from "./ui-style-matcher.ts";

const RULE_NAME = "no-thinned-neutral";

const THINNED_NEUTRAL_UTILITY =
  /^(?:bg-(?:muted|accent|secondary)\/(?:\d+|\[\d+(?:\.\d+)?%?\])|(?:border(?:-[trblxyse])?|divide|outline)-border\/(?:\d+|\[\d+(?:\.\d+)?%?\])|ring-ring\/24)$/u;

export const isThinnedNeutralUtility = (baseUtility: string): boolean =>
  THINNED_NEUTRAL_UTILITY.test(baseUtility);

const built = createUiStyleRule({
  ruleName: RULE_NAME,
  messageId: "thinnedNeutral",
  message:
    "Do not thin shared neutral tokens by hand. Use `bg-muted-subtle`/`bg-muted`, `border-border-subtle`/`border-border`, or `ring-ring-soft`.",
  prefilterTokens: [
    "bg-muted/",
    "bg-accent/",
    "bg-secondary/",
    "-border/",
    "ring-ring/24",
  ],
  matchesUtility: isThinnedNeutralUtility,
});

export const ruleMeta: NonNullable<Rule["meta"]> = built.ruleMeta;
export const createVisitors = built.createVisitors;
const plugin: Plugin = built.plugin;
export default plugin;
