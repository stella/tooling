import {
  bunRules,
  bunTestRules,
  library,
  unsafeAnyRules,
} from "./packages/oxlint-config/src/index";
import {
  bunTestHygienePluginSpecifiers,
  bunTestHygieneRules,
  portableSafetyPluginSpecifiers,
  portableSafetyRules,
  routeQueryPluginSpecifiers,
  routeQueryRules,
  testReliabilityPluginSpecifiers,
  testReliabilityRules,
  testStatePluginSpecifiers,
  testTimingPluginSpecifiers,
  uiOwnershipPluginSpecifiers,
  uiOwnershipRules,
  uiStyleOwnershipPluginSpecifiers,
} from "./packages/oxlint-plugin/src/index";

const TEST_TIMING_FIXTURES =
  "packages/oxlint-plugin/fixtures/__tests__/test-timing";
// Module options take a package name or a path from the repository root.
const fixtureSleepModules = [
  { module: "@fixture/sleep", name: "sleep" },
  { module: `./${TEST_TIMING_FIXTURES}/helpers/sleep`, name: "sleep" },
  { module: `./${TEST_TIMING_FIXTURES}/helpers/nap`, name: "default" },
];
const fixturePlaywrightHelpers = [`./${TEST_TIMING_FIXTURES}/helpers/test.ts`];
const TEST_STATE_FIXTURES = "packages/oxlint-plugin/fixtures/test-state";

const unsafeAnyOff = Object.fromEntries(
  Object.keys(unsafeAnyRules).map((rule) => [rule, "off" as const]),
);

