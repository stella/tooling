// Reads `settings.stll.baseline` from an oxlint config file's text, without
// running it. `stll-lint-baseline check` reads the same setting at HEAD and
// at the merge base, where executing a module config would resolve its
// imports against the wrong tree; so the setting must be written where it
// can be read. The reader accepts a closed grammar and fails on anything
// else, with what to write instead:
// - A JSON config, or a module config whose default export is an object
//   literal, alone or as the one argument of `defineConfig(...)` (a name or
//   a `.defineConfig` member).
// - Every object on the `settings.stll.baseline` path has plain keys only
//   (names or string literals): no spread, computed key, method or accessor,
//   since any of them could replace a key at run time.
// - `settings.stll.baseline.file` is a string literal.
// - A config that extends others sets the baseline itself, or the setting
//   could come from a config this reader does not see.

import { parseSync } from "oxc-parser";

import { readBaselineSetting } from "./baseline.ts";
import { isRecord } from "./rule-options.ts";

type Node = { type: string } & Record<string, unknown>;

const isNode = (value: unknown): value is Node =>
  isRecord(value) && typeof value.type === "string";

const WRAPPERS: ReadonlySet<string> = new Set([
  "ParenthesizedExpression",
  "TSAsExpression",
  "TSSatisfiesExpression",
  "TSNonNullExpression",
]);

const unwrap = (value: unknown): unknown => {
  let current = value;
  while (isNode(current) && WRAPPERS.has(current.type))
    current = current.expression;
  return current;
};

const SETTING_PATH = ["settings", "stll", "baseline", "file"] as const;

const literalError = (file: string, detail: string) =>
  new Error(
    `${file}: ${detail}. Write settings.stll.baseline.file as a string literal in the config's default export (an object literal, alone or as the one argument of defineConfig(...)), with plain keys and no spread on the way, so stll-lint-baseline can read it without running the config.`,
  );

// A literal `__proto__: value` sets the object's prototype, whose properties
// the reader would not see.
const PROTO_KEY = "__proto__";

// The key of a plain `key: value` property, or null for anything a run could
// make differ: a spread, a computed key, a method, an accessor or a
// `__proto__` key.
const plainKey = (property: unknown): string | null => {
  if (
    !isNode(property) ||
    property.type !== "Property" ||
    property.computed === true ||
    property.method === true ||
    property.kind !== "init" ||
    !isNode(property.key)
  )
    return null;
  const { key } = property;
  let name: unknown = null;
  if (key.type === "Identifier") name = key.name;
  else if (key.type === "Literal") name = key.value;
  return typeof name === "string" && name !== PROTO_KEY ? name : null;
};

const DEFINE_CONFIG = "defineConfig";

// `defineConfig` or `x.defineConfig`, the one call the reader looks through.
const isDefineConfig = (callee: unknown): boolean => {
  const node = unwrap(callee);
  if (!isNode(node)) return false;
  if (node.type === "Identifier") return node.name === DEFINE_CONFIG;
  return (
    node.type === "MemberExpression" &&
    node.computed !== true &&
    isNode(node.property) &&
    node.property.type === "Identifier" &&
    node.property.name === DEFINE_CONFIG
  );
};

const stringValue = (value: unknown): string | null => {
  const node = unwrap(value);
  if (!isNode(node)) return null;
  if (node.type === "Literal")
    return typeof node.value === "string" ? node.value : null;
  if (
    node.type === "TemplateLiteral" &&
    Array.isArray(node.expressions) &&
    node.expressions.length === 0 &&
    Array.isArray(node.quasis)
  ) {
    const [quasi] = node.quasis;
    const cooked =
      isNode(quasi) && isRecord(quasi.value) ? quasi.value.cooked : null;
    return typeof cooked === "string" ? cooked : null;
  }
  return null;
};

