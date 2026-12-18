---
"@stll/oxlint-plugin": minor
---

`test-timing/no-real-time-wait`, `bun-test-hygiene/no-wait-for-under-fake-timers` and `no-dropped-fake-timers` share one fake-timer detection. Framework timer methods (`useFakeTimers`, `useRealTimers`, `clearAllTimers` on `jest` and `vi`) are followed through aliases, destructuring and the global object. Installers come from the `fakeTimerInstallers` option, now also on `no-wait-for-under-fake-timers` (default: `useFakeTimers` from `@stll/test-kit` and from `sinon`, also called as a member of a default import). Real-timer helpers come from `realTimerHelpers`, and `restore()` on a clock an installer returned counts as a restoration. `no-wait-for-under-fake-timers` skips a file only when it spells no retrying query or no installation.

Every rule now resolves names through one owner, which follows a local through its declaration pattern (object and array destructuring, defaults, static computed keys), every later write and `.bind`. `no-real-time-wait` and the fake-timer rules therefore also see a bound or later-assigned sleep or timer method, and `no-wall-clock-bound` also treats `global` as the global object.
