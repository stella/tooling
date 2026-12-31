import { describe, expect, test } from "bun:test";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  uiStyleOwnershipPluginSpecifiers,
  uiStyleOwnershipRules,
} from "./index.ts";
import { isAdhocLoaderUtility } from "./no-adhoc-loader.ts";
import { isRawBackdropFilterUtility } from "./no-raw-backdrop-filter.ts";
import { isRawEasingUtility } from "./no-raw-easing.ts";
import { isRawShadowUtility } from "./no-raw-shadow.ts";
import { isThinnedNeutralUtility } from "./no-thinned-neutral.ts";
import { isOffScaleTextUtility } from "./text-scale.ts";
import { isProseSentence } from "./ui-style-matcher.ts";

const PACKAGE_SRC = path.resolve(import.meta.dirname);

describe("UI style ownership matchers", () => {
  test("no-raw-backdrop-filter utility matcher", () => {
    for (const bad of [
      "backdrop-blur",
      "backdrop-blur-sm",
      "backdrop-blur-md",
      "backdrop-blur-[8px]",
      "backdrop-saturate-150",
      "backdrop-saturate-[1.8]",
      "[backdrop-filter:blur(8px)]",
      "[-webkit-backdrop-filter:blur(4px)]",
    ]) {
      expect(isRawBackdropFilterUtility(bad)).toBe(true);
    }
    for (const ok of [
      "backdrop-blur-none",
      "backdrop-saturate-none",
      "[backdrop-filter:none]",
      "bg-background/90",
    ]) {
      expect(isRawBackdropFilterUtility(ok)).toBe(false);
    }
  });

  test("no-raw-shadow utility matcher", () => {
    for (const bad of [
      "shadow-[0_4px_12px_rgba(0,0,0,0.12)]",
      "drop-shadow-[0_2px_4px_black]",
      "inset-shadow-[0_1px_0_white]",
      "[box-shadow:0_1px_2px_black]",
      "shadow-[var(--a),_0_2px_4px_black]",
    ]) {
      expect(isRawShadowUtility(bad)).toBe(true);
    }
    for (const ok of [
      "shadow-xs",
      "shadow-sm",
      "shadow-lg",
      "shadow-none",
      "drop-shadow-md",
      "shadow-(--elevation-card)",
      "shadow-[var(--elevation-card)]",
      "shadow-[var(--shadow_card)]",
      "shadow-[color:var(--shadow-color)]",
      "shadow-[color:#abc]",
      "shadow-[#123456]",
      "shadow-[color-mix(in_oklab,var(--a)_50%,transparent)]",
      "shadow-[var(--a),var(--b)]",
      "drop-shadow-[var(--elevation-sm)]",
      "[box-shadow:none]",
      "[box-shadow:var(--elevation-card)]",
      "[box-shadow:var(--a_b),_var(--c)]",
    ]) {
      expect(isRawShadowUtility(ok)).toBe(false);
    }
  });

  test("text-scale utility matcher", () => {
    for (const bad of [
      "text-[13px]",
      "text-[0.8125rem]",
      "text-[1.1em]",
      "text-[11px]/4",
      "text-[length:14px]",
    ]) {
      expect(isOffScaleTextUtility(bad)).toBe(true);
    }
    for (const ok of [
      "text-xs",
      "text-sm",
      "text-[#1c1917]",
      "text-[rgb(0_0_0)]",
      "text-[var(--font-size-body)]",
      "text-(--font-size-body)",
      "text-[color:var(--foreground)]",
    ]) {
      expect(isOffScaleTextUtility(ok)).toBe(false);
    }
  });

  test("no-raw-easing utility matcher", () => {
    for (const bad of [
      "ease-[cubic-bezier(0.22,1,0.36,1)]",
      "ease-[steps(4,end)]",
      "ease-[0.22,1,0.36,1]",
      "[transition-timing-function:cubic-bezier(0.22,1,0.36,1)]",
    ]) {
      expect(isRawEasingUtility(bad)).toBe(true);
    }
    for (const ok of [
      "ease-out",
      "ease-in-out",
      "ease-linear",
      "ease-(--ease-standard)",
      "ease-[var(--ease-standard)]",
      "ease-[var(--ease_standard)]",
    ]) {
      expect(isRawEasingUtility(ok)).toBe(false);
    }
  });

  test("no-thinned-neutral utility matcher", () => {
    for (const bad of [
      "bg-muted/20",
      "bg-muted/40",
      "bg-muted/50",
      "bg-muted/80",
      "bg-muted/2.5",
      "bg-muted/[20%]",
      "bg-muted/(--x)",
      "bg-muted/[var(--x)]",
      "bg-muted-subtle/50",
      "bg-(--muted)/50",
      "bg-[var(--muted)]/50",
      "bg-(--muted-subtle)/50",
      "bg-[color:var(--muted)]/2.5",
      "bg-muted/.5",
      "bg-muted/[.5]",
      "bg-muted/[.5%]",
      "border-border/[.5]",
      "bg-accent/30",
      "bg-accent/80",
      "bg-secondary/80",
      "border-border/50",
      "border-b-border/60",
      "border-t-border/70",
      "border-border-subtle/50",
      "border-b-border-subtle/50",
      "divide-border/50",
      "divide-border-subtle/50",
      "outline-border/50",
      "outline-border-subtle/50",
      "border-(--border)/50",
      "border-[var(--border)]/50",
      "border-b-(--border-subtle)/50",
      "divide-[var(--border-subtle)]/(--x)",
      "ring-ring/24",
      "ring-(--ring)/24",
      "ring-ring-soft/50",
      "ring-(--ring-soft)/50",
      "ring-[var(--ring-soft)]/(--x)",
    ]) {
      expect(isThinnedNeutralUtility(bad)).toBe(true);
    }
    for (const ok of [
      "bg-muted",
      "bg-muted-subtle",
      "bg-(--muted)",
      "bg-[var(--muted)]",
      "bg-accent",
      "bg-secondary",
      "bg-muted-foreground/30",
      "bg-primary/5",
      "bg-foreground/4",
      "bg-background/90",
      "bg-input/32",
      "border-border",
      "border-border-subtle",
      "border-(--border)",
      "border-[var(--border)]",
      "divide-border-subtle",
      "outline-border-subtle",
      "ring-ring",
      "ring-ring-soft",
      "ring-ring/30",
      "ring-ring/50",
      "outline-black/5",
    ]) {
      expect(isThinnedNeutralUtility(ok)).toBe(false);
    }
  });

  test("no-adhoc-loader utility matcher and prose heuristic", () => {
    expect(isAdhocLoaderUtility("animate-spin")).toBe(true);
    expect(isAdhocLoaderUtility("animate-pulse")).toBe(true);
    expect(isAdhocLoaderUtility("animate-none")).toBe(false);

    expect(isProseSentence("backdrop-blur-md bg-background/80")).toBe(false);
    expect(isProseSentence("table text-[13px] animate-spin")).toBe(false);
    expect(isProseSentence("shadow-[0_1px_2px_black]")).toBe(false);
    expect(
      isProseSentence("Do not use backdrop-blur-md on solid panels."),
    ).toBe(true);
    expect(isProseSentence("use `text-[13px]` sparingly")).toBe(true);
  });
});

