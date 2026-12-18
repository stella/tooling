// Tests change the environment and validated configuration through a test
// state fixture, never directly.
//
// A test that assigns `process.env.X` or a configuration object's field
// leaves the change behind for every later test in the process, in whichever
// order a shuffled run puts them. `createTestState` (from
// `@stll/test-kit/test-state` by default) records each write and undoes it at
// the end of the test, describe block or file that made it.
//
// no-direct-test-state
//   Flagged, in test files and in files under `helperDirs`:
//     an assignment, update, `delete`, `for`-`in`/`for`-`of` target or
//       destructuring target that writes `process.env`, `Bun.env` (also
//       through `globalThis`, an import of `node:process`, `process` or
//       `bun`, an alias or a destructured `env`), a validated configuration
//       object, or a value read out of either
//     `Object.assign`, `Object.defineProperty`, `Reflect.set`,
//       `Reflect.deleteProperty` and the other reflective writes on them
//   A validated configuration object is a non-function constant exported by
//   a module that imports one of `configBuilders` (t3-env's `createEnv` by
//   default): the rule reads that module to find them. An object spread or
//   rest copy of the state owns its top-level keys; its values stay shared.
//   In a test file that calls `createTestState`:
//     a `bun:test` registration (test, describe or hook) before the fixture,
//       or a fixture created anywhere but the file's top level
//     a `bun:test` `beforeAll`: the fixture's own `beforeAll` declares
//       file-scoped setup
//     `test.concurrent`, `it.concurrent` and `describe.concurrent`
//   Not checked: preload files (`preloadFiles`), which run before any module
//   reads the environment, and other files outside test files and
//   `helperDirs`.
//
// Options (paths resolve against the directory oxlint runs in; a missing
// path is a configuration error):
//   fixtureModules  modules exporting `createTestState`: package names,
//                   matched exactly, or paths, matched by the file a
//                   relative import resolves to. Default
//                   ["@stll/test-kit/test-state"].
//   preloadFiles    files the test runner preloads. A consumer whose
//                   `bunfig.toml` lists them derives this list from it in
//                   its oxlint configuration.
//   helperDirs      directories of test helpers, checked like test files.
//   configBuilders  [{ module, name }] functions whose modules export
//                   validated configuration. Default
//                   [{ module: "@t3-oss/env-core", name: "createEnv" }].
//   pathAliases     { "<specifier prefix>": "<directory>" }, so the rule can
//                   read a configuration module imported through a path
//                   alias (`"@/api/": "./apps/api/src/"`). Relative and
//                   absolute imports need none; other bare specifiers are
//                   packages, never read.
//   Only modules inside the directory oxlint runs in are read.

import type { ESTree, Plugin, Variable } from "@oxlint/plugins";
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { parseSync } from "oxc-parser";

import { definePlugin } from "./plugin.ts";
import {
  type ConfiguredExport,
  type ConfiguredModule,
  type ImportedBinding,
  includesExport,
  includesModule,
  isPathInside,
  isRecord,
  type JsonSchema,
  moduleExportListSchema,
  type OptionScope,
  optionsRecord,
  readExistingPath,
  readModuleExportList,
  readModuleList,
  readPathList,
  resolveModuleFile,
  stringListSchema,
} from "./rule-options.ts";
import { isTestFile } from "./test-rule-utils.ts";
import {
  aliasInitializer,
  isTrustedGlobal,
  trustedGlobalName,
} from "./trusted-names.ts";
import {
  getPropertyName,
  isAstNode,
  isIdentifierReference,
  isStringLiteral,
  memberPropertyName,
  resolveImportedExpressionForEnforcement,
  resolveVariable,
  unwrapExpression,
} from "./utils.ts";
import type { AstNode, ScopeContext } from "./utils.ts";

const RULE = "no-direct-test-state";
const FIXTURE_EXPORT = "createTestState";
const BUN_TEST_MODULE = "bun:test";
const NAMESPACE_IMPORT = "*";
const DEFAULT_IMPORT = "default";

// `Bun.env` is `process.env`; either global, or its module, owns `env`.
const ENVIRONMENT_HOSTS = new Set(["process", "Bun"]);
const ENVIRONMENT_HOST_MODULES = new Set(["node:process", "process", "bun"]);
const ENVIRONMENT_EXPORT = "env";
const GLOBAL_THIS = "globalThis";
const OBJECT_BUILTIN = "Object";
const ASSIGN_METHOD = "assign";

