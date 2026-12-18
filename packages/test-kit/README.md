# @stll/test-kit

Hermetic, deterministic test primitives. A test built from these does not
depend on how fast the machine is, what time it is, which files a previous
run left behind, or whether the internet is reachable.

The kit runs under Bun's test runner (`bun test`). Its peer dependencies are
optional: `drizzle-orm` is needed only by `@stll/test-kit/db`, and
`@happy-dom/global-registrator` and `react-dom` only by `@stll/test-kit/dom`.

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
| A work budget that holds on a busy machine         | `createCpuBudget({ limitMs, hangAfterMs })` from `@stll/test-kit/budget`            | a `Date.now()` deadline for "run as many cases as fit"       |
| A test that never yields fails, and says which     | preload `@stll/test-kit/watchdog` first                                             | a job timeout that cancels the run without a name            |
| A private directory per test                       | `useTestTmpDir()`, `withTestTmpDir()`, `await using dir = await createTestTmpDir()` | `mkdtemp(tmpdir())` and manual cleanup                       |
| No outbound network                                | preload `@stll/test-kit/forbid-network`, or `installNetworkGuard()`                 | relying on the CI network                                    |
| No inherited proxy settings during a network guard | `installNetworkGuard()` hides and later restores proxy environment variables        | treating sandbox proxy settings as test network access       |
| Database timestamps compared with `now()`          | `dbClock.ago(ms)` / `dbClock.fromNow(ms)` from `@stll/test-kit/db`                  | `new Date(Date.now() - ms)` written into a column            |
| React work finished before the DOM goes away       | `afterAll(unregisterDomEnvironment)` from `@stll/test-kit/dom`                      | `GlobalRegistrator.unregister()` with effects still queued   |
| Repeatable random data                             | `createSeededRandom(testSeed())`                                                    | `Math.random()`                                              |
| Timer-driven behavior, restored however it ends    | `using timers = useFakeTimers()`                                                    | `jest.useFakeTimers()` with a hand-written restore           |
| Environment and configuration a test changes       | `createTestState()` from `@stll/test-kit/test-state`                                | saving and restoring `process.env` by hand                   |
| Every run-wide guard at once                       | preload `@stll/test-kit/preload`                                                    | listing each guard in every bunfig                           |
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

## CPU budgets

A loop that runs "as many cases as fit in N seconds" on a wall clock fails
when the machine is busy: while other processes hold the cores, each case
takes longer, so fewer fit and the run reports a shortfall that is not in the
code. `createCpuBudget({ limitMs, hangAfterMs })` from
`@stll/test-kit/budget` counts the CPU time this process spends instead
(`process.cpuUsage()`, every thread), so the same work fits on a quiet laptop
and on a loaded runner.

`check()` returns `running` (with `remainingMs`), `spent`, or `hung`. Waiting
spends no CPU, so a stuck run never spends its budget; `hangAfterMs`, on the
monotonic clock, reports it as `hung` instead. Keep `hangAfterMs` below the
test's own timeout so the hang is reported rather than cut off. Work done in a
child process is not this process's CPU time: pass the child's
`resourceUsage()` to `chargeChild` once it has exited.

## Event-loop watchdog

`bun test`'s per-test timeout is a timer on the test's own event loop, so a
test that never yields (an endless synchronous loop, a blocking native call)
is never interrupted. Preload the watchdog first:

```toml
[test]
preload = ["@stll/test-kit/watchdog"]
```

A worker thread pings the event loop each second. Once no ping has been
answered for 60 s, it kills the test process and every process it spawned,
and prints a line starting with `EVENT_LOOP_BLOCKED_MARKER`
(`Test event loop blocked:`) that names the file of the last test that
started. Fake timers cannot silence it, and it stays off under `--inspect`.
`STLL_TEST_EVENT_LOOP_BLOCK_LIMIT_MS` can lower the limit (to no less than
1 s), never raise it.

## Test state

