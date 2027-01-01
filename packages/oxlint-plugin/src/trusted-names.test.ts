import { describe, expect, test } from "bun:test";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseSync } from "oxc-parser";

// The rules trust a few names (`process`, `undefined`, `Boolean`,
// `globalThis`, `Promise`, `setTimeout`, `Bun`, test function roots) only
// when they are undeclared globals or the right imports. trusted-names.ts
// makes that decision; a name read anywhere else could be shadowed by a
// local, a parameter or an import. This check parses each rule source and
// fails on every other way to read an identifier's name or resolve a binding.

// Functions of each rule that may still read names and resolve bindings. None
// decides that a name is a global or a framework export.
const OWNERS = {
  // Spies, module mocks and retrying queries are matched by the name they
  // are declared under; matching a query by name only reports more.
  "bun-test-hygiene.ts": ["bindingName"],
  // Fake-timer installs and restores are matched through trusted references
  // (imports, globals, and locals that alias them).
  "fake-timers.ts": [],
  // Calls on `jest` and `vi` are matched through fake-timers.ts.
  "no-dropped-fake-timers.ts": [],
  // Module mocks are matched through trusted references.
  "no-internal-module-mock.ts": [],
  // Locals are followed to the values they are declared and assigned with;
  // another module's exports are read by their declared names.
  "no-direct-test-state.ts": ["localVariable", "configExportsOfFile"],
  // Locals are followed to the values written to them; a declaration's
  // pattern is matched to its binding by node, not by name.
  "no-wall-clock-bound.ts": ["writtenValues"],
  // Loop counters and labels are matched by name; local functions,
  // parameters and destructured fixtures are followed to their declaration.
  "test-timing.ts": [
    "bindingName",
    "declaredBinding",
    "localFunction",
    "parameterPosition",
  ],
} as const satisfies Record<string, readonly string[]>;
type RuleFile = keyof typeof OWNERS;

// Binding resolution: only the owners may call these.
const OWNER_ONLY = new Set([
  "resolveVariable",
  "stableInitializer",
  "getScope",
]);

// The `./utils.ts` exports the rule may use, and why each is safe.
const UTILS_WITHOUT_NAMES = new Set([
  "EXPRESSION_WRAPPER_TYPES",
  "FUNCTION_NODE_TYPES",
  "isAstNode",
  "isSourceComment",
  "isStringLiteral",
  "lineEndOf",
  "lineStartOf",
  "NAMESPACE_IMPORT",
  "staticStringValue",
  "unwrapExpression",
]);
const UTILS_REVIEWED = new Map([
  // Its name argument compares a reference name, so only the one-argument
  // shape check is allowed.
  ["isIdentifier", "one argument only"],
  ["isIdentifierReference", "shape check"],
  // A member's property name cannot be shadowed.
  ["memberPropertyName", "property names"],
  ["objectPropertyName", "static property keys"],
  // Allowed on property keys and import specifiers only.
  ["getPropertyName", "keys only"],
  // Trusts an import by its declaration's source, never by name.
  ["resolveImportedExpressionForEnforcement", "declarations"],
]);
const KEY_PROPERTIES = new Set(["key", "imported", "property"]);

type Node = { type: string; start: number; end: number } & Record<
  string,
  unknown
>;

const isNode = (value: unknown): value is Node =>
  typeof value === "object" &&
  value !== null &&
  "type" in value &&
  typeof value.type === "string";

const children = (node: Node): Node[] =>
  Object.entries(node).flatMap(([key, value]) => {
    if (key === "parent") return [];
    if (Array.isArray(value)) return value.filter(isNode);
    return isNode(value) ? [value] : [];
  });

const walk = (node: Node, visit: (node: Node, ancestors: Node[]) => void) => {
  const stack: [Node, Node[]][] = [[node, []]];
  for (let entry = stack.pop(); entry !== undefined; entry = stack.pop()) {
    const [current, ancestors] = entry;
    visit(current, ancestors);
    for (const child of children(current))
      stack.push([child, [...ancestors, current]]);
  }
};

const parse = (filename: string, source: string): Node => {
  const result = parseSync(filename, source);
  expect(result.errors).toEqual([]);
  const program: unknown = result.program;
  if (!isNode(program)) throw new Error(`${filename} did not parse`);
  return program;
};

const identifierName = (node: unknown): string | null =>
  isNode(node) && node.type === "Identifier" && typeof node.name === "string"
    ? node.name
    : null;