const REGISTRATIONS = new Set([
  "beforeAll",
  "beforeEach",
  "afterEach",
  "afterAll",
  "test",
  "it",
  "describe",
]);
const FILE_SETUP = "beforeAll";
const CONCURRENT_MODIFIER = "concurrent";
const CONCURRENT_OWNERS = new Set(["test", "it", "describe"]);

// --- Options -----------------------------------------------------------------

const OPTION = {
  fixtureModules: "fixtureModules",
  preloadFiles: "preloadFiles",
  helperDirs: "helperDirs",
  configBuilders: "configBuilders",
  pathAliases: "pathAliases",
} as const;

const DEFAULT_FIXTURE_MODULE = "@stll/test-kit/test-state";
const DEFAULT_CONFIG_BUILDERS = [
  { module: "@t3-oss/env-core", name: "createEnv" },
];

const optionsSchema: JsonSchema[] = [
  {
    type: "object",
    properties: {
      [OPTION.fixtureModules]: { ...stringListSchema, minItems: 1 },
      [OPTION.preloadFiles]: stringListSchema,
      [OPTION.helperDirs]: stringListSchema,
      [OPTION.configBuilders]: moduleExportListSchema,
      [OPTION.pathAliases]: {
        type: "object",
        additionalProperties: { type: "string", minLength: 1 },
      },
    },
    additionalProperties: false,
  },
];

type PathAlias = { prefix: string; directory: string };

type TestStateOptions = {
  fixtureModules: readonly ConfiguredModule[];
  /** The first fixture module as configured, named in messages. */
  fixtureModule: string;
  preloadFiles: ReadonlySet<string>;
  helperDirs: readonly string[];
  configBuilders: readonly ConfiguredExport[];
  /** Longest prefix first, so the most specific alias wins. */
  pathAliases: readonly PathAlias[];
};

const readPathAliases = (
  scope: OptionScope,
  value: unknown,
): readonly PathAlias[] => {
  if (value === undefined) {
    return [];
  }
  if (!isRecord(value)) {
    throw new Error(
      `${scope.label} must map specifier prefixes to directories.`,
    );
  }
  return Object.entries(value)
    .map(([prefix, directory]): PathAlias => {
      if (
        prefix.length === 0 ||
        typeof directory !== "string" ||
        directory.length === 0
      ) {
        throw new Error(
          `${scope.label} must map non-empty specifier prefixes to directories.`,
        );
      }
      return {
        prefix,
        directory: readExistingPath(scope, directory, "directory"),
      };
    })
    .toSorted((left, right) => right.prefix.length - left.prefix.length);
};

const readOptions = (raw: unknown, cwd: string): TestStateOptions => {
  const options = optionsRecord(RULE, raw, Object.values(OPTION));
  const scope = (option: string): OptionScope => ({
    label: `${RULE}: \`${option}\``,
    cwd,
  });
  const fixtureValue = options[OPTION.fixtureModules];
  if (Array.isArray(fixtureValue) && fixtureValue.length === 0) {
    throw new Error(
      `${scope(OPTION.fixtureModules).label} must name at least one module.`,
    );
  }
  const fixtureModules = readModuleList(
    scope(OPTION.fixtureModules),
    fixtureValue,
    [DEFAULT_FIXTURE_MODULE],
  );
  const builders = options[OPTION.configBuilders];
  return {
    fixtureModules,
    fixtureModule: Array.isArray(fixtureValue)
      ? String(fixtureValue.at(0))
      : DEFAULT_FIXTURE_MODULE,
    preloadFiles: new Set(
      readPathList(
        scope(OPTION.preloadFiles),
        options[OPTION.preloadFiles],
        "file",
      ),
    ),
    helperDirs: readPathList(
      scope(OPTION.helperDirs),
      options[OPTION.helperDirs],
      "directory",
    ),
    configBuilders: readModuleExportList(
      scope(OPTION.configBuilders),
      builders === undefined ? DEFAULT_CONFIG_BUILDERS : builders,
    ),
    pathAliases: readPathAliases(
      scope(OPTION.pathAliases),
      options[OPTION.pathAliases],
    ),
  };
};

