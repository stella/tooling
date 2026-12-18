// The one owner of fake-timer detection: which calls install fake timers for
// the test process, and which return it to real ones.
//
// A call is followed through never-reassigned aliases and destructuring to
// its trusted root (see trusted-names.ts):
//   Framework methods: `useFakeTimers`, `useRealTimers` and the other timer
//     methods on the `jest` of "bun:test" or "@jest/globals", the `vi` of
//     "bun:test" or "vitest", `vitest`'s `vitest`, or an undeclared global
//     `jest` or `vi`; also read into a local (`const { useFakeTimers } =
//     jest`).
//   Installers (`fakeTimerInstallers`, default test-kit's and sinon's
//     `useFakeTimers`) and real-timer helpers (`realTimerHelpers`, default
//     test-kit's `restoreRealTimers`): `{ module, name }` exports, called by
//     their import, as a namespace member, or as a member of the module's
//     default export (`sinon.useFakeTimers()` with `import sinon from
//     "sinon"`).
//   A `restore()` call on a never-reassigned local an installer returned
//     (`const clock = sinon.useFakeTimers(); clock.restore()`) returns to
//     real timers.

import {
  type ConfiguredExport,
  DEFAULT_EXPORT_NAME,
  includesExport,
  mentionsConfiguredExport,
  type OptionScope,
  readModuleExportList,
} from "./rule-options.ts";
import {
  aliasInitializer,
  REFERENCE_ROOT,
  resolveTrustedReference,
  type TrustedReference,
} from "./trusted-names.ts";
import {
  type AstNode,
  isAstNode,
  memberPropertyName,
  type ScopeContext,
  unwrapExpression,
} from "./utils.ts";

export const FAKE_TIMER_INSTALL = "useFakeTimers";
export const REAL_TIMER_RESTORE = "useRealTimers";
const HANDLE_RESTORE = "restore";

// The framework objects that carry the timer methods, by module, and the
// same objects as undeclared globals.
const TIMER_OWNER_EXPORTS: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  ["bun:test", new Set(["jest", "vi"])],
  ["@jest/globals", new Set(["jest"])],
  ["vitest", new Set(["vi", "vitest"])],
]);
const TIMER_OWNER_GLOBALS: ReadonlySet<string> = new Set(["jest", "vi"]);

export const FAKE_TIMER_OPTION = {
  installers: "fakeTimerInstallers",
  restorers: "realTimerHelpers",
} as const;
export type FakeTimerOption =
  (typeof FAKE_TIMER_OPTION)[keyof typeof FAKE_TIMER_OPTION];

const FAKE_TIMER_OPTION_DEFAULTS = {
  [FAKE_TIMER_OPTION.installers]: [
    { module: "@stll/test-kit", name: FAKE_TIMER_INSTALL },
    { module: "sinon", name: FAKE_TIMER_INSTALL },
  ],
  [FAKE_TIMER_OPTION.restorers]: [
    { module: "@stll/test-kit", name: "restoreRealTimers" },
  ],
} as const satisfies Record<
  FakeTimerOption,
  readonly { module: string; name: string }[]
>;

/** A fake-timer option's entries, or its default when the option is unset. */
export const readFakeTimerOption = (
  scope: OptionScope,
  option: FakeTimerOption,
  value: unknown,
): readonly ConfiguredExport[] =>
  readModuleExportList(scope, value ?? FAKE_TIMER_OPTION_DEFAULTS[option]);

/**
 * The timer method a callee calls on a test framework's `jest` or `vi`
 * (`"useRealTimers"` for `vi.useRealTimers` or a local destructured from
 * it), or null.
 */
export const timerMethod = (
  context: ScopeContext,
  callee: unknown,
): string | null => {
  const reference = resolveTrustedReference(context, callee);
  if (reference === null) {
    return null;
  }
  const { root, path } = reference;
  switch (root.type) {
    case REFERENCE_ROOT.global: {
      const [owner, method] = path;
      return path.length === 2 &&
        owner !== undefined &&
        TIMER_OWNER_GLOBALS.has(owner)
        ? (method ?? null)
        : null;
    }
    case REFERENCE_ROOT.import:
      return path.length === 1 &&
        TIMER_OWNER_EXPORTS.get(root.source)?.has(root.imported) === true
        ? (path.at(0) ?? null)
        : null;
    default:
      root satisfies never;
      throw new Error(`unknown reference root ${String(root)}`);
  }
};

// The configured export a reference calls: the import itself, or a member
// of the module's default export.
const calledExport = (reference: TrustedReference | null) => {
  if (reference?.root.type !== REFERENCE_ROOT.import) {
    return null;
  }
  const { root, path } = reference;
  const [member] = path;
  if (path.length === 0) {
    return { source: root.source, imported: root.imported };
  }
  return path.length === 1 &&
    member !== undefined &&
    root.imported === DEFAULT_EXPORT_NAME
    ? { source: root.source, imported: member }
    : null;
};

/**
 * Whether the file text can install fake timers: every install spells a
 * framework method or a configured installer (see mentionsConfiguredExport).
 */
export const mentionsFakeTimerInstall = (
  text: string,
  installers: readonly ConfiguredExport[],
): boolean =>
  text.includes(FAKE_TIMER_INSTALL) ||
  mentionsConfiguredExport(text, installers);

export type FakeTimerLookup = {
  context: ScopeContext;
  /** The linted file, against which relative imports resolve. */
  importer: string;
  installers: readonly ConfiguredExport[];
};

const isCall = (node: unknown): node is AstNode =>
  isAstNode(node) && node.type === "CallExpression";

/** Whether `call` installs fake timers for the test process. */
export const installsFakeTimers = (
  { context, importer, installers }: FakeTimerLookup,
  call: unknown,
): boolean => {
  if (!isCall(call)) {
    return false;
  }
  if (timerMethod(context, call.callee) === FAKE_TIMER_INSTALL) {
    return true;
  }
  return includesExport(
    installers,
    calledExport(resolveTrustedReference(context, call.callee)),
    importer,
  );
};

export type RealTimerLookup = FakeTimerLookup & {
  restorers: readonly ConfiguredExport[];
};

/** Whether `call` returns the test process to real timers. */
export const restoresRealTimers = (
  lookup: RealTimerLookup,
  call: unknown,
): boolean => {
  if (!isCall(call)) {
    return false;
  }
  const { context, importer, restorers } = lookup;
  if (timerMethod(context, call.callee) === REAL_TIMER_RESTORE) {
    return true;
  }
  if (
    includesExport(
      restorers,
      calledExport(resolveTrustedReference(context, call.callee)),
      importer,
    )
  ) {
    return true;
  }
  const callee = unwrapExpression(call.callee);
  return (
    isAstNode(callee) &&
    callee.type === "MemberExpression" &&
    memberPropertyName(callee) === HANDLE_RESTORE &&
    installsFakeTimers(lookup, aliasInitializer(context, callee.object))
  );
};