const isNameLiteral = (node: unknown): boolean => {
  if (!isNode(node)) return false;
  if (node.type === "Literal") return node.value === "name";
  if (
    node.type !== "TemplateLiteral" ||
    !Array.isArray(node.expressions) ||
    node.expressions.length > 0 ||
    !Array.isArray(node.quasis)
  )
    return false;
  const quasi: unknown = node.quasis[0];
  return (
    isNode(quasi) &&
    typeof quasi.value === "object" &&
    quasi.value !== null &&
    "cooked" in quasi.value &&
    quasi.value.cooked === "name"
  );
};

// The top-level `const name = ...` declaration a node sits in.
const topLevelName = (ancestors: Node[]): string | null => {
  const exported = ancestors[1]?.type === "ExportNamedDeclaration" ? 1 : 0;
  const declarator = ancestors[2 + exported];
  return ancestors[0]?.type === "Program" &&
    declarator?.type === "VariableDeclarator"
    ? identifierName(declarator.id)
    : null;
};

type Violation = { line: number; shape: string };

const lineOf = (source: string, offset: number) =>
  source.slice(0, offset).split("\n").length;

/** Every name read or binding lookup outside the owners. */
const nameTrustViolations = (
  filename: string,
  source: string,
  owners: readonly string[],
): Violation[] => {
  const violations: Violation[] = [];
  const report = (node: Node, shape: string) =>
    violations.push({ line: lineOf(source, node.start), shape });
  const program = parse(filename, source);
  const unreviewed = new Set<string>();
  walk(program, (node) => {
    if (
      node.type !== "ImportDeclaration" ||
      node.importKind === "type" ||
      !isNode(node.source) ||
      typeof node.source.value !== "string" ||
      !node.source.value.endsWith("/utils.ts")
    )
      return;
    for (const specifier of children(node)) {
      const imported = identifierName(specifier.imported);
      const local = identifierName(specifier.local);
      if (
        specifier.type === "ImportSpecifier" &&
        specifier.importKind !== "type" &&
        imported !== null &&
        local !== null &&
        !OWNER_ONLY.has(imported) &&
        !UTILS_WITHOUT_NAMES.has(imported) &&
        !UTILS_REVIEWED.has(imported)
      )
        unreviewed.add(local);
    }
  });
  walk(program, (node, ancestors) => {
    const owner = topLevelName(ancestors);
    if (owner !== null && owners.includes(owner)) return;
    const parent = ancestors.at(-1);
    if (ancestors.some((ancestor) => ancestor.type === "ImportDeclaration"))
      return;
    if (
      node.type === "MemberExpression" &&
      ((node.computed !== true && identifierName(node.property) === "name") ||
        (node.computed === true && isNameLiteral(node.property)))
    )
      report(node, "name read");
    if (
      node.type === "Property" &&
      parent?.type === "ObjectPattern" &&
      (identifierName(node.key) === "name" || isNameLiteral(node.key))
    )
      report(node, "name destructured");
    if (isNameLiteral(node) && parent?.type !== "MemberExpression")
      report(node, "name string");
    const name = identifierName(node);
    if (name !== null && OWNER_ONLY.has(name))
      report(node, `${name} outside owners`);
    if (name !== null && unreviewed.has(name))
      report(node, `unreviewed utils helper ${name}`);
    if (node.type === "CallExpression" && Array.isArray(node.arguments)) {
      const callee = identifierName(node.callee);
      if (callee === "isIdentifier" && node.arguments.length > 1)
        report(node, "isIdentifier with a name");
      const argument: unknown = node.arguments[0];
      if (
        callee === "getPropertyName" &&
        !(
          isNode(argument) &&
          argument.type === "MemberExpression" &&
          KEY_PROPERTIES.has(identifierName(argument.property) ?? "")
        )
      )
        report(node, "getPropertyName on a reference");
    }
  });
  return violations.toSorted((a, b) => a.line - b.line);
};

const sourceOf = (relative: string) =>
  Bun.file(path.join(import.meta.dir, relative)).text();