// Oxlint hands every file the same options; reading them checks the paths
// they name, so a run reads each distinct configuration once.
const optionsByKey = new Map<string, TestStateOptions>();

const cachedOptions = (raw: unknown, cwd: string): TestStateOptions => {
  const key = `${cwd}\0${JSON.stringify(raw) ?? ""}`;
  const cached = optionsByKey.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const options = readOptions(raw, cwd);
  optionsByKey.set(key, options);
  return options;
};

// --- Validated configuration modules ----------------------------------------

/**
 * The file a configuration import names: a relative or absolute path, or a
 * path alias, resolved to a source module inside `root`. Null for a package,
 * a data or style file, or a module outside `root`, none of which is read.
 */
export const configModuleFile = ({
  source,
  importer,
  root,
  pathAliases,
}: {
  source: string;
  importer: string;
  root: string;
  pathAliases: readonly PathAlias[];
}): string | null => {
  const alias = pathAliases.find(({ prefix }) => source.startsWith(prefix));
  let base: string | null = null;
  if (source.startsWith("./") || source.startsWith("../")) {
    base = path.resolve(path.dirname(importer), source);
  } else if (path.isAbsolute(source)) {
    base = source;
  } else if (alias !== undefined) {
    base = path.join(alias.directory, source.slice(alias.prefix.length));
  }
  // Only a source extension resolves, so `./data.json` and `./styles.css`
  // name no configuration module.
  const file = base === null ? null : resolveModuleFile(base);
  return file !== null && isPathInside(root, file) ? file : null;
};

const isFunctionValue = (node: unknown): boolean =>
  isAstNode(node) &&
  (node.type === "ArrowFunctionExpression" ||
    node.type === "FunctionExpression");

// Reads another module's export names: they are declared there, not names
// this file could shadow.
const configExportsOfFile = (
  file: string,
  builders: readonly ConfiguredExport[],
): ReadonlySet<string> => {
  const { program, errors } = parseSync(file, readFileSync(file, "utf-8"), {
    sourceType: "module",
    range: true,
  });
  if (errors.length > 0) {
    throw new Error(
      `${RULE}: Cannot parse ${file} to find its validated configuration exports`,
    );
  }
  const buildsConfig = program.body.some(
    (statement) =>
      statement.type === "ImportDeclaration" &&
      statement.importKind !== "type" &&
      statement.specifiers.some(
        (specifier) =>
          specifier.type === "ImportSpecifier" &&
          specifier.importKind !== "type" &&
          includesExport(
            builders,
            {
              source: statement.source.value,
              imported: getPropertyName(specifier.imported) ?? "",
            },
            file,
          ),
      ),
  );
  if (!buildsConfig) {
    return new Set();
  }
  const objects = new Set<string>();
  const exported = new Map<string, string>();
  for (const statement of program.body) {
    const declaration =
      statement.type === "ExportNamedDeclaration"
        ? statement.declaration
        : statement;
    if (declaration?.type === "VariableDeclaration") {
      for (const { id, init } of declaration.declarations) {
        if (id.type === "Identifier" && !isFunctionValue(init)) {
          objects.add(id.name);
          if (statement.type === "ExportNamedDeclaration") {
            exported.set(id.name, id.name);
          }
        }
      }
    }
    if (statement.type === "ExportNamedDeclaration" && !statement.source) {
      for (const specifier of statement.specifiers) {
        const local = getPropertyName(specifier.local);
        const name = getPropertyName(specifier.exported);
        if (local !== null && name !== null) {
          exported.set(name, local);
        }
      }
    }
  }
  return new Set(
    [...exported]
      .filter(([, local]) => objects.has(local))
      .map(([name]) => name),
  );
};

// A persistent lint process sees files change: an entry holds while the
// file's size and modification time do.
const configExportsByFile = new Map<
  string,
  { size: number; mtimeMs: number; exports: ReadonlySet<string> }
>();

/** The validated configuration objects the module `file` exports. */
export const configExportsOf = (
  file: string,
  builders: readonly ConfiguredExport[],
): ReadonlySet<string> => {
  const { size, mtimeMs } = statSync(file);
  const key = `${file}\0${JSON.stringify(builders)}`;
  const cached = configExportsByFile.get(key);
  if (cached?.size === size && cached.mtimeMs === mtimeMs) {
    return cached.exports;
  }
  const exports = configExportsOfFile(file, builders);
  configExportsByFile.set(key, { size, mtimeMs, exports });
  return exports;
};

