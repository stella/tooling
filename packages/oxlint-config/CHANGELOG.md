# @stll/oxlint-config

## 7.0.5

### Patch Changes

- [#363](https://github.com/stella/tooling/pull/363) [`f40eb23`](https://github.com/stella/tooling/commit/f40eb23e8d8d92389ab0a1f18a00a9148ff84c2c) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Support checksum-pinned wasm-bindgen CLI 0.2.131 for matching Cargo workspaces. Releases 0.2.126, 0.2.129 and 0.2.130 stay supported.

## 7.0.4

### Patch Changes

- Synchronize shared tool pins with workspace releases.

## 7.0.3

### Patch Changes

- [#349](https://github.com/stella/tooling/pull/349) [`3c63adc`](https://github.com/stella/tooling/commit/3c63adc6ad1506502891fa297d56320c3a0dc395) Thanks [@jan-kubica](https://github.com/jan-kubica)! - The shared toolchain pins lefthook 2.3.3, and `oxlint` and `@oxlint/plugins` 1.98.0, and consumer checks run and support pnpm 12.30.1.

## 7.0.2

### Patch Changes

- Synchronize shared tool pins with workspace releases.

## 7.0.1

### Patch Changes

- [#343](https://github.com/stella/tooling/pull/343) [`ee1f359`](https://github.com/stella/tooling/commit/ee1f35999f912e71bafb2d8489dc7102580441c7) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Refresh the parser and validate Vite 8.4.4 consumer configurations.

## 7.0.0

### Major Changes

- [#338](https://github.com/stella/tooling/pull/338) [`f4eb77e`](https://github.com/stella/tooling/commit/f4eb77e4df194ec434f77763b59d28d36a7fcd6b) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `stll-rust-policy --check` covers every tracked `Cargo.toml`. A manifest that
  the configured Cargo root does not govern now fails the check. Existing
  `single-crate` and `workspace` inputs remain valid when they cover every
  manifest. Otherwise set `"kind": "repository"`, which derives all Cargo roots
  from the tracked manifests, and run `stll-rust-policy`. List vendored
  third-party manifests under `exclusions` with a reason. `--check` must run at the
  root of a Git checkout.

- [#337](https://github.com/stella/tooling/pull/337) [`654f20c`](https://github.com/stella/tooling/commit/654f20cea2583695e896830b4e69edb3e38f6b8e) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Remove the tsdown adapter from `stll-publish-contract`. Packages using tsdown
  must migrate to a supported build before upgrading. For ESM libraries, use
  the documented Bun build command with explicit entries and declarations.
  Regenerate `publish-contract.json` with `stll-publish-contract --write` and
  review the emitted targets.

  The Vite adapter now checks Rolldown's native plugin version and the manifest
  callback against the installed Vite pipeline. Nuxt support is unchanged.

### Minor Changes

- [#339](https://github.com/stella/tooling/pull/339) [`b78d56d`](https://github.com/stella/tooling/commit/b78d56d2a56f6f79e3c85df71a17598cccab7654) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add `stll-rust-policy --clippy`: it runs the format check and Clippy in every
  Cargo root the policy governs, reports each failure, and lists roots the current
  host cannot run. Optional `clippy` entries in `stll-rust-policy.json` limit one
  root to named hosts or features, or add target triples, with a reason; `--root` runs a single root.

### Patch Changes

- [#336](https://github.com/stella/tooling/pull/336) [`cc9a299`](https://github.com/stella/tooling/commit/cc9a29935969a6bd550b820f856e57fa8d72f777) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Remove the inactive severity-only branded cast setting and document how to enforce checks for specific exported types.

## 6.0.0

### Major Changes

- [#317](https://github.com/stella/tooling/pull/317) [`4d31faa`](https://github.com/stella/tooling/commit/4d31faa46575ee0755230615ec7d19a5737f8494) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Use the exported `LintConfig` for portable preset declarations. The preset owns its configuration types and accepts plugin rule options, which Bun validates at lint time. The workspace no longer installs oxlint or oxlint-tsgolint.

- [#329](https://github.com/stella/tooling/pull/329) [`f7b9557`](https://github.com/stella/tooling/commit/f7b9557af34ef292c6338f1695e50d112d4abf5b) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Require Bun 1.5 for Rust policy generation and drift checks. Regenerate existing policy files once to adopt Bun TOML formatting.

### Minor Changes

- [#307](https://github.com/stella/tooling/pull/307) [`af4cf7e`](https://github.com/stella/tooling/commit/af4cf7ed8433032669b6ec5b0edd109a4ce63893) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Install Bun by default in cloud setup. A tracked root `.node-version` opts into Node, npm and npx. Regenerate setup after updating.

- [#316](https://github.com/stella/tooling/pull/316) [`ebab094`](https://github.com/stella/tooling/commit/ebab0943a803abd7826619473e191d8b168debf1) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Run the shared lint presets with Bun without installing an external lint engine.

  Use `bunRules` for branded casts, repeat counts, event errors and reproducible properties. Add `bunTestRules` to test overrides for test discovery and assertion checks. The baseline CLI now runs Bun lint.

- [#321](https://github.com/stella/tooling/pull/321) [`8e62211`](https://github.com/stella/tooling/commit/8e62211925362a99a0cb430b1211137f8792dded) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Recognize the fixed Bun ESM library build command in publish contracts. Build the test kit's entry points and watchdog worker with Bun and preserve their declaration paths.

- [#315](https://github.com/stella/tooling/pull/315) [`f122b95`](https://github.com/stella/tooling/commit/f122b959ac20d7666325e4ce7976ed4b6e236906) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Use Bun 1.5 for the shared toolchain and discover native Bun lint scopes with --list-files.

- [#330](https://github.com/stella/tooling/pull/330) [`a0b2332`](https://github.com/stella/tooling/commit/a0b23324941650f523dcba72738493975dd6062a) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Normalize pre-existing policy entries on the first write and support appending project-specific restrictions to shared arrays.

- [#305](https://github.com/stella/tooling/pull/305) [`5603f99`](https://github.com/stella/tooling/commit/5603f99b9f153e7ea73fb5ef67fcb0da17657d0b) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Derive the default cloud Node release from the shared archive checksums. Run `stll-cloud-setup` after upgrading to refresh the repository selector and remove redundant Node pins.

- [#331](https://github.com/stella/tooling/pull/331) [`847aa16`](https://github.com/stella/tooling/commit/847aa16e4eb1275cf6b0d1001bfe3f156abcfb3f) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Use unwinding for native workspace release builds and generate the paired nextest and Cargo doctest aliases when nextest is selected.

### Patch Changes

- [#327](https://github.com/stella/tooling/pull/327) [`7ad8b99`](https://github.com/stella/tooling/commit/7ad8b9914512a3795514ecbff16788c5cf53b8fe) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Emit ESM, CommonJS, paired declarations, and source maps with Bun. Keep the existing package exports and Node engine floor. Record the emitted JavaScript target as ESNext.

- [#328](https://github.com/stella/tooling/pull/328) [`5168bc6`](https://github.com/stella/tooling/commit/5168bc64607a133a766af87e29edbb3e5d4c0999) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Use Bun 1.5 to discover lint project roots and remove the tsrs runtime dependency.

- [#332](https://github.com/stella/tooling/pull/332) [`5fae60e`](https://github.com/stella/tooling/commit/5fae60ef7134b8d8c56d45e6e77d17c121adb7d5) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Refresh parser and test dependencies and validate Vite 8.4.2, Vite 8.4.3 and tsdown 0.23.10 consumer configurations.

## 5.1.0

### Minor Changes

- [#291](https://github.com/stella/tooling/pull/291) [`fddbcf0`](https://github.com/stella/tooling/commit/fddbcf01324eed9fe391cbd9b168e36f1401b486) Thanks [@dependabot](https://github.com/apps/dependabot)! - Add reviewed tsdown 0.23.8 and Vite 8.4.1 build adapter support and refresh runtime dependencies.

### Patch Changes

- [#301](https://github.com/stella/tooling/pull/301) [`db0d5a6`](https://github.com/stella/tooling/commit/db0d5a6cc9b407fea85465142805390fa82975e6) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Pins the shared Rust toolchain, generated cloud setup, and owner CI jobs to 1.100.1.

## 5.0.0

### Major Changes

- [#290](https://github.com/stella/tooling/pull/290) [`143f5a3`](https://github.com/stella/tooling/commit/143f5a3b68af9a6cb301f8fd2305fcbaee58c311) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Remove the unused `@stll/oxlint-config/declaration-only-dts` Vite helper (`declarationOnlyDts`) and its `vite-plugin-dts` / `unplugin-dts` dev dependencies.

## 4.2.0

### Minor Changes

- [#276](https://github.com/stella/tooling/pull/276) [`343472c`](https://github.com/stella/tooling/commit/343472cf62def03d6f91c2331ed5a615e3125e90) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `stll-toolchain-check` rejects the `pull_request_target` workflow trigger with the new mandatory `workflow-trigger` rule. It has no allowlist or opt-out: use an unprivileged `pull_request` workflow and, only for a step that needs secrets or write access, a separate `workflow_run` workflow that treats the first run's output as untrusted data.

- [#280](https://github.com/stella/tooling/pull/280) [`10c8001`](https://github.com/stella/tooling/commit/10c800190f4c2b835009a1227cab1ea658dee5fa) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Pins the shared Rust toolchain, the generated cloud setup and the owner CI jobs to 1.100.0. Consumers that pin Rust 1.99.1 in toolchain files, workflows, commands or images must move to 1.100.0 or declare a tracked `rustExceptions` entry.

### Patch Changes

- [#232](https://github.com/stella/tooling/pull/232) [`19dc99d`](https://github.com/stella/tooling/commit/19dc99d30ad539d2b1fff4c5bbed173936abb18b) Thanks [@jan-kubica](https://github.com/jan-kubica)! - The Vite publish target resolver reads the declaration helper's config with oxc-parser instead of stripping TypeScript with esbuild and parsing with acorn, and the toolchain check reads declared TypeScript API importers the same way, so `esbuild` is no longer a direct dependency. A config that exports `defineConfig(...)` through a local constant is now recognized, and a value import of `vite-plugin-dts` or `unplugin-dts` beside the helper fails even when unused.

## 4.1.0

### Minor Changes

- [#275](https://github.com/stella/tooling/pull/275) [`b1d5fa2`](https://github.com/stella/tooling/commit/b1d5fa2a035ba8c5256a266bbb3252b0d1a599c5) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Update the shared lint and package-manager pins, add reviewed tsdown 0.23.7 and Vite 8.3.7 build adapters, and recognize tsdown's declaration-only option. Refresh the type-checker and Temporal runtime dependencies.

  Support checksum-pinned wasm-bindgen CLI 0.2.130 for matching Cargo workspaces.

### Patch Changes

- [#270](https://github.com/stella/tooling/pull/270) [`4f6bd91`](https://github.com/stella/tooling/commit/4f6bd9190d010c36074b608986fd97f04a47585e) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `@stll/oxlint-config` moves to tsrs 0.21.0 and semver 7.8.6, and its publish target resolver supports tsdown 0.23.5. `@stll/time` moves to temporal-polyfill 1.0.7.

## 4.0.0

### Major Changes

- [#265](https://github.com/stella/tooling/pull/265) [`c655522`](https://github.com/stella/tooling/commit/c65552265257619469316394cc634cd15692cd35) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `library()` enables more bug-shaped rules outside oxlint's default correctness category: `eqeqeq` (with `== null` allowed), `no-var`, `prefer-const`, `no-case-declarations`, `default-case-last`, `array-callback-return`, `no-self-compare`, `no-unneeded-ternary`, `no-useless-concat`, `no-useless-constructor`, `preserve-caught-error`, `no-implied-eval`, `no-new-func`, `no-extend-native`, `no-proto`, TypeScript `ban-ts-comment`, `no-require-imports`, `no-empty-object-type`, `no-unsafe-function-type`, `no-unnecessary-type-constraint`, `no-confusing-non-null-assertion`, `no-deprecated`, `no-unnecessary-type-assertion`, `no-unnecessary-template-expression`, `no-unnecessary-boolean-literal-compare`, `restrict-plus-operands`, `no-unsafe-enum-comparison`, `no-mixed-enums`, `prefer-promise-reject-errors`, `use-unknown-in-catch-callback-variable`, `prefer-includes`, `prefer-string-starts-ends-with` and `prefer-find`, unicorn `prefer-node-protocol`, `prefer-array-flat-map`, `no-instanceof-builtins`, `no-accessor-recursion` and `require-post-message-target-origin`, `oxc/misrefactored-assign-op`, import `no-duplicates`, `no-self-import`, `no-absolute-path` and `no-empty-named-blocks`, and `promise/no-multiple-resolved`. Files selected with `react.files` now also get React's correctness rules (keys, duplicate props, state mutation, removed APIs), except `exhaustive-deps` and `jsx-no-undef`, which the compiler rules and TypeScript already cover.

  The test override now matches nested `__tests__/` and `__test__/` folders and `.mts`, `.cts`, `.mjs` and `.cjs` test files. Its globs were anchored at the config directory, so tests inside packages did not get it.

- [#267](https://github.com/stella/tooling/pull/267) [`7a12523`](https://github.com/stella/tooling/commit/7a12523ec5c12aeb52caad86a8e821c88c658f01) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `library()` enables `typescript/no-unsafe-argument`, `no-unsafe-assignment`, `no-unsafe-call`, `no-unsafe-member-access` and `no-unsafe-return`, so an `any` from `JSON.parse`, untyped libraries or an unresolved import can no longer flow into typed code unchecked. Test files keep reporting calls, member access and returns but allow passing and storing `any` values such as asymmetric matchers. JavaScript files are exempt. The rules are exported as `unsafeAnyRules` so a consumer can turn them off per directory while adopting them, and the two exemptions as `unsafeAnyOverrides`; `libraryOverrides` does not include them, so a config that spreads it over another preset keeps that preset's scope for these rules.

### Patch Changes

- [#268](https://github.com/stella/tooling/pull/268) [`068263b`](https://github.com/stella/tooling/commit/068263b3a41f8480c35fe9038d36f498c96bb685) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `libraryOverrides` turns off `typescript/no-require-imports` in `.cjs` files, which have no static `import`.

## 3.5.1

### Patch Changes

- [#262](https://github.com/stella/tooling/pull/262) [`547b98a`](https://github.com/stella/tooling/commit/547b98a4f196d7c21defc122fa70e47fcc289a5b) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Move to tsrs 0.20.1, which publishes Intel macOS and Windows x64 binaries, and read its Node API from `tsrs/async` instead of the removed `tsrs/unstable/async` path.

## 3.5.0

### Minor Changes

- [#249](https://github.com/stella/tooling/pull/249) [`249e608`](https://github.com/stella/tooling/commit/249e60828f6c3142dc9eb98c6fd0654043831d1e) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Support exact reviewed checkout-source declarations for historical release and delegated workflow consumers. Bind the checkout reference, destination, condition and consumer, verify the last overlapping writer, and reject stale declarations or changed provenance.

### Patch Changes

- [#255](https://github.com/stella/tooling/pull/255) [`755986c`](https://github.com/stella/tooling/commit/755986ca629dd419a32883960e5bb3c42b01acff) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Allow reviewed local actions at a checkout destination and in directory-only sparse selections while preserving version-file containment.

- [#258](https://github.com/stella/tooling/pull/258) [`211d251`](https://github.com/stella/tooling/commit/211d25135a46bdedbecdc1b673000e12a534033e) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Recognize reviewed checkout consumers whose status-overriding condition proves the selected checkout completed successfully.

- [#256](https://github.com/stella/tooling/pull/256) [`d83b9ae`](https://github.com/stella/tooling/commit/d83b9ae7fb7785366d230ed431bcde0766454fa3) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Track the working directory through bounded conditional Bun generator preparation and inventory the generator's possible nested lint scopes without executing shell conditions.

## 3.4.1

### Patch Changes

- [#253](https://github.com/stella/tooling/pull/253) [`1c24849`](https://github.com/stella/tooling/commit/1c2484950d53df15b47df725db40d044488b2001) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Remove previous managed Node and Bun runtime directories from inherited shell paths when applying the current runtime selectors. Preserve unrelated paths and repeated-startup idempotence.

## 3.4.0

### Minor Changes

- [#250](https://github.com/stella/tooling/pull/250) [`01277ef`](https://github.com/stella/tooling/commit/01277ef39b60a90a5aa39d84d8c03d60861d73b9) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Allow exact, step-scoped Node compatibility targets within a published package's engines.node range without changing the repository runtime policy or minimum-engine checks.

## 3.3.0

### Minor Changes

- [#248](https://github.com/stella/tooling/pull/248) [`16d5927`](https://github.com/stella/tooling/commit/16d5927b23039d25b3625cf4cb7fc5b25f43ab40) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Support explicit tracked staged formatter selector contracts and empty root formatter lookup boundaries. Support explicitly connected CI pool sources while preserving whole-repository CI formatting. Follow literal lint working-directory changes and cross-workspace Bun script delegation without omitting nested lint scopes.

## 3.2.2

### Patch Changes

- [#246](https://github.com/stella/tooling/pull/246) [`21cd8df`](https://github.com/stella/tooling/commit/21cd8dfc1d9a02e2ad387babe5549a9e3070021e) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add verified Node 26.12.1 Linux archive checksums so cloud setup can install the security release on amd64 and arm64. Keep the existing 26.10.0 archive entries for consumers that still select that exact version.

## 3.2.1

### Patch Changes

- [#245](https://github.com/stella/tooling/pull/245) [`51a4412`](https://github.com/stella/tooling/commit/51a4412dfe02203c24a3495f14ec99405acb7527) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Pin Rust 1.99.1, including the x86_64 FFI bool return miscompilation fix, restored UEFI/embedded wcslen linkage, and the macOS rust-lld libLLVM rpath fix.

## 3.2.0

### Minor Changes

- [#240](https://github.com/stella/tooling/pull/240) [`26b6db4`](https://github.com/stella/tooling/commit/26b6db4bd2e18b6f6bf698ad6fe4249f9446e4bf) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Support the verified pnpm 12.15.0 lifecycle implementation alongside existing 12.9.1 consumers. Refuse delegated workspace settings until their lifecycle ownership can be resolved, so includes cannot hide pre/post hooks.

- [#241](https://github.com/stella/tooling/pull/241) [`a261f35`](https://github.com/stella/tooling/commit/a261f354b3f22de92ce2a16d331641c332174aec) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Allow exact TypeScript installs used by first-party compiler API scripts through explicit source-api declarations backed by tracked value importers. Keep dependency-owned declarations compatible and reject stale, cross-workspace, type-only, missing or symlinked importer evidence.

## 3.1.0

### Minor Changes

- [#238](https://github.com/stella/tooling/pull/238) [`7128fe4`](https://github.com/stella/tooling/commit/7128fe4447559328512810332c35b58fa16a85a8) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Support exact tracked historical Rust installation fixtures without exempting live compiler selectors. Reject unused declarations and apply scoped expiry checks.

### Patch Changes

- [#237](https://github.com/stella/tooling/pull/237) [`c5f0ea7`](https://github.com/stella/tooling/commit/c5f0ea7c63a182d1a1d2463c1b8a0b00009543d4) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Publish cloud session snapshots without following a concurrently replaced destination directory. Preserve regeneration of previously emitted hooks.

- [#235](https://github.com/stella/tooling/pull/235) [`bc2b34b`](https://github.com/stella/tooling/commit/bc2b34bcb48237000736b702859f24a25672b84c) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Report same-repository local actions from an unambiguous delegated checkout as delegated source validation, matching runtime-file selectors. Keep foreign, conditional, ambiguous, and dynamic-destination checkout sources rejected.

## 3.0.0

### Major Changes

- [#234](https://github.com/stella/tooling/pull/234) [`5f47504`](https://github.com/stella/tooling/commit/5f475045cbbfc13080ff1f7c0c1e5c9e3190da81) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Update the shared Oxlint and plugin SDK pin to 1.89.0 and tsgolint to 7.0.2005. Keep published peer floors aligned with the tested toolchain. The updates preserve lone surrogates in property names and fix circular-alias handling in no-deprecated.

### Patch Changes

- [#234](https://github.com/stella/tooling/pull/234) [`5f47504`](https://github.com/stella/tooling/commit/5f475045cbbfc13080ff1f7c0c1e5c9e3190da81) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Refresh the shared setup-uv action pin to v10.3.2, including its newer uv checksum inventory.

## 2.1.3

### Patch Changes

- [#230](https://github.com/stella/tooling/pull/230) [`d46e8a0`](https://github.com/stella/tooling/commit/d46e8a074a2c78218734ab46247c1d9f79fe9559) Thanks [@jan-kubica](https://github.com/jan-kubica)! - The Claude SessionStart hook generated by `stll-cloud-setup` now refuses a session environment snapshot path that is not a regular file and reports the path to remove, instead of publishing the snapshot inside it. Generated cloud setup scripts check every installed file target the same way before copying. Settings generated by 1.8.0 are recognized and replaced.

## 2.1.2

### Patch Changes

- Synchronize shared tool pins with workspace releases.

## 2.1.1

### Patch Changes

- [#224](https://github.com/stella/tooling/pull/224) [`df525b6`](https://github.com/stella/tooling/commit/df525b6cb63896ece2f6c6ef2b8293200167a1f4) Thanks [@dependabot](https://github.com/apps/dependabot)! - The optional vite peer moves to 8.3.5, and the Vite publish target resolver now supports Vite 8.3.5, the version the declaration-only build helper is built and tested against.

## 2.1.0

### Minor Changes

- [#175](https://github.com/stella/tooling/pull/175) [`1ef84f7`](https://github.com/stella/tooling/commit/1ef84f70017f2074f7e2b0e35a0e986120237d21) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Cloud setup verifies Node and Bun archives against SHA256 values recorded at generation time. The shared policy records them for its own releases; a repository on another accepted Node patch or a newer Bun records that release's values in `cloud.runtimeArchiveSha256`. Local package archives now download under the network deadline, and their installation, package triggers and maintainer scripts run without one.

- [#163](https://github.com/stella/tooling/pull/163) [`3aec193`](https://github.com/stella/tooling/commit/3aec1937678bc43495bfdac4a336fa1d8de68708) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add stll-rust-policy to generate Cargo, rustfmt, and Clippy policy with a read-only drift check.

## 2.0.0

### Major Changes

- [#223](https://github.com/stella/tooling/pull/223) [`5eeae16`](https://github.com/stella/tooling/commit/5eeae1660787ac38367d90565bced339666eed84) Thanks [@jan-kubica](https://github.com/jan-kubica)! - The shared TypeScript 6 peer-blocker list is gone (`typescript6Compatibility` is removed from `toolchain.json`). By default no manifest, catalog, override or resolution may declare `typescript`, `@typescript/native` or an `npm:typescript@…` alias. A repository that needs an install for one of its tools declares it in `typescriptAllowlist` in its own `stll-toolchain.json`, with the workspace (`.` for the root), the declared name, the exact spec, the dependency in that workspace that needs it, and a reason:

  ```json
  {
    "typescriptAllowlist": [
      {
        "workspace": "apps/docs",
        "name": "typescript",
        "spec": "6.0.3",
        "dependency": "@astrojs/check",
        "reason": "astro check loads the TypeScript 6 language service."
      }
    ]
  }
  ```

  The spec may be any version, declared directly or through a catalog that resolves to it. An undeclared install fails with the entry to add, and an entry fails when its spec differs or when its workspace no longer declares the name or the dependency. Overrides and resolutions may not declare TypeScript. Repositories that kept `typescript` 6.0.3 beside a former peer blocker add one entry per workspace.

  `typescript-compat` is no longer a shared Dependabot ignore: regenerate `.github/dependabot.yml` with `stll-dependabot`, and declare an alias you keep in `dependabotIgnores`.

- [#221](https://github.com/stella/tooling/pull/221) [`55c8622`](https://github.com/stella/tooling/commit/55c8622809b02eac3b527facacbecf53660474a6) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Remove `stll-typecheck-parity`: type checking is `bun check`, and consumers drop their `check:typecheck-parity` script and any CI step that runs it. `stll-typecheck-probe` stays.

  The `typescript-layout` rule no longer reads install layouts (`typescriptInstallLayouts` is gone from `toolchain.json`). No manifest, catalog or resolution may declare `typescript` 7 or `@typescript/native`; the messages point at `bun check`, tsrs and oxc-parser. A `typescript` peer dependency, exact versions included, states support and must include the release `bun check` implements. `typescript` 6.0.3 (or the `typescript-compat` alias) is allowed only in a package that depends on a listed peer blocker, with no root counterpart; `vite-plugin-dts` joins the peer blockers. Any `typecheck` script that invokes a compiler must use `bun check`, whether or not the package installs TypeScript.

  `stll-toolchain-check` reads tsconfig projects with tsrs instead of the consumer's `typescript` install, so a repository that declares `oxlint-tsgolint` no longer needs `typescript` for the type-aware project check.

### Minor Changes

- [#182](https://github.com/stella/tooling/pull/182) [`0376007`](https://github.com/stella/tooling/commit/0376007873c84e2f31b6c1bfc799940783798abc) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Cloud setup accepts `cloud.submodules`: the networked install phase synchronizes and shallow-initializes Git submodules before dependency installation.

- [#222](https://github.com/stella/tooling/pull/222) [`97b621a`](https://github.com/stella/tooling/commit/97b621aa0b1124f46ce3bf84b41b296ea4046aa9) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Overdue dated entries (temporary quarantine excludes in `bunfig.toml` and `rustExceptions` in `stll-toolchain.json`) no longer fail pull requests and merge groups that leave them untouched. `stll-toolchain-check` and `stll-quarantine --check` fail every overdue entry on pushes, schedules, dispatches and non-GitHub CI. On pull requests and merge groups they fail only entries the change adds or edits, compared with the event's base commit (fetched on demand in shallow checkouts), and warn about inherited ones. Local runs warn.

### Patch Changes

- [#218](https://github.com/stella/tooling/pull/218) [`5314e44`](https://github.com/stella/tooling/commit/5314e44aa0765a02ed507f3cd99aeee886008f54) Thanks [@jan-kubica](https://github.com/jan-kubica)! - The generated cloud setup runs the frozen dependency install at every start instead of skipping it on a lockfile stamp. The install reads every input the package manager uses and changes nothing on a current tree, so a manifest or patch edit without a regenerated lockfile is refused and a deleted or replaced `node_modules` is reinstalled.

- [#220](https://github.com/stella/tooling/pull/220) [`43af202`](https://github.com/stella/tooling/commit/43af20233510ff451193b1e9f3febf15b5f03d0d) Thanks [@jan-kubica](https://github.com/jan-kubica)! - The toolchain pins lefthook 2.2.2. From 2.2.1 lefthook keeps the hidden unstaged changes of each linked worktree in its own patch file, and 2.2.2 drops only the stash it created, so worktrees of one repository can run pre-commit at the same time.

## 1.9.0

### Minor Changes

- [#215](https://github.com/stella/tooling/pull/215) [`a21ab62`](https://github.com/stella/tooling/commit/a21ab628bbbfa1920a054608084584a42bf7b1b9) Thanks [@jan-kubica](https://github.com/jan-kubica)! - The shared `bun` value is a minimum. A repository pins one exact Bun release at or above it in its root `packageManager`, and `bun-types`, setup-bun selectors, images, version files and the generated cloud setup must equal that release, so a repository can take a newer Bun without a policy release.

- [#212](https://github.com/stella/tooling/pull/212) [`ddd6275`](https://github.com/stella/tooling/commit/ddd62757a05571c9c97920d3472759709b266a6d) Thanks [@jan-kubica](https://github.com/jan-kubica)! - The formatter policy rejects a repository `ignorePatterns` entry in `bunfig.toml [fmt]` that covers a workspace package, so `bun fmt --check` cannot silently skip package sources, and it rejects negated entries, so every listed pattern only removes files. Patterns for generated or vendored paths inside a package stay allowed.

## 1.8.0

### Minor Changes

- [#209](https://github.com/stella/tooling/pull/209) [`4e309bb`](https://github.com/stella/tooling/commit/4e309bbbe5babce67760e0bd17e86ef9f5191fdf) Thanks [@jan-kubica](https://github.com/jan-kubica)! - The shared Dependabot policy gathers first-party reusable workflow refs into one ordered GitHub Actions group, so they update together, and the approved `actions/setup-node`, `actions/upload-artifact` and `actions/download-artifact` pins move to v7.1.0, v7.0.2 and v8.0.2. Dependabot also leaves the consumer package managers (`npm`, `pnpm`) to reviewed toolchain changes.

### Patch Changes

- [#210](https://github.com/stella/tooling/pull/210) [`e3ee1ed`](https://github.com/stella/tooling/commit/e3ee1ed064b205f562975436a5e180ae590a2482) Thanks [@jan-kubica](https://github.com/jan-kubica)! - The generated cloud setup checks Bun resolution routes through `/bin/sh` by absolute path, so a writable directory on the checked `PATH` cannot supply the shell that setup runs, and it reinstalls dependencies when `node_modules` is missing even if the lockfile stamp still matches. Route checks run after the shell profile is installed, so login routes never read a previous profile, and the image Bun replacement reaches the last `PATH` entry.

  The Claude SessionStart hook writes its exports to its own snapshot next to `CLAUDE_ENV_FILE` and appends one source line for it to the shared file once, so resumed, cleared or compacted sessions add no duplicates and exports that other hooks write concurrently are never replaced. Settings generated by 1.7.0 are recognized and replaced.

- [#192](https://github.com/stella/tooling/pull/192) [`76ae3ed`](https://github.com/stella/tooling/commit/76ae3ed48fe42277a654b5b5cbfa8b7882e3c707) Thanks [@dependabot](https://github.com/apps/dependabot)! - The publish target resolver supports tsdown 0.23.1 and Vite 8.3.4, and the declaration-only Vite adapter supports vite-plugin-dts 5.1.2 with unplugin-dts 1.1.2. The resolved build fields it reads are unchanged, and tsdown 0.23's removed declaration options are not used by any shared build configuration.

## 1.7.0

### Minor Changes

- [#202](https://github.com/stella/tooling/pull/202) [`d60e3a5`](https://github.com/stella/tooling/commit/d60e3a5f902e635496ab27d603da8a3766f9c3d9) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Adopt Bun 1.4.4 and make `bun fmt` the only formatter. The shared toolchain drops the oxfmt pin and adds a `formatter` policy: the new `formatter-policy` rule rejects oxfmt, Prettier, Biome and dprint dependencies, commands and configuration files, requires the shared style in the root `bunfig.toml` `[fmt]` table, `bun fmt --staged` in lefthook `pre-commit`, and a whole-repository `bun fmt --check` workflow step.

### Patch Changes

- [#198](https://github.com/stella/tooling/pull/198) [`ade664a`](https://github.com/stella/tooling/commit/ade664a2140ad1b5482661545ee4b7398638cb4a) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Reinstall cloud dependencies when the checked-out Bun lockfile differs from the cached environment.

- [#201](https://github.com/stella/tooling/pull/201) [`b61d1f0`](https://github.com/stella/tooling/commit/b61d1f0b255b47373a11ac5f3737cd6a667139f1) Thanks [@jan-kubica](https://github.com/jan-kubica)! - The generated setup script checks the locked wasm-bindgen version instead of the whole lockfile.

## 1.6.2

### Patch Changes

- Synchronize shared tool pins with workspace releases.

## 1.6.1

### Patch Changes

- Synchronize shared tool pins with workspace releases.

## 1.6.0

### Minor Changes

- [#188](https://github.com/stella/tooling/pull/188) [`27ac1bb`](https://github.com/stella/tooling/commit/27ac1bb2692a209d8bdaa75ef81442c33f984dc4) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add a shared release check for published packages that narrow Node engine support.

- [#190](https://github.com/stella/tooling/pull/190) [`dc21d44`](https://github.com/stella/tooling/commit/dc21d4480058936b75e1ac6de3c223c2c4b6ef58) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add the `stll-normalize-wasi-loaders` CLI for shared worker crash detection, artifact metadata, and generated-file headers while preserving napi-rs cleanup behavior.

- [#195](https://github.com/stella/tooling/pull/195) [`836e964`](https://github.com/stella/tooling/commit/836e96417f48c6eaba4d34b83440c6ba9b84193d) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Accept reviewed repository Dependabot ignores in `stll-toolchain.json` `dependabotIgnores`. `stll-dependabot` appends them after the shared-pin ignores, and `stll-toolchain-check` accepts exactly the shared pins plus the declarations. Declarations need a reason and cannot name or match a shared pin.

## 1.5.2

### Patch Changes

- [#186](https://github.com/stella/tooling/pull/186) [`202e322`](https://github.com/stella/tooling/commit/202e322e82806b265ef4c8db56d059dc9f279ad0) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Replace image-provided Bun executables with links to the pinned cloud runtime and verify common child-process resolution paths.

## 1.5.1

### Patch Changes

- Synchronize shared tool pins with workspace releases.

## 1.5.0

### Minor Changes

- [#168](https://github.com/stella/tooling/pull/168) [`032dba0`](https://github.com/stella/tooling/commit/032dba0bd54308dad723abe21fa942526c93a6d2) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Expose managed PostgreSQL component variables alongside `DATABASE_URL` in generated cloud environments and persist the verified service environment into remote Claude sessions.

- [#162](https://github.com/stella/tooling/pull/162) [`e332ed0`](https://github.com/stella/tooling/commit/e332ed0df999e819ff91e7a0c82d1132a3fd8274) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add read-only Dependabot drift checking and validated ecosystem/directory input while retaining centrally owned update policy.

- [#167](https://github.com/stella/tooling/pull/167) [`46ede5f`](https://github.com/stella/tooling/commit/46ede5f0ab5b6c3c834c8b3ac1f18b94c1c4e151) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Centralize quarantine policy with exact permanent first-party exemptions, expiring third-party exclusions, advance toolchain warnings, and synchronization/pruning commands.

### Patch Changes

- [#170](https://github.com/stella/tooling/pull/170) [`38e29e1`](https://github.com/stella/tooling/commit/38e29e11930dafe712d2e75543295c6a6c36fe7c) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Attribute diagnostics from Bun filtered workspace scripts to their source files when checking parity and seeded typecheck probes.

- [#164](https://github.com/stella/tooling/pull/164) [`ec94cf7`](https://github.com/stella/tooling/commit/ec94cf7af1f37718752a4cdc8acc15a8db3ced9b) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Read workspace lint membership from the package manager's workspace declaration, including pnpm-workspace.yaml and exclusion patterns, and let a project that owns no roots defer to its ancestor project.

## 1.4.0

### Minor Changes

- [#148](https://github.com/stella/tooling/pull/148) [`45bf51a`](https://github.com/stella/tooling/commit/45bf51a9f15aee81c7a426295ed5e18aaffffcf7) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Support pinned, checksum-verified gitleaks 8.30.1 binaries in cloud setup.

- [#151](https://github.com/stella/tooling/pull/151) [`8d69306`](https://github.com/stella/tooling/commit/8d693065e8fecd48e5a4676c8b804dcde8f4276f) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Require lint-covered tracked JavaScript and TypeScript files to belong to declared TypeScript projects. Document the shared Node scripts project and test real Node type resolution.

  Include package-manager pre/post lifecycle scripts in lint inventory with tracked project configuration and fail closed for unresolved hook scopes.

- [#152](https://github.com/stella/tooling/pull/152) [`bbac255`](https://github.com/stella/tooling/commit/bbac2552e55c0a4cc8e1941445e6793c9007891f) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Check packed static runtime import closures and expose artifact validation through stll-publish-contract.

- [#150](https://github.com/stella/tooling/pull/150) [`af84549`](https://github.com/stella/tooling/commit/af84549cfbfe5ee31be2ebd389a57ce21837ff89) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Publish the Dependabot generator through its dedicated subpath and write CLI without loading tooling parsers from the lint entry, cover standalone JavaScript, Bundler and Composer dependency roots, generate clean, recoverable cloud setup scripts with actionable startup context, recognize package-relative compiler probe diagnostics, enforce declared workflow trust ordering, and recreate deleted tracked generator outputs.

### Patch Changes

- [#147](https://github.com/stella/tooling/pull/147) [`5bee738`](https://github.com/stella/tooling/commit/5bee738d86a3cc154c5cefb835ee989cffd0cf79) Thanks [@jan-kubica](https://github.com/jan-kubica)! - `stll-toolchain-changed` checks a registry range that Bun links to a workspace
  member against that member's version.

## 1.3.1

### Patch Changes

- [#145](https://github.com/stella/tooling/pull/145) [`cbdac5c`](https://github.com/stella/tooling/commit/cbdac5c7345f82951d1970e64064962c2f2de3aa) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Cloud setup service commands inherit no descriptors beyond standard input and output.

## 1.3.0

### Minor Changes

- [#142](https://github.com/stella/tooling/pull/142) [`36b215e`](https://github.com/stella/tooling/commit/36b215e67a0f05b507cf5113cd8b098d8e9dea69) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Cloud setup can run one root package script after dependencies (`cloud.prepare`), offline and time-bounded, to produce derived sources an install with `--ignore-scripts` skips.

### Patch Changes

- [#143](https://github.com/stella/tooling/pull/143) [`df9ca3a`](https://github.com/stella/tooling/commit/df9ca3aac1728a6ca2d0eb603910bc3b51d15e93) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Cloud setup verifies managed service executables as the service user.

## 1.2.6

### Patch Changes

- [#140](https://github.com/stella/tooling/pull/140) [`04023a0`](https://github.com/stella/tooling/commit/04023a029c6bd6424047d9b9fe7fee7773dc8283) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Cloud setup bounded commands no longer read from the caller terminal.

## 1.2.5

### Patch Changes

- [#138](https://github.com/stella/tooling/pull/138) [`996e593`](https://github.com/stella/tooling/commit/996e593cdb9cd2daf6862d91c9f4c1f98846f3ef) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Write cloud setup network command output to a file instead of a pipe, and end processes left holding that log once the command exits, so package scripts cannot hold a setup step open.

## 1.2.4

### Patch Changes

- [#136](https://github.com/stella/tooling/pull/136) [`7d83a9d`](https://github.com/stella/tooling/commit/7d83a9d30deb76fd4a0c0b8210e5e0e5426bb7f9) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Give local package archive installs in the cloud setup a longer whole-call deadline, since their package scripts run in the same call.

## 1.2.3

### Patch Changes

- [#134](https://github.com/stella/tooling/pull/134) [`e68b544`](https://github.com/stella/tooling/commit/e68b5447f19c1d162e12102496870d9e87313bda) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Keep the cloud setup network deadline on package downloads only; package installation and configuration run offline afterwards.

## 1.2.2

### Patch Changes

- [#132](https://github.com/stella/tooling/pull/132) [`3805ff3`](https://github.com/stella/tooling/commit/3805ff3cc93cd9d59b24dafd50ab7d65c088000e) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Toolchain change detection reads a setup wrapper action such as `setup-bun-cached` as the runtime its name starts with, so its `bun-version-file` selector is compared instead of the repository being reported as unreadable.

## 1.2.1

### Patch Changes

- [#130](https://github.com/stella/tooling/pull/130) [`3c2766b`](https://github.com/stella/tooling/commit/3c2766b2ecb638e9437f4f4324e98cbe394e04d1) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Toolchain change detection reads a setup version-file selector under a same-repository `actions/checkout` path, such as `base/package.json` after a checkout with `path: base`, as the repository's own tracked file, so the repository is compared instead of being reported as unreadable.

## 1.2.0

### Minor Changes

- [#124](https://github.com/stella/tooling/pull/124) [`9f0df31`](https://github.com/stella/tooling/commit/9f0df31da56dd2ff015aa592698827bba23bf603) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Resolve the generated Claude SessionStart hook through `$CLAUDE_PROJECT_DIR` so it
  runs from repository subdirectories; regeneration replaces the previous
  relative-path hook. Generated Claude settings set empty commit and pull request
  attribution, and `cloud-setup-drift` enforces both. Add GNU time (`/usr/bin/time`)
  from Ubuntu's `time` package as an optional cloud tool.

### Patch Changes

- [#125](https://github.com/stella/tooling/pull/125) [`290a4e7`](https://github.com/stella/tooling/commit/290a4e7b6db8768a5d74ae89f7024e7240f4f3ef) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Toolchain change detection reads Bun text lockfiles at version 2, which share the version 1 layout, so a repository with such a lockfile is compared instead of being reported as unreadable.

- [#129](https://github.com/stella/tooling/pull/129) [`a0261ca`](https://github.com/stella/tooling/commit/a0261cad827b6734bad5768293022da91beeb171) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Allow cloud setup to install dependencies without lifecycle scripts, skip the package index refresh only when an install downloads nothing, and log the duration of each setup phase.

- [#116](https://github.com/stella/tooling/pull/116) [`7b81321`](https://github.com/stella/tooling/commit/7b813219e9c01f88798cd70746c75ef40d5ff04c) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Treat service image names as metadata when validating official Rust image versions.

## 1.1.0

### Minor Changes

- [#122](https://github.com/stella/tooling/pull/122) [`e86f590`](https://github.com/stella/tooling/commit/e86f590b25dcb78d992094144aa14a4768ab07de) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Provision pinned Rust toolchains and optional prebuilt cargo-nextest, wasm-bindgen,
  and uv tools in generated cloud setup scripts. Expose installed commands to fresh
  shells and merge a remote-only Claude SessionStart hook for cached environments.

  Bound network installation with explicit download, package-manager and dependency
  deadlines, and report the relevant hosts when a timeout occurs.

### Patch Changes

- [#118](https://github.com/stella/tooling/pull/118) [`1c72b07`](https://github.com/stella/tooling/commit/1c72b078bdcde7429249e0445c735539d5b67adf) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Update runtime dependencies: acorn, picomatch, smol-toml, tsx, yaml.

## 1.0.2

### Patch Changes

- [#114](https://github.com/stella/tooling/pull/114) [`14e426c`](https://github.com/stella/tooling/commit/14e426cfc033e228a1d6ad2b45c79c2923185253) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Read tracked Git file lists without a subprocess output buffer limit in toolchain and publish-contract checks.

## 1.0.1

### Patch Changes

- [#106](https://github.com/stella/tooling/pull/106) [`1b15868`](https://github.com/stella/tooling/commit/1b15868d2e039c7916ee2c1aad70af86db770e99) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Require shared-pin Dependabot ignores to name the dependency and list major, minor, and patch version updates explicitly. Generate and validate this configuration while preserving security update pull requests.

## 1.0.0

### Major Changes

- [#98](https://github.com/stella/tooling/pull/98) [`4154cc5`](https://github.com/stella/tooling/commit/4154cc5f9b46795bc63ec9710047843fb763e524) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Pin Rust to 1.99.0 and enforce Rust selectors across commands, workflows and images. Replace the compiler-development toolchain field with one stable pin and validated, expiring consumer exceptions.

### Patch Changes

- [#98](https://github.com/stella/tooling/pull/98) [`4154cc5`](https://github.com/stella/tooling/commit/4154cc5f9b46795bc63ec9710047843fb763e524) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Check Rust selectors in brace groups, Docker commands and additional rustup commands. Preserve shell redirection semantics and inspect heredoc bodies as programs only for stdin-driven shells.

## 0.15.0

### Minor Changes

- [#92](https://github.com/stella/tooling/pull/92) [`4542d79`](https://github.com/stella/tooling/commit/4542d79809acbbcf5594e84d7a43ddd0de342107) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Make `library()` framework-neutral and add `react: { files: [...] }` to enable React and React Compiler rules only for consumer-selected files. Consumers upgrading from global React enforcement should explicitly select their React components and hooks.

  Breaking change for direct export users: `libraryRules` no longer contains React or React Compiler rules, and `libraryPlugins` no longer contains `react`. These exports are now framework-neutral. Migrate to `library({ react: { files: [...] } })`, or compose a file-scoped override with `plugins: [...libraryPlugins, "react"]` and `rules: { ...reactRules, ...consumerRules }`. Preserve any additional consumer plugins in that scoped list. No compatibility aliases are provided.

  Later consumer overrides that configure React rules must explicitly include the React plugin in their own file-scoped `plugins` list, because oxlint resolves each override against the framework-neutral base plugin list.

## 0.14.1

### Patch Changes

- [#81](https://github.com/stella/tooling/pull/81) [`b46475d`](https://github.com/stella/tooling/commit/b46475dbc61afb88628c8e9eb0548ad0aac5d5c7) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Check every packed JavaScript file against its declared syntax target and consumer Node. Add a guarded declaration-only Vite helper and recognize immutable Nuxt target markers across module formats.

## 0.14.0

### Minor Changes

- [#83](https://github.com/stella/tooling/pull/83) [`75193e8`](https://github.com/stella/tooling/commit/75193e893de562390ab70221c0c4db2309368b96) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add a shared resolved-toolchain change detector, conditional compiler parity, and a reusable seeded typecheck probe.

## 0.13.0

### Minor Changes

- [#77](https://github.com/stella/tooling/pull/77) [`516e145`](https://github.com/stella/tooling/commit/516e145d7e175d5dc1f73ce4d87f3a0017a6ca15) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add published package contracts and isolated consumer artifact compatibility checks.

## 0.12.2

### Patch Changes

- [#80](https://github.com/stella/tooling/pull/80) [`6873cc9`](https://github.com/stella/tooling/commit/6873cc9cb58937d9db1f9933ed7506a47674b9ef) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Support scoped dynamic runtime selectors and current-source checkout refs.

## 0.12.1

### Patch Changes

- [#76](https://github.com/stella/tooling/pull/76) [`11a7ef7`](https://github.com/stella/tooling/commit/11a7ef7f8a5345694ec592b23223e1bad7cb781c) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Scope generated environment files to cloud declarations with services.

- [#79](https://github.com/stella/tooling/pull/79) [`9efedf9`](https://github.com/stella/tooling/commit/9efedf93b3d1163febc7e6b47bf4c6e7fe8c3637) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Allow SHA256 image digests alongside exact runtime patch tags, matching tracked Node versions when present. Classify image families before checking unresolved tag variables.

## 0.12.0

### Minor Changes

- [#73](https://github.com/stella/tooling/pull/73) [`86b1db5`](https://github.com/stella/tooling/commit/86b1db538407233fc6ccb4b2b46007629e2ebd63) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Generate a shared cloud setup script from explicit repository declarations and pinned runtime/service policy. Add a CLI to write the script and a mandatory checker rule for missing, drifted, or undeclared scripts.

### Patch Changes

- [#74](https://github.com/stella/tooling/pull/74) [`b0b8e61`](https://github.com/stella/tooling/commit/b0b8e6147532e1015b07dc2e4521053a35231a87) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Validate workspace TypeScript compiler API dependencies against their repository install layout, derive JavaScript update roots from workspace and lockfile declarations, explain checkout selector provenance, and support scoped published-package Node engine-floor jobs.

## 0.11.0

### Minor Changes

- [#72](https://github.com/stella/tooling/pull/72) [`43e644b`](https://github.com/stella/tooling/commit/43e644b340aef0fb379d324fc312c62fe684e738) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Add repeatable `--project` selection and `--help` to the typecheck parity CLI. Selected projects use the repository-root compiler installation without requiring a root tsconfig or discovering unselected project references.

- [#56](https://github.com/stella/tooling/pull/56) [`1e8c57a`](https://github.com/stella/tooling/commit/1e8c57aeea142fd5730d1d2bfc32954b34b14653) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Own shared tool and action pins in a versioned toolchain policy. Extend the tracked-file guard to check package catalogs, TypeScript layouts, runtime selectors, support ranges, action SHAs, and the shared Dependabot policy, with explicit reasoned repository opt-outs.

## 0.10.0

### Minor Changes

- [#62](https://github.com/stella/tooling/pull/62) [`1cf8d1e`](https://github.com/stella/tooling/commit/1cf8d1e1206fbc6d5ddbd1cd0e76824a48344f75) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Adopt oxlint and @oxlint/plugins 1.87.0, oxfmt 0.72.0, and
  oxlint-tsgolint 7.0.2003 in the shared toolchain.

## 0.9.1

### Patch Changes

- [#60](https://github.com/stella/tooling/pull/60) [`db89712`](https://github.com/stella/tooling/commit/db89712781025262f784ecccd08dc29aed882bbc) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Preserve rejected outFile options in temporary parity configs so TypeScript configuration errors remain visible. Expand real compiler regressions for output and build-info path combinations.

## 0.9.0

### Minor Changes

- [#58](https://github.com/stella/tooling/pull/58) [`3d2db6d`](https://github.com/stella/tooling/commit/3d2db6d40bdd9b82505981bb96f827c974c04810) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Ship stll-typecheck-parity to compare consumer repository diagnostics and seeded compiler-flag coverage, with timing and peak memory measurements.

### Patch Changes

- [#55](https://github.com/stella/tooling/pull/55) [`d2c40e8`](https://github.com/stella/tooling/commit/d2c40e83b9dc6378ef72fcc5535a68e70280c58d) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Use Bun check for typechecking and guard diagnostic coverage against TypeScript.

- [#59](https://github.com/stella/tooling/pull/59) [`e598af1`](https://github.com/stella/tooling/commit/e598af1f0e146b2829a7911a3f5610f4688a5fe0) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Preserve omitted rootDir and outDir in typecheck-only parity projects so files outside the config directory retain the original diagnostics. Add real original-versus-temporary compiler regressions for default, output-directory, and composite configurations.

## 0.8.0

### Minor Changes

- [#54](https://github.com/stella/tooling/pull/54) [`674ff06`](https://github.com/stella/tooling/commit/674ff064a02a2620c86fd17b813ec9e2af4a456e) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Move the shared toolchain policy to oxlint-config, pin Bun 1.4.3, and add the
  stll-toolchain-check command to detect divergent consumer pins.

## 0.7.0

### Minor Changes

- [#39](https://github.com/stella/tooling/pull/39) [`24ef000`](https://github.com/stella/tooling/commit/24ef000a5597d72325ff5c7abf8f9c044382b588) Thanks [@jan-kubica](https://github.com/jan-kubica)! - Require Oxlint 1.80 or newer and replace the removed monolithic React Compiler rule with actionable category rules. Consumers that disabled `react/react-compiler` must replace it with precise category overrides.

  Publish Oxlint 1.81 as the current shared toolchain policy.

## 0.6.0

- Current published release. Earlier changes are recorded in the repository history.