// Top-level utils functions that read an identifier's name or resolve a
// binding, directly or through another one. A one-argument `isIdentifier`
// call is a shape check and does not count.
const utilsNameReaders = (source: string): Set<string> => {
  const direct = new Set<string>();
  const calls = new Map<string, Set<string>>();
  walk(parse("utils.ts", source), (node, ancestors) => {
    const owner = topLevelName(ancestors);
    if (owner === null) return;
    const callsOf = calls.get(owner) ?? new Set<string>();
    calls.set(owner, callsOf);
    if (
      (node.type === "MemberExpression" &&
        identifierName(node.property) === "name") ||
      identifierName(node) === "getScope"
    )
      direct.add(owner);
    if (node.type === "CallExpression" && Array.isArray(node.arguments)) {
      const callee = identifierName(node.callee);
      if (
        callee !== null &&
        !(callee === "isIdentifier" && node.arguments.length === 1)
      )
        callsOf.add(callee);
    }
  });
  const readers = new Set(direct);
  for (let grew = true; grew;) {
    grew = false;
    for (const [owner, callees] of calls)
      if (!readers.has(owner) && [...callees].some((c) => readers.has(c))) {
        readers.add(owner);
        grew = true;
      }
  }
  return readers;
};

const RULE_FILES = Object.keys(OWNERS).filter(
  (file): file is RuleFile => file in OWNERS,
);

describe("names the rules trust", () => {
  test.each(RULE_FILES)(
    "%s reads names only through the owners",
    async (file) => {
      expect(
        nameTrustViolations(file, await sourceOf(file), OWNERS[file]),
      ).toEqual([]);
    },
  );

  test("the utils it may use without review read no names", async () => {
    const readers = utilsNameReaders(await sourceOf("utils.ts"));
    expect(
      [...UTILS_WITHOUT_NAMES].filter((name) => readers.has(name)),
    ).toEqual([]);
    expect(readers.has("resolveVariable")).toBe(true);
  });

  test("every evasion shape in the probe fixture is reported", async () => {
    const source = await sourceOf(
      "../fixtures/trusted-names-evasions.fixture.ts",
    );
    const expected = source
      .split("\n")
      .flatMap((line, index) =>
        line.includes("// evasion:") ? [index + 2] : [],
      );
    const reported = new Set(
      nameTrustViolations("evasions.ts", source, []).map(({ line }) => line),
    );
    expect(expected.length).toBeGreaterThan(10);
    expect(expected.filter((line) => !reported.has(line))).toEqual([]);
  });
});

// The binding-resolution primitives. Rule modules resolve names through
// trusted-names.ts; the modules below still call a primitive directly and
// may only lose entries. A module that starts using one is a new private
// resolver: extend trusted-names.ts instead.
const RESOLVER_PRIMITIVES = [
  "getScope",
  "resolveImportedExpressionForEnforcement",
  "resolveVariable",
  "stableInitializer",
] as const;
const RESOLVER_OWNERS = new Set(["trusted-names.ts", "utils.ts"]);
const PRIMITIVE_USERS = {
  "bun-test-hygiene.ts": ["resolveImportedExpressionForEnforcement"],
  "no-checkout-writes-in-tests.ts": ["getScope"],
  "no-direct-test-state.ts": [
    "resolveImportedExpressionForEnforcement",
    "resolveVariable",
  ],
  "no-real-network-in-tests.ts": ["getScope"],
  "no-unsafe-inner-html.ts": ["getScope"],
  "no-unseeded-random-in-tests.ts": ["getScope"],
  "no-wall-clock-bound.ts": ["resolveVariable", "stableInitializer"],
  "no-wall-clock-in-tests.ts": ["getScope"],
  "test-rule-utils.ts": ["getScope"],
  "test-timing.ts": [
    "resolveImportedExpressionForEnforcement",
    "resolveVariable",
  ],
};

// Identifier names a module mentions outside comments and strings.
const mentionedNames = (file: string): Set<string> => {
  const source = readFileSync(file, "utf8");
  const { program } = parseSync(file, source);
  const names = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (typeof value !== "object" || value === null) return;
    if (
      "type" in value &&
      (value.type === "Identifier" || value.type === "IdentifierName") &&
      "name" in value &&
      typeof value.name === "string"
    ) {
      names.add(value.name);
    }
    for (const child of Object.values(value)) visit(child);
  };
  visit(program);
  return names;
};

test("only the listed modules use a binding-resolution primitive", () => {
  const sourceDir = import.meta.dir;
  const users: Record<string, string[]> = {};
  for (const name of readdirSync(sourceDir).toSorted((left, right) =>
    left.localeCompare(right),
  )) {
    if (
      !name.endsWith(".ts") ||
      name.endsWith(".test.ts") ||
      RESOLVER_OWNERS.has(name)
    )
      continue;
    const mentioned = mentionedNames(path.join(sourceDir, name));
    const used = RESOLVER_PRIMITIVES.filter((primitive) =>
      mentioned.has(primitive),
    );
    if (used.length > 0) users[name] = used;
  }
  expect(users).toEqual(PRIMITIVE_USERS);
});
