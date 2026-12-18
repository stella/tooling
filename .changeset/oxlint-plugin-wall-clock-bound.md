---
"@stll/oxlint-plugin": minor
---

`no-wall-clock-bound` classifies the timings a test computes and reports the checks that race the clock. It follows clock reads (`Date.now()`, `Date()`, `new Date()`, `performance.now()`, also from `node:perf_hooks`, `Temporal.Now.*()`, `Bun.nanoseconds()`, `process.hrtime.bigint()`) through aliases, destructuring, `globalThis`, reassignments, `getTime()`/`valueOf()`, Temporal `epoch*` properties and rounding, and tells them apart from dates read from data (`new Date(value)`, `Date.parse`, `Date.UTC`, `Temporal.Instant.from*`). It now reports ordering matchers (`toBeLessThan`, `toBeGreaterThan`, `toBeCloseTo`, `toBeWithin` and their variants) and `expect(a < b)` comparisons on an elapsed time, including an elapsed time stored in an object property the file assigns; a stored deadline compared with a clock read; `toBeGreaterThan` and `toBeGreaterThanOrEqual` against a clock read taken in the expected value; and a ratio of two timings anywhere in a test file. `expect.soft` and `expect` from `@playwright/test` count as assertions. The `Promise.race` timer check is unchanged.

A clock read alone no longer makes an assertion a wall-clock bound: equality and other non-ordering matchers, a value compared with an instant captured before the work, and an assertion on a value whose initializer merely contains a clock read are not reported.

The `temporalModules` option (default `["temporal-polyfill"]`) lists the modules whose `Temporal` export reads the wall clock, each a package name matched exactly or a path resolved against the directory oxlint runs in. Malformed options, and a path that resolves to no file, are a configuration error.
