// Probe for src/trusted-names.test.ts: each line after an `evasion:` comment
// reads a name or resolves a binding outside the owners in a way an earlier,
// text-based guard missed. The guard must report every one.

import type { ScopeContext } from "../src/utils.ts";
import {
  getCalleeName,
  getPropertyName,
  isIdentifier,
  resolveVariable,
  stableInitializer,
} from "../src/utils.ts";

declare const context: ScopeContext;
declare const node: { name: string; type: "Identifier"; range: [0, 1] };
declare const variable: Parameters<typeof stableInitializer>[0];

const GLOBAL_THIS = "globalThis";
const NAMES = new Set(["process", "Boolean"]);

export const probes = (): unknown[] => [
  // evasion: a constant on the right-hand side
  node.name === GLOBAL_THIS,
  // evasion: a Yoda comparison
  "process" === node.name,
  // evasion: Set.has
  NAMES.has(node.name),
  // evasion: a computed member
  node["name"], // oxlint-disable-line typescript/dot-notation -- the computed form is the probe
  // evasion: Reflect.get
  Reflect.get(node, "name"),
  // evasion: a name-comparing helper
  isIdentifier(node, "process"),
  // evasion: property-name helper on a reference
  getPropertyName(node),
  // evasion: a direct scope lookup
  context.sourceCode.getScope(node),
  // evasion: a direct initializer lookup
  stableInitializer(variable),
  // evasion: a direct binding lookup
  resolveVariable(context, node),
  // evasion: an unreviewed utils helper
  getCalleeName,
];

export const switchProbe = (): boolean => {
  // evasion: a switch over the name
  switch (node.name) {
    case "process":
      return true;
    default:
      return false;
  }
};

export const destructuringProbe = (): string => {
  // evasion: destructuring
  const { name } = node;
  return name;
};
