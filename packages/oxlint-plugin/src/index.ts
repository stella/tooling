import type { OxlintConfig } from "oxlint";

type JsPlugins = NonNullable<OxlintConfig["jsPlugins"]>;
type Rules = NonNullable<OxlintConfig["rules"]>;

export const noAnyCastsPluginSpecifier = "@stll/oxlint-plugin/no-any-casts";
export const noDangerousTypeAssertionsPluginSpecifier =
  "@stll/oxlint-plugin/no-dangerous-type-assertions";
export const noPartialRecordSatisfiesPluginSpecifier =
  "@stll/oxlint-plugin/no-partial-record-satisfies";
export const noUnsafeInnerHtmlPluginSpecifier =
  "@stll/oxlint-plugin/no-unsafe-inner-html";
export const noRawRouteQueryClientPluginSpecifier =
  "@stll/oxlint-plugin/no-raw-route-query-client";
export const requireLoaderPrefetchPluginSpecifier =
  "@stll/oxlint-plugin/require-loader-prefetch";
export const bunTestHygienePluginSpecifier =
  "@stll/oxlint-plugin/bun-test-hygiene";
export const noVacuousThrowAssertionPluginSpecifier =
  "@stll/oxlint-plugin/no-vacuous-throw-assertion";

export const bunTestHygienePluginSpecifiers: string[] = [
  bunTestHygienePluginSpecifier,
  noVacuousThrowAssertionPluginSpecifier,
] satisfies JsPlugins;

export const bunTestHygieneRules: {
  "bun-test-hygiene/no-disabled-tests": "error";
  "bun-test-hygiene/no-focused-tests": "error";
  "bun-test-hygiene/no-forced-database-drop": "error";
  "bun-test-hygiene/no-global-testing-library-screen": "error";
  "bun-test-hygiene/no-identical-title": "error";
  "bun-test-hygiene/no-promise-matchers": "error";
  "bun-test-hygiene/no-wait-for-under-fake-timers": "error";
  "bun-test-hygiene/require-fetch-after-all": "error";
  "bun-test-hygiene/require-module-mock-reset": "error";
  "no-vacuous-throw-assertion/no-vacuous-throw-assertion": "error";
} = {
  "bun-test-hygiene/no-disabled-tests": "error",
  "bun-test-hygiene/no-focused-tests": "error",
  "bun-test-hygiene/no-forced-database-drop": "error",
  "bun-test-hygiene/no-global-testing-library-screen": "error",
  "bun-test-hygiene/no-identical-title": "error",
  "bun-test-hygiene/no-promise-matchers": "error",
  "bun-test-hygiene/no-wait-for-under-fake-timers": "error",
  "bun-test-hygiene/require-fetch-after-all": "error",
  "bun-test-hygiene/require-module-mock-reset": "error",
  "no-vacuous-throw-assertion/no-vacuous-throw-assertion": "error",
} satisfies Rules;

export const portableSafetyPluginSpecifiers: string[] = [
  noAnyCastsPluginSpecifier,
  noDangerousTypeAssertionsPluginSpecifier,
  noPartialRecordSatisfiesPluginSpecifier,
  noUnsafeInnerHtmlPluginSpecifier,
] satisfies JsPlugins;

export const portableSafetyRules: {
  "no-any-casts/no-any-casts": "error";
  "no-dangerous-type-assertions/no-dangerous-type-assertions": "error";
  "no-partial-record-satisfies/no-partial-record-satisfies": "error";
  "no-unsafe-inner-html/no-unsafe-inner-html": "error";
} = {
  "no-any-casts/no-any-casts": "error",
  "no-dangerous-type-assertions/no-dangerous-type-assertions": "error",
  "no-partial-record-satisfies/no-partial-record-satisfies": "error",
  "no-unsafe-inner-html/no-unsafe-inner-html": "error",
} satisfies Rules;

export const routeQueryPluginSpecifiers: string[] = [
  noRawRouteQueryClientPluginSpecifier,
  requireLoaderPrefetchPluginSpecifier,
] satisfies JsPlugins;

export const routeQueryRules: {
  "no-raw-route-query-client/no-raw-route-query-client": "error";
  "require-loader-prefetch/require-loader-prefetch": "error";
} = {
  "no-raw-route-query-client/no-raw-route-query-client": "error",
  "require-loader-prefetch/require-loader-prefetch": "error",
} satisfies Rules;

