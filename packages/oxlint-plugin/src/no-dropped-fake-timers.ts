// Tests leave a fake clock through `restoreRealTimers` (from
// `@stll/test-kit`), never by discarding what it holds.
//
// Bun drops every pending fake timeout when real timers return, and
// `clearAllTimers` drops them on the spot. A library that keeps module state
// until its timeout fires (a component library's focus and dismiss timers)
// then never clears it, and the tests that run after it in the same file time
// out, in whichever order a shuffled run puts them. `restoreRealTimers` fires
// the pending timeouts first.
//
// no-dropped-fake-timers
//   Flagged: `useRealTimers()` and `clearAllTimers()` on a test framework's
//     timer object (see `timerMethod` in fake-timers.ts): the `jest` of
//     `bun:test` or `@jest/globals`, the `vi` of `bun:test` or `vitest`,
//     `vitest`'s `vitest`, or an undeclared global `jest` or `vi`, also
//     through an alias or a local read off it
//     (`const { useRealTimers } = jest`).
//   Allowed: `restoreRealTimers()`, `jest.runOnlyPendingTimers()`, and the
//     same method names on any other object.
//
// The rule checks every file it is enabled for; scope it to test files and
// test helpers in the configuration.

import type { Plugin } from "@oxlint/plugins";

import { calledTimerMethod, REAL_TIMER_RESTORE } from "./fake-timers.ts";
import { definePlugin } from "./plugin.ts";
import { POLARITY } from "./trusted-names.ts";

const RULE = "no-dropped-fake-timers";

const DROPPING_METHODS: ReadonlySet<string> = new Set([
  REAL_TIMER_RESTORE,
  "clearAllTimers",
]);

const plugin: Plugin = definePlugin({
  meta: { name: RULE },
  rules: {
    [RULE]: {
      meta: {
        type: "problem",
        messages: {
          droppedTimers:
            "Leave fake timers with restoreRealTimers from @stll/test-kit: `{{method}}` discards the pending timeouts, so library state waiting on one never clears and later tests in the file time out.",
        },
      },
      createOnce(context) {
        return {
          CallExpression(node) {
            const method = calledTimerMethod(
              context,
              node.callee,
              DROPPING_METHODS,
              POLARITY.reports,
            );
            if (method === null) {
              return;
            }
            context.report({
              node,
              messageId: "droppedTimers",
              data: { method },
            });
          },
        };
      },
    },
  },
});

export default plugin;