describe("UI style rules under Bun lint (baseline, options, fail-without-rule)", () => {
  type RuleCase = {
    rule: string;
    sample: string;
    expectedSnippet?: string;
    extraOptions?: Record<string, unknown>;
  };

  const CASES: readonly RuleCase[] = [
    {
      rule: "no-raw-backdrop-filter",
      sample:
        'export const A = () => <div className="backdrop-blur-md" />;\nexport const B = () => <div style={{ backdropFilter: "blur(8px)" }} />;\n',
    },
    {
      rule: "no-raw-shadow",
      sample:
        'export const A = () => <div className="shadow-[0_4px_12px_black]" />;\nexport const B = () => <div style={{ boxShadow: "0 2px 4px black" }} />;\n',
    },
    {
      rule: "text-scale",
      sample:
        'export const A = () => <span className="text-[13px]" />;\nexport const B = () => <span className="sm:text-[0.8125rem]" />;\n',
    },
    {
      rule: "no-raw-easing",
      sample:
        'export const A = () => <div className="ease-[cubic-bezier(0.22,1,0.36,1)]" />;\nexport const B = () => <div style={{ transitionTimingFunction: "cubic-bezier(0.22, 1, 0.36, 1)" }} />;\n',
    },
    {
      rule: "no-adhoc-loader",
      sample:
        'declare const Loader2Icon: () => unknown;\nexport const A = () => <Loader2Icon />;\nexport const B = () => <div className="animate-spin" />;\n',
      expectedSnippet: "@custom/ui/loader",
      extraOptions: { loaderImport: "@custom/ui/loader" },
    },
    {
      rule: "no-thinned-neutral",
      sample:
        'export const A = () => <div className="bg-muted/40" />;\nexport const B = () => <input className="focus-visible:ring-ring/24" />;\n',
    },
  ];

  const runLint = (
    cwd: string,
    config: Record<string, unknown>,
    files: string[],
  ) => {
    writeFileSync(
      path.join(cwd, "oxlint.config.json"),
      JSON.stringify(config, null, 2),
    );
    return spawnSync(
      "bun",
      ["lint", "--no-script", "-c", "oxlint.config.json", ...files],
      { cwd, encoding: "utf8" },
    );
  };

  test("each rule fails on rejected code, passes when disabled, respects ownerFiles and baseline rows", () => {
    const exercisedRuleIds = new Set(CASES.map((c) => `${c.rule}/${c.rule}`));
    const declaredRuleIds = new Set(Object.keys(uiStyleOwnershipRules));
    expect(exercisedRuleIds).toEqual(declaredRuleIds);

    const exercisedSpecifiers = new Set(
      CASES.map((c) => `@stll/oxlint-plugin/${c.rule}`),
    );
    const declaredSpecifiers = new Set(uiStyleOwnershipPluginSpecifiers);
    expect(exercisedSpecifiers).toEqual(declaredSpecifiers);

    const root = mkdtempSync(path.join(tmpdir(), "ui-style-rules-"));
    try {
      const init = spawnSync("git", ["init", "-q", "-b", "main"], {
        cwd: root,
        encoding: "utf8",
      });
      expect(init.status).toBe(0);
      mkdirSync(path.join(root, "src"), { recursive: true });

      for (const item of CASES) {
        const ruleId = `${item.rule}/${item.rule}`;
        const pluginPath = path.join(PACKAGE_SRC, `${item.rule}.ts`);
        const fileRel = `src/${item.rule}.tsx`;
        const ownerRel = `src/${item.rule}.owner.tsx`;
        writeFileSync(path.join(root, fileRel), item.sample);
        writeFileSync(path.join(root, ownerRel), item.sample);

        const baseConfig = {
          jsPlugins: [pluginPath],
          rules: {
            [ruleId]: [
              "error",
              { ownerFiles: [ownerRel], ...item.extraOptions },
            ],
          },
        };

        // 1. Fails WITH the rule enabled (and owner file is exempt).
        const withRule = runLint(root, baseConfig, [fileRel, ownerRel]);
        expect(withRule.status).toBe(1);
        const withRuleOut = `${withRule.stdout}${withRule.stderr}`;
        expect(withRuleOut).toContain(fileRel);
        expect(withRuleOut).not.toContain(ownerRel);
        if (item.expectedSnippet !== undefined) {
          expect(withRuleOut).toContain(item.expectedSnippet);
        }

        // 2. Passes WITHOUT the rule enabled (proves test fails without rule).
        const withoutRule = runLint(
          root,
          { jsPlugins: [pluginPath], rules: { [ruleId]: "off" } },
          [fileRel],
        );
        expect(withoutRule.status).toBe(0);

        // 3. Baseline row matching exact hit count (2) passes; count 1 fails; stale count 3 fails.
        const baselineConfig = {
          ...baseConfig,
          settings: { stll: { baseline: { file: "lint-baseline.json" } } },
        };
        writeFileSync(
          path.join(root, "lint-baseline.json"),
          JSON.stringify([
            { rule: ruleId, file: fileRel, count: 2, reason: "Existing hits" },
          ]),
        );
        expect(runLint(root, baselineConfig, [fileRel]).status).toBe(0);

        writeFileSync(
          path.join(root, "lint-baseline.json"),
          JSON.stringify([
            { rule: ruleId, file: fileRel, count: 1, reason: "Too low" },
          ]),
        );
        expect(runLint(root, baselineConfig, [fileRel]).status).toBe(1);

        writeFileSync(
          path.join(root, "lint-baseline.json"),
          JSON.stringify([
            { rule: ruleId, file: fileRel, count: 3, reason: "Stale row" },
          ]),
        );
        const stale = runLint(root, baselineConfig, [fileRel]);
        expect(stale.status).toBe(1);
        expect(`${stale.stdout}${stale.stderr}`).toContain(
          "lower its count to 2",
        );

        // 4. Baseline row for a file where before() returns false (owner file
        //    or clean file with no matching prefilter token) is still reported
        //    as stale.
        const cleanRel = `src/${item.rule}.clean.tsx`;
        writeFileSync(
          path.join(root, cleanRel),
          'export const Clean = () => <div className="flex items-center" />;\n',
        );
        writeFileSync(
          path.join(root, "lint-baseline.json"),
          JSON.stringify([
            {
              rule: ruleId,
              file: cleanRel,
              count: 1,
              reason: "Prefilter-skipped clean file",
            },
            {
              rule: ruleId,
              file: ownerRel,
              count: 1,
              reason: "Owner file skipped in before()",
            },
          ]),
        );
        const skippedStale = runLint(root, baselineConfig, [
          cleanRel,
          ownerRel,
        ]);
        expect(skippedStale.status).toBe(1);
        const skippedOut = `${skippedStale.stdout}${skippedStale.stderr}`;
        expect(skippedOut).toContain(cleanRel);
        expect(skippedOut).toContain(ownerRel);
        expect(skippedOut).toContain("remove the row");
      }
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("regression coverage for F1-F8 (multi-hit locations, concat, cooked templates, keys, supports, prose, toHaveClass, table)", () => {
    const root = mkdtempSync(path.join(tmpdir(), "ui-style-f1-f8-"));
    try {
      const init = spawnSync("git", ["init", "-q", "-b", "main"], {
        cwd: root,
        encoding: "utf8",
      });
      expect(init.status).toBe(0);
      mkdirSync(path.join(root, "src"), { recursive: true });

      const allRuleIds = Object.keys(uiStyleOwnershipRules);
      const allRules = allRuleIds.map((id) => id.split("/")[0] ?? id);

      const lintJson = (fileRel: string, content: string) => {
        writeFileSync(path.join(root, fileRel), content);
        writeFileSync(
          path.join(root, "oxlint.config.json"),
          JSON.stringify({
            jsPlugins: allRules.map((r) => path.join(PACKAGE_SRC, `${r}.ts`)),
            rules: uiStyleOwnershipRules,
          }),
        );
        const res = spawnSync(
          "bun",
          [
            "lint",
            "--no-script",
            "-c",
            "oxlint.config.json",
            "--format",
            "json",
            fileRel,
          ],
          { cwd: root, encoding: "utf8" },
        );
        const parsed = JSON.parse(res.stdout) as {
          diagnostics: {
            code: string;
            labels?: { span?: { line?: number } }[];
          }[];
        };
        return parsed.diagnostics.filter((d) =>
          allRules.some((r) => d.code.includes(r)),
        );
      };

      // F1: 10 hits across 5 rules on one className, plus exact line inside multi-line template.
      const f1 = lintJson(
        "src/f1.tsx",
        [
          'export const s = <div className="text-[13px] sm:text-[17px] backdrop-blur-sm hover:backdrop-blur-lg animate-spin hover:animate-pulse shadow-[0_1px_black] hover:shadow-[0_2px_black] ease-[steps(2)] hover:ease-[steps(3)]"/>;',
          "export const m = <div className={`flex",
          "text-[13px]`} />;",
        ].join("\n"),
      );
      expect(f1).toHaveLength(11);
      expect(f1.at(-1)?.labels?.[0]?.span?.line).toBe(3);

      // F2: `+` concatenation in className and inline styles.
      const f2 = lintJson(
        "src/f2.tsx",
        [
          "declare const color: string; declare const px: number;",
          'export const a = <div className={"flex " + "text-[13px] backdrop-blur-md animate-spin shadow-[0_1px_2px_black] ease-[steps(4)]"}/>;',
          'export const b = <div style={{ boxShadow: "0 1px " + color, backdropFilter: "blur(" + px + "px)", transition: "opacity " + "1s cubic-bezier(0,0,1,1)" }} />;',
        ].join("\n"),
      );
      expect(f2).toHaveLength(8);

      // F3: cooked template escapes + single count for composed inline style templates.
      const f3 = lintJson(
        "src/f3.tsx",
        [
          "declare const size: number;",
          "export const a = <div className={`text-[13px]\\nbackdrop-blur-md\\nanimate-spin\\nshadow-[0_1px_black]\\nease-[steps(4)]`} />;",
          "export const b = <div style={{ boxShadow: `0 2px ${size}px black`, backdropFilter: `blur(${size}px)` }} />;",
        ].join("\n"),
      );
      expect(f3).toHaveLength(7);

      // F4 + F5 + F6 + F7: all must produce 0 hits.
      const clean = lintJson(
        "src/clean.tsx",
        [
          "declare const expect: (v: unknown) => { toHaveClass: (c: string) => void };",
          'export const keys = <div style={{ "box-shadow": "var(--x)", "backdrop-filter": "none" }} />;',
          // oxlint-disable-next-line no-raw-colors/no-raw-colors -- preserves exact support-variant regression input
          'export const supports = <div className="supports-[backdrop-filter:blur(0)]:bg-white/90 supports-[box-shadow:0_1px_black]:bg-white" />;',
          'export const shadowTokens = <div className="[box-shadow:var(--a),_var(--b)] shadow-[#123456] shadow-[color:#abc]" />;',
          'export const prose1 = "Please avoid backdrop-filter: blur(2px) here.";',
          'export const prose2 = "This is how box-shadow: none works.";',
          'export const prose3 = "Use `text-[13px]` sparingly";',
          'export const data = { easing: "cubic-bezier(0,0,1,1) is invalid here", transition: "Learn cubic-bezier(0,0,1,1) here" };',
          'export const check = (x: unknown) => expect(x).toHaveClass("animate-spin");',
        ].join("\n"),
      );
      expect(clean).toEqual([]);

      // F8: plain display utility `table` alongside unmistakable hits.
      const f8 = lintJson(
        "src/f8.ts",
        'export const styles = "table text-[13px] backdrop-blur-md shadow-[0_2px_black] ease-[steps(4)] animate-spin";\n',
      );
      expect(f8).toHaveLength(5);

      // H1: token duration, timing list, and var() inside cubic-bezier().
      const h1 = lintJson(
        "src/h1.tsx",
        [
          'export const a = <div style={{ transition: "opacity var(--duration) cubic-bezier(0,0,1,1)" }} />;',
          'export const b = <div style={{ transitionTimingFunction: "linear, cubic-bezier(0,0,1,1)" }} />;',
          'export const c = <div style={{ transitionTimingFunction: "cubic-bezier(var(--x),0,1,1)" }} />;',
        ].join("\n"),
      );
      expect(h1).toHaveLength(3);

      // H2: nested conditionals inside templates and concatenation.
      const h2 = lintJson(
        "src/h2.tsx",
        [
          "declare const enabled: boolean; declare const ok: boolean;",
          'export const a = <div style={{ boxShadow: `${enabled ? "0 1px black" : "none"}` }} />;',
          'export const b = <div style={{ transition: "opacity 200ms " + (ok ? "cubic-bezier(0,0,1,1)" : "linear") }} />;',
        ].join("\n"),
      );
      expect(h2).toHaveLength(2);
      // K1 + K2 (probe-3): hit1..hit7 report once each, ok1..ok5 never report.
      const probe3 = lintJson(
        "src/probe-3.tsx",
        [
          "declare const n: string; declare const ok: boolean;",
          'export const hit1 = <i style={{ transition: "opacity 200ms ease-in, transform 200ms cubic-bezier(0,0,1,1)" }} />;',
          'export const hit2 = <i style={{ animation: "fade-in 200ms cubic-bezier(0,0,1,1) both" }} />;',
          'export const hit3 = <i style={{ animation: "slide-to 1s cubic-bezier(0,0,1,1)" }} />;',
          'export const hit4 = <i style={{ transition: "opacity var(--d) cubic-bezier(0,0,1,1)" }} />;',
          'export const hit5 = <i style={{ transitionTimingFunction: "linear, cubic-bezier(0,0,1,1)" }} />;',
          'export const hit6 = <i style={{ boxShadow: `${ok ? "0 1px black" : "none"}` }} />;',
          'export const hit7 = <i style={{ transition: "opacity 200ms " + (ok ? "cubic-bezier(0,0,1,1)" : "linear") }} />;',
          'export const ok1 = <i style={{ boxShadow: "var(--" + n + ")" }} />;',
          'export const ok2 = <i style={{ boxShadow: "var(--x)" + ", " + "var(--y)" }} />;',
          "export const ok3 = <i style={{ boxShadow: `var(--shadow-${n})` }} />;",
          'export const ok4 = <i style={{ boxShadow: ok ? "none" : "var(--x)" }} />;',
          'export const ok5 = { easing: "cubic-bezier(0,0,1,1) is invalid here", transition: "Learn cubic-bezier(0,0,1,1) here" };',
        ].join("\n"),
      );
      expect(probe3.map((d) => d.labels?.[0]?.span?.line)).toEqual([
        2, 3, 4, 5, 6, 7, 8,
      ]);

      // M1: per-value hasStatic so unknown branches never falsely report.
      const m1 = lintJson(
        "src/m1.tsx",
        [
          "declare const ok: boolean; declare const shadow: string | undefined; declare const props: { shadow?: string }; declare const t: string; declare const c: string; declare const n: number;",
          'export const ok1 = <i style={{ boxShadow: ok ? "var(--x)" : undefined }} />;',
          'export const ok2 = <i style={{ boxShadow: shadow ?? "none" }} />;',
          'export const ok3 = <i style={{ backdropFilter: ok ? undefined : "none" }} />;',
          'export const ok4 = <i style={{ boxShadow: ok ? "none" : props.shadow }} />;',
          'export const ok5 = <i style={{ transition: ok ? "none" : t }} />;',
          'export const hit1 = <i style={{ boxShadow: ok ? "0 1px red" : undefined }} />;',
          'export const hit2 = <i style={{ boxShadow: shadow ?? "0 1px red" }} />;',
          'export const hit3 = <i style={{ boxShadow: `0 1px ${ok ? c : "red"}` }} />;',
          "export const hit4 = <i style={{ backdropFilter: `blur(${n}px)` }} />;",
        ].join("\n"),
      );
      expect(m1.map((d) => d.labels?.[0]?.span?.line)).toEqual([7, 8, 9, 10]);

      // O1 + O2: underscores in custom property names stay intact; capital
      // letters, calc(*), and !important in easing style values report while
      // prose stays quiet.
      const o1o2 = lintJson(
        "src/o1o2.tsx",
        [
          'export const ok1 = <i className="shadow-[var(--shadow_card)] ease-[var(--ease_standard)] [box-shadow:var(--a_b),_var(--c)] shadow-[color-mix(in_oklab,var(--a)_50%,transparent)]" />;',
          'export const ok2 = { easing: "cubic-bezier(0,0,1,1) is invalid here", transition: "Learn cubic-bezier(0,0,1,1) here" };',
          'export const hit1 = <i style={{ animation: "fadeIn 1s cubic-bezier(0,0,1,1)" }} />;',
          'export const hit2 = <i style={{ transition: "opacity var(--motionDuration) cubic-bezier(0,0,1,1)" }} />;',
          'export const hit3 = <i style={{ transition: "opacity calc(var(--d) * 2) cubic-bezier(0,0,1,1) !important" }} />;',
        ].join("\n"),
      );
      expect(o1o2.map((d) => d.labels?.[0]?.span?.line)).toEqual([3, 4, 5]);

      // P1 + P2 + P4 + P5 (both directions) + b.tsx & c.tsx cases.
      const p125 = lintJson(
        "src/p125.tsx",
        [
          "declare const shadows: { a: string; b: string }; declare const name: string; declare const a: string; declare const b: string; declare const n: number; declare const c: string;",
          'import { Loader as LoaderIcon } from "@stll/ui/loader";',
          'import { Loader2Icon } from "lucide-react";',
          "export const ok1 = <i style={{ boxShadow: `${shadows.a}, ${shadows.b}` }} />;",
          "export const ok2 = <i style={{ boxShadow: `var(${name})` }} />;",
          "export const ok3 = <i style={{ boxShadow: `${a} ${b}` }} />;",
          "export const ok4 = <i style={{ boxShadow: `var(--x-${n})` }} />;",
          "export const ok5 = <LoaderIcon />;",
          'export const ok6 = <input title="text-[13px]" alt="backdrop-blur-md" placeholder="animate-spin" aria-label="shadow-[0_1px_black]" data-class="ease-[steps(4)]" />;',
          "export const hit1 = <i style={{ boxShadow: `0 1px ${c}` }} />;",
          "export const hit2 = <i style={{ backdropFilter: `blur(${n}px)` }} />;",
          "export const hit3 = <i style={{ boxShadow: `${a}, 0 1px red` }} />;",
          'export const hit4 = <i style={{ boxShadow: "\\n 0 2px 4px black\\n", backdropFilter: "\\n blur(8px)\\n" }} />;',
          "export const hit5 = <Loader2Icon />;",
        ].join("\n"),
      );
      expect(p125.map((d) => d.labels?.[0]?.span?.line)).toEqual([
        10, 11, 12, 13, 13, 14,
      ]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("no-thinned-neutral allows reasoned ownerFiles entries and rejects empty reasons or non-owners", () => {
    const root = mkdtempSync(path.join(tmpdir(), "ui-thinned-neutral-"));
    try {
      const owners = [
        {
          path: "src/control-face.tsx",
          reason: "3-step split button active state",
          code: 'export const C = () => <button className="hover:bg-accent active:bg-accent/80" />;\n',
        },
        {
          path: "src/list.tsx",
          reason: "3-step list item (hover, chosen, current)",
          code: 'export const L = () => <li className="hover:bg-muted/50 bg-accent/20" />;\n',
        },
        {
          path: "src/table-shell.tsx",
          reason: "sticky frosted header band (soft-surface bg-muted/80)",
          code: 'export const T = () => <thead className="soft-surface bg-muted/80" />;\n',
        },
        {
          path: "src/calendar-day-cell.tsx",
          reason: "3-tier calendar shading (month, weekend, out-of-month)",
          code: 'export const D = () => <td className="bg-muted/30" />;\n',
        },
      ] as const;

      mkdirSync(path.join(root, "src"), { recursive: true });
      for (const owner of owners) {
        writeFileSync(path.join(root, owner.path), owner.code);
      }
      writeFileSync(
        path.join(root, "src/regular.tsx"),
        'export const R = () => <div className="bg-muted/40 border-border/50" />;\n',
      );

      const pluginPath = path.join(PACKAGE_SRC, "no-thinned-neutral.ts");
      const ownerEntries = owners.map(({ path: filePath, reason }) => ({
        path: filePath,
        reason,
      }));

      // The four reasoned owners pass cleanly.
      const ownersOnly = runLint(
        root,
        {
          jsPlugins: [pluginPath],
          rules: {
            "no-thinned-neutral/no-thinned-neutral": [
              "error",
              { ownerFiles: ownerEntries },
            ],
          },
        },
        owners.map((o) => o.path),
      );
      expect(ownersOnly.status).toBe(0);

      // A non-owner file is still rejected.
      const withRegular = runLint(
        root,
        {
          jsPlugins: [pluginPath],
          rules: {
            "no-thinned-neutral/no-thinned-neutral": [
              "error",
              { ownerFiles: ownerEntries },
            ],
          },
        },
        [...owners.map((o) => o.path), "src/regular.tsx"],
      );
      expect(withRegular.status).toBe(1);
      expect(withRegular.stdout + withRegular.stderr).toContain(
        "src/regular.tsx",
      );

      // An owner entry with a blank reason fails configuration validation.
      const blankReason = runLint(
        root,
        {
          jsPlugins: [pluginPath],
          rules: {
            "no-thinned-neutral/no-thinned-neutral": [
              "error",
              { ownerFiles: [{ path: "src/control-face.tsx", reason: "   " }] },
            ],
          },
        },
        ["src/control-face.tsx"],
      );
      expect(blankReason.status).not.toBe(0);

      // Prefilter passes for new names, decimal/var opacities, and var() bases.
      for (const [idx, expr] of [
        "bg-muted-subtle/50",
        "border-b-border-subtle/50",
        "ring-ring-soft/50",
        "bg-muted/2.5",
        "bg-muted/[.5]",
        "bg-muted/(--x)",
        "bg-(--muted)/50",
        "border-[var(--border)]/50",
      ].entries()) {
        const probe = `src/probe-${idx}.tsx`;
        writeFileSync(
          path.join(root, probe),
          `export const P = () => <div className="${expr}" />;\n`,
        );
        const res = runLint(
          root,
          {
            jsPlugins: [pluginPath],
            rules: { "no-thinned-neutral/no-thinned-neutral": "error" },
          },
          [probe],
        );
        expect(res.status).toBe(1);
      }

      // no-adhoc-loader shares the reasoned ownerFiles schema.
      writeFileSync(
        path.join(root, "src/loader.tsx"),
        'export const Loader = () => <span className="animate-spin" />;\n',
      );
      const loaderPluginPath = path.join(PACKAGE_SRC, "no-adhoc-loader.ts");
      const loaderWithReason = runLint(
        root,
        {
          jsPlugins: [loaderPluginPath],
          rules: {
            "no-adhoc-loader/no-adhoc-loader": [
              "error",
              {
                ownerFiles: [
                  {
                    path: "src/loader.tsx",
                    reason: "shared loader primitive",
                  },
                ],
              },
            ],
          },
        },
        ["src/loader.tsx"],
      );
      expect(loaderWithReason.status).toBe(0);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});
