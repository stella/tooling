type JsonNode =
  | { kind: "object"; properties: Map<string, JsonNode> }
  | { kind: "string"; start: number; end: number; value: string }
  | { kind: "other" };

export type WorkspaceVersionMismatch = {
  workspace: string;
  expected: string;
  actual: string | null;
};

export type WorkspaceVersionSyncResult = {
  text: string;
  mismatches: WorkspaceVersionMismatch[];
};

/**
 * Synchronize only workspace self-version string values in a Bun lockfile.
 *
 * Bun does not refresh these cached values when package.json versions change.
 * Re-generating the lockfile fixes them, but also needlessly rewrites the
 * resolved dependency graph. This parser finds the exact JSON string spans and
 * changes nothing else, making version-up/version-down operations reversible.
 */
export const syncWorkspaceVersions = (
  source: string,
  expectedVersions: ReadonlyMap<string, string>,
): WorkspaceVersionSyncResult => {
  let cursor = 0;

  const fail = (message: string): never => {
    throw new Error(`Invalid bun.lock at byte ${cursor}: ${message}`);
  };

  const skipTrivia = (): void => {
    while (cursor < source.length) {
      if (/\s/.test(source[cursor] ?? "")) {
        cursor += 1;
        continue;
      }
      if (source.startsWith("//", cursor)) {
        const newline = source.indexOf("\n", cursor + 2);
        cursor = newline === -1 ? source.length : newline + 1;
        continue;
      }
      if (source.startsWith("/*", cursor)) {
        const end = source.indexOf("*/", cursor + 2);
        if (end === -1) fail("unterminated block comment");
        cursor = end + 2;
        continue;
      }
      break;
    }
  };

  const parseString = (): Extract<JsonNode, { kind: "string" }> => {
    skipTrivia();
    const start = cursor;
    if (source[cursor] !== '"') fail("expected a string");
    cursor += 1;
    while (cursor < source.length) {
      const char = source[cursor];
      if (char === "\\") {
        cursor += 2;
        continue;
      }
      cursor += 1;
      if (char === '"') {
        const raw = source.slice(start, cursor);
        return {
          kind: "string",
          start,
          end: cursor,
          value: JSON.parse(raw) as string,
        };
      }
    }
    return fail("unterminated string");
  };

  const parseValue = (): JsonNode => {
    skipTrivia();
    if (source[cursor] === '"') return parseString();
    if (source[cursor] === "{") return parseObject();
    if (source[cursor] === "[") {
      cursor += 1;
      skipTrivia();
      while (source[cursor] !== "]") {
        parseValue();
        skipTrivia();
        if (source[cursor] === ",") {
          cursor += 1;
          skipTrivia();
          if (source[cursor] === "]") break;
        } else if (source[cursor] !== "]") {
          fail("expected ',' or ']' in array");
        }
      }
      if (source[cursor] !== "]") fail("unterminated array");
      cursor += 1;
      return { kind: "other" };
    }

    const start = cursor;
    while (cursor < source.length && !/[\s,}\]]/.test(source[cursor] ?? ""))
      cursor += 1;
    if (cursor === start) fail("expected a value");
    return { kind: "other" };
  };

  const parseObject = (): Extract<JsonNode, { kind: "object" }> => {
    skipTrivia();
    if (source[cursor] !== "{") fail("expected an object");
    cursor += 1;
    const properties = new Map<string, JsonNode>();
    skipTrivia();
    while (source[cursor] !== "}") {
      const key = parseString().value;
      skipTrivia();
      if (source[cursor] !== ":") fail("expected ':' after object key");
      cursor += 1;
      properties.set(key, parseValue());
      skipTrivia();
      if (source[cursor] === ",") {
        cursor += 1;
        skipTrivia();
        if (source[cursor] === "}") break;
      } else if (source[cursor] !== "}") {
        fail("expected ',' or '}' in object");
      }
    }
    if (source[cursor] !== "}") fail("unterminated object");
    cursor += 1;
    return { kind: "object", properties };
  };

  const root = parseValue();
  skipTrivia();
  if (cursor !== source.length) fail("unexpected content after root value");
  if (root.kind !== "object")
    throw new Error("Invalid bun.lock: root must be an object");
  const workspaces = root.properties.get("workspaces");
  if (workspaces?.kind !== "object") {
    throw new Error(
      "Invalid bun.lock: root workspaces property must be an object",
    );
  }

  const mismatches: WorkspaceVersionMismatch[] = [];
  const replacements: Array<{ start: number; end: number; value: string }> = [];
  for (const [workspace, expected] of expectedVersions) {
    const entry = workspaces.properties.get(workspace);
    const version =
      entry?.kind === "object" ? entry.properties.get("version") : undefined;
    const actual = version?.kind === "string" ? version.value : null;
    if (actual === expected) continue;
    mismatches.push({ workspace, expected, actual });
    if (version?.kind === "string") {
      replacements.push({
        start: version.start,
        end: version.end,
        value: JSON.stringify(expected),
      });
    }
  }

  let text = source;
  for (const replacement of replacements.sort((a, b) => b.start - a.start)) {
    text =
      text.slice(0, replacement.start) +
      replacement.value +
      text.slice(replacement.end);
  }
  return { text, mismatches };
};

