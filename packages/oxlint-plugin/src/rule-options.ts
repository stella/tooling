// Readers for rule options. Oxlint hands a rule its options as plain JSON; a
// malformed value is a configuration error, never a silent fallback to the
// default.

import type { RuleOptionsSchema } from "@oxlint/plugins";
import { existsSync, statSync } from "node:fs";
import path from "node:path";

export type JsonSchema = Extract<RuleOptionsSchema, unknown[]>[number];

// --- Module paths --------------------------------------------------------------

const MODULE_EXTENSIONS = [
  ".ts",
  ".tsx",
  ".mts",
  ".cts",
  ".js",
  ".jsx",
  ".mjs",
  ".cjs",
] as const;

// A `.js` specifier names the TypeScript source it compiles from.
const SOURCE_FOR_OUTPUT: ReadonlyMap<string, readonly string[]> = new Map([
  [".js", [".ts", ".tsx"]],
  [".jsx", [".tsx"]],
  [".mjs", [".mts"]],
  [".cjs", [".cts"]],
]);

const isPathSpecifier = (specifier: string): boolean =>
  specifier === "." ||
  specifier === ".." ||
  specifier.startsWith("./") ||
  specifier.startsWith("../") ||
  path.isAbsolute(specifier);

const moduleCandidates = (base: string): string[] => {
  const extension = path.extname(base);
  const stem = base.slice(0, base.length - extension.length);
  const explicit = MODULE_EXTENSIONS.some((known) => known === extension)
    ? [
        base,
        ...(SOURCE_FOR_OUTPUT.get(extension) ?? []).map(
          (source) => `${stem}${source}`,
        ),
      ]
    : [];
  return [
    ...explicit,
    ...MODULE_EXTENSIONS.map((known) => `${base}${known}`),
    ...MODULE_EXTENSIONS.map((known) => path.join(base, `index${known}`)),
  ];
};

const resolvedModules = new Map<string, string | null>();

/**
 * The file an absolute module path names, after extension and index
 * resolution, or null when none exists. Cached for the process: a lint run
 * does not create the modules it imports.
 */
export const resolveModuleFile = (base: string): string | null => {
  const absolute = path.resolve(base);
  const cached = resolvedModules.get(absolute);
  if (cached !== undefined) {
    return cached;
  }
  const file = moduleCandidates(absolute).find((candidate) =>
    existsSync(candidate),
  );
  const resolved = file ?? null;
  resolvedModules.set(absolute, resolved);
  return resolved;
};

/**
 * A module an option names: a package, matched by its exact specifier, or a
 * file, matched by the path an import resolves to.
 */
export type ConfiguredModule =
  { type: "package"; specifier: string } | { type: "file"; file: string };

/** A module export named in an option. */
export type ConfiguredExport = { module: ConfiguredModule; imported: string };

/** An import as the linted file spells it. */
export type ImportedBinding = { source: string; imported: string };

/**
 * Where option paths are resolved: the working directory oxlint runs in
 * (`context.cwd`). Oxlint does not tell a rule where its configuration file is.
 */
export type OptionScope = { label: string; cwd: string };

const configuredModule = (
  { label, cwd }: OptionScope,
  value: string,
): ConfiguredModule => {
  if (!isPathSpecifier(value)) {
    return { type: "package", specifier: value };
  }
  const file = resolveModuleFile(path.resolve(cwd, value));
  if (file === null) {
    throw new Error(
      `${label}: "${value}" resolves to no file from ${cwd}. Give a path ` +
        "to an existing module, relative to the directory oxlint runs in " +
        "or absolute, or a package name.",
    );
  }
  return { type: "file", file };
};

const importMatches = (
  configured: ConfiguredModule,
  source: string,
  importer: string,
): boolean => {
  switch (configured.type) {
    case "package":
      return source === configured.specifier;
    case "file":
      return (
        isPathSpecifier(source) &&
        resolveModuleFile(path.resolve(path.dirname(importer), source)) ===
          configured.file
      );
    default:
      configured satisfies never;
      throw new Error(`unknown configured module ${String(configured)}`);
  }
};

/** Whether `source`, imported by the file `importer`, is one of `modules`. */
export const includesModule = (
  modules: readonly ConfiguredModule[],
  source: string,
  importer: string,
): boolean => modules.some((entry) => importMatches(entry, source, importer));

/** Whether `binding`, imported by the file `importer`, is one of `entries`. */
export const includesExport = (
  entries: readonly ConfiguredExport[],
  binding: ImportedBinding | null,
  importer: string,
): boolean =>
  binding !== null &&
  entries.some(
    (entry) =>
      entry.imported === binding.imported &&
      importMatches(entry.module, binding.source, importer),
  );

/** The `imported` of a default import, and the `name` that configures one. */
export const DEFAULT_EXPORT_NAME = "default";