export default library({
  rules: bunRules,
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
    ...testTimingPluginSpecifiers,
    ...testStatePluginSpecifiers,
    ...uiOwnershipPluginSpecifiers,
    ...uiStyleOwnershipPluginSpecifiers,
  ],
  overrides: [
    {
      files: ["packages/oxlint-plugin/fixtures/ui-ownership/*.fixture.tsx"],
      rules: uiOwnershipRules,
    },
    {
      files: [
        "packages/oxlint-plugin/fixtures/ui-style-ownership/no-raw-backdrop-filter*.fixture.tsx",
      ],
      rules: {
        "no-raw-backdrop-filter/no-raw-backdrop-filter": [
          "error",
          {
            ownerFiles: [
              "./packages/oxlint-plugin/fixtures/ui-style-ownership/no-raw-backdrop-filter.owner.fixture.tsx",
            ],
          },
        ],
      },
    },
    {
      files: [
        "packages/oxlint-plugin/fixtures/ui-style-ownership/no-raw-shadow*.fixture.tsx",
      ],
      rules: {
        "no-raw-shadow/no-raw-shadow": [
          "error",
          {
            ownerFiles: [
              "./packages/oxlint-plugin/fixtures/ui-style-ownership/no-raw-shadow.owner.fixture.tsx",
            ],
          },
        ],
      },
    },
    {
      files: [
        "packages/oxlint-plugin/fixtures/ui-style-ownership/text-scale*.fixture.tsx",
      ],
      rules: {
        "text-scale/text-scale": [
          "error",
          {
            ownerFiles: [
              "./packages/oxlint-plugin/fixtures/ui-style-ownership/text-scale.owner.fixture.tsx",
            ],
          },
        ],
      },
    },
    {
      files: [
        "packages/oxlint-plugin/fixtures/ui-style-ownership/no-raw-easing*.fixture.tsx",
      ],
      rules: {
        "no-raw-easing/no-raw-easing": [
          "error",
          {
            ownerFiles: [
              "./packages/oxlint-plugin/fixtures/ui-style-ownership/no-raw-easing.owner.fixture.tsx",
            ],
          },
        ],
      },
    },
    {
      files: [
        "packages/oxlint-plugin/fixtures/ui-style-ownership/no-adhoc-loader*.fixture.tsx",
      ],
      rules: {
        "no-adhoc-loader/no-adhoc-loader": [
          "error",
          {
            ownerFiles: [
              "./packages/oxlint-plugin/fixtures/ui-style-ownership/no-adhoc-loader.owner.fixture.tsx",
            ],
            loaderImport: "@fixture/ui/loader",
          },
        ],
      },
    },
    {
      files: ["**/*.{test,spec}.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
      rules: bunTestRules,
    },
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
    {
      files: [
        "packages/oxlint-plugin/fixtures/__tests__/fake-timers/real-timer-helpers-option.fixture.ts",
      ],
      rules: {
        "bun-test-hygiene/no-wait-for-under-fake-timers": [
          "error",
          {
            realTimerHelpers: [
              {
                module:
                  "./packages/oxlint-plugin/fixtures/__tests__/fake-timers/clock.ts",
                name: "backToRealTime",
              },
            ],
            fakeTimerInstallers: [
              {
                module:
                  "./packages/oxlint-plugin/fixtures/__tests__/fake-timers/clock.ts",
                name: "toFakeTime",
              },
            ],
          },
        ],
      },
    },
    {
      files: [
        "packages/oxlint-plugin/fixtures/__tests__/no-dropped-fake-timers*.fixture.ts",
      ],
      rules: { "no-dropped-fake-timers/no-dropped-fake-timers": "error" },
    },
    {
      files: [
        "packages/oxlint-plugin/fixtures/__tests__/no-internal-module-mock*.fixture.ts",
      ],
      rules: { "no-internal-module-mock/no-internal-module-mock": "error" },
    },
    {
      // The rule itself skips files outside test files and `helperDirs`.
      files: [`${TEST_STATE_FIXTURES}/**/*.ts`],
      rules: {
        "no-direct-test-state/no-direct-test-state": [
          "error",
          {
            fixtureModules: [
              "@stll/test-kit/test-state",
              `./${TEST_STATE_FIXTURES}/fixture-package/src/test-state.ts`,
            ],
            preloadFiles: [
              `./${TEST_STATE_FIXTURES}/helpers/setup-env.ts`,
              `./${TEST_STATE_FIXTURES}/helpers/preload-hooks.ts`,
            ],
            helperDirs: [`./${TEST_STATE_FIXTURES}/helpers`],
            pathAliases: {
              "@fixture-config/": `./${TEST_STATE_FIXTURES}/config/`,
            },
          },
        ],
      },
    },
    // Each test-timing fixture enables only the rule it covers, with the
    // options its header names.
    {
      files: [
        "packages/oxlint-plugin/fixtures/__tests__/no-wall-clock-bound.fixture.ts",
      ],
      rules: { "test-timing/no-real-time-wait": "error" },
    },
    {
      files: [
        "packages/oxlint-plugin/fixtures/__tests__/no-wall-clock-bound-temporal-modules.fixture.ts",
      ],
      rules: {
        "no-wall-clock-bound/no-wall-clock-bound": [
          "error",
          {
            temporalModules: [
              "@fixture/time",
              "./packages/oxlint-plugin/fixtures/no-wall-clock-bound-time",
            ],
          },
        ],
      },
    },
    {
      files: [`${TEST_TIMING_FIXTURES}/real-time-wait*.fixture.ts`],
      rules: {
        "test-timing/no-real-time-wait": [
          "error",
          { sleepModules: fixtureSleepModules },
        ],
      },
    },
    {
      files: [
        `${TEST_TIMING_FIXTURES}/real-time-wait-installer-fake-timers.fixture.ts`,
      ],
      rules: {
        "test-timing/no-real-time-wait": [
          "error",
          {
            sleepModules: fixtureSleepModules,
            fakeTimerInstallers: [
              { module: "@fixture/clock", name: "installClock" },
            ],
          },
        ],
      },
    },
    {
      files: [`${TEST_TIMING_FIXTURES}/polling-loop*.fixture.ts`],
      rules: {
        "test-timing/no-polling-loop": [
          "error",
          { sleepModules: fixtureSleepModules },
        ],
      },
    },
    {
      files: [`${TEST_TIMING_FIXTURES}/unreasoned-timeout.fixture.ts`],
      rules: {
        "test-timing/no-unreasoned-timeout": [
          "error",
          {
            allowedTimeoutHelpers: [
              {
                module: "@fixture/property-testing",
                name: "propertyTestTimeout",
              },
              {
                module: "@fixture/property-testing",
                name: "propertyTestDefaultTimeout",
              },
            ],
            fixtureFactories: [
              { module: "@fixture/test-state", name: "createTestState" },
            ],
          },
        ],
      },
    },
    {
      files: [
        `${TEST_TIMING_FIXTURES}/unreasoned-timeout-defaults.fixture.ts`,
        `${TEST_TIMING_FIXTURES}/unreasoned-timeout-playwright.fixture.ts`,
      ],
      rules: { "test-timing/no-unreasoned-timeout": "error" },
    },
    {
      files: [`${TEST_TIMING_FIXTURES}/unreasoned-timeout-options.fixture.ts`],
      rules: {
        "test-timing/no-unreasoned-timeout": [
          "error",
          {
            defaultTimeoutMs: 10_000,
            playwrightTestModules: fixturePlaywrightHelpers,
          },
        ],
      },
    },
    {
      files: [`${TEST_TIMING_FIXTURES}/literal-wait-timeout.fixture.ts`],
      rules: { "test-timing/no-literal-wait-timeout": "error" },
    },
    {
      files: [
        `${TEST_TIMING_FIXTURES}/literal-wait-timeout-options.fixture.ts`,
      ],
      rules: {
        "test-timing/no-literal-wait-timeout": [
          "error",
          { playwrightExpectModules: fixturePlaywrightHelpers },
        ],
      },
    },
  ],
});
