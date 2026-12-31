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
];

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
};

export const portableSafetyPluginSpecifiers: string[] = [
  noAnyCastsPluginSpecifier,
  noDangerousTypeAssertionsPluginSpecifier,
  noPartialRecordSatisfiesPluginSpecifier,
  noUnsafeInnerHtmlPluginSpecifier,
];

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
};

export const routeQueryPluginSpecifiers: string[] = [
  noRawRouteQueryClientPluginSpecifier,
  requireLoaderPrefetchPluginSpecifier,
];

export const routeQueryRules: {
  "no-raw-route-query-client/no-raw-route-query-client": "error";
  "require-loader-prefetch/require-loader-prefetch": "error";
} = {
  "no-raw-route-query-client/no-raw-route-query-client": "error",
  "require-loader-prefetch/require-loader-prefetch": "error",
};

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
];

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
};

export const testTimingPluginSpecifier = "@stll/oxlint-plugin/test-timing";

// Unlike the test-reliability rules, these check every file they are enabled
// for, so test helpers outside test files can opt in: scope them to test
// files in the configuration.
export const testTimingPluginSpecifiers: string[] = [testTimingPluginSpecifier];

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
};

export const noDirectTestStatePluginSpecifier =
  "@stll/oxlint-plugin/no-direct-test-state";
export const noDroppedFakeTimersPluginSpecifier =
  "@stll/oxlint-plugin/no-dropped-fake-timers";
export const noInternalModuleMockPluginSpecifier =
  "@stll/oxlint-plugin/no-internal-module-mock";

// Process state a test leaves behind: the environment, validated
// configuration, a fake clock and module mocks. `no-direct-test-state`
// checks test files and its `helperDirs`; `no-dropped-fake-timers` and
// `no-internal-module-mock` check every file they are enabled for, so scope
// them to tests and test helpers in the configuration.
export const testStatePluginSpecifiers: string[] = [
  noDirectTestStatePluginSpecifier,
  noDroppedFakeTimersPluginSpecifier,
  noInternalModuleMockPluginSpecifier,
];

export const testStateRules: {
  "no-direct-test-state/no-direct-test-state": "error";
  "no-dropped-fake-timers/no-dropped-fake-timers": "error";
  "no-internal-module-mock/no-internal-module-mock": "error";
} = {
  "no-direct-test-state/no-direct-test-state": "error",
  "no-dropped-fake-timers/no-dropped-fake-timers": "error",
  "no-internal-module-mock/no-internal-module-mock": "error",
};

export const requireFinallyFlagResetPluginSpecifier =
  "@stll/oxlint-plugin/require-finally-flag-reset";

export const flagResetPluginSpecifiers: string[] = [
  requireFinallyFlagResetPluginSpecifier,
];

export const flagResetRules: {
  "require-finally-flag-reset/require-finally-flag-reset": "error";
} = {
  "require-finally-flag-reset/require-finally-flag-reset": "error",
};

export const headingOwnerPluginSpecifier = "@stll/oxlint-plugin/heading-owner";
export const dottedDetailOwnerPluginSpecifier =
  "@stll/oxlint-plugin/dotted-detail-owner";
export const noDecorativeHeadingAccentPluginSpecifier =
  "@stll/oxlint-plugin/no-decorative-heading-accent";
export const plainButtonPlacementOnlyPluginSpecifier =
  "@stll/oxlint-plugin/plain-button-placement-only";

export const noCssCapitalsPluginSpecifier =
  "@stll/oxlint-plugin/no-css-capitals";

export const uiOwnershipPluginSpecifiers: string[] = [
  noCssCapitalsPluginSpecifier,
  headingOwnerPluginSpecifier,
  dottedDetailOwnerPluginSpecifier,
  noDecorativeHeadingAccentPluginSpecifier,
  plainButtonPlacementOnlyPluginSpecifier,
];

export const uiOwnershipRules = {
  "no-css-capitals/no-css-capitals": "error",
  "heading-owner/heading-owner": "error",
  "dotted-detail-owner/dotted-detail-owner": "error",
  "no-decorative-heading-accent/no-decorative-heading-accent": "error",
  "plain-button-placement-only/plain-button-placement-only": "error",
} as const;

export const noRawBackdropFilterPluginSpecifier =
  "@stll/oxlint-plugin/no-raw-backdrop-filter";
export const noRawShadowPluginSpecifier = "@stll/oxlint-plugin/no-raw-shadow";
export const textScalePluginSpecifier = "@stll/oxlint-plugin/text-scale";
export const noRawEasingPluginSpecifier = "@stll/oxlint-plugin/no-raw-easing";
export const noAdhocLoaderPluginSpecifier =
  "@stll/oxlint-plugin/no-adhoc-loader";
export const noThinnedNeutralPluginSpecifier =
  "@stll/oxlint-plugin/no-thinned-neutral";

export const uiStyleOwnershipPluginSpecifiers: string[] = [
  noRawBackdropFilterPluginSpecifier,
  noRawShadowPluginSpecifier,
  textScalePluginSpecifier,
  noRawEasingPluginSpecifier,
  noAdhocLoaderPluginSpecifier,
  noThinnedNeutralPluginSpecifier,
];

export const uiStyleOwnershipRules = {
  "no-raw-backdrop-filter/no-raw-backdrop-filter": "error",
  "no-raw-shadow/no-raw-shadow": "error",
  "text-scale/text-scale": "error",
  "no-raw-easing/no-raw-easing": "error",
  "no-adhoc-loader/no-adhoc-loader": "error",
  "no-thinned-neutral/no-thinned-neutral": "error",
} as const;

export {
  defaultTemplateClassChecks,
  scanTemplateFiles,
  scanTemplateValues,
  type ScanTemplateFilesOptions,
  type ScanTemplateValuesOptions,
  type TemplateClassCheck,
  type TemplateClassValue,
  type TemplateFinding,
  type TemplateParseError,
  type TemplateParseOutput,
  type TemplateParser,
} from "./template-classes.ts";

export const noObjectShapeMutationPluginSpecifier =
  "@stll/oxlint-plugin/no-object-shape-mutation";

export const aotPerformancePluginSpecifiers: string[] = [
  noObjectShapeMutationPluginSpecifier,
];

export const aotPerformanceRules: {
  "no-object-shape-mutation/no-object-shape-mutation": "error";
} = {
  "no-object-shape-mutation/no-object-shape-mutation": "error",
};