`createTestState({ file: import.meta.path, config })` from
`@stll/test-kit/test-state` writes environment variables (`setEnv`,
`setEnvIfAbsent`, `deleteEnv`) and configuration properties (`setConfig`,
`deleteConfig`, `patchConfig`, or `forConfig(other)` for another object), and
undoes each write at the end of the scope that made it: a test, a
`state.beforeAll` setup, or the file. Register one per file, in serial tests.

A preload can refuse writes to keys that code reads only once at startup:
`guardEnvWrites((key) => ...)` from `@stll/test-kit/env-write-guard` (which
imports nothing from `bun:test`) runs before every fixture write, never before
a restore.

## Preload

```toml
[test]
preload = ["@stll/test-kit/preload"]
```

loads the watchdog, the network guard and `installStateLeakCheck`. After every
test, the check restores the `process.env` keys and Bun fake timers a test left
changed and fails that test with a line starting with
`TEST_STATE_LEAK_MARKER` (`Test leaked state:`). It names keys, never values.
Writes undone by `createTestState`, `useFakeTimers` or the file's own
`afterEach` are no leak. Once a test has assigned `TZ`, deleting it moves
Date to the host's zone rather than the UTC `bun test` starts in, so both
restores put an unset `TZ` back as the zone that was in use.
`@stll/test-kit/preload-report` prints the same lines
and lets the tests pass, to count leaks before enforcing; network access fails
in both. Report mode discards leftover fake timers unrun, since Bun counts a
callback that throws while they drain as an error of the run. A suite that needs another network policy composes the pieces in its
own preload.

Bun already fails the running test on an unhandled rejection, so the preload
adds nothing for those. A rejection left behind by a timer is reported in the
test that is running when it fires, which may be a later test or file.

## Rejections

`rejectionOf(promise)` awaits a promise and returns the reason it rejected
with, so the test asserts on it with a plain `expect`. A promise that resolves
instead fails the test with the resolved value in the message. Unlike
`expect(promise).rejects`, the assertion cannot settle after the test ends.

## Database clock

Postgres compares rows with its own `now()`. A JavaScript timestamp written
into a column that the code compares with `now()` mixes two clocks.
`dbClock` builds those values from the database clock instead.

## DOM teardown

React schedules passive effects for commits outside `act()` (a popup opening
on its own timer, say) in its own scheduler, and that work reads `window` when
it runs. Removing the happy-dom globals first turns it into a failure in
whichever test runs next. `unregisterDomEnvironment()` from
`@stll/test-kit/dom` runs every task React has queued, and every task that
work queues, before it unregisters the globals:

```ts
import { GlobalRegistrator } from "@happy-dom/global-registrator";
import { afterAll, beforeAll } from "bun:test";

import { unregisterDomEnvironment } from "@stll/test-kit/dom";

beforeAll(() => GlobalRegistrator.register());
afterAll(unregisterDomEnvironment);
```

`drainReactScheduler()` runs the same drain without touching the globals.

## Seeded randomness

`createSeededRandom(seed)` supplies `next()`, inclusive `int(min, max)`,
`pick(items)`, and a non-mutating `shuffle(items)`. `testSeed()` derives a stable
seed from its test call site unless `STLL_TEST_SEED` is set, and prints the seed.
Copy the printed assignment into the environment to reproduce a failure exactly.

## Fake timers

`using timers = useFakeTimers({ now })` turns on Bun's fake timers for one
scope. The scope's end calls `restoreRealTimers()`, which fires the pending
timeouts before real timers return (Bun discards them otherwise, stranding
state a library clears in a timeout), even when the test throws. Pass
`restore: { advanceMs }` to fire only the timeouts due within that time. Code
that takes a `Clock` gets a `createTestClock()` instead.

`createFakeTimers()` and `withFakeTimers(fn)` are deprecated and will be
removed in a later release: use `useFakeTimers()`, or pass a `Clock` to code
that sleeps.

## Fake HTTP server

`withFakeServer(handler, fn)` binds an ephemeral port on `127.0.0.1`, passes
`{ baseUrl, requests }` to `fn`, records request metadata and bodies, and stops the
server afterward even when `fn` throws. Loopback remains available when the network
guard is installed.
