---
"@stll/oxlint-plugin": minor
---

Add `require-fetch-after-all`, `no-wait-for-under-fake-timers`, `require-module-mock-reset` and `no-global-testing-library-screen` to `bun-test-hygiene`, accept a conditional skip with a non-literal condition in `no-disabled-tests` and add its `strict` option (no disabled tests, optionally with named environment gates), match `.only`, `.skip` and `.todo` only on chains that can reach a test function, and add a `no-vacuous-throw-assertion` plugin that requires throw assertions to name the expected error.
