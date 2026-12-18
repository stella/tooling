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
//   Flagged: `useRealTimers()` and `clearAllTimers()` on the `jest` of
//     `bun:test` or `@jest/globals` and the `vi` of `bun:test` or `vitest`
//     (named, aliased or a namespace member), also `vitest`'s `vitest`, and
//     on an undeclared global `jest` or `vi`.
//   Allowed: `restoreRealTimers()`, `jest.runOnlyPendingTimers()`, and the
//     same method names on any other object.
//   Out of scope: a method read off `jest` into a local
//     (`const { useRealTimers } = jest`).
//
// The rule checks every file it is enabled for; scope it to test files and
// test helpers in the configuration.

import type { Plugin } from "@oxlint/plugins";

import { definePlugin } from "./plugin.ts";
import { trustedGlobalName } from "./trusted-names.ts";
import {
  isAstNode,
  memberPropertyName,
  resolveImportedExpressionForEnforcement,
  unwrapExpression,
} from "./utils.ts";

const RULE = "no-dropped-fake-timers";

const DROPPING_METHODS: ReadonlySet<string> = new Set([
  "useRealTimers",
  "clearAllTimers",
]);

const TIMER_OWNERS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["bun:test", new Set(["jest", "vi"])],
  ["@jest/globals", new Set(["jest"])],
  ["vitest", new Set(["vi", "vitest"])],
]);
const TIMER_GLOBALS: ReadonlySet<string> = new Set(["jest", "vi"]);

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
        const isTimerOwner = (node: unknown): boolean => {
          const owner = resolveImportedExpressionForEnforcement(context, node);
          if (owner !== null) {
            return TIMER_OWNERS.get(owner.source)?.has(owner.imported) === true;
          }
          const global = trustedGlobalName(context, node);
          return global !== null && TIMER_GLOBALS.has(global);
        };
        return {
          CallExpression(node) {
            const callee = unwrapExpression(node.callee);
            if (!isAstNode(callee) || callee.type !== "MemberExpression") {
              return;
            }
            const method = memberPropertyName(callee);
            if (
              method === null ||
              !DROPPING_METHODS.has(method) ||
              !isTimerOwner(callee.object)
            ) {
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
