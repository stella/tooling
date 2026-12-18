import { library, unsafeAnyRules } from "./packages/oxlint-config/src/index";
import {
  bunTestHygienePluginSpecifiers,
  bunTestHygieneRules,
  portableSafetyPluginSpecifiers,
  portableSafetyRules,
  routeQueryPluginSpecifiers,
  routeQueryRules,
  testReliabilityPluginSpecifiers,
  testReliabilityRules,
} from "./packages/oxlint-plugin/src/index";

const unsafeAnyOff = Object.fromEntries(
  Object.keys(unsafeAnyRules).map((rule) => [rule, "off" as const]),
);

export default library({
  ignorePatterns: [
    "packages/oxlint-config/dist/",
    // Generated loader fixtures preserve upstream source as normalization data.
    "packages/oxlint-config/src/__fixtures__/wasi-loaders/",
  ],
  jsPlugins: [
    ...bunTestHygienePluginSpecifiers,
    ...portableSafetyPluginSpecifiers,
    ...routeQueryPluginSpecifiers,
    ...testReliabilityPluginSpecifiers,
  ],
  overrides: [
    {
      // Preset fixtures call undeclared framework hooks and JSX on purpose.
      files: ["packages/oxlint-config/fixtures/**/*.{ts,tsx}"],
      rules: unsafeAnyOff,
    },
    {
      // Oxlint presents plugin AST nodes as intentionally untyped values.
      // Type-aware any-flow and condition rules cannot add safety inside the
      // visitor implementation; the passive fixtures prove rule behavior.
      files: ["packages/oxlint-plugin/src/**/*.ts"],
      rules: {
        ...unsafeAnyOff,
        "typescript/strict-boolean-expressions": "off",
        "typescript/no-unnecessary-condition": "off",
        // definePlugin applies the changed-lines scope to every rule; a plugin
        // built directly would ignore settings.stll.changedLines.
        "no-restricted-imports": [
          "error",
          {
            paths: [
              {
                name: "@oxlint/plugins",
                importNames: ["eslintCompatPlugin"],
                message: "Define plugins with definePlugin from ./plugin.ts.",
              },
            ],
          },
        ],
      },
    },
    {
      files: ["packages/oxlint-plugin/src/plugin.ts"],
      rules: { "no-restricted-imports": "off" },
    },
    {
      files: ["packages/oxlint-plugin/fixtures/**/*.{ts,tsx}"],
      // Fixtures preserve literal spreads and array holes as AST inputs for the
      // plugin rules; generic syntax-style fixes would erase those test cases.
      rules: {
        ...bunTestHygieneRules,
        ...portableSafetyRules,
        ...routeQueryRules,
        ...testReliabilityRules,
        // Fixtures intentionally place Bun's void-returning registrations in
        // expression positions to exercise conditional-branch handling.
        "typescript/no-confusing-void-expression": "off",
        "unicorn/no-useless-spread": "off",
        "no-sparse-arrays": "off",
        // Fixtures spell out the import, URL and rejection shapes the
        // test-reliability rules detect, including unidiomatic ones.
        "unicorn/prefer-node-protocol": "off",
        "import/no-duplicates": "off",
        "typescript/no-unnecessary-template-expression": "off",
        "typescript/prefer-promise-reject-errors": "off",
        // Fixtures reference undeclared globals such as `React` and `expect`,
        // so their values have no resolved type.
        ...unsafeAnyOff,
      },
    },
    {
      files: [
        "packages/oxlint-plugin/fixtures/no-unsafe-inner-html-provenance.fixture.tsx",
      ],
      rules: {
        "no-unsafe-inner-html/no-unsafe-inner-html": [
          "error",
          { sanitizerPolicy: "provenance" },
        ],
      },
    },
    {
      files: [
        "packages/oxlint-plugin/fixtures/__tests__/no-disabled-tests-strict.fixture.ts",
      ],
      rules: {
        "bun-test-hygiene/no-disabled-tests": ["error", { strict: true }],
      },
    },
    {
      files: [
        "packages/oxlint-plugin/fixtures/__tests__/no-disabled-tests-env-gate.fixture.ts",
        "packages/oxlint-plugin/fixtures/__tests__/no-disabled-tests-env-gate-imported-process.fixture.ts",
      ],
      rules: {
        "bun-test-hygiene/no-disabled-tests": [
          "error",
          { strict: { envGates: ["FIXTURE_RUN_DATABASE_TESTS"] } },
        ],
      },
    },
  ],
});
