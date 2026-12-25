# @stll/test-kit

## 0.8.1

### Patch Changes

- Updated dependencies [[`bf134d9`](https://github.com/stella/tooling/commit/bf134d9e1f3597d85d4e70038ade2ea9468e1d38)]:
  - @stll/time@0.5.3

## 0.8.0

### Minor Changes

- [#308](https://github.com/stella/tooling/pull/308) [`2343353`](https://github.com/stella/tooling/commit/2343353fa1fe7ec85433854551886b682732789b) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add `@stll/test-kit/budget`, a work budget in CPU time with a wall-clock hang ceiling, and the `@stll/test-kit/watchdog` preload, which kills a test process whose event loop stops turning and names the last test file.

- [#311](https://github.com/stella/tooling/pull/311) [`3969d1b`](https://github.com/stella/tooling/commit/3969d1b51bcd641a8d48702305b5753c94ee7005) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add `@stll/test-kit/dom`: `unregisterDomEnvironment()` removes the happy-dom globals only after React's scheduler has run every queued task, and `drainReactScheduler()` runs that drain alone. `@happy-dom/global-registrator` and `react-dom` are optional peers needed only by this entry.

- [#309](https://github.com/stella/tooling/pull/309) [`6d6f6e8`](https://github.com/stella/tooling/commit/6d6f6e8af1c6014bc557b35faebda20f05184bb7) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add `@stll/test-kit/test-state` (`createTestState`) and `@stll/test-kit/env-write-guard` (`guardEnvWrites`) for environment and configuration writes undone per scope; `useFakeTimers` and `restoreRealTimers` for Bun's fake timers; and the `@stll/test-kit/preload` and `@stll/test-kit/preload-report` entries, which load the watchdog, the network guard and a check that restores and reports `process.env` and fake-timer leaks after every test. Deprecate `createFakeTimers` and `withFakeTimers` in favor of `useFakeTimers` or an injected `Clock`.

### Patch Changes

- [#321](https://github.com/stella/tooling/pull/321) [`8e62211`](https://github.com/stella/tooling/commit/8e62211925362a99a0cb430b1211137f8792dded) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Recognize the fixed Bun ESM library build command in publish contracts. Build the test kit's entry points and watchdog worker with Bun and preserve their declaration paths.

- [#315](https://github.com/stella/tooling/pull/315) [`f122b95`](https://github.com/stella/tooling/commit/f122b959ac20d7666325e4ce7976ed4b6e236906) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Use Bun 1.5 for the shared toolchain and discover native Bun lint scopes with --list-files.

- [#332](https://github.com/stella/tooling/pull/332) [`5fae60e`](https://github.com/stella/tooling/commit/5fae60ef7134b8d8c56d45e6e77d17c121adb7d5) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Refresh parser and test dependencies and validate Vite 8.4.2, Vite 8.4.3 and tsdown 0.23.10 consumer configurations.
- Updated dependencies [[`7ad8b99`](https://github.com/stella/tooling/commit/7ad8b9914512a3795514ecbff16788c5cf53b8fe)]:
  - @stll/time@0.5.2

## 0.7.0

### Minor Changes

- [#302](https://github.com/stella/tooling/pull/302) [`beb7e0b`](https://github.com/stella/tooling/commit/beb7e0b038cf2838bd6d921f85da07973e1e31a4) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add waitForWithBudget so a probe can cancel pending work and share the wait's remaining time.

## 0.6.1

### Patch Changes

- Updated dependencies [[`fddbcf0`](https://github.com/stella/tooling/commit/fddbcf01324eed9fe391cbd9b168e36f1401b486)]:
  - @stll/time@0.5.1

## 0.6.0

### Minor Changes

- [#296](https://github.com/stella/tooling/pull/296) [`a4261b2`](https://github.com/stella/tooling/commit/a4261b289cd3bc9929baea64ccbf6e8246498205) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Export `@stll/test-kit/retry-loopback` as a standalone Node/Playwright-compatible subpath with no `bun:` imports.

## 0.5.1

### Patch Changes

- [#294](https://github.com/stella/tooling/pull/294) [`ebf64ef`](https://github.com/stella/tooling/commit/ebf64efc74ec17284080a3e0e0620ac18138fab2) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Replace `await using` with `try`/`finally` in `withTestTmpDir` so `@stll/test-kit` parses cleanly under Node/Playwright loaders.

## 0.5.0

### Minor Changes

- [#292](https://github.com/stella/tooling/pull/292) [`3a35bd1`](https://github.com/stella/tooling/commit/3a35bd180ac939077c83886ea3e9f405aec253b6) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add `retryLoopbackRequest` and `isTransientLoopbackReset` helpers for retrying idempotent loopback requests (such as Playwright `route.fetch()` against a local dev server) on transient `ECONNRESET` / `EPIPE` / `UND_ERR_SOCKET` socket resets.

## 0.4.5

### Patch Changes

- Updated dependencies [[`b3d4b31`](https://github.com/stella/tooling/commit/b3d4b31396647303c4a6e00f0a63ec5173554493)]:
  - @stll/time@0.5.0

## 0.4.4

### Patch Changes

- [#279](https://github.com/stella/tooling/pull/279) [`34f2068`](https://github.com/stella/tooling/commit/34f206842db8a965c036eeee454d80eb3d40a274) Thanks [@jan-kubica](https://github.com/jan-kubica)! - The README explains how a test's own timeout interacts with `bun test --timeout`: the test's number replaces the command's in either direction, so a long test sized from a workstation run can fail on slower CI runners inside a budget the command allows. It recommends one budget sized from CI durations and per-phase hang guards with `settledWithin`.

## 0.4.3

### Patch Changes

- Updated dependencies [[`b1d5fa2`](https://github.com/stella/tooling/commit/b1d5fa2a035ba8c5256a266bbb3252b0d1a599c5), [`4f6bd91`](https://github.com/stella/tooling/commit/4f6bd9190d010c36074b608986fd97f04a47585e)]:
  - @stll/time@0.4.3

## 0.4.2

### Patch Changes

- [#265](https://github.com/stella/tooling/pull/265) [`c655522`](https://github.com/stella/tooling/commit/c65552265257619469316394cc634cd15692cd35) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `library()` enables more bug-shaped rules outside oxlint's default correctness category: `eqeqeq` (with `== null` allowed), `no-var`, `prefer-const`, `no-case-declarations`, `default-case-last`, `array-callback-return`, `no-self-compare`, `no-unneeded-ternary`, `no-useless-concat`, `no-useless-constructor`, `preserve-caught-error`, `no-implied-eval`, `no-new-func`, `no-extend-native`, `no-proto`, TypeScript `ban-ts-comment`, `no-require-imports`, `no-empty-object-type`, `no-unsafe-function-type`, `no-unnecessary-type-constraint`, `no-confusing-non-null-assertion`, `no-deprecated`, `no-unnecessary-type-assertion`, `no-unnecessary-template-expression`, `no-unnecessary-boolean-literal-compare`, `restrict-plus-operands`, `no-unsafe-enum-comparison`, `no-mixed-enums`, `prefer-promise-reject-errors`, `use-unknown-in-catch-callback-variable`, `prefer-includes`, `prefer-string-starts-ends-with` and `prefer-find`, unicorn `prefer-node-protocol`, `prefer-array-flat-map`, `no-instanceof-builtins`, `no-accessor-recursion` and `require-post-message-target-origin`, `oxc/misrefactored-assign-op`, import `no-duplicates`, `no-self-import`, `no-absolute-path` and `no-empty-named-blocks`, and `promise/no-multiple-resolved`. Files selected with `react.files` now also get React's correctness rules (keys, duplicate props, state mutation, removed APIs), except `exhaustive-deps` and `jsx-no-undef`, which the compiler rules and TypeScript already cover.

  The test override now matches nested `__tests__/` and `__test__/` folders and `.mts`, `.cts`, `.mjs` and `.cjs` test files. Its globs were anchored at the config directory, so tests inside packages did not get it.

- [#267](https://github.com/stella/tooling/pull/267) [`7a12523`](https://github.com/stella/tooling/commit/7a12523ec5c12aeb52caad86a8e821c88c658f01) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `library()` enables `typescript/no-unsafe-argument`, `no-unsafe-assignment`, `no-unsafe-call`, `no-unsafe-member-access` and `no-unsafe-return`, so an `any` from `JSON.parse`, untyped libraries or an unresolved import can no longer flow into typed code unchecked. Test files keep reporting calls, member access and returns but allow passing and storing `any` values such as asymmetric matchers. JavaScript files are exempt. The rules are exported as `unsafeAnyRules` so a consumer can turn them off per directory while adopting them, and the two exemptions as `unsafeAnyOverrides`; `libraryOverrides` does not include them, so a config that spreads it over another preset keeps that preset's scope for these rules.

## 0.4.1

### Patch Changes

- [#242](https://github.com/stella/tooling/pull/242) [`6755ea1`](https://github.com/stella/tooling/commit/6755ea12323e20c24835cc77040fe43fe3c5c2bd) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Validate the database-clock helpers with PGlite 0.5.11, including its readiness-aware close and extended-query protocol fixes.

- [#242](https://github.com/stella/tooling/pull/242) [`6755ea1`](https://github.com/stella/tooling/commit/6755ea12323e20c24835cc77040fe43fe3c5c2bd) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Validate the database-clock SQL fragments against Drizzle 1.0 RC5 while retaining the optional RC4-compatible peer contract.

## 0.4.0

### Minor Changes

- [#228](https://github.com/stella/tooling/pull/228) [`109a8fe`](https://github.com/stella/tooling/commit/109a8fe68520c267ff35f0186ae1b52cf575d9f9) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Export `rejectionOf(promise)`, which returns the reason a promise rejects with and fails the test with the resolved value when it resolves instead.

## 0.3.1

### Patch Changes

- [#221](https://github.com/stella/tooling/pull/221) [`55c8622`](https://github.com/stella/tooling/commit/55c8622809b02eac3b527facacbecf53660474a6) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `@stll/typescript-config` no longer peers on `typescript`: `bun check` embeds the checker. The other packages emit declarations without a TypeScript install (oxc for `@stll/oxlint-plugin`, `@stll/time` and `@stll/test-kit`) and type check with `bun check --no-pretty --all --project=tsconfig.json`; their declared types are unchanged.
- Updated dependencies [[`55c8622`](https://github.com/stella/tooling/commit/55c8622809b02eac3b527facacbecf53660474a6)]:
  - @stll/time@0.4.2

## 0.3.0

### Minor Changes

- [#194](https://github.com/stella/tooling/pull/194) [`26c494f`](https://github.com/stella/tooling/commit/26c494f29b3f5ca54c8f5e61285f16f9b607ece6) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Hide inherited proxy variables while the network guard is installed, and add opt-in checked-in artifact regeneration.

## 0.2.0

### Minor Changes

- [#177](https://github.com/stella/tooling/pull/177) [`118453b`](https://github.com/stella/tooling/commit/118453bcd2827cdef80c2ddb04a4fda5afb4474f) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add seeded randomness, fake timers, and a loopback fake HTTP server.

### Patch Changes

- [#185](https://github.com/stella/tooling/pull/185) [`fa51adb`](https://github.com/stella/tooling/commit/fa51adb978853052ad5d668bccb80ea558ee762c) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Neutralize inherited process proxy variables while the network guard is installed.

## 0.1.1

### Patch Changes

- [#179](https://github.com/stella/tooling/pull/179) [`f1fffad`](https://github.com/stella/tooling/commit/f1fffadfbe1931e853776cf3005d25d4ef8e71f0) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Publish `@stll/test-kit` through the release workflow with provenance.
- Updated dependencies [[`f1fffad`](https://github.com/stella/tooling/commit/f1fffadfbe1931e853776cf3005d25d4ef8e71f0)]:
  - @stll/time@0.4.1

## 0.1.0

### Minor Changes

- [#147](https://github.com/stella/tooling/pull/147) [`5bee738`](https://github.com/stella/tooling/commit/5bee738d86a3cc154c5cefb835ee989cffd0cf79) Thanks [@jan-kubica](https://github.com/jan-kubica)! - First release: a controllable test clock, event-based waits, per-test temp
  directories, an outbound network guard (`@stll/test-kit/forbid-network`) and
  database-clock helpers (`@stll/test-kit/db`, with `drizzle-orm` as an optional
  peer dependency).

### Patch Changes

- Updated dependencies [[`5bee738`](https://github.com/stella/tooling/commit/5bee738d86a3cc154c5cefb835ee989cffd0cf79)]:
  - @stll/time@0.4.0
