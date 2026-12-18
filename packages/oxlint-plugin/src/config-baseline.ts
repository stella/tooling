// Reads `settings.stll.baseline` from an oxlint config file's text, without
// running it. `stll-lint-baseline check` reads the same setting at HEAD and
// at the merge base, where executing a module config would resolve its
// imports against the wrong tree; so the setting must be written where it
// can be read: a JSON config, or a module config whose default export is an
// object literal (directly, or as the first argument of a call such as
// `defineConfig({ ... })`) with `settings.stll.baseline.file` as a string
// literal. Anything computed on that path fails with what to write instead.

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
    `${file}: ${detail}. Write settings.stll.baseline.file as a string literal in the config's default export (an object literal, or the first argument of a call such as defineConfig({ ... })), so stll-lint-baseline can read it without running the config.`,
  );

const keyName = (property: Node): string | null => {
  const { key } = property;
  if (!isNode(key)) return null;
  if (property.computed !== true && key.type === "Identifier")
    return typeof key.name === "string" ? key.name : null;
  return key.type === "Literal" && typeof key.value === "string"
    ? key.value
    : null;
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
  if (
    isNode(config) &&
    config.type === "CallExpression" &&
    Array.isArray(config.arguments)
  )
    config = unwrap(config.arguments.at(0));
  if (!isNode(config) || config.type !== "ObjectExpression")
    throw literalError(file, "the default export is not an object literal");
  return config;
};

// The value at SETTING_PATH: a string, or undefined when a level is absent.
const literalSetting = (file: string, config: Node): string | undefined => {
  let current: Node = config;
  for (const [depth, key] of SETTING_PATH.entries()) {
    const where = SETTING_PATH.slice(0, depth + 1).join(".");
    const properties = Array.isArray(current.properties)
      ? current.properties
      : [];
    const matches = properties.filter(
      (property): property is Node =>
        isNode(property) &&
        property.type === "Property" &&
        keyName(property) === key,
    );
    const opaque = properties.some(
      (property) =>
        !isNode(property) ||
        property.type !== "Property" ||
        keyName(property) === null,
    );
    const property = matches.at(-1);
    if (property === undefined) {
      if (key === "file") throw literalError(file, `${where} is missing`);
      if (opaque)
        throw literalError(
          file,
          `${where} may come from a spread or computed key`,
        );
      return undefined;
    }
    if (key === "file") {
      const value = stringValue(property.value);
      if (value === null)
        throw literalError(file, `${where} is not a string literal`);
      return value;
    }
    const value = unwrap(property.value);
    if (!isNode(value) || value.type !== "ObjectExpression")
      throw literalError(file, `${where} is not an object literal`);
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
    return readBaselineSetting(isRecord(parsed) ? parsed.settings : undefined);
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
