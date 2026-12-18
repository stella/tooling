import { describe, expect, test } from "bun:test";

import { readConfiguredBaseline } from "./config-baseline.ts";

const setting =
  'settings: { stll: { baseline: { file: "lint/baseline.json" } } }';

describe("readConfiguredBaseline", () => {
  test("reads a literal setting from JSON and module configs", () => {
    expect(
      readConfiguredBaseline(
        ".oxlintrc.json",
        JSON.stringify({
          settings: { stll: { baseline: { file: "lint/baseline.json" } } },
        }),
      ),
    ).toBe("lint/baseline.json");
    for (const text of [
      `export default { rules: {}, ${setting} };`,
      `import { defineConfig } from "oxlint";\nexport default defineConfig({ ${setting} });`,
      `export default ({ ${setting} }) satisfies object;`,
      "export default { settings: { stll: { baseline: { file: `lint/baseline.json` } } } };",
      `export default { "settings": { "stll": { "baseline": { "file": "lint/baseline.json" } } } };`,
    ])
      expect(readConfiguredBaseline("oxlint.config.ts", text)).toBe(
        "lint/baseline.json",
      );
  });

  test("an absent setting reads as none", () => {
    expect(readConfiguredBaseline(".oxlintrc.json", "{}")).toBeUndefined();
    for (const text of [
      "export default {};",
      "export default { settings: { other: true } };",
      "export default { settings: { stll: { changedLines: { rules: [] } } } };",
    ])
      expect(readConfiguredBaseline("oxlint.config.ts", text)).toBeUndefined();
  });

  test("a setting that is computed fails with what to write", () => {
    for (const [text, detail] of [
      [
        'import { file } from "./lint-settings.ts";\nexport default { settings: { stll: { baseline: { file } } } };',
        "settings.stll.baseline.file is not a string literal",
      ],
      [
        "const file = `lint/${'baseline'}.json`;\nexport default { settings: { stll: { baseline: { file: `${file}` } } } };",
        "settings.stll.baseline.file is not a string literal",
      ],
      [
        'import { settings } from "./lint-settings.ts";\nexport default { settings };',
        "settings is not an object literal",
      ],
      [
        'import { stll } from "./lint-settings.ts";\nexport default { settings: { ...stll } };',
        "settings.stll may come from a spread or computed key",
      ],
      [
        'const key = "stll";\nexport default { settings: { [key]: {} } };',
        "settings.stll may come from a spread or computed key",
      ],
      [
        "export default { settings: { stll: { baseline: {} } } };",
        "settings.stll.baseline.file is missing",
      ],
      ["const config = {};\nexport default config;", "not an object literal"],
      ["export const config = {};", "no default export"],
    ] as const)
      expect(() => readConfiguredBaseline("oxlint.config.ts", text)).toThrow(
        detail,
      );
    expect(() =>
      readConfiguredBaseline("oxlint.config.ts", "export default { settings"),
    ).toThrow("oxlint.config.ts does not parse");
  });

  test("the literal is validated like the runtime setting", () => {
    expect(() =>
      readConfiguredBaseline(
        "oxlint.config.ts",
        'export default { settings: { stll: { baseline: { file: "-b.json" } } } };',
      ),
    ).toThrow("settings.stll.baseline must be");
  });
});