// --- State provenance --------------------------------------------------------

type Provenance = "state" | "copy";

type BindingSource = {
  expression: unknown;
  /** Property names from `expression` to the binding; null for an array slot. */
  keys: readonly (string | null)[];
  /**
   * `alias` binds the value at `keys` itself; `copy` (an object rest) binds a
   * fresh object holding that value's own properties, whose values it shares.
   */
  binding: "alias" | "copy";
};

/**
 * What a binding identifier takes its value from: a default on the way out of
 * its pattern, then the declaration's or assignment's right-hand side. A
 * parameter without a default, a loop target or a catch binding has none.
 */
const bindingSources = (identifier: ESTree.Node): BindingSource[] => {
  const sources: BindingSource[] = [];
  const keys: (string | null)[] = [];
  let binding: BindingSource["binding"] = "alias";
  let node: ESTree.Node = identifier;
  for (let parent = node.parent; parent !== null; parent = node.parent) {
    if (parent.type === "AssignmentPattern") {
      if (parent.left === node) {
        sources.push({ expression: parent.right, keys: [...keys], binding });
      }
    } else if (parent.type === "Property" && parent.value === node) {
      keys.unshift(getPropertyName(parent.key));
    } else if (parent.type === "ArrayPattern") {
      keys.unshift(null);
    } else if (parent.type === "RestElement") {
      // An array rest still holds the source's elements; an object rest
      // copies the source object's remaining properties.
      if (parent.parent.type === "ObjectPattern") {
        binding = "copy";
      }
    } else if (parent.type === "VariableDeclarator") {
      return parent.id === node
        ? [...sources, { expression: parent.init, keys, binding }]
        : sources;
    } else if (parent.type === "AssignmentExpression") {
      return parent.left === node
        ? [...sources, { expression: parent.right, keys, binding }]
        : sources;
    } else if (parent.type !== "ObjectPattern") {
      return sources;
    }
    node = parent;
  }
  return sources;
};

/** Every value a variable is declared or later assigned with. */
const sourcesOf = (variable: Variable): BindingSource[] =>
  [
    ...variable.identifiers,
    ...variable.references
      .filter((reference) => reference.isWrite())
      .map((reference) => reference.identifier),
  ].flatMap((binding) => bindingSources(binding));

// The variable a reference resolves to when the file declares it: null for a
// global, which trusted-names.ts decides on.
const localVariable = (
  context: ScopeContext,
  node: unknown,
): Variable | null => {
  if (!isIdentifierReference(node)) {
    return null;
  }
  const variable = resolveVariable(context, node);
  return variable === null || variable.defs.length === 0 ? null : variable;
};

/** The module `import("x")` or `await import("x")` loads. */
const dynamicImportSource = (node: unknown): string | null => {
  const expression = unwrapExpression(node);
  if (expression?.type === "AwaitExpression") {
    return dynamicImportSource(expression.argument);
  }
  return expression?.type === "ImportExpression" &&
    isStringLiteral(expression.source)
    ? expression.source.value
    : null;
};

type StateLookup = {
  context: ScopeContext;
  importer: string;
  root: string;
  options: TestStateOptions;
};

