import { describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import {
  parseAstroTemplate,
  scanAstroFiles,
} from "./template-classes-astro.ts";
import { parseVueTemplate, scanVueFiles } from "./template-classes-vue.ts";
import {
  defaultTemplateClassChecks,
  scanTemplateValues,
  type TemplateClassCheck,
} from "./template-classes.ts";

describe("Astro and Vue compiler-backed template scanners", () => {
  test("Astro parser handles class/className/class:list, self-closing scripts, concat, cooked templates, and skips prose/attrs", async () => {
    const astro = [
      "---",
      'const json = "{}";',
      "---",
      "<script set:html={json} />",
      "<!-- text-transform: uppercase; -->",
      '{/* <div class="text-[13px]">jsx comment</div> */}',
      '<div title=\'class="text-[13px]"\'>class="text-[13px]" is bad</div>',
      '<div class="sm:backdrop-blur-md bg-background/80">glass</div>',
      '<div class:list={["text-[13px]", { "shadow-[0_2px_4px_black]": active }]} />',
      '<span className={"flex " + "uppercase"}>capitals</span>',
      "<div class={`text-[13px]\\nanimate-spin`} />",
      '<div class="text-[13px] sm:text-[11px]" />',
      '<div class="ease-[steps(4)]" />',
      '<div class="bg-muted/40" />',
      '<div class:list={[cls === "text-[13px]" && "text-sm"]} />',
      "<script>const text = 'text-transform: uppercase';</script>",
    ].join("\n");

    const parsed = await parseAstroTemplate(astro);
    expect(parsed.errors).toEqual([]);
    const findings = scanTemplateValues({
      file: "src/Card.astro",
      source: astro,
      values: parsed.values,
      parseErrors: parsed.errors,
    });

    expect(new Set(findings.map((f) => f.rule))).toEqual(
      new Set(defaultTemplateClassChecks.map((c) => c.rule)),
    );

    const linesByRule = new Map<string, number[]>();
    for (const f of findings) {
      const list = linesByRule.get(f.rule) ?? [];
      list.push(f.line);
      linesByRule.set(f.rule, list);
    }

    expect(linesByRule.get("template-classes/no-raw-backdrop-filter")).toEqual([
      8,
    ]);
    expect(linesByRule.get("template-classes/text-scale")).toEqual([
      9, 11, 12, 12,
    ]);
    expect(linesByRule.get("template-classes/no-raw-shadow")).toEqual([9]);
    expect(linesByRule.get("template-classes/no-css-capitals")).toEqual([10]);
    expect(linesByRule.get("template-classes/no-adhoc-loader")).toEqual([11]);
    expect(linesByRule.get("template-classes/no-raw-easing")).toEqual([13]);
    expect(linesByRule.get("template-classes/no-thinned-neutral")).toEqual([
      14,
    ]);
  });

  test('Vue parser handles class, :class, HTML entities, concat, and rejects <style lang="scss">', async () => {
    const vue = [
      "<template>",
      "  <!-- text-transform: uppercase; -->",
      '  <div title=\'class="text-[13px]"\'>class="text-[13px]"</div>',
      '  <div class="backdrop-blur-md" />',
      "  <div :class=\"'flex ' + 'text-[13px]'\" />",
      "  <div :class=\"ok &amp;&amp; 'shadow-[0_1px_2px_black]'\" />",
      "  <div :class=\"{ 'animate-spin': loading }\" />",
      "</template>",
      "<script>const text = 'text-transform: uppercase';</script>",
    ].join("\n");

    const parsed = await parseVueTemplate(vue, "src/Comp.vue");
    expect(parsed.errors).toEqual([]);
    const findings = scanTemplateValues({
      file: "src/Comp.vue",
      source: vue,
      values: parsed.values,
      parseErrors: parsed.errors,
    });

    expect(findings.map((f) => [f.rule, f.line])).toEqual([
      ["template-classes/no-raw-backdrop-filter", 4],
      ["template-classes/no-raw-shadow", 6],
      ["template-classes/text-scale", 5],
      ["template-classes/no-adhoc-loader", 7],
    ]);

    const vueScss = await parseVueTemplate(
      '<template><div /></template><style lang="scss">.x{font-size:13px}</style>',
      "src/Scss.vue",
    );
    expect(vueScss.errors).toHaveLength(1);
    expect(vueScss.errors[0]?.message).toContain("scss");
  });

  test("probe-4 cases: filter/join, unicode/emoji lines, TS casts, pug/src errors, slots, v-pre, computed keys", async () => {
    const checkAstro = async (source: string) => {
      const parsed = await parseAstroTemplate(source);
      return scanTemplateValues({
        file: "a.astro",
        source,
        values: parsed.values,
        parseErrors: parsed.errors,
      });
    };
    const checkVue = async (source: string) => {
      const parsed = await parseVueTemplate(source, "a.vue");
      return scanTemplateValues({
        file: "a.vue",
        source,
        values: parsed.values,
        parseErrors: parsed.errors,
      });
    };
    const wrap = (body: string) => `<template>\n${body}\n</template>`;

    // N1: filter(Boolean).join(" ") in Astro and Vue; includes/startsWith stay quiet.
    expect(
      (
        await checkAstro(
          '<b class={["p-1", ok && "text-[13px]"].filter(Boolean).join(" ")} />',
        )
      ).map((f) => f.rule),
    ).toEqual(["template-classes/text-scale"]);
    expect(
      (
        await checkVue(
          wrap(
            "<b :class=\"['p-1', ok && 'text-[13px]'].filter(Boolean).join(' ')\" />",
          ),
        )
      ).map((f) => f.rule),
    ).toEqual(["template-classes/text-scale"]);
    expect(
      await checkAstro(
        '<b class={cls.includes("text-[13px]") ? "p-1" : "p-2"} />',
      ),
    ).toEqual([]);

    // Unicode / emoji line numbers in Astro and Vue.
    expect(
      (
        await checkAstro(
          '<p>Žluťoučký kůň 🐎 příliš</p>\n<i/>\n<b class={ok ? "text-[13px]" : "p-1"} />',
        )
      ).map((f) => f.line),
    ).toEqual([3]);
    expect(
      (
        await checkVue(
          wrap("<p>Žluť 🐎</p>\n<b :class=\"{ 'text-[13px]': ok }\" />"),
        )
      ).map((f) => f.line),
    ).toEqual([3]);

    // Astro: backtick attr, map, shorthand/spread.
    expect((await checkAstro("<b class=`text-[13px]` />")).length).toBe(1);
    expect(
      (await checkAstro('{xs.map((x) => <b class="text-[13px]">{x}</b>)}'))
        .length,
    ).toBe(1);
    expect(await checkAstro("<b {class} {...p} />")).toEqual([]);

    // Vue: TS `as`, nested `<template v-if>`, slot, script-only, v-pre, computed key.
    expect(
      (
        await checkVue(
          wrap("<b v-bind:class=\"(x as string) ? 'text-[13px]' : ''\" />"),
        )
      ).length,
    ).toBe(1);
    expect(
      (
        await checkVue(
          wrap('<template v-if="a"><b class="text-[13px]" /></template>'),
        )
      ).length,
    ).toBe(1);
    expect(
      (
        await checkVue(
          wrap(
            '<C><template #x="{y}"><b class="text-[13px]" /></template></C>',
          ),
        )
      ).length,
    ).toBe(1);
    expect(await checkVue("<script setup>\nconst a = 1\n</script>")).toEqual(
      [],
    );
    expect(
      (await checkVue(wrap('<b v-pre class="text-[13px]" />'))).length,
    ).toBe(1);
    expect(
      (await checkVue(wrap('<b :class="{ [`text-[13px]`]: ok }" />'))).length,
    ).toBe(1);

    // N2: `<template lang="pug">` and `<template src="...">` report parse-error.
    const pug = await checkVue(
      '<template lang="pug">\nb(class="text-[13px]")\n</template>',
    );
    expect(pug.map((f) => f.kind)).toEqual(["parse-error"]);
    expect(pug[0]?.text).toContain("pug");

    const srcAttr = await checkVue('<template src="./x.html" />');
    expect(srcAttr.map((f) => f.kind)).toEqual(["parse-error"]);
    expect(srcAttr[0]?.text).toContain("src");
  });

  test('Astra\'s malformed Astro inputs and <style lang="scss"> all fail with parse-error', async () => {
    const malformed = [
      '<div style="font-size:13px>',
      "<div style={foo + }/>",
      '<div class="flex"',
      '<div class="flex"></span>',
      '<style lang="scss">.x{font-size:13px}</style>',
    ];
    for (const source of malformed) {
      const parsed = await parseAstroTemplate(source);
      expect(parsed.errors.length).toBeGreaterThan(0);
    }
  });

  test("supports extraChecks and ownerFiles", async () => {
    const physicalCheck: TemplateClassCheck = {
      rule: "local/no-physical-properties",
      matchesUtility: (base) => /^(?:ml|mr|pl|pr)-/u.test(base),
    };
    const source = '<template><div class="ml-2 backdrop-blur-md" /></template>';
    const checks: TemplateClassCheck[] = [];
    for (const check of defaultTemplateClassChecks) {
      checks.push(
        check.rule === "template-classes/no-raw-backdrop-filter"
          ? { ...check, ownerFiles: ["src/Glass.vue"] }
          : check,
      );
    }
    const parsed = await parseVueTemplate(source, "src/Glass.vue");
    const findings = scanTemplateValues({
      file: "src/Glass.vue",
      source,
      values: parsed.values,
      parseErrors: parsed.errors,
      checks,
      extraChecks: [physicalCheck],
    });
    expect(findings.map((f) => f.rule)).toEqual([
      "local/no-physical-properties",
    ]);
  });

  test("scanAstroFiles and scanVueFiles enforce baseline counts, reject unscanned rows, and never pay for parse errors", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "template-scan-"));
    try {
      mkdirSync(path.join(root, "src"), { recursive: true });
      writeFileSync(
        path.join(root, "src/Page.astro"),
        '<div class="text-[13px]" />\n<span class="text-[11px]" />\n',
      );
      writeFileSync(path.join(root, "src/Other.astro"), "<div />\n");
      writeFileSync(path.join(root, "src/Broken.astro"), '<div class="flex"');

      // Exact count passes.
      writeFileSync(
        path.join(root, "template-baseline.json"),
        JSON.stringify([
          {
            rule: "template-classes/text-scale",
            file: "src/Page.astro",
            count: 2,
            reason: "Existing legacy sizes.",
          },
        ]),
      );
      expect(
        await scanAstroFiles({
          rootDir: root,
          files: ["src/Page.astro"],
          baselineFile: "template-baseline.json",
        }),
      ).toEqual([]);

      // Excess hit fails.
      writeFileSync(
        path.join(root, "template-baseline.json"),
        JSON.stringify([
          {
            rule: "template-classes/text-scale",
            file: "src/Page.astro",
            count: 1,
            reason: "Too low.",
          },
        ]),
      );
      const excess = await scanAstroFiles({
        rootDir: root,
        files: ["src/Page.astro"],
        baselineFile: "template-baseline.json",
      });
      expect(excess.map((f) => [f.kind, f.line])).toEqual([["violation", 2]]);

      // Stale count fails.
      writeFileSync(
        path.join(root, "template-baseline.json"),
        JSON.stringify([
          {
            rule: "template-classes/text-scale",
            file: "src/Page.astro",
            count: 3,
            reason: "Stale.",
          },
        ]),
      );
      const stale = await scanAstroFiles({
        rootDir: root,
        files: ["src/Page.astro"],
        baselineFile: "template-baseline.json",
      });
      expect(stale.map((f) => f.kind)).toEqual(["stale-baseline"]);

      // Unscanned file fails.
      writeFileSync(
        path.join(root, "template-baseline.json"),
        JSON.stringify([
          {
            rule: "template-classes/text-scale",
            file: "src/Other.astro",
            count: 1,
            reason: "Unscanned.",
          },
          {
            rule: "template-classes/text-scale",
            file: "src/Page.astro",
            count: 2,
            reason: "Existing.",
          },
        ]),
      );
      const unscanned = await scanAstroFiles({
        rootDir: root,
        files: ["src/Page.astro"],
        baselineFile: "template-baseline.json",
      });
      expect(unscanned.map((f) => [f.file, f.kind])).toEqual([
        ["src/Other.astro", "unscanned-baseline"],
      ]);

      // Parse error is never paid for by a baseline row.
      writeFileSync(
        path.join(root, "template-baseline.json"),
        JSON.stringify([
          {
            rule: "template-classes/parse-error",
            file: "src/Broken.astro",
            count: 1,
            reason: "Attempt to hide parse error.",
          },
        ]),
      );
      const broken = await scanAstroFiles({
        rootDir: root,
        files: ["src/Broken.astro"],
        baselineFile: "template-baseline.json",
      });
      expect(broken.some((f) => f.kind === "parse-error")).toBe(true);

      // Unreadable file throws.
      await expect(
        scanVueFiles({ rootDir: root, files: ["src/Missing.vue"] }),
      ).rejects.toThrow();
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("follows map/flatMap callbacks, replace/replaceAll replacements, and optional chains", async () => {
    const source = [
      '<div class={items.map((x) => "text-[13px]")} />',
      '<div class={items.flatMap((x) => { return "text-[11px]"; })} />',
      '<div class={cls.replace("text-[13px]", "text-[10px]")} />',
      '<div class={cls.replaceAll("shadow-[0_1px_2px_#000]", "text-[9px]")} />',
      '<div class={arr?.filter(Boolean)?.concat("backdrop-blur-md")?.join(" ")} />',
    ].join("\n");
    const parsed = await parseAstroTemplate(source);
    const findings = scanTemplateValues({
      file: "src/Expr.astro",
      source,
      values: parsed.values,
      parseErrors: parsed.errors,
    });
    expect(
      findings
        .map((f) => [f.line, f.rule, f.text])
        .sort((a, b) => Number(a[0]) - Number(b[0])),
    ).toEqual([
      [1, "template-classes/text-scale", "text-[13px]"],
      [2, "template-classes/text-scale", "text-[11px]"],
      [3, "template-classes/text-scale", "text-[10px]"],
      [4, "template-classes/text-scale", "text-[9px]"],
      [5, "template-classes/no-raw-backdrop-filter", "backdrop-blur-md"],
    ]);
  });

  test("reports exact lines for multiline Vue static classes and template literals", async () => {
    const vueSource = [
      "<template>",
      '  <div class="',
      "    flex",
      "    text-[13px]",
      '  " :class="`',
      "    gap-2",
      "    shadow-[0_1px_2px_#000]",
      "    ${extra}",
      "    backdrop-blur-md",
      '  `"></div>',
      "</template>",
    ].join("\n");
    const parsed = await parseVueTemplate(vueSource, "src/Lines.vue");
    const findings = scanTemplateValues({
      file: "src/Lines.vue",
      source: vueSource,
      values: parsed.values,
      parseErrors: parsed.errors,
    });
    expect(
      findings
        .map((f) => [f.line, f.rule, f.text])
        .sort((a, b) => Number(a[0]) - Number(b[0])),
    ).toEqual([
      [4, "template-classes/text-scale", "text-[13px]"],
      [7, "template-classes/no-raw-shadow", "shadow-[0_1px_2px_#000]"],
      [9, "template-classes/no-raw-backdrop-filter", "backdrop-blur-md"],
    ]);
  });

  test("normalizes ./ and backslash paths for files and ownerFiles, and scans duplicate files once", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "template-norm-"));
    try {
      mkdirSync(path.join(root, "src"), { recursive: true });
      writeFileSync(
        path.join(root, "src/Page.astro"),
        '<div class="text-[13px]" />\n',
      );

      const deduped = await scanAstroFiles({
        rootDir: root,
        files: ["./src/Page.astro", "src\\Page.astro", "src/Page.astro"],
      });
      expect(deduped).toHaveLength(1);
      expect(deduped[0]?.file).toBe("src/Page.astro");

      const ownerChecks: TemplateClassCheck[] = [];
      for (const check of defaultTemplateClassChecks) {
        ownerChecks.push({ ...check, ownerFiles: ["./src\\Page.astro"] });
      }
      const owned = await scanAstroFiles({
        rootDir: root,
        files: ["./src/Page.astro"],
        checks: ownerChecks,
      });
      expect(owned).toEqual([]);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test("collects noncomputed identifier and shorthand object keys in Astro and Vue, skipping computed identifiers", async () => {
    const uppercaseCheck: TemplateClassCheck = {
      rule: "local/no-uppercase",
      matchesUtility: (token) => token === "uppercase",
    };

    const astroSource = [
      "<div class:list={{ uppercase: active }} />",
      "<div class:list={{ uppercase }} />",
      "<div class:list={{ [uppercase]: active }} />",
    ].join("\n");
    const astroParsed = await parseAstroTemplate(astroSource);
    const astroFindings = scanTemplateValues({
      file: "src/ObjKeys.astro",
      source: astroSource,
      values: astroParsed.values,
      parseErrors: astroParsed.errors,
      checks: [uppercaseCheck],
    });
    expect(astroFindings.map((f) => [f.line, f.rule, f.text])).toEqual([
      [1, "local/no-uppercase", "uppercase"],
      [2, "local/no-uppercase", "uppercase"],
    ]);

    const vueSource = [
      "<template>",
      '  <div :class="{ uppercase: active }"></div>',
      '  <div :class="{ uppercase }"></div>',
      '  <div :class="{ [uppercase]: active }"></div>',
      "</template>",
    ].join("\n");
    const vueParsed = await parseVueTemplate(vueSource, "src/ObjKeys.vue");
    const vueFindings = scanTemplateValues({
      file: "src/ObjKeys.vue",
      source: vueSource,
      values: vueParsed.values,
      parseErrors: vueParsed.errors,
      checks: [uppercaseCheck],
    });
    expect(vueFindings.map((f) => [f.line, f.rule, f.text])).toEqual([
      [2, "local/no-uppercase", "uppercase"],
      [3, "local/no-uppercase", "uppercase"],
    ]);
  });
});