export const noWallClockInTestsPluginSpecifier =
  "@stll/oxlint-plugin/no-wall-clock-in-tests";
export const noUnseededRandomInTestsPluginSpecifier =
  "@stll/oxlint-plugin/no-unseeded-random-in-tests";
export const noRealNetworkInTestsPluginSpecifier =
  "@stll/oxlint-plugin/no-real-network-in-tests";
export const noCheckoutWritesInTestsPluginSpecifier =
  "@stll/oxlint-plugin/no-checkout-writes-in-tests";
export const noWallClockBoundPluginSpecifier =
  "@stll/oxlint-plugin/no-wall-clock-bound";

// Intentionally separate from every preset: consumers adopt these with a
// shrink-only test baseline.
export const testReliabilityPluginSpecifiers: string[] = [
  noWallClockInTestsPluginSpecifier,
  noUnseededRandomInTestsPluginSpecifier,
  noRealNetworkInTestsPluginSpecifier,
  noCheckoutWritesInTestsPluginSpecifier,
  noWallClockBoundPluginSpecifier,
] satisfies JsPlugins;

export const testReliabilityRules: {
  "no-wall-clock-in-tests/no-wall-clock-in-tests": "error";
  "no-unseeded-random-in-tests/no-unseeded-random-in-tests": "error";
  "no-real-network-in-tests/no-real-network-in-tests": "error";
  "no-checkout-writes-in-tests/no-checkout-writes-in-tests": "error";
  "no-wall-clock-bound/no-wall-clock-bound": "error";
} = {
  "no-wall-clock-in-tests/no-wall-clock-in-tests": "error",
  "no-unseeded-random-in-tests/no-unseeded-random-in-tests": "error",
  "no-real-network-in-tests/no-real-network-in-tests": "error",
  "no-checkout-writes-in-tests/no-checkout-writes-in-tests": "error",
  "no-wall-clock-bound/no-wall-clock-bound": "error",
} satisfies Rules;

export const testTimingPluginSpecifier = "@stll/oxlint-plugin/test-timing";

// Unlike the test-reliability rules, these check every file they are enabled
// for, so test helpers outside test files can opt in: scope them to test
// files in the configuration.
export const testTimingPluginSpecifiers: string[] = [
  testTimingPluginSpecifier,
] satisfies JsPlugins;

export const testTimingRules: {
  "test-timing/no-literal-wait-timeout": "error";
  "test-timing/no-polling-loop": "error";
  "test-timing/no-real-time-wait": "error";
  "test-timing/no-unreasoned-timeout": "error";
} = {
  "test-timing/no-literal-wait-timeout": "error",
  "test-timing/no-polling-loop": "error",
  "test-timing/no-real-time-wait": "error",
  "test-timing/no-unreasoned-timeout": "error",
} satisfies Rules;

export const noDirectTestStatePluginSpecifier =
  "@stll/oxlint-plugin/no-direct-test-state";
export const noDroppedFakeTimersPluginSpecifier =
  "@stll/oxlint-plugin/no-dropped-fake-timers";

// Process state a test leaves behind: the environment, validated
// configuration and a fake clock. `no-direct-test-state` checks test files
// and its `helperDirs`; `no-dropped-fake-timers` checks every file it is
// enabled for, so scope it to tests and test helpers in the configuration.
export const testStatePluginSpecifiers: string[] = [
  noDirectTestStatePluginSpecifier,
  noDroppedFakeTimersPluginSpecifier,
] satisfies JsPlugins;

export const testStateRules: {
  "no-direct-test-state/no-direct-test-state": "error";
  "no-dropped-fake-timers/no-dropped-fake-timers": "error";
} = {
  "no-direct-test-state/no-direct-test-state": "error",
  "no-dropped-fake-timers/no-dropped-fake-timers": "error",
} satisfies Rules;

export const noObjectShapeMutationPluginSpecifier =
  "@stll/oxlint-plugin/no-object-shape-mutation";

export const aotPerformancePluginSpecifiers: string[] = [
  noObjectShapeMutationPluginSpecifier,
] satisfies JsPlugins;

export const aotPerformanceRules: {
  "no-object-shape-mutation/no-object-shape-mutation": "error";
} = {
  "no-object-shape-mutation/no-object-shape-mutation": "error",
} satisfies Rules;
