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
        "settings has a spread, computed key, method, accessor or __proto__ key",
      ],
      [
        'const key = "stll";\nexport default { settings: { [key]: {} } };',
        "settings has a spread, computed key, method, accessor or __proto__ key",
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

  test("a spread, computed key or accessor anywhere on the path fails", () => {
    for (const [text, detail] of [
      [
        'import base from "./base.ts";\nexport default { settings: {}, ...base };',
        "the config has a spread",
      ],
      [
        'import shared from "./shared.ts";\nexport default { settings: { stll: { changedLines: { rules: [] } }, ...shared } };',
        "settings has a spread",
      ],
      [
        'import shared from "./shared.ts";\nexport default { settings: { stll: { baseline: { file: "old.json" }, ...shared } } };',
        "settings.stll has a spread",
      ],
      [
        'import override from "./override.ts";\nexport default { settings: { stll: { baseline: { file: "old.json", ...override } } } };',
        "settings.stll.baseline has a spread",
      ],
      [
        'const key = "file";\nexport default { settings: { stll: { baseline: { file: "old.json", [key]: "new.json" } } } };',
        "settings.stll.baseline has a spread, computed key",
      ],
      [
        'export default { settings: { stll: { get baseline() { return { file: "b.json" }; } } } };',
        "settings.stll has a spread, computed key, method, accessor or __proto__ key",
      ],
    ] as const)
      expect(() => readConfiguredBaseline("oxlint.config.ts", text)).toThrow(
        detail,
      );
  });

  test("a __proto__ key on the path fails", () => {
    for (const text of [
      'import shared from "./shared.ts";\nexport default { settings: { __proto__: shared } };',
      'import shared from "./shared.ts";\nexport default { settings: { stll: { "__proto__": shared } } };',
    ])
      expect(() => readConfiguredBaseline("oxlint.config.ts", text)).toThrow(
        "has a spread, computed key, method, accessor or __proto__ key",
      );
  });

  test("a repeated key reads its last value, as at run time", () => {
    expect(
      readConfiguredBaseline(
        "oxlint.config.ts",
        'export default { settings: { stll: { baseline: { file: "a.json", file: "b.json" } } } };',
      ),
    ).toBe("b.json");
    expect(
      readConfiguredBaseline(
        "oxlint.config.ts",
        'export default { settings: { stll: { baseline: { file: "a.json" } } }, settings: {} };',
      ),
    ).toBeUndefined();
  });

  test("type assertions inside the setting are looked through", () => {
    for (const text of [
      'type Settings = Record<string, unknown>;\nexport default { settings: { stll: { baseline: { file: "lint/baseline.json" } } } satisfies Settings };',
      'export default { settings: { stll: { baseline: { file: "lint/baseline.json" as const } } } };',
      'export default { settings: { stll: ({ baseline: { file: "lint/baseline.json" } }) as object } };',
    ])
      expect(readConfiguredBaseline("oxlint.config.ts", text)).toBe(
        "lint/baseline.json",
      );
  });

  test("only a one-argument defineConfig call is looked through", () => {
    for (const text of [
      'import base from "./base.ts";\nexport default Object.assign({}, base);',
      'import { mergeConfig } from "./merge.ts";\nimport base from "./base.ts";\nexport default mergeConfig({ rules: {} }, base);',
      'import { createConfig } from "./factory.ts";\nexport default createConfig({ rules: {} });',
      'import { defineConfig } from "oxlint";\nimport base from "./base.ts";\nexport default defineConfig({ rules: {} }, base);',
    ])
      expect(() => readConfiguredBaseline("oxlint.config.ts", text)).toThrow(
        "a call other than defineConfig(...) with one argument",
      );
    expect(
      readConfiguredBaseline(
        "oxlint.config.ts",
        `import * as oxlint from "oxlint";\nexport default oxlint.defineConfig({ ${setting} });`,
      ),
    ).toBe("lint/baseline.json");
  });

  test("a config that extends others must set the baseline itself", () => {
    expect(() =>
      readConfiguredBaseline(
        ".oxlintrc.json",
        JSON.stringify({ extends: ["./base.json"] }),
      ),
    ).toThrow("Set settings.stll.baseline.file directly in .oxlintrc.json");
    for (const text of [
      'import base from "./base.ts";\nexport default { extends: [base] };',
      'import { configs } from "./base.ts";\nexport default { extends: configs, settings: {} };',
    ])
      expect(() => readConfiguredBaseline("oxlint.config.ts", text)).toThrow(
        "Set settings.stll.baseline.file directly in oxlint.config.ts",
      );
    expect(
      readConfiguredBaseline(
        ".oxlintrc.json",
        JSON.stringify({
          extends: ["./base.json"],
          settings: { stll: { baseline: { file: "lint/baseline.json" } } },
        }),
      ),
    ).toBe("lint/baseline.json");
    expect(
      readConfiguredBaseline(
        "oxlint.config.ts",
        `import base from "./base.ts";\nexport default { extends: [base], ${setting} };`,
      ),
    ).toBe("lint/baseline.json");
    expect(
      readConfiguredBaseline(".oxlintrc.json", JSON.stringify({ extends: [] })),
    ).toBeUndefined();
    for (const text of [
      "export default { extends: [] };",
      "export default { extends: [] as const, settings: {} };",
    ])
      expect(readConfiguredBaseline("oxlint.config.ts", text)).toBeUndefined();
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
