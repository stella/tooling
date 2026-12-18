import { defineConfig } from "tsdown";

// Bun-only (the kit wraps `bun:test` hooks and `Bun.connect`), so ESM only.
export default defineConfig({
  entry: [
    "src/index.ts",
    "src/budget.ts",
    "src/db-clock.ts",
    "src/dom.ts",
    "src/env-write-guard.ts",
    "src/forbid-network.ts",
    "src/preload.ts",
    "src/preload-report.ts",
    "src/retry-loopback.ts",
    "src/test-state.ts",
    "src/watchdog.ts",
    // watchdog.ts loads it by URL, so it stays its own file.
    "src/watchdog-worker.ts",
  ],
  format: ["esm"],
  target: "esnext",
  dts: { generator: "oxc" },
  clean: true,
  sourcemap: true,
  hash: false,
  deps: { neverBundle: [/^bun:/u] },
});
