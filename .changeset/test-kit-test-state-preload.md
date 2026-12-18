---
"@stll/test-kit": minor
---

Add `@stll/test-kit/test-state` (`createTestState`) and `@stll/test-kit/env-write-guard` (`guardEnvWrites`) for environment and configuration writes undone per scope; `useFakeTimers` and `restoreRealTimers` for Bun's fake timers; and the `@stll/test-kit/preload` and `@stll/test-kit/preload-report` entries, which load the watchdog, the network guard and a check that restores and reports `process.env` and fake-timer leaks after every test. Deprecate `createFakeTimers` and `withFakeTimers` in favor of `useFakeTimers` or an injected `Clock`.
