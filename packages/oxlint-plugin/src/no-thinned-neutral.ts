// Hand-thinned shared neutral utilities belong to the shared grey tokens
// (`bg-muted-subtle` / `bg-muted`, `border-border-subtle` / `border-border`,
// `ring-ring-soft`), not ad-hoc opacity modifiers like `bg-muted/40`,
// `bg-muted-subtle/50`, or `border-border/50`.
// Scope limit: this rule checks Tailwind utility classes only, not `color-mix()`
// declarations in CSS files.
//
// Flagged:
//   <div className="bg-muted/40 bg-muted-subtle/50 bg-muted/2.5 bg-muted/(--x)">
//   <div className="bg-(--muted)/50 bg-[var(--muted)]/50 hover:bg-accent/50">
//   <div className="border-b-border/60 border-border-subtle/50 divide-border/50">
//   <input className="focus-visible:ring-ring/24 focus-visible:ring-ring-soft/50" />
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

const NUMBER = "(?:\\d+(?:\\.\\d+)?|\\.\\d+)";
const OPACITY = `(?:${NUMBER}|\\[${NUMBER}%?\\]|\\(--[\\w-]+\\)|\\[var\\(--[\\w-]+\\)\\])`;
const SURFACE_BASE =
  "(?:muted(?:-subtle)?|accent|secondary|\\(--(?:muted(?:-subtle)?|accent|secondary)\\)|\\[(?:color:)?var\\(--(?:muted(?:-subtle)?|accent|secondary)\\)\\])";
const BORDER_BASE =
  "(?:border(?:-subtle)?|\\(--border(?:-subtle)?\\)|\\[(?:color:)?var\\(--border(?:-subtle)?\\)\\])";
const RING_SOFT_BASE =
  "(?:ring-soft|\\(--ring-soft\\)|\\[(?:color:)?var\\(--ring-soft\\)\\])";
const RING_BASE = "(?:ring|\\(--ring\\)|\\[(?:color:)?var\\(--ring\\)\\])";

const THINNED_NEUTRAL_UTILITY = new RegExp(
  `^(?:bg-${SURFACE_BASE}/${OPACITY}|(?:border(?:-[trblxyse])?|divide|outline)-${BORDER_BASE}/${OPACITY}|ring-${RING_SOFT_BASE}/${OPACITY}|ring-${RING_BASE}/24)$`,
  "u",
);

export const isThinnedNeutralUtility = (baseUtility: string): boolean =>
  THINNED_NEUTRAL_UTILITY.test(baseUtility);

const built = createUiStyleRule({
  ruleName: RULE_NAME,
  messageId: "thinnedNeutral",
  message:
    "Do not thin shared neutral tokens by hand. Use `bg-muted-subtle`/`bg-muted`, `border-border-subtle`/`border-border`, or `ring-ring-soft`.",
  prefilterTokens: [
    "bg-muted/",
    "bg-muted-subtle/",
    "bg-accent/",
    "bg-secondary/",
    "-border/",
    "-border-subtle/",
    "ring-ring/24",
    "ring-ring-soft/",
    "--muted",
    "--accent",
    "--secondary",
    "--border",
    "--ring",
  ],
  matchesUtility: isThinnedNeutralUtility,
});

export const ruleMeta: NonNullable<Rule["meta"]> = built.ruleMeta;
export const createVisitors = built.createVisitors;
const plugin: Plugin = built.plugin;
export default plugin;
