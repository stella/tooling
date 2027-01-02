# @stll/oxlint-plugin

## 0.12.1

### Patch Changes

- [#357](https://github.com/stella/tooling/pull/357) [`e80013b`](https://github.com/stella/tooling/commit/e80013b356985ea98e4aba2c5119659309ddbff4) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Recognize statically named object properties in style, route and elapsed-time checks, including computed strings and templates without substitutions. Leave variable keys unresolved.

## 0.12.0

### Minor Changes

- [#356](https://github.com/stella/tooling/pull/356) [`5a417c7`](https://github.com/stella/tooling/commit/5a417c78f816b54445279d7eaf2f852aaf9ef505) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add `no-thinned-neutral` (`@stll/oxlint-plugin/no-thinned-neutral`) and `template-classes/no-thinned-neutral` to reject hand-thinned shared neutral utilities (`bg-muted/*`, `bg-accent/*`, `bg-secondary/*`, `border*-border/*`, `divide-border/*`, `outline-border/*`, `ring-ring/24`), and allow `{ path, reason }` entries in UI style `ownerFiles`.

- [#352](https://github.com/stella/tooling/pull/352) [`026efef`](https://github.com/stella/tooling/commit/026efefd730c663599a3a30d6ef300b766c0e635) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Expose opt-in rules for label casing, heading typography, decorative heading fragments, dotted details and plain button placement. Each rule uses the same baseline and changed-line settings as the other plugins.

- [#355](https://github.com/stella/tooling/pull/355) [`2069c84`](https://github.com/stella/tooling/commit/2069c847632a138cf394c1238f6fabc5820731c5) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add the `@stll/oxlint-plugin/stylelint-ui-styles` Stylelint config fragment and baseline checker (optional peer `stylelint`), and the compiler-backed `@stll/oxlint-plugin/template-classes`, `@stll/oxlint-plugin/template-classes/astro` (optional peer `@astrojs/compiler-rs`), and `@stll/oxlint-plugin/template-classes/vue` (optional peer `@vue/compiler-sfc`) template class scanners.

- [#354](https://github.com/stella/tooling/pull/354) [`903458c`](https://github.com/stella/tooling/commit/903458c5e3184314d5ccb451c6bbd81357ca59d2) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add opt-in UI style ownership rules (`no-raw-backdrop-filter`, `no-raw-shadow`, `text-scale`, `no-raw-easing`, `no-adhoc-loader`). Each rule supports `ownerFiles`, baseline rows, and changed-lines scope.

## 0.11.0

### Minor Changes

- [#347](https://github.com/stella/tooling/pull/347) [`4285427`](https://github.com/stella/tooling/commit/4285427e404b939ef20948a49a7611518816c941) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add the `require-finally-flag-reset` plugin with `flagResetPluginSpecifiers` and `flagResetRules`. It reports a flag set to `true` and later to `false` in one statement list when a call, `new`, `await`, `yield` or `throw` comes in between, for a binding from outside the function or a property. A reset in a `finally`, work captured by `Result.try`, `Result.tryPromise` or a `catch`, state setter calls and flags local to the function are allowed.

## 0.10.1

### Patch Changes

- [#343](https://github.com/stella/tooling/pull/343) [`ee1f359`](https://github.com/stella/tooling/commit/ee1f35999f912e71bafb2d8489dc7102580441c7) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Refresh the parser and validate Vite 8.4.4 consumer configurations.

## 0.10.0

### Minor Changes

- [#334](https://github.com/stella/tooling/pull/334) [`0c24a1e`](https://github.com/stella/tooling/commit/0c24a1e4568ab84db257cf639fac761aa1e5fcc1) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add the `no-internal-module-mock` plugin to `testStatePluginSpecifiers` and `testStateRules`. It reports a module mock (`mock.module` of `bun:test`; `mock` and `doMock` on `jest` and `vi`; Jest's `setMock` and `unstable_mockModule`) of a relative or absolute path, of a package that resolves outside every `node_modules` directory (a workspace package), and of any specifier that is neither a runtime builtin nor an installed package, including a computed one. Mocks of runtime builtins and installed packages stay allowed. Pass the dependency to the code under test as a parameter or a factory seam instead.

## 0.9.0

### Minor Changes

- [#316](https://github.com/stella/tooling/pull/316) [`ebab094`](https://github.com/stella/tooling/commit/ebab0943a803abd7826619473e191d8b168debf1) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Run the shared lint presets with Bun without installing an external lint engine.

  Use `bunRules` for branded casts, repeat counts, event errors and reproducible properties. Add `bunTestRules` to test overrides for test discovery and assertion checks. The baseline CLI now runs Bun lint.

- [#314](https://github.com/stella/tooling/pull/314) [`1af2bfb`](https://github.com/stella/tooling/commit/1af2bfb28762193e8b1386977f5e898caf4b6313) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add a lint baseline for every rule: `settings.stll.baseline.file` names a repository-relative JSON file of `{ rule, file, count, reason }` rows. A listed file may keep up to `count` hits of the rule, each further hit is reported, and a row above the hits that remain is reported so counts only go down. A missing or malformed file, a row for a missing file or an unknown rule, a rule also scoped to changed lines, and an unknown key under `settings.stll` fail the lint run.

  Add the `stll-lint-baseline check --base <ref>` command for CI. It fails when a row was added or its count rose since the merge base with `<ref>`, unless the run passes `--allow-increase` and the row's reason changed beyond whitespace in the same diff, and when the oxlint config does not run a row's rule on the row's file or a rule there reads a different baseline. The merge base's rows come from the baseline its own config names, so moving the file keeps them; a baseline that config names but the merge base lacks fails the check, and the check adopts a new baseline only when no config at the merge base names one. Both configs are read without running them: a module config must give `settings.stll.baseline.file` as a string literal in its default export (an object literal, alone or in a one-argument `defineConfig(...)`), with plain keys and no spread on the way, and a config that extends others must set the baseline itself. Paths and refs starting with `-`, including `STLL_LINT_BASE`, are refused.

- [#313](https://github.com/stella/tooling/pull/313) [`e5e4c2b`](https://github.com/stella/tooling/commit/e5e4c2b59a15c0a1a1898215ded11f58f8223681) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add a changed-lines scope for every rule: rules listed in `settings.stll.changedLines.rules` report only on lines that differ from the merge base with `base` (or `STLL_LINT_BASE`), and untracked files and `alwaysEnforce` path prefixes stay fully checked. `STLL_LINT_FULL_SCOPE` widens the listed rules to every line. A missing base, a missing merge base or malformed settings fail the lint run.

- [#320](https://github.com/stella/tooling/pull/320) [`eedfa67`](https://github.com/stella/tooling/commit/eedfa67f9bfd5a6362c70d96523febe8684a8478) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `test-timing/no-real-time-wait`, `bun-test-hygiene/no-wait-for-under-fake-timers` and `no-dropped-fake-timers` share one fake-timer detection. Framework timer methods (`useFakeTimers`, `useRealTimers`, `clearAllTimers` on `jest` and `vi`) are followed through aliases, destructuring and the global object. Installers come from the `fakeTimerInstallers` option, now also on `no-wait-for-under-fake-timers` (default: `useFakeTimers` from `@stll/test-kit` and from `sinon`, also called as a member of a default import). Real-timer helpers come from `realTimerHelpers`, and `restore()` on a clock an installer returned counts as a restoration. `no-wait-for-under-fake-timers` skips a file only when it spells no retrying query or no installation.

  Every rule now resolves names through one owner, which follows a local through its declaration pattern (object and array destructuring, object rests, parameter defaults, static computed keys), every later write and `.bind`. A check that reports matches when any value a name may hold matches; a check that excuses or allows matches only when every value does, none is unknown (a parameter, a computed write such as `+=`, a loop binding, a member read through an object rest) and no arguments are pre-bound. `no-real-time-wait` and the fake-timer rules therefore also see a bound or later-assigned sleep or timer method, `no-wall-clock-bound` also treats `global` as the global object and follows `expect` and timer helpers through the global object, destructuring and `.bind`, and `no-direct-test-state` follows `process`, `Bun`, `Object.assign` and `Reflect` writes through `global`, `window`, `self`, destructuring, `.bind` and reassignment.

- [#313](https://github.com/stella/tooling/pull/313) [`e5e4c2b`](https://github.com/stella/tooling/commit/e5e4c2b59a15c0a1a1898215ded11f58f8223681) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add `require-fetch-after-all`, `no-wait-for-under-fake-timers`, `require-module-mock-reset` and `no-global-testing-library-screen` to `bun-test-hygiene`, accept a conditional skip with a non-literal condition in `no-disabled-tests` and add its `strict` option (no disabled tests, optionally with named environment gates), match `.only`, `.skip` and `.todo` only on chains that can reach a test function, and add a `no-vacuous-throw-assertion` plugin that requires throw assertions to name the expected error.

- [#320](https://github.com/stella/tooling/pull/320) [`eedfa67`](https://github.com/stella/tooling/commit/eedfa67f9bfd5a6362c70d96523febe8684a8478) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add the `no-direct-test-state` and `no-dropped-fake-timers` plugins, exported as `testStatePluginSpecifiers` and `testStateRules`. `no-direct-test-state` reports writes to `process.env`, `Bun.env` and validated configuration objects in test files and test helper directories (`helperDirs`), except in preload files (`preloadFiles`), and checks where a file creates its `createTestState` fixture (`fixtureModules`, default `@stll/test-kit/test-state`): before any `bun:test` registration, at the top level, with no plain `beforeAll` and no concurrent tests. A validated configuration object is a non-function constant exported by a module that imports one of `configBuilders` (default t3-env's `createEnv`); the rule reads such modules inside the working directory, through relative imports or `pathAliases`, and parses them with `oxc-parser`. `no-dropped-fake-timers` reports `useRealTimers()` and `clearAllTimers()` on `jest` and `vi`, which discard pending fake timeouts; use `restoreRealTimers` from `@stll/test-kit` instead. `bun-test-hygiene/no-wait-for-under-fake-timers` recognises a real-timer helper by its import (`realTimerHelpers`, default `restoreRealTimers` from `@stll/test-kit`) rather than by its name.

- [#314](https://github.com/stella/tooling/pull/314) [`1af2bfb`](https://github.com/stella/tooling/commit/1af2bfb28762193e8b1386977f5e898caf4b6313) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add a `test-timing` plugin, exported as `testTimingPluginSpecifiers` and `testTimingRules`, whose rules check every file they are enabled for: `no-real-time-wait` (sleeps, `timers/promises` waits, `promisify(setTimeout)`, `waitForTimeout`, promises settled from `setTimeout`, and global timers whose handle is discarded, also through aliases, destructuring and the global object, unless the file installs fake timers or a `// real-time: <reason>` comment explains it), `no-polling-loop` (loops that wait on the clock or the scheduler until a predicate holds), `no-unreasoned-timeout` (raised `bun:test` and Playwright timeouts or retries without a `// timeout: <reason>` or `// quarantine: #<issue>` comment) and `no-literal-wait-timeout` (per-call Testing Library timeouts and bare numeric Playwright wait timeouts). Options name a project's own sleep helpers (`sleepModules`), fake-timer installers (`fakeTimerInstallers`), budget helpers (`allowedTimeoutHelpers`), fixture factories (`fixtureFactories`), default timeout (`defaultTimeoutMs`) and Playwright modules (`playwrightTestModules`, `playwrightExpectModules`). A module is a package name, matched exactly, or a path (`.`, `..`, `./`, `../` or absolute) resolved against the directory oxlint runs in, which matches every relative import that resolves to the same file. Malformed options, and a path that resolves to no file, are a configuration error. Remove `no-real-timer-waits-in-tests` and its entry in `testReliabilityPluginSpecifiers` and `testReliabilityRules`: its detections are part of `test-timing/no-real-time-wait`.

- [#320](https://github.com/stella/tooling/pull/320) [`eedfa67`](https://github.com/stella/tooling/commit/eedfa67f9bfd5a6362c70d96523febe8684a8478) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `no-wall-clock-bound` classifies the timings a test computes and reports the checks that race the clock. It follows clock reads (`Date.now()`, `Date()`, `new Date()`, `performance.now()`, also from `node:perf_hooks`, `Temporal.Now.*()`, `Bun.nanoseconds()`, `process.hrtime.bigint()`) through aliases, destructuring, `globalThis`, reassignments, `getTime()`/`valueOf()`, Temporal `epoch*` properties and rounding, and tells them apart from dates read from data (`new Date(value)`, `Date.parse`, `Date.UTC`, `Temporal.Instant.from*`). It now reports ordering matchers (`toBeLessThan`, `toBeGreaterThan`, `toBeCloseTo`, `toBeWithin` and their variants) and `expect(a < b)` comparisons on an elapsed time, including an elapsed time stored in an object property the file assigns; a stored deadline compared with a clock read; `toBeGreaterThan` and `toBeGreaterThanOrEqual` against a clock read taken in the expected value; and a ratio of two timings anywhere in a test file. `expect.soft` and `expect` from `@playwright/test` count as assertions. The `Promise.race` timer check is unchanged.

  A clock read alone no longer makes an assertion a wall-clock bound: equality and other non-ordering matchers, a value compared with an instant captured before the work, and an assertion on a value whose initializer merely contains a clock read are not reported.

  The `temporalModules` option (default `["temporal-polyfill"]`) lists the modules whose `Temporal` export reads the wall clock, each a package name matched exactly or a path resolved against the directory oxlint runs in. Malformed options, and a path that resolves to no file, are a configuration error.

### Patch Changes

- [#327](https://github.com/stella/tooling/pull/327) [`7ad8b99`](https://github.com/stella/tooling/commit/7ad8b9914512a3795514ecbff16788c5cf53b8fe) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Emit ESM, CommonJS, paired declarations, and source maps with Bun. Keep the existing package exports and Node engine floor. Record the emitted JavaScript target as ESNext.

- [#315](https://github.com/stella/tooling/pull/315) [`f122b95`](https://github.com/stella/tooling/commit/f122b959ac20d7666325e4ce7976ed4b6e236906) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Use Bun 1.5 for the shared toolchain and discover native Bun lint scopes with --list-files.

- [#332](https://github.com/stella/tooling/pull/332) [`5fae60e`](https://github.com/stella/tooling/commit/5fae60ef7134b8d8c56d45e6e77d17c121adb7d5) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Refresh parser and test dependencies and validate Vite 8.4.2, Vite 8.4.3 and tsdown 0.23.10 consumer configurations.

## 0.8.0

### Minor Changes

- [#288](https://github.com/stella/tooling/pull/288) [`3252d07`](https://github.com/stella/tooling/commit/3252d076ce75a68145a9a2ba687a24817033ae69) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add the `no-object-shape-mutation` rule (`@stll/oxlint-plugin/no-object-shape-mutation`, `aotPerformancePluginSpecifiers`, `aotPerformanceRules`) to disallow runtime object-shape mutations (`Object.assign` on existing targets, `Object.setPrototypeOf`, and static `delete obj.prop`).

## 0.7.2

### Patch Changes

- [#275](https://github.com/stella/tooling/pull/275) [`b1d5fa2`](https://github.com/stella/tooling/commit/b1d5fa2a035ba8c5256a266bbb3252b0d1a599c5) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Update the shared lint and package-manager pins, add reviewed tsdown 0.23.7 and Vite 8.3.7 build adapters, and recognize tsdown's declaration-only option. Refresh the type-checker and Temporal runtime dependencies.

  Support checksum-pinned wasm-bindgen CLI 0.2.130 for matching Cargo workspaces.

## 0.7.1

### Patch Changes

- [#265](https://github.com/stella/tooling/pull/265) [`c655522`](https://github.com/stella/tooling/commit/c65552265257619469316394cc634cd15692cd35) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `library()` enables more bug-shaped rules outside oxlint's default correctness category: `eqeqeq` (with `== null` allowed), `no-var`, `prefer-const`, `no-case-declarations`, `default-case-last`, `array-callback-return`, `no-self-compare`, `no-unneeded-ternary`, `no-useless-concat`, `no-useless-constructor`, `preserve-caught-error`, `no-implied-eval`, `no-new-func`, `no-extend-native`, `no-proto`, TypeScript `ban-ts-comment`, `no-require-imports`, `no-empty-object-type`, `no-unsafe-function-type`, `no-unnecessary-type-constraint`, `no-confusing-non-null-assertion`, `no-deprecated`, `no-unnecessary-type-assertion`, `no-unnecessary-template-expression`, `no-unnecessary-boolean-literal-compare`, `restrict-plus-operands`, `no-unsafe-enum-comparison`, `no-mixed-enums`, `prefer-promise-reject-errors`, `use-unknown-in-catch-callback-variable`, `prefer-includes`, `prefer-string-starts-ends-with` and `prefer-find`, unicorn `prefer-node-protocol`, `prefer-array-flat-map`, `no-instanceof-builtins`, `no-accessor-recursion` and `require-post-message-target-origin`, `oxc/misrefactored-assign-op`, import `no-duplicates`, `no-self-import`, `no-absolute-path` and `no-empty-named-blocks`, and `promise/no-multiple-resolved`. Files selected with `react.files` now also get React's correctness rules (keys, duplicate props, state mutation, removed APIs), except `exhaustive-deps` and `jsx-no-undef`, which the compiler rules and TypeScript already cover.

  The test override now matches nested `__tests__/` and `__test__/` folders and `.mts`, `.cts`, `.mjs` and `.cjs` test files. Its globs were anchored at the config directory, so tests inside packages did not get it.

## 0.7.0

### Minor Changes

- [#234](https://github.com/stella/tooling/pull/234) [`5f47504`](https://github.com/stella/tooling/commit/5f475045cbbfc13080ff1f7c0c1e5c9e3190da81) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Update the shared Oxlint and plugin SDK pin to 1.89.0 and tsgolint to 7.0.2005. Keep published peer floors aligned with the tested toolchain. The updates preserve lone surrogates in property names and fix circular-alias handling in no-deprecated.

## 0.6.4

### Patch Changes

- [#228](https://github.com/stella/tooling/pull/228) [`109a8fe`](https://github.com/stella/tooling/commit/109a8fe68520c267ff35f0186ae1b52cf575d9f9) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Point the `no-promise-matchers` message at `rejectionOf` from `@stll/test-kit`, and raise the `oxlint` and `@oxlint/plugins` peer floors to 1.87.0 to match the shared toolchain policy.

## 0.6.3

### Patch Changes

- [#221](https://github.com/stella/tooling/pull/221) [`55c8622`](https://github.com/stella/tooling/commit/55c8622809b02eac3b527facacbecf53660474a6) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `@stll/typescript-config` no longer peers on `typescript`: `bun check` embeds the checker. The other packages emit declarations without a TypeScript install (oxc for `@stll/oxlint-plugin`, `@stll/time` and `@stll/test-kit`) and type check with `bun check --no-pretty --all --project=tsconfig.json`; their declared types are unchanged.

## 0.6.2

### Patch Changes

- [#217](https://github.com/stella/tooling/pull/217) [`8dd7c9b`](https://github.com/stella/tooling/commit/8dd7c9b6d6e998d1cc14767c286d6ac0eb851dcd) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `no-unsafe-inner-html` checks each branch of a conditional or logical `Object.assign` source instead of treating the whole expression as opaque, so `Object.assign(target, ready ? {} : { handler })` and a `null` or `undefined` branch pass while an HTML key or an opaque value in either branch is still reported.

## 0.6.1

### Patch Changes

- [#211](https://github.com/stella/tooling/pull/211) [`d0b519c`](https://github.com/stella/tooling/commit/d0b519cc3a46ae990070b6bfb88d150a09c88eaa) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `no-unsafe-inner-html` no longer treats `write` and `writeln` on the `stdin` of a child process as document sinks, when the receiver belongs to a const bound to `spawn`, `fork`, `exec` or `execFile` from `node:child_process` or to the global `Bun.spawn`. A never-reassigned class or function declaration is no longer a possible DOM target, so `Object.assign(Factory, source)` is not checked as an HTML sink. Instances of imported classes stay checked, because an import does not prove that a class is not a document.

## 0.6.0

### Minor Changes

- [#173](https://github.com/stella/tooling/pull/173) [`bfc0cfd`](https://github.com/stella/tooling/commit/bfc0cfd171b92b1ff4c6393a08e03ee2a56c62ab) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add the bun-test-hygiene rules.

- [#174](https://github.com/stella/tooling/pull/174) [`79e0baf`](https://github.com/stella/tooling/commit/79e0baff5fdc33da6b63fbf1e9c280383f605867) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Extend HTML sink DOM provenance through expression wrappers, child collections, stable document aliases, and for-of bindings. Inspect literal React props spreads and namespaced HTML attributes through shared sink tables.

## 0.5.0

### Minor Changes

- [#193](https://github.com/stella/tooling/pull/193) [`1e0be5e`](https://github.com/stella/tooling/commit/1e0be5e6432583ec694ad3be7e3cdc29198d6bf9) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Report any assertion on measured wall-clock time and any timer race, with no exemptions. Test ordering with a controlled clock or deferred.

## 0.4.0

### Minor Changes

- [#180](https://github.com/stella/tooling/pull/180) [`abcffe0`](https://github.com/stella/tooling/commit/abcffe099bf79f3ac85219772eac8f313683cd9f) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add test reliability rules for test files: `no-wall-clock-in-tests`, `no-real-timer-waits-in-tests`, `no-unseeded-random-in-tests`, `no-real-network-in-tests` and `no-checkout-writes-in-tests`. Each points to the matching `@stll/test-kit` primitive. They are exported but not enabled by any preset.

## 0.3.0

### Minor Changes

- [#161](https://github.com/stella/tooling/pull/161) [`8cc7be4`](https://github.com/stella/tooling/commit/8cc7be4b1c721fdf7edddd64630ea95cd7b0cf79) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Extend shared HTML-sink and colocated-route prefetch coverage.

## 0.2.2

### Patch Changes

- [#62](https://github.com/stella/tooling/pull/62) [`1cf8d1e`](https://github.com/stella/tooling/commit/1cf8d1e1206fbc6d5ddbd1cd0e76824a48344f75) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Adopt oxlint and @oxlint/plugins 1.87.0, oxfmt 0.72.0, and
  oxlint-tsgolint 7.0.2003 in the shared toolchain.

## 0.2.1

### Patch Changes

- [#55](https://github.com/stella/tooling/pull/55) [`d2c40e8`](https://github.com/stella/tooling/commit/d2c40e83b9dc6378ef72fcc5535a68e70280c58d) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Use Bun check for typechecking and guard diagnostic coverage against TypeScript.

## 0.2.0

### Minor Changes

- [#36](https://github.com/stella/tooling/pull/36) [`65497ef`](https://github.com/stella/tooling/commit/65497efd68b09002b78cebe167cfaaf0fe2bdbf6) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Publish route-query guard plugins for TanStack Router + React Query consumers.
  The guards reject raw route query-client calls and suspense queries that start
  only after route component mount, preventing avoidable request waterfalls.

## 0.1.0

### Minor Changes

- [#23](https://github.com/stella/tooling/pull/23) [`1598cb2`](https://github.com/stella/tooling/commit/1598cb277a8717740a31ac38c08e255c655549a9) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Publish portable Oxlint rules for unsafe casts, incomplete union-keyed records, and unsanitized DOM HTML sinks.
