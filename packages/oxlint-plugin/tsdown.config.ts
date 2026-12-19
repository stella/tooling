import { defineConfig } from "tsdown";

export default defineConfig({
  entry: [
    "src/index.ts",
    "src/baseline-cli.ts",
    "src/bun-test-hygiene.ts",
    "src/no-any-casts.ts",
    "src/no-dangerous-type-assertions.ts",
    "src/no-partial-record-satisfies.ts",
    "src/no-unsafe-inner-html.ts",
    "src/no-raw-route-query-client.ts",
    "src/require-loader-prefetch.ts",
    "src/no-wall-clock-in-tests.ts",
    "src/test-timing.ts",
    "src/no-unseeded-random-in-tests.ts",
    "src/no-real-network-in-tests.ts",
    "src/no-checkout-writes-in-tests.ts",
    "src/no-wall-clock-bound.ts",
    "src/no-object-shape-mutation.ts",
    "src/no-vacuous-throw-assertion.ts",
    "src/no-direct-test-state.ts",
    "src/no-dropped-fake-timers.ts",
  ],
  format: ["esm", "cjs"],
  dts: { generator: "oxc" },
  clean: true,
  sourcemap: true,
  hash: false,
  checks: {
    legacyCjs: false,
  },
  outputOptions: {
    exports: "named",
  },
});