// A default export is called under the name its import gives it, so any
// default import may bring one in.
const DEFAULT_IMPORT = /\bimport\s+[\p{L}_$][\p{L}\p{N}_$]*\s*(?:,|from\b)/u;

/**
 * Whether the file text can use one of `entries`: its export name appears
 * (imported by name, as a namespace or default-export member, or renamed in
 * the import), or, for a default export, the file has a default import or
 * spells `default` (`import { default as nap }`). A
 * prefilter built on it skips only files that cannot use an entry.
 */
export const mentionsConfiguredExport = (
  text: string,
  entries: readonly ConfiguredExport[],
): boolean =>
  entries.some(({ imported }) =>
    imported === DEFAULT_EXPORT_NAME
      ? DEFAULT_IMPORT.test(text) || text.includes(DEFAULT_EXPORT_NAME)
      : text.includes(imported),
  );

// --- Readers -------------------------------------------------------------------

export const moduleExportListSchema: JsonSchema = {
  type: "array",
  items: {
    type: "object",
    properties: {
      module: { type: "string", minLength: 1 },
      name: { type: "string", minLength: 1 },
    },
    required: ["module", "name"],
    additionalProperties: false,
  },
};

export const stringListSchema: JsonSchema = {
  type: "array",
  items: { type: "string", minLength: 1 },
};

export const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isNonEmptyString = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0;

/** The rule's single options object, with only `keys` allowed in it. */
export const optionsRecord = (
  rule: string,
  raw: unknown,
  keys: readonly string[],
): Record<string, unknown> => {
  if (raw === undefined) {
    return {};
  }
  if (!isRecord(raw)) {
    throw new Error(`${rule}: options must be an object.`);
  }
  const unknownKeys = Object.keys(raw).filter((key) => !keys.includes(key));
  if (unknownKeys.length > 0) {
    throw new Error(`${rule}: unknown option ${unknownKeys.join(", ")}.`);
  }
  return raw;
};

/** `[{ module, name }]`, each module a package name or a path. */
export const readModuleExportList = (
  scope: OptionScope,
  value: unknown,
): readonly ConfiguredExport[] => {
  const { label } = scope;
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array of { module, name } entries.`);
  }
  return value.map((entry): ConfiguredExport => {
    const source = isRecord(entry) ? entry.module : undefined;
    const imported = isRecord(entry) ? entry.name : undefined;
    if (
      !isRecord(entry) ||
      Object.keys(entry).length !== 2 ||
      !isNonEmptyString(source) ||
      !isNonEmptyString(imported)
    ) {
      throw new Error(
        `${label} entries must be { module, name } with non-empty strings.`,
      );
    }
    return { module: configuredModule(scope, source), imported };
  });
};

/** A list of modules, each a package name or a path. */
export const readModuleList = (
  scope: OptionScope,
  value: unknown,
  fallback: readonly string[],
): readonly ConfiguredModule[] => {
  if (value === undefined) {
    return fallback.map((entry) => configuredModule(scope, entry));
  }
  if (!Array.isArray(value) || !value.every(isNonEmptyString)) {
    throw new Error(`${scope.label} must be an array of non-empty strings.`);
  }
  return value.map((entry) => configuredModule(scope, entry));
};

export const readNonNegativeInteger = (
  label: string,
  value: unknown,
  fallback: number,
): number => {
  if (value === undefined) {
    return fallback;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error(`${label} must be a non-negative integer.`);
  }
  return value;
};

export type PathKind = "file" | "directory";

/**
 * A path an option names, resolved against the directory oxlint runs in. It
 * must name an existing `kind`: a typo would silently match nothing.
 */
export const readExistingPath = (
  { label, cwd }: OptionScope,
  value: string,
  kind: PathKind,
): string => {
  const resolved = path.resolve(cwd, value);
  const stats = statSync(resolved, { throwIfNoEntry: false });
  const found = kind === "file" ? stats?.isFile() : stats?.isDirectory();
  if (found !== true) {
    throw new Error(
      `${label}: "${value}" is not a ${kind} under ${cwd}. Give a path ` +
        "relative to the directory oxlint runs in, or an absolute one.",
    );
  }
  return resolved;
};

/** A list of existing paths of one kind, absolute. */
export const readPathList = (
  scope: OptionScope,
  value: unknown,
  kind: PathKind,
): readonly string[] => {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value) || !value.every(isNonEmptyString)) {
    throw new Error(`${scope.label} must be an array of non-empty strings.`);
  }
  return value.map((entry) => readExistingPath(scope, entry, kind));
};

/** Whether `file` lies inside `directory`, both absolute. */
export const isPathInside = (directory: string, file: string): boolean => {
  const relative = path.relative(directory, file);
  return (
    relative !== "" &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
};
