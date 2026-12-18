import {
  type Context,
  type Diagnostic,
  eslintCompatPlugin,
  type Plugin,
  type Rule,
  type Visitor,
  type VisitorWithHooks,
} from "@oxlint/plugins";

import {
  BASELINE_PROBE_ENV,
  BASELINE_PROBE_MESSAGE,
  type BaselineTally,
  baselineTally,
  readBaselineSetting,
} from "./baseline.ts";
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

type PluginRules = { pluginName: string; ruleNames: ReadonlySet<string> };

const baselineProbe = process.env[BASELINE_PROBE_ENV] === "1";

// One rule's pass over one file. Reports go through the changed-lines scope,
// then the baseline tally. `start` reads the file's baseline row and says
// whether a baseline is configured; `finish` reports a row the file no
// longer reaches.
type FileScope = { context: Context; start: () => boolean; finish: () => void };

// Oxlint's context getters read per-file state, not `this`, so a context
// derived from it sees the same file, options and settings; only `report`
// is replaced.
const fileScope = (context: Context, rules: PluginRules): FileScope => {
  let tally: BaselineTally | null = null;
  const scoped: Context = Object.create(context, {
    report: {
      enumerable: true,
      value: (diagnostic: Diagnostic) => {
        if (
          !changedLinesScopeAllows({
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
          return;
        if (tally?.accept() === true) return;
        context.report(diagnostic);
      },
    },
  });
  return {
    context: scoped,
    start: () => {
      if (baselineProbe)
        context.report({
          loc: { line: 1, column: 0 },
          message: `${BASELINE_PROBE_MESSAGE} ${readBaselineSetting(context.settings) ?? ""}`,
        });
      tally = baselineTally({
        settings: context.settings,
        ...rules,
        ruleId: context.id,
        filename: context.filename,
        repositoryRoot: cachedRepositoryRoot,
        cwd: context.cwd,
      });
      return tally !== null;
    },
    finish: () => {
      const message = tally?.stale() ?? null;
      tally = null;
      if (message === null) return;
      // A Program spans the whole file, so no disable directive can sit
      // above it; one can sit above the first statement.
      const { ast } = context.sourceCode;
      context.report({ node: ast.body.at(0) ?? ast, message });
    },
  };
};

const createPerFile = (
  create: (context: Context) => Visitor,
  context: Context,
  rules: PluginRules,
): Visitor => {
  const scope = fileScope(context, rules);
  const baselined = scope.start();
  const visitor = create(scope.context);
  if (!baselined) return visitor;
  const exit = visitor["Program:exit"];
  return {
    ...visitor,
    "Program:exit": (node) => {
      exit?.(node);
      scope.finish();
    },
  };
};

// A `before` hook that returns false skips the file and its `after` hook, so
// the baseline row of a skipped file is settled in `before`.
const createOnceWithHooks = (
  createOnce: (context: Context) => VisitorWithHooks,
  context: Context,
  rules: PluginRules,
): VisitorWithHooks => {
  const scope = fileScope(context, rules);
  const { before, after, ...visitor } = createOnce(scope.context);
  return {
    ...visitor,
    before: () => {
      scope.start();
      if (before?.() !== false) return true;
      scope.finish();
      return false;
    },
    after: () => {
      after?.();
      scope.finish();
    },
  };
};

const scopedRule = (rule: Rule, rules: PluginRules): Rule => {
  if ("createOnce" in rule) {
    const { create, createOnce } = rule;
    return {
      ...rule,
      createOnce: (context) => createOnceWithHooks(createOnce, context, rules),
      ...(create === undefined
        ? {}
        : {
            create: (context: Context) => createPerFile(create, context, rules),
          }),
    };
  }
  const { create } = rule;
  return {
    ...rule,
    create: (context) => createPerFile(create, context, rules),
  };
};

type DefinePluginOptions = {
  /** Baseline rows name rules as `<meta.name>/<rule>`. */
  meta: { name: string };
  rules: Plugin["rules"];
};

/**
 * The one way this package defines a plugin: every rule honours
 * `settings.stll.changedLines` (see changed-lines.ts) and
 * `settings.stll.baseline` (see baseline.ts).
 */
export const definePlugin = ({ meta, rules }: DefinePluginOptions): Plugin => {
  const pluginRules = {
    pluginName: meta.name,
    ruleNames: new Set(Object.keys(rules)),
  };
  return eslintCompatPlugin({
    meta,
    rules: Object.fromEntries(
      Object.entries(rules).map(([name, rule]) => [
        name,
        scopedRule(rule, pluginRules),
      ]),
    ),
  });
};