const createStateResolver = (lookup: () => StateLookup) => {
  const context = (): ScopeContext => lookup().context;

  /** The module namespace an expression is, loaded statically or not. */
  const namespaceSource = (input: unknown): string | null => {
    const loaded = dynamicImportSource(input);
    if (loaded !== null) {
      return loaded;
    }
    const alias = aliasInitializer(context(), input);
    const aliased = alias === null ? null : dynamicImportSource(alias);
    if (aliased !== null) {
      return aliased;
    }
    const binding = resolveImportedExpressionForEnforcement(context(), input);
    return binding?.imported === NAMESPACE_IMPORT ? binding.source : null;
  };

  /** The module export an expression is, through static or dynamic imports. */
  const importedBinding = (input: unknown): ImportedBinding | null => {
    const node = unwrapExpression(input);
    if (node?.type === "MemberExpression") {
      const source = namespaceSource(node.object);
      const imported = memberPropertyName(node);
      if (source !== null && imported !== null) {
        return { source, imported };
      }
    }
    return resolveImportedExpressionForEnforcement(context(), node);
  };

  const isStateExport = ({ source, imported }: ImportedBinding): boolean => {
    if (
      imported === ENVIRONMENT_EXPORT &&
      ENVIRONMENT_HOST_MODULES.has(source)
    ) {
      return true;
    }
    const { importer, root, options } = lookup();
    const file = configModuleFile({
      source,
      importer,
      root,
      pathAliases: options.pathAliases,
    });
    return (
      file !== null &&
      configExportsOf(file, options.configBuilders).has(imported)
    );
  };

  /** `Object.assign`, `Reflect.set` and the like, through stable aliases. */
  const builtinCall = (input: unknown) => {
    let callee = unwrapExpression(input);
    const seen = new Set<unknown>();
    while (isIdentifierReference(callee) && !seen.has(callee)) {
      seen.add(callee);
      const initializer = aliasInitializer(context(), callee);
      if (initializer === null) {
        break;
      }
      callee = unwrapExpression(initializer);
    }
    if (callee?.type !== "MemberExpression") {
      return null;
    }
    const owner = trustedGlobalName(context(), callee.object);
    return owner === null
      ? null
      : { owner, method: memberPropertyName(callee) };
  };

  const isEnvironmentHost = (
    input: unknown,
    seen = new Set<Variable>(),
  ): boolean => {
    const node = unwrapExpression(input);
    const binding = resolveImportedExpressionForEnforcement(context(), node);
    if (
      binding !== null &&
      ENVIRONMENT_HOST_MODULES.has(binding.source) &&
      (binding.imported === DEFAULT_IMPORT ||
        binding.imported === NAMESPACE_IMPORT)
    ) {
      return true;
    }
    if (isIdentifierReference(node)) {
      const global = trustedGlobalName(context(), node);
      if (global !== null) {
        return ENVIRONMENT_HOSTS.has(global);
      }
      const variable = localVariable(context(), node);
      if (variable === null || seen.has(variable)) {
        return false;
      }
      seen.add(variable);
      return sourcesOf(variable).some(
        ({ expression, keys }) =>
          keys.length === 0 && isEnvironmentHost(expression, new Set(seen)),
      );
    }
    const property = memberPropertyName(node);
    return (
      node?.type === "MemberExpression" &&
      property !== null &&
      ENVIRONMENT_HOSTS.has(property) &&
      isTrustedGlobal(context(), node.object, GLOBAL_THIS)
    );
  };

  /**
   * What a value is to the test-state check: the shared state itself (the
   * parsed configuration, `process.env`, or any value read out of them), a
   * shallow copy of it (an object rest), whose own top-level keys are its own
   * while its values stay shared, or neither (null).
   */
  const provenanceOf = (
    input: unknown,
    seen = new Set<Variable>(),
  ): Provenance | null => {
    const node = unwrapExpression(input);
    const binding = importedBinding(node);
    if (binding !== null && isStateExport(binding)) {
      return "state";
    }
    if (node?.type === "MemberExpression") {
      if (
        memberPropertyName(node) === ENVIRONMENT_EXPORT &&
        isEnvironmentHost(node.object)
      ) {
        return "state";
      }
      // A property of the state, or of a copy of it, is a shared value.
      return provenanceOf(node.object, new Set(seen)) === null ? null : "state";
    }
    if (node?.type === "ObjectExpression" && Array.isArray(node.properties)) {
      // A fresh object: its own keys are its own, the values it spreads or
      // holds stay shared, exactly like an object rest.
      const held = node.properties.map((property) =>
        isAstNode(property)
          ? provenanceOf(property.argument ?? property.value, new Set(seen))
          : null,
      );
      return held.some((value) => value !== null) ? "copy" : null;
    }
    if (node?.type === "CallExpression" && Array.isArray(node.arguments)) {
      const call = builtinCall(node.callee);
      if (call?.owner !== OBJECT_BUILTIN || call.method !== ASSIGN_METHOD) {
        return null;
      }
      // `Object.assign` returns its target, now holding the sources' values.
      const [target, ...values] = node.arguments.map((argument) =>
        provenanceOf(argument, new Set(seen)),
      );
      if (target === "state") {
        return "state";
      }
      return [target, ...values].some((value) => value !== null)
        ? "copy"
        : null;
    }
    const variable = localVariable(context(), node);
    if (variable === null || seen.has(variable)) {
      return null;
    }
    seen.add(variable);
    const found = new Set(
      sourcesOf(variable).map(({ expression, keys, binding: bound }) => {
        const key = keys.at(0);
        const namespace =
          typeof key === "string" ? namespaceSource(expression) : null;
        const read =
          (key === ENVIRONMENT_EXPORT && isEnvironmentHost(expression)) ||
          (namespace !== null &&
            typeof key === "string" &&
            isStateExport({ source: namespace, imported: key }))
            ? "state"
            : provenanceOf(expression, new Set(seen));
        // The value at `keys` is the source itself, or a value read out of it.
        const value = keys.length === 0 || read === null ? read : "state";
        return value !== null && bound === "copy" ? "copy" : value;
      }),
    );
    if (found.has("state")) {
      return "state";
    }
    return found.has("copy") ? "copy" : null;
  };

  const isState = (input: unknown) => provenanceOf(input) === "state";

  return { builtinCall, importedBinding, isEnvironmentHost, isState };
};