export type LockfileManifestDrift = {
  /** Workspace directory (`""` for the root), or null for a root-level field. */
  workspace: string | null;
  field: string;
  expected: unknown;
  actual: unknown;
};

type LockfileManifestDriftOptions = {
  /** The parsed bun.lock. */
  lockfile: unknown;
  /** package.json of each workspace directory, `""` for the root. */
  manifests: ReadonlyMap<string, Readonly<Record<string, unknown>>>;
};

// Fields bun.lock copies from each workspace manifest. `bun install
// --frozen-lockfile` does not compare them, so a release that rewrites a
// workspace dependency spec or a peer range leaves the lockfile stale without
// failing. Self-versions are owned by syncWorkspaceVersions.
const MIRRORED_WORKSPACE_FIELDS = [
  "name",
  "bin",
  "dependencies",
  "devDependencies",
  "optionalDependencies",
  "peerDependencies",
] as const;
const MIRRORED_ROOT_FIELDS = [
  "trustedDependencies",
  "overrides",
  "patchedDependencies",
] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const optionalPeers = (manifest: Readonly<Record<string, unknown>>) => {
  const meta = manifest["peerDependenciesMeta"];
  if (!isRecord(meta)) return undefined;
  const names = Object.entries(meta)
    .filter(([, value]) => isRecord(value) && value["optional"] === true)
    .map(([name]) => name);
  return names.length === 0 ? undefined : names;
};

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

// The form both sides are compared in. Name lists (optional peers, trusted
// dependencies) are sets, so their order does not count. Bun leaves an empty
// map out of bun.lock, so a manifest's `"dependencies": {}` matches a missing
// field.
const comparable = (value: unknown) => {
  if (isStringList(value)) return value.toSorted();
  if (isRecord(value) && Object.keys(value).length === 0) return undefined;
  return value;
};

const differs = (actual: unknown, expected: unknown) =>
  !Bun.deepEquals(comparable(actual), comparable(expected));

/** Every manifest field bun.lock records but no longer matches. */
export const lockfileManifestDrift = ({
  lockfile,
  manifests,
}: LockfileManifestDriftOptions): LockfileManifestDrift[] => {
  if (!isRecord(lockfile) || !isRecord(lockfile["workspaces"]))
    throw new Error(
      "Invalid bun.lock: root workspaces property must be an object",
    );
  const workspaces = lockfile["workspaces"];
  const drift: LockfileManifestDrift[] = [];
  for (const [workspace, manifest] of manifests) {
    const entry = workspaces[workspace];
    if (!isRecord(entry)) {
      drift.push({
        workspace,
        field: "(entry)",
        expected: "present",
        actual: entry,
      });
      continue;
    }
    for (const field of MIRRORED_WORKSPACE_FIELDS)
      if (differs(entry[field], manifest[field]))
        drift.push({
          workspace,
          field,
          expected: manifest[field],
          actual: entry[field],
        });
    const expectedPeers = optionalPeers(manifest);
    const actualPeers = entry["optionalPeers"];
    if (differs(actualPeers, expectedPeers))
      drift.push({
        workspace,
        field: "optionalPeers",
        expected: expectedPeers,
        actual: actualPeers,
      });
  }
  const root = manifests.get("");
  if (root === undefined)
    throw new Error("Lockfile drift needs the root manifest");
  for (const field of MIRRORED_ROOT_FIELDS)
    if (differs(lockfile[field], root[field]))
      drift.push({
        workspace: null,
        field,
        expected: root[field],
        actual: lockfile[field],
      });
  return drift;
};
