# @stll/test-kit

Hermetic, deterministic test primitives. A test built from these does not
depend on how fast the machine is, what time it is, which files a previous
run left behind, or whether the internet is reachable.

The kit runs under Bun's test runner (`bun test`). `drizzle-orm` is an optional
peer dependency, needed only by `@stll/test-kit/db`.

```sh
bun add -d @stll/test-kit
```

| Need                                               | Use                                                                                 | Instead of                                                   |
| -------------------------------------------------- | ----------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| Time that moves only when the test says so         | `createTestClock()`; pass it where the code takes a `Clock`                         | `Date.now()`, `performance.now()`, `Bun.sleep`, `setTimeout` |
| Wait for something that happens                    | `deferred()`, `waitForEvent()`, `waitForAbort()`                                    | sleeping and hoping                                          |
| Wait for state without an event (a row, a file)    | `waitFor(probe, { description })`                                                   | a hand-written poll loop                                     |
| A deadline that only catches hangs                 | `settledWithin(promise, { description })`                                           | `Promise.race` with a short timer as an assertion            |
| A long test's own budget                           | the CI command's `bun test --timeout`; per phase, `settledWithin` with `timeoutMs`  | a per-test timeout sized from one workstation run            |
| A private directory per test                       | `useTestTmpDir()`, `withTestTmpDir()`, `await using dir = await createTestTmpDir()` | `mkdtemp(tmpdir())` and manual cleanup                       |
| No outbound network                                | preload `@stll/test-kit/forbid-network`, or `installNetworkGuard()`                 | relying on the CI network                                    |
| No inherited proxy settings during a network guard | `installNetworkGuard()` hides and later restores proxy environment variables        | treating sandbox proxy settings as test network access       |
| Database timestamps compared with `now()`          | `dbClock.ago(ms)` / `dbClock.fromNow(ms)` from `@stll/test-kit/db`                  | `new Date(Date.now() - ms)` written into a column            |
| Repeatable random data                             | `createSeededRandom(testSeed())`                                                    | `Math.random()`                                              |
| Timer-driven behavior                              | `withFakeTimers()` or `createFakeTimers()`                                          | real `setTimeout()` and `setInterval()`                      |
| HTTP dependencies                                  | `withFakeServer()`                                                                  | the internet or shared services                              |
| Assert on a rejection                              | `expect(await rejectionOf(promise))`                                                | `expect(promise).rejects`, which can settle after the test   |
| Explicit checked-in artifact regeneration          | `writeRegeneratedFile()` with an exact opt-in environment flag                      | accidentally overwriting fixtures during a test run          |

## Clock

`createTestClock()` starts at a fixed instant. `advance(ms)` wakes every due
sleeper in deadline order and lets the work it schedules run before the next
one wakes, so a periodic loop driven by the clock runs the same way on every
machine. `setTime()` changes only the wall clock, like a system clock change.

## Waits

Every wait takes a `description`. The hang guard (4 s by default, below
`bun test`'s default 5 s per-test timeout; give a wait its own `timeoutMs` when
a suite raises that timeout) fails with "waiting for <description>", so a stuck test
says what it was waiting for. The guard is never a statement about speed: do
not shorten it to assert that something is fast. Assert work counts instead.

Use `waitForWithBudget(({ signal, remainingMs }) => probe(signal, remainingMs()), options)`
when a probe starts cancellable work. All attempts share the same signal. It
aborts when the wait ends. The remaining time uses the guard's monotonic clock.

## Test timeouts

A test's own timeout (`test(name, fn, ms)`, `{ timeout: ms }`, a hook's
timeout or `setDefaultTimeout`) replaces `bun test --timeout` for that test,
in either direction. A long test that declares less than the command running
it is held to the smaller number, and nothing reports the conflict.

A test timeout is a hang guard like the waits above, not a statement about
speed. Hosted runners take the same work two to three times longer than a
quiet run, so:

- Size a long test's budget from its CI durations with headroom (about 2.5x
  the slowest passing run), never from one workstation measurement.
- Keep one number. When the CI command sets `--timeout`, a test either
  declares nothing or declares at least that budget.
- Split a long test into phases and give each a hang guard with
  `settledWithin(phase, { description, timeoutMs })`, so a stuck run says
  which phase hung instead of hitting the test's total.

## Rejections

`rejectionOf(promise)` awaits a promise and returns the reason it rejected
with, so the test asserts on it with a plain `expect`. A promise that resolves
instead fails the test with the resolved value in the message. Unlike
`expect(promise).rejects`, the assertion cannot settle after the test ends.

## Database clock

Postgres compares rows with its own `now()`. A JavaScript timestamp written
into a column that the code compares with `now()` mixes two clocks.
`dbClock` builds those values from the database clock instead.

## Seeded randomness

`createSeededRandom(seed)` supplies `next()`, inclusive `int(min, max)`,
`pick(items)`, and a non-mutating `shuffle(items)`. `testSeed()` derives a stable
seed from its test call site unless `STLL_TEST_SEED` is set, and prints the seed.
Copy the printed assignment into the environment to reproduce a failure exactly.

## Fake timers

`createFakeTimers()` returns timer functions plus `advance(ms)` and `runAll()`.
They use a test clock and fire only when explicitly advanced. `withFakeTimers(fn)`
temporarily installs those functions on `globalThis`, then restores the real timer
functions even when `fn` throws. Code outside the callback is unaffected.

## Fake HTTP server

`withFakeServer(handler, fn)` binds an ephemeral port on `127.0.0.1`, passes
`{ baseUrl, requests }` to `fn`, records request metadata and bodies, and stops the
server afterward even when `fn` throws. Loopback remains available when the network
guard is installed.
