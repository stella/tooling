---
"@stll/oxlint-plugin": minor
---

`test-timing/no-real-time-wait`, `bun-test-hygiene/no-wait-for-under-fake-timers` and `no-dropped-fake-timers` share one fake-timer detection. Framework timer methods (`useFakeTimers`, `useRealTimers`, `clearAllTimers` on `jest` and `vi`) are followed through aliases, destructuring and the global object. Installers come from the `fakeTimerInstallers` option, now also on `no-wait-for-under-fake-timers` (default: `useFakeTimers` from `@stll/test-kit` and from `sinon`, also called as a member of a default import). Real-timer helpers come from `realTimerHelpers`, and `restore()` on a clock an installer returned counts as a restoration. `no-wait-for-under-fake-timers` skips a file only when it spells no retrying query or no installation.