/** The `bun:test` registration a call's callee reaches, through modifiers. */
const testRegistration = (
  context: ScopeContext,
  input: unknown,
): string | null => {
  let callee = unwrapExpression(input);
  while (callee?.type === "MemberExpression") {
    if (
      resolveImportedExpressionForEnforcement(context, callee)?.source ===
      BUN_TEST_MODULE
    ) {
      break;
    }
    callee = unwrapExpression(callee.object);
  }
  const binding = resolveImportedExpressionForEnforcement(context, callee);
  return binding?.source === BUN_TEST_MODULE &&
    REGISTRATIONS.has(binding.imported)
    ? binding.imported
    : null;
};

const REFLECTIVE_WRITES: ReadonlyMap<string, ReadonlySet<string>> = new Map([
  [
    OBJECT_BUILTIN,
    new Set([
      ASSIGN_METHOD,
      "defineProperty",
      "defineProperties",
      "setPrototypeOf",
      "freeze",
      "seal",
      "preventExtensions",
    ]),
  ],
  [
    "Reflect",
    new Set([
      "set",
      "deleteProperty",
      "defineProperty",
      "setPrototypeOf",
      "preventExtensions",
    ]),
  ],
]);

const isReflectiveWrite = (owner: string, method: string | null) =>
  method !== null && REFLECTIVE_WRITES.get(owner)?.has(method) === true;

const isProgram = (node: unknown) => isAstNode(node) && node.type === "Program";

