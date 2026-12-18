// Require throw assertions to name the error they expect.
//
// `expect(() => parse(bad)).toThrow()` passes for any thrown value. A test
// written to pin one rejection keeps passing once the function starts
// throwing a constraint violation, a TypeError from a renamed field, or an
// import-time failure: the assertion cannot tell those apart from the error
// it was written for, so it stops guarding the behavior it was added for.
//
// Flagged: `.toThrow()` and `.toThrowError()` with no argument, on a chain
//          rooted at `expect(...)`, including the `.rejects` and `.resolves`
//          forms; and any throw matcher whose `expect` callback is async,
//          because an async callback turns a synchronous throw into a
//          rejected promise.
// Allowed: any argument (message substring, regex, error class, error
//          instance, object carrying `message`), because each discriminates
//          between errors. `.not.toThrow()` takes no argument by design: it
//          asserts the absence of every error, so there is nothing to name.
//
// This is a syntax check on the assertion shape. It cannot prove the matcher
// is specific enough (`.toThrow("")` still matches everything), only that the
// call site made a choice. `expect` is matched by name, so the rule covers
// every framework that shares the matcher API.

import { type Plugin } from "@oxlint/plugins";

import { definePlugin } from "./plugin.ts";
import { getPropertyName, isAstNode, isCallTo } from "./utils.ts";

const THROW_MATCHERS = new Set(["toThrow", "toThrowError"]);
const NEGATION_PROPERTY = "not";
const EXPECT_CALLEE = "expect";

const staticPropertyName = (node: unknown): string | null =>
  isAstNode(node) && node.type === "MemberExpression" && node.computed === false
    ? getPropertyName(node.property)
    : null;

type ChainShape = {
  negated: boolean;
  rootedAtExpect: boolean;
  asyncCallback: boolean;
};

// Walk the member chain beneath the matcher. `expect(x).rejects.toThrow` has
// `.rejects` under the matcher and the `expect(x)` call at the root.
const describeChain = (start: unknown): ChainShape => {
  let current = start;
  let negated = false;
  while (isAstNode(current) && current.type === "MemberExpression") {
    if (staticPropertyName(current) === NEGATION_PROPERTY) {
      negated = true;
    }
    current = current.object;
  }
  const rootedAtExpect = isCallTo(current, EXPECT_CALLEE);
  const argument =
    isAstNode(current) && Array.isArray(current.arguments)
      ? current.arguments.at(0)
      : undefined;
  const asyncCallback =
    isAstNode(argument) &&
    (argument.type === "ArrowFunctionExpression" ||
      argument.type === "FunctionExpression") &&
    argument.async === true;
  return { negated, rootedAtExpect, asyncCallback };
};

const plugin: Plugin = definePlugin({
  meta: { name: "no-vacuous-throw-assertion" },
  rules: {
    "no-vacuous-throw-assertion": {
      meta: {
        type: "problem",
        messages: {
          vacuousThrow:
            "`{{matcher}}()` with no argument passes for any thrown value, " +
            "so it stops guarding the failure it was written for. Name the " +
            "expected error: a message substring, a regex, an error class, " +
            "or an object with `message`.",
          asyncThrow:
            "An async callback turns a synchronous throw into a rejected " +
            "promise. Use a synchronous callback for `{{matcher}}`, or " +
            "capture the rejection with `rejectionOf` from " +
            "`@stll/test-kit` (`expect(await rejectionOf(promise))...`).",
        },
      },
      createOnce(context) {
        return {
          CallExpression(node) {
            const matcher = staticPropertyName(node.callee);
            if (
              matcher === null ||
              !THROW_MATCHERS.has(matcher) ||
              !isAstNode(node.callee)
            ) {
              return;
            }
            const { negated, rootedAtExpect, asyncCallback } = describeChain(
              node.callee.object,
            );
            if (!rootedAtExpect) {
              return;
            }
            if (asyncCallback) {
              context.report({
                node,
                messageId: "asyncThrow",
                data: { matcher },
              });
              return;
            }
            if (negated || node.arguments.length > 0) {
              return;
            }
            context.report({
              node,
              messageId: "vacuousThrow",
              data: { matcher },
            });
          },
        };
      },
    },
  },
});

export default plugin;