// The default export's config object.
const defaultConfigObject = (file: string, program: Node): Node => {
  const body = Array.isArray(program.body) ? program.body : [];
  const exported = body.find(
    (statement) =>
      isNode(statement) && statement.type === "ExportDefaultDeclaration",
  );
  if (!isNode(exported))
    throw literalError(file, "the config has no default export");
  let config = unwrap(exported.declaration);
  if (isNode(config) && config.type === "CallExpression") {
    if (
      !isDefineConfig(config.callee) ||
      !Array.isArray(config.arguments) ||
      config.arguments.length !== 1
    )
      throw literalError(
        file,
        "the default export is a call other than defineConfig(...) with one argument",
      );
    config = unwrap(config.arguments[0]);
  }
  if (!isNode(config) || config.type !== "ObjectExpression")
    throw literalError(file, "the default export is not an object literal");
  return config;
};

// The plain properties of an object on the setting's path, by key; the last
// of repeated keys wins, as at run time.
const plainProperties = (
  file: string,
  object: Node,
  where: string,
): Map<string, unknown> => {
  const properties = Array.isArray(object.properties) ? object.properties : [];
  const byKey = new Map<string, unknown>();
  for (const property of properties) {
    const key = plainKey(property);
    if (key === null || !isNode(property))
      throw literalError(
        file,
        `${where} has a spread, computed key, method, accessor or __proto__ key`,
      );
    byKey.set(key, property.value);
  }
  return byKey;
};

const EXTENDS = "extends";
const CONFIG_ROOT = "the config";

const extendsError = (file: string) =>
  new Error(
    `${file} extends other configs, which may set settings.stll.baseline. Set settings.stll.baseline.file directly in ${file}, so stll-lint-baseline can read it without following extends.`,
  );

// Whether an `extends` value names any config: anything but an absent value
// or an empty array.
const extendsSome = (
  value: unknown,
  isEmptyArray: (value: unknown) => boolean,
) => value !== undefined && !isEmptyArray(value);

// The value at SETTING_PATH: a string, or undefined when a level is absent.
const literalSetting = (file: string, config: Node): string | undefined => {
  let current: Node = config;
  let topLevel: Map<string, unknown> | undefined;
  for (const [depth, key] of SETTING_PATH.entries()) {
    const where =
      depth === 0 ? CONFIG_ROOT : SETTING_PATH.slice(0, depth).join(".");
    const properties = plainProperties(file, current, where);
    topLevel ??= properties;
    const value = unwrap(properties.get(key));
    const path = SETTING_PATH.slice(0, depth + 1).join(".");
    if (value === undefined) {
      if (key === "file") throw literalError(file, `${path} is missing`);
      if (
        extendsSome(
          unwrap(topLevel.get(EXTENDS)),
          (node) =>
            isNode(node) &&
            node.type === "ArrayExpression" &&
            Array.isArray(node.elements) &&
            node.elements.length === 0,
        )
      )
        throw extendsError(file);
      return undefined;
    }
    if (key === "file") {
      const literal = stringValue(value);
      if (literal === null)
        throw literalError(file, `${path} is not a string literal`);
      return literal;
    }
    if (!isNode(value) || value.type !== "ObjectExpression")
      throw literalError(file, `${path} is not an object literal`);
    current = value;
  }
  return undefined;
};

/**
 * The baseline path a config file's text sets, or undefined when it sets
 * none. Throws when the setting cannot be read statically.
 */
export const readConfiguredBaseline = (
  file: string,
  text: string,
): string | undefined => {
  if (file.endsWith(".json")) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (error) {
      throw new Error(`${file} is not valid JSON`, { cause: error });
    }
    const setting = readBaselineSetting(
      isRecord(parsed) ? parsed.settings : undefined,
    );
    if (
      setting === undefined &&
      isRecord(parsed) &&
      extendsSome(
        parsed[EXTENDS],
        (value) => Array.isArray(value) && value.length === 0,
      )
    )
      throw extendsError(file);
    return setting;
  }
  const { program, errors } = parseSync(file, text);
  if (errors.length > 0)
    throw new Error(
      `${file} does not parse: ${errors.map(({ message }) => message).join("; ")}`,
    );
  const parsed: unknown = program;
  if (!isNode(parsed)) throw new Error(`${file} does not parse`);
  const value = literalSetting(file, defaultConfigObject(file, parsed));
  // The same validation as the runtime setting.
  return value === undefined
    ? undefined
    : readBaselineSetting({ stll: { baseline: { file: value } } });
};
