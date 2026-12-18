import {
  type Context,
  type Diagnostic,
  eslintCompatPlugin,
  type Plugin,
  type Rule,
} from "@oxlint/plugins";

import {
  cachedChangedLines,
  cachedRepositoryRoot,
  changedLinesScopeAllows,
} from "./changed-lines.ts";

const diagnosticLine = (context: Context, diagnostic: Diagnostic): number => {
  const { loc, node } = diagnostic;
  if (loc !== undefined) return "start" in loc ? loc.start.line : loc.line;
  if (node !== undefined)
    return context.sourceCode.getLocFromIndex(node.range[0]).line;
  throw new Error(`${context.id} reported a diagnostic without a location`);
};

// Oxlint's context getters read per-file state, not `this`, so a context
// derived from it sees the same file, options and settings; only `report`
// is replaced.
const scopedContext = (context: Context): Context =>
  Object.create(context, {
    report: {
      enumerable: true,
      value: (diagnostic: Diagnostic) => {
        if (
          changedLinesScopeAllows({
            settings: context.settings,
            ruleId: context.id,
            filename: context.filename,
            cwd: context.cwd,
            line: () => diagnosticLine(context, diagnostic),
            env: process.env,
            repositoryRoot: cachedRepositoryRoot,
            changedLines: cachedChangedLines,
          })
        )
          context.report(diagnostic);
      },
    },
  });

const scopedRule = (rule: Rule): Rule => {
  if ("createOnce" in rule) {
    const { create, createOnce } = rule;
    return {
      ...rule,
      createOnce: (context) => createOnce(scopedContext(context)),
      ...(create === undefined
        ? {}
        : { create: (context: Context) => create(scopedContext(context)) }),
    };
  }
  const { create } = rule;
  return { ...rule, create: (context) => create(scopedContext(context)) };
};

/**
 * The one way this package defines a plugin: every rule honours
 * `settings.stll.changedLines` (see changed-lines.ts).
 */
export const definePlugin = ({ meta, rules }: Plugin): Plugin =>
  eslintCompatPlugin({
    ...(meta === undefined ? {} : { meta }),
    rules: Object.fromEntries(
      Object.entries(rules).map(([name, rule]) => [name, scopedRule(rule)]),
    ),
  });