const plugin: Plugin = definePlugin({
  meta: { name: RULE },
  rules: {
    [RULE]: {
      meta: {
        type: "problem",
        schema: optionsSchema,
        messages: {
          mutation:
            "Use createTestState from {{fixture}} to change the test environment or validated configuration; it undoes each change at the end of the test, describe block or file that made it.",
          concurrent:
            "Files using createTestState must run their tests serially: concurrent tests share the environment and validated configuration.",
          registration:
            "Call createTestState at the test file's top level before any test, describe or hook, so its cleanup runs before their setup.",
          fileSetup:
            "Use the fixture's beforeAll method for file-scoped setup: a plain beforeAll hook cannot tell the fixture which scope to restore.",
        },
      },
      createOnce(context) {
        let lookup: StateLookup | null = null;
        const currentLookup = (): StateLookup => {
          if (lookup === null) {
            throw new Error(`${RULE}: a visitor ran before the file's setup`);
          }
          return lookup;
        };
        let testFile = false;
        let mutations: AstNode[] = [];
        let hasFixture = false;
        let concurrent: AstNode[] = [];
        let earlyRegistrations: AstNode[] = [];
        let fileSetup: AstNode[] = [];
        let nestedFixtures: AstNode[] = [];

        const { builtinCall, importedBinding, isEnvironmentHost, isState } =
          createStateResolver(currentLookup);

        const mutates = (input: unknown): boolean => {
          const node = unwrapExpression(input);
          if (node?.type === "MemberExpression") {
            // The target is state through its object, or it is an
            // environment host's `env` itself (`process.env = {}`).
            return (
              isState(node.object) ||
              (memberPropertyName(node) === ENVIRONMENT_EXPORT &&
                isEnvironmentHost(node.object))
            );
          }
          if (
            node?.type === "ObjectPattern" &&
            Array.isArray(node.properties)
          ) {
            return node.properties.some(
              (property) =>
                isAstNode(property) &&
                mutates(property.value ?? property.argument),
            );
          }
          if (node?.type === "ArrayPattern" && Array.isArray(node.elements)) {
            return node.elements.some(mutates);
          }
          if (node?.type === "AssignmentPattern") {
            return mutates(node.left);
          }
          return false;
        };

        const recordMutation = (node: AstNode, target: unknown) => {
          if (mutates(target)) {
            mutations.push(node);
          }
        };

        return {
          before() {
            const options = cachedOptions(context.options.at(0), context.cwd);
            const filename = context.filename;
            testFile = isTestFile(context);
            // Decided before any visitor, so an ineligible file resolves no
            // imports and reads no other module.
            if (
              !testFile &&
              (!options.helperDirs.some((directory) =>
                isPathInside(directory, filename),
              ) ||
                options.preloadFiles.has(filename))
            ) {
              return false;
            }
            lookup = {
              context,
              importer: filename,
              root: context.cwd,
              options,
            };
            mutations = [];
            hasFixture = false;
            concurrent = [];
            earlyRegistrations = [];
            fileSetup = [];
            nestedFixtures = [];
            return true;
          },
          AssignmentExpression(node) {
            if (isAstNode(node)) recordMutation(node, node.left);
          },
          ForOfStatement(node) {
            if (isAstNode(node)) recordMutation(node, node.left);
          },
          ForInStatement(node) {
            if (isAstNode(node)) recordMutation(node, node.left);
          },
          UpdateExpression(node) {
            if (isAstNode(node)) recordMutation(node, node.argument);
          },
          UnaryExpression(node) {
            if (isAstNode(node) && node.operator === "delete") {
              recordMutation(node, node.argument);
            }
          },
          CallExpression(node) {
            if (!isAstNode(node)) {
              return;
            }
            const registration = testRegistration(context, node.callee);
            if (registration !== null) {
              if (!hasFixture) {
                earlyRegistrations.push(node);
              }
              if (registration === FILE_SETUP) {
                fileSetup.push(node);
              }
            }
            const imported = importedBinding(node.callee);
            if (
              imported?.imported === FIXTURE_EXPORT &&
              includesModule(
                currentLookup().options.fixtureModules,
                imported.source,
                currentLookup().importer,
              )
            ) {
              hasFixture = true;
              const parent = isAstNode(node.parent) ? node.parent : null;
              const statement =
                parent?.type === "VariableDeclarator" ? parent.parent : parent;
              if (!isAstNode(statement) || !isProgram(statement.parent)) {
                nestedFixtures.push(node);
              }
            }
            const call = builtinCall(node.callee);
            if (
              call !== null &&
              isReflectiveWrite(call.owner, call.method) &&
              Array.isArray(node.arguments) &&
              isState(node.arguments.at(0))
            ) {
              mutations.push(node);
            }
          },
          MemberExpression(node) {
            if (
              !isAstNode(node) ||
              memberPropertyName(node) !== CONCURRENT_MODIFIER
            ) {
              return;
            }
            const binding = resolveImportedExpressionForEnforcement(
              context,
              node.object,
            );
            if (
              binding?.source === BUN_TEST_MODULE &&
              CONCURRENT_OWNERS.has(binding.imported)
            ) {
              concurrent.push(node);
            }
          },
          "Program:exit"() {
            for (const mutation of mutations) {
              context.report({
                node: mutation,
                messageId: "mutation",
                data: { fixture: currentLookup().options.fixtureModule },
              });
            }
            if (!testFile || !hasFixture) {
              return;
            }
            for (const registration of [
              ...earlyRegistrations,
              ...nestedFixtures,
            ]) {
              context.report({ node: registration, messageId: "registration" });
            }
            for (const setup of fileSetup) {
              context.report({ node: setup, messageId: "fileSetup" });
            }
            for (const member of concurrent) {
              context.report({ node: member, messageId: "concurrent" });
            }
          },
        };
      },
    },
  },
});

export default plugin;
