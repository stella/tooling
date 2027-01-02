import { execFile, spawn } from "node:child_process";
import path from "node:path";
import { promisify } from "node:util";
import { satisfies, valid, validRange } from "semver";
import { parse as parseToml } from "smol-toml";
import { parseAllDocuments, parseDocument } from "yaml";

import {
  changedCompilerPatches,
  type ChangedLock,
  changedPackageTool,
  changedRecord,
  changedYarnSelectors,
  parseChangedJson,
  parseChangedLock,
  type ToolchainChangedTool,
  toolchainChangedTools,
} from "./toolchain-changed-locks";
import {
  containerDocumentImages,
  isComposeDefinitionPath,
  isKubernetesDefinitionPath,
} from "./toolchain-container-inputs";
import {
  githubAutomationFileKind,
  isDockerDefinitionPath,
  isMiseConfigPath,
} from "./toolchain-inputs";
import { workspaceContains } from "./toolchain-workspaces";

export type ToolchainChanges =
  | {
      status: "compared";
      changed: boolean;
      tools: ToolchainChangedTool[];
      current: { bun: string[]; typescript: string[] };
    }
  | {
      status: "unreadable";
      changed: true;
      tools: ToolchainChangedTool[];
      error: string;
    };

const git = promisify(execFile);
const otherRuntimeFiles = new Set([
  ".python-version",
  "rust-toolchain",
  "rust-toolchain.toml",
  ".go-version",
  "go.mod",
  "go.work",
  ".java-version",
  ".ruby-version",
  ".sdkmanrc",
  ".dotnet-version",
  "global.json",
  ".terraform-version",
  ".deno-version",
]);
const containerDefinition = (file: string) =>
  isDockerDefinitionPath(file) ||
  isComposeDefinitionPath(file) ||
  isKubernetesDefinitionPath(file);
const compilerPatchPackageFile = (
  file: string,
  compilerNames: ReadonlySet<string>,
) => {
  if (!file.endsWith(".patch")) return false;
  // patch-package encodes nested installations with ++; the final package is patched.
  const target = path.posix.basename(file).split("++").at(-1);
  if (target === undefined) return false;
  const encoded = /^(@[^+]+\+[^+]+|[^+]+)\+/.exec(target)?.[1];
  return (
    encoded !== undefined &&
    (changedPackageTool(encoded.replace("+", "/")) === "typescript" ||
      compilerNames.has(encoded.replace("+", "/")))
  );
};
const trackedInput = (file: string) => {
  if (
    file.split("/").some((part) => part === "node_modules" || part === "vendor")
  )
    return false;
  const name = path.posix.basename(file);
  return (
    [
      "package.json",
      "bun.lock",
      "bun.lockb",
      "pnpm-lock.yaml",
      "package-lock.json",
      "npm-shrinkwrap.json",
      "yarn.lock",
      "pnpm-workspace.yaml",
      ".node-version",
      ".nvmrc",
      ".bun-version",
      ".tool-versions",
      "toolchain.json",
      ".npmrc",
    ].includes(name) ||
    file.endsWith(".patch") ||
    otherRuntimeFiles.has(name) ||
    isMiseConfigPath(file) ||
    githubAutomationFileKind(file) !== undefined ||
    containerDefinition(file)
  );
};
type TreeEntry = { mode: string; oid: string };
type GitSnapshot = {
  entries: Map<string, TreeEntry>;
  blobs: Map<string, string>;
};
const readTree = async ({ repo, ref }: { repo: string; ref: string }) => {
  const { stdout } = await git("git", ["ls-tree", "-rz", "--full-tree", ref], {
    cwd: repo,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  const entries = new Map<string, TreeEntry>();
  for (const entry of stdout.split("\0")) {
    if (entry === "") continue;
    const tab = entry.indexOf("\t");
    if (tab < 0) throw new Error("Invalid Git tree response");
    const file = entry.slice(tab + 1);
    const [mode, type, oid] = entry.slice(0, tab).split(" ");
    if (type !== "blob" && !trackedInput(file)) continue;
    if (type !== "blob" || !mode || !oid || !/^[a-f0-9]{40,64}$/.test(oid))
      throw new Error("Unreadable tracked toolchain input");
    entries.set(file, { mode, oid });
  }
  return entries;
};
const readBlobs = async ({ repo, oids }: { repo: string; oids: string[] }) => {
  if (oids.length === 0) return new Map<string, string>();
  const data = await new Promise<Buffer>((resolve, reject) => {
    const child = spawn("git", ["cat-file", "--batch"], {
      cwd: repo,
      stdio: ["pipe", "pipe", "pipe"],
    });
    const chunks: Buffer[] = [];
    let size = 0;
    child.stdout.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 128 * 1024 * 1024) {
        child.kill();
        reject(new Error("Toolchain Git snapshot exceeds the read limit"));
        return;
      }
      chunks.push(chunk);
    });
    child.stderr.resume();
    child.on("error", reject);
    child.on("close", (code) =>
      code === 0
        ? resolve(Buffer.concat(chunks))
        : reject(new Error("Unable to read Git snapshot blobs")),
    );
    child.stdin.on("error", reject);
    child.stdin.end(`${oids.join("\n")}\n`);
  });
  const blobs = new Map<string, string>();
  let offset = 0;
  for (const oid of oids) {
    const end = data.indexOf(10, offset);
    if (end < 0) throw new Error("Invalid Git blob response");
    const [actual, type, length] = data
      .subarray(offset, end)
      .toString("utf8")
      .split(" ");
    const size = Number(length);
    if (
      actual !== oid ||
      type !== "blob" ||
      !Number.isSafeInteger(size) ||
      size < 0 ||
      end + size + 1 >= data.length
    )
      throw new Error("Unreadable Git blob response");
    offset = end + 1;
    blobs.set(oid, data.subarray(offset, offset + size).toString("utf8"));
    offset += size + 1;
  }
  if (offset !== data.length) throw new Error("Unexpected Git blob response");
  return blobs;
};
const snapshotText = ({
  snapshot,
  file,
  visited = new Set<string>(),
}: {
  snapshot: GitSnapshot;
  file: string;
  visited?: Set<string>;
}): string => {
  if (visited.has(file))
    throw new Error("Cyclic tracked toolchain file reference");
  visited.add(file);
  const entry = snapshot.entries.get(file);
  const text = entry && snapshot.blobs.get(entry.oid);
  if (!entry || text === undefined)
    throw new Error(`Missing tracked toolchain input: ${file}`);
  if (entry.mode !== "120000") return text;
  const target = path.posix.normalize(
    path.posix.join(path.posix.dirname(file), text),
  );
  if (
    path.posix.isAbsolute(text) ||
    target === ".." ||
    target.startsWith("../")
  )
    throw new Error("Toolchain file reference leaves the tracked snapshot");
  return snapshotText({ snapshot, file: target, visited });
};
/** Read declared selector files too, without executing workflows or inspecting installed tools. */
type CheckoutStep =
  | { kind: "root"; sameRepository: boolean }
  | { kind: "unknown" }
  | { kind: "path"; path: string; sameRepository: boolean };

/**
 * What one `actions/checkout` step puts where, or `undefined` for any other step.
 *
 * A selector such as `base/package.json` after a checkout of this repository
 * with `path: base` names the repository's own `package.json` at another ref,
 * so it is read as that tracked file. A path built from an expression could
 * replace any directory, so it is `unknown`.
 */
const checkoutStep = (step: unknown): CheckoutStep | undefined => {
  if (!changedRecord(step)) return undefined;
  const uses = step["uses"];
  if (typeof uses !== "string" || !uses.startsWith("actions/checkout@"))
    return undefined;
  const options = changedRecord(step["with"]) ? step["with"] : {};
  const repository = options["repository"];
  const sameRepository =
    repository === undefined || repository === "${{ github.repository }}";
  const checkoutPath = options["path"];
  if (checkoutPath === undefined) return { kind: "root", sameRepository };
  if (
    typeof checkoutPath !== "string" ||
    checkoutPath.includes("${{") ||
    path.posix.isAbsolute(checkoutPath)
  )
    return { kind: "unknown" };
  const normalized = path.posix.normalize(checkoutPath).replace(/\/+$/, "");
  if (normalized === "" || normalized === ".")
    return { kind: "root", sameRepository };
  if (normalized.split("/").includes("..")) return { kind: "unknown" };
  return { kind: "path", path: normalized, sameRepository };
};

/**
 * Checked-out directories in step order, each owned by this repository
 * (`true`) or another (`false`). `""` is the workspace root. With no
 * checkout recorded, selectors name tracked files directly.
 */
type CheckoutScope = ReadonlyMap<string, boolean>;

/**
 * The tracked file a declared selector names under the checkouts preceding
 * its step. The most specific checkout directory decides; a selector inside
 * another repository's checkout is not a tracked file, whatever this
 * repository tracks at the same path.
 */
const resolveCheckoutSelector = (
  declared: string,
  checkouts: CheckoutScope,
): string => {
  const file = path.posix.normalize(declared);
  let owner: string | undefined;
  for (const directory of checkouts.keys())
    if (
      (directory === "" || file.startsWith(`${directory}/`)) &&
      (owner === undefined || directory.length > owner.length)
    )
      owner = directory;
  if (owner === undefined) return file;
  if (checkouts.get(owner) !== true)
    throw new Error(
      `Setup version-file names a file outside this repository: ${declared}`,
    );
  return owner === "" ? file : file.slice(owner.length + 1);
};

/** Visit each step with only the checkouts that precede it. */
const visitStepsInOrder = (
  steps: readonly unknown[],
  checkouts: CheckoutScope,
  visitStep: (step: unknown, checkouts: CheckoutScope) => void,
) => {
  // Each visit completes before the next checkout changes the scope.
  const scope = new Map(checkouts);
  for (const step of steps) {
    visitStep(step, scope);
    const checkout = checkoutStep(step);
    if (checkout === undefined) continue;
    if (checkout.kind !== "path") {
      // A root checkout replaces the workspace; an expression path may
      // replace anything, so nothing after it is known to be tracked.
      scope.clear();
      scope.set("", checkout.kind === "root" && checkout.sameRepository);
      continue;
    }
    for (const directory of scope.keys())
      if (
        directory === checkout.path ||
        directory.startsWith(`${checkout.path}/`)
      )
        scope.delete(directory);
    scope.set(checkout.path, checkout.sameRepository);
  }
};

const selectorFiles = (snapshot: GitSnapshot) => {
  const files = new Map<string, Set<ToolchainChangedTool>>();
  const visit = (value: unknown, checkouts: CheckoutScope = new Map()) => {
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry, checkouts);
      return;
    }
    if (!changedRecord(value)) return;
    for (const [key, entry] of Object.entries(value)) {
      if (key === "steps" && Array.isArray(entry)) {
        visitStepsInOrder(entry, checkouts, visit);
        continue;
      }
      const input = key.toLowerCase();
      if (
        !/(?:^|-)version-file$/.test(input) &&
        !["toolchain-file", "rust-toolchain-file", "global-json-file"].includes(
          input,
        )
      ) {
        visit(entry, checkouts);
        continue;
      }
      if (
        typeof entry !== "string" ||
        entry.trim() === "" ||
        entry.includes("${{") ||
        path.posix.isAbsolute(entry) ||
        entry.split("/").includes("..")
      )
        throw new Error("Unclassifiable setup version-file declaration");
      const file = resolveCheckoutSelector(entry, checkouts);
      if (
        file === "." ||
        file
          .split("/")
          .some((part) => part === "vendor" || part === "node_modules")
      )
        throw new Error(
          "Setup version-file leaves the tracked toolchain scope",
        );
      let tool: ToolchainChangedTool = "shared";
      if (input === "node-version-file") tool = "node";
      else if (input === "bun-version-file") tool = "bun";
      const selected = files.get(file) ?? new Set<ToolchainChangedTool>();
      selected.add(tool);
      files.set(file, selected);
    }
  };
  for (const file of snapshot.entries.keys()) {
    if (githubAutomationFileKind(file) === undefined) continue;
    const document = parseDocument(snapshotText({ snapshot, file }));
    if (document.errors.length > 0)
      throw new Error("Unreadable workflow declaration");
    const value: unknown = document.toJS({ maxAliasCount: 100 });
    visit(value);
  }
  return files;
};

const compilerInstallationNames = (snapshot: GitSnapshot) => {
  const names = new Set<string>();
  const collectCatalogs = (value: unknown) => {
    if (!changedRecord(value)) return;
    const visit = (entry: unknown) => {
      if (!changedRecord(entry)) return;
      for (const [name, specifier] of Object.entries(entry)) {
        if (
          typeof specifier === "string" &&
          changedPackageTool(packageTarget({ name, specifier })) ===
            "typescript"
        )
          names.add(name);
        else visit(specifier);
      }
    };
    visit(value["catalog"]);
    visit(value["catalogs"]);
  };
  for (const file of snapshot.entries.keys()) {
    const basename = path.posix.basename(file);
    if (basename === "package.json") {
      const manifest = parseChangedJson(snapshotText({ snapshot, file }));
      if (!changedRecord(manifest))
        throw new Error(`Invalid tracked manifest: ${file}`);
      if (
        typeof manifest["name"] === "string" &&
        changedPackageTool(manifest["name"]) === "typescript"
      )
        throw new Error(
          `Tracked compiler source has no immutable artifact identity: ${file}`,
        );
      collectCatalogs(manifest);
      collectCatalogs(manifest["workspaces"]);

      for (const field of installedFields) {
        const dependencies = manifest[field];
        if (!changedRecord(dependencies)) continue;
        for (const [name, specifier] of Object.entries(dependencies))
          if (
            typeof specifier === "string" &&
            changedPackageTool(packageTarget({ name, specifier })) ===
              "typescript"
          )
            names.add(name);
      }
    } else if (basename === "pnpm-workspace.yaml") {
      const document = parseDocument(snapshotText({ snapshot, file }));
      if (document.errors.length > 0)
        throw new Error(`Invalid catalog YAML: ${file}`);
      collectCatalogs(document.toJS({ maxAliasCount: 100 }));
    } else if (
      [
        "bun.lock",
        "pnpm-lock.yaml",
        "package-lock.json",
        "npm-shrinkwrap.json",
        "yarn.lock",
      ].includes(basename)
    ) {
      const lock = parseChangedLock({
        file,
        text: snapshotText({ snapshot, file }),
      });
      for (const resolution of lock.resolutions)
        if (resolution.tool === "typescript") names.add(resolution.dependency);
      for (const dependencies of Object.values(lock.importers))
        for (const [name, version] of Object.entries(dependencies))
          if (
            changedPackageTool(
              importerRegistryName({ dependency: name, version }) ?? name,
            ) === "typescript"
          )
            names.add(name);
    }
  }
  return names;
};

type EffectiveCatalogSpecifierOptions = {
  snapshot: GitSnapshot;
  file: string;
  dependency: string;
  specifier: string;
};
const effectiveCatalogSpecifier = ({
  snapshot,
  file,
  dependency,
  specifier,
}: EffectiveCatalogSpecifierOptions) => {
  if (!specifier.startsWith("catalog:")) return specifier;
  const catalog = specifier.slice("catalog:".length);
  const owners = [...snapshot.entries.keys()]
    .filter(
      (candidate) =>
        ["package.json", "pnpm-workspace.yaml"].includes(
          path.posix.basename(candidate),
        ) &&
        isAncestor(path.posix.dirname(candidate), path.posix.dirname(file)),
    )
    .sort(
      (a, b) =>
        directoryDepth(path.posix.dirname(b)) -
          directoryDepth(path.posix.dirname(a)) ||
        Number(b.endsWith("pnpm-workspace.yaml")) -
          Number(a.endsWith("pnpm-workspace.yaml")),
    );
  for (const owner of owners) {
    const text = snapshotText({ snapshot, file: owner });
    let value: unknown;
    if (owner.endsWith(".yaml")) {
      const document = parseDocument(text);
      if (document.errors.length > 0)
        throw new Error(`Invalid catalog YAML: ${owner}`);
      value = document.toJS({ maxAliasCount: 100 });
    } else value = parseChangedJson(text);
    if (!changedRecord(value)) continue;
    const sources = [value];
    if (changedRecord(value["workspaces"])) sources.push(value["workspaces"]);
    for (const source of sources) {
      let declarations: unknown;
      if (catalog === "") declarations = source["catalog"];
      else if (changedRecord(source["catalogs"]))
        declarations = source["catalogs"][catalog];
      if (declarations === undefined) continue;
      if (
        !changedRecord(declarations) ||
        typeof declarations[dependency] !== "string"
      )
        throw new Error(
          `Missing effective catalog dependency: ${file}:${dependency}`,
        );
      const effective = declarations[dependency];
      if (effective.startsWith("catalog:"))
        throw new Error(`Recursive compiler catalog: ${file}:${dependency}`);
      return effective;
    }
  }
  throw new Error(`Missing effective catalog: ${file}:${dependency}`);
};
const compilerPatches = (snapshot: GitSnapshot) => {
  const compilerNames = compilerInstallationNames(snapshot);
  const result: {
    file: string;
    name: string;
    metadata: unknown;
    reference?: string;
  }[] = [];
  for (const file of snapshot.entries.keys()) {
    const name = path.posix.basename(file);
    if (
      ![
        "package.json",
        "pnpm-workspace.yaml",
        "pnpm-lock.yaml",
        "bun.lock",
      ].includes(name)
    )
      continue;
    const text = snapshotText({ snapshot, file });
    let value: unknown;
    if (name.endsWith(".yaml")) {
      const document = parseDocument(text);
      if (document.errors.length > 0)
        throw new Error(`Invalid compiler patch YAML: ${file}`);
      value = document.toJS({ maxAliasCount: 100 });
    } else value = parseChangedJson(text);
    const sources = [value];
    if (name === "package.json" && changedRecord(value))
      sources.push(value["pnpm"]);
    for (const source of sources)
      for (const patch of changedCompilerPatches({
        value: source,
        compilerNames,
        stringsArePaths:
          name === "package.json" || name === "pnpm-workspace.yaml",
      })) {
        if (patch.reference === undefined) {
          result.push({ file, name: patch.name, metadata: patch.metadata });
          continue;
        }
        const reference = path.posix.normalize(
          path.posix.join(path.posix.dirname(file), patch.reference),
        );
        if (
          patch.reference.trim() === "" ||
          path.posix.isAbsolute(patch.reference) ||
          patch.reference.includes("\\") ||
          patch.reference
            .split("")
            .some(
              (character) =>
                character.charCodeAt(0) < 32 || character.charCodeAt(0) === 127,
            ) ||
          reference === ".." ||
          reference.startsWith("../")
        )
          throw new Error(
            `Compiler patch reference leaves the tracked snapshot: ${file}:${patch.name}`,
          );
        result.push({
          file,
          name: patch.name,
          metadata: patch.metadata,
          reference,
        });
      }
    // pnpm snapshot identifiers carry patch hashes even when package versions agree.
    if (
      name === "pnpm-lock.yaml" &&
      changedRecord(value) &&
      changedRecord(value["snapshots"])
    )
      for (const descriptor of Object.keys(value["snapshots"])) {
        const packageName = /^(@[^/]+\/[^@]+|[^@]+)@/.exec(descriptor)?.[1];
        if (
          packageName &&
          (changedPackageTool(packageName) === "typescript" ||
            compilerNames.has(packageName)) &&
          descriptor.includes("patch_hash=")
        )
          result.push({ file, name: descriptor, metadata: descriptor });
      }
  }
  return result;
};

const readSnapshots = async ({
  repo,
  trees,
}: {
  repo: string;
  trees: Map<string, TreeEntry>[];
}) => {
  const selected = trees.map(
    (tree) => new Map([...tree].filter(([file]) => trackedInput(file))),
  );
  const blobs = new Map<string, string>();
  for (;;) {
    const pending = [
      ...new Set(
        selected.flatMap((entries) =>
          [...entries.values()].map((entry) => entry.oid),
        ),
      ),
    ].filter((oid) => !blobs.has(oid));
    for (const [oid, text] of await readBlobs({ repo, oids: pending }))
      blobs.set(oid, text);
    let expanded = false;
    for (let index = 0; index < selected.length; index += 1) {
      const entries = selected.at(index);
      const tree = trees.at(index);
      if (!entries || !tree) throw new Error("Missing Git tree");
      const required = new Set<string>();
      const requiredPatches = new Set<string>();
      for (const [file, entry] of entries) {
        if (entry.mode !== "120000") continue;
        const text = blobs.get(entry.oid);
        if (text === undefined) throw new Error("Missing tracked symlink");
        const target = path.posix.normalize(
          path.posix.join(path.posix.dirname(file), text),
        );
        if (
          path.posix.isAbsolute(text) ||
          target === ".." ||
          target.startsWith("../")
        )
          throw new Error("Toolchain symlink leaves the tracked tree");
        required.add(target);
      }
      // Resolve symlink closure before reading workflow YAML.
      const unresolvedLinks = [...required].some((file) => !entries.has(file));
      if (!unresolvedLinks) {
        const snapshot = { entries, blobs };
        for (const file of selectorFiles(snapshot).keys()) required.add(file);
        for (const patch of compilerPatches(snapshot))
          if (patch.reference !== undefined) {
            required.add(patch.reference);
            requiredPatches.add(patch.reference);
          }
      }
      for (const file of required) {
        if (entries.has(file)) continue;
        const entry = tree.get(file);
        if (!entry)
          throw new Error(
            requiredPatches.has(file)
              ? `Missing tracked compiler patch: ${file}`
              : `Missing tracked toolchain selector file: ${file}`,
          );
        entries.set(file, entry);
        expanded = true;
      }
    }
    if (!expanded) return selected.map((entries) => ({ entries, blobs }));
  }
};

const stableJson = (value: unknown): string => {
  if (Array.isArray(value)) return JSON.stringify(value.map(stableJson));
  if (changedRecord(value))
    return JSON.stringify(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([key, item]) => [key, stableJson(item)]),
    );
  if (value === undefined) return "undefined";
  return JSON.stringify(value);
};
const inventory = () =>
  ({
    bun: new Set<string>(),
    node: new Set<string>(),
    typescript: new Set<string>(),
    oxlint: new Set<string>(),
    "oxlint-tsgolint": new Set<string>(),
    shared: new Set<string>(),
  }) satisfies Record<ToolchainChangedTool, Set<string>>;
const installedFields = [
  "dependencies",
  "devDependencies",
  "optionalDependencies",
] as const;
const exactBun = (value: string) => stableVersion(value);
const nonRegistryResolution = (specifier: string) =>
  /^(?:link:|workspace:|file:|portal:|catalog:|git:|github:|gitlab:|bitbucket:|git\+|https?:|ssh:|git@)/i.test(
    specifier,
  );

const packageTarget = ({
  name,
  specifier,
}: {
  name: string;
  specifier: string;
}) => {
  if (!specifier.startsWith("npm:")) return name;
  const match = /^npm:((?:@[^/@\s]+\/)?[^/@\s]+)(?:@.*)?$/.exec(specifier);
  const target = match?.[1];
  if (target === undefined)
    throw new Error("Unclassifiable npm alias declaration");
  return target;
};
/** Importers contain resolved descriptors, not declarations; classify protocols first. */
const importerRegistryName = ({
  dependency,
  version,
}: {
  dependency: string;
  version: string;
}) => {
  if (nonRegistryResolution(version)) return dependency;
  if (version.startsWith("npm:"))
    return packageTarget({ name: dependency, specifier: version });
  const descriptor = version.split("(").at(0) ?? "";
  return /^((?:@[^/@\s]+\/)?[^/@\s]+)@/.exec(descriptor)?.[1];
};
const directoryDepth = (directory: string) =>
  directory.split("/").filter((part) => part !== "." && part !== "").length;
const isAncestor = (directory: string, child: string) => {
  const relative = path.posix.relative(directory, child);
  return (
    relative !== ".." &&
    !relative.startsWith("../") &&
    !path.posix.isAbsolute(relative)
  );
};
type BoundResolutionOptions = {
  lockFile: string;
  lock: ChangedLock;
  file: string;
  manifest: Record<string, unknown>;
  dependency: string;
  name: string;
};
const boundResolution = ({
  lockFile,
  lock,
  file,
  manifest,
  dependency,
  name,
}: BoundResolutionOptions) => {
  const directory =
    path.posix.relative(
      path.posix.dirname(lockFile),
      path.posix.dirname(file),
    ) || ".";
  const importerVersion = lock.importers[directory]?.[dependency];
  const importerName =
    path.posix.basename(lockFile) === "pnpm-lock.yaml" &&
    importerVersion !== undefined
      ? importerRegistryName({ dependency, version: importerVersion })
      : undefined;
  const candidates = lock.resolutions.filter(
    (item) =>
      item.name === (importerName ?? name) || item.dependency === dependency,
  );
  if (path.posix.basename(lockFile) === "pnpm-lock.yaml") {
    const value = lock.importers[directory]?.[dependency];
    if (value === undefined)
      throw new Error(`Missing resolved importer: ${file}:${dependency}`);
    const descriptor = value.replace(/^npm:/, "");
    const version = descriptor.startsWith(`${importerName ?? name}@`)
      ? descriptor.slice((importerName ?? name).length + 1)
      : descriptor;
    const resolvedVersion = version.split("(").at(0);
    const matched = candidates.filter(
      (item) => item.version === resolvedVersion,
    );
    const versions = new Set(
      matched.map((item) => `${item.name}@${item.version}`),
    );
    if (versions.size === 1) return matched;
    throw new Error(`Ambiguous resolved importer: ${file}:${dependency}`);
  }
  if (path.posix.basename(lockFile) === "yarn.lock") {
    const declarations = installedFields.flatMap((field) => {
      const source = manifest[field];
      return changedRecord(source) && typeof source[dependency] === "string"
        ? [source[dependency]]
        : [];
    });
    const declaredSelectors = new Set(
      declarations.flatMap((specifier) =>
        [
          `${dependency}@${specifier}`,
          `${dependency}@npm:${specifier}`,
        ].flatMap(changedYarnSelectors),
      ),
    );
    const matched = candidates.filter((item) =>
      changedYarnSelectors(item.location).some((selector) =>
        declaredSelectors.has(selector),
      ),
    );
    if (matched.length > 0) return matched;
    throw new Error(
      `Missing resolved Yarn compiler declaration: ${file}:${dependency}`,
    );
  }
  const locations: string[] = [];
  if (path.posix.basename(lockFile) === "bun.lock") {
    if (
      directory !== "." &&
      typeof manifest["name"] !== "string" &&
      candidates.length > 1
    )
      throw new Error(
        `Ambiguous Bun workspace resolution: ${file}:${dependency}`,
      );
    if (directory !== "." && typeof manifest["name"] === "string")
      locations.push(`${manifest["name"]}/${dependency}`);
    locations.push(dependency);
  } else {
    let current = directory;
    for (;;) {
      locations.push(path.posix.join(current, "node_modules", dependency));
      if (current === ".") break;
      current = path.posix.dirname(current);
    }
  }
  for (const location of locations) {
    const matched = candidates.filter((item) => item.location === location);
    if (matched.length === 1) return matched;
    if (matched.length > 1)
      throw new Error(`Ambiguous lock location: ${file}:${dependency}`);
  }
  throw new Error(
    `Missing resolved toolchain dependency: ${file}:${dependency}`,
  );
};
const stableVersion = (value: unknown) => {
  if (typeof value !== "string")
    throw new Error("Runtime selector is not an exact stable version");
  const version = value.trim().replace(/^v/, "");
  if (!/^\d+\.\d+\.\d+$/.test(version) || valid(version) !== version)
    throw new Error("Runtime selector is not an exact stable version");
  return version;
};
const setupRuntimeVersion = (value: unknown) => {
  if (typeof value !== "string" && typeof value !== "number")
    throw new Error("Unclassifiable setup runtime selector");
  const selector = String(value).trim();
  return stableVersion(selector);
};
type SetupRuntimeFileOptions = {
  snapshot: GitSnapshot;
  file: string;
  runtime: string;
};
const setupRuntimeFileVersion = ({
  snapshot,
  file,
  runtime,
}: SetupRuntimeFileOptions) => {
  const text = snapshotText({ snapshot, file }).trim();
  if (runtime === "bun" && file.endsWith(".json")) {
    const manifest = parseChangedJson(text);
    const manager = changedRecord(manifest)
      ? manifest["packageManager"]
      : undefined;
    if (typeof manager !== "string" || !manager.startsWith("bun@"))
      throw new Error(
        "Bun selector manifest lacks an exact Bun packageManager",
      );
    return stableVersion(manager.slice(4));
  }
  if (runtime === "dotnet" && file.endsWith(".json")) {
    const manifest = parseChangedJson(text);
    const sdk = changedRecord(manifest) ? manifest["sdk"] : undefined;
    if (!changedRecord(sdk))
      throw new Error("global.json selects no .NET SDK version");
    const rollForward = sdk["rollForward"];
    // setup-dotnet installs the pinned SDK under these policies. The latest*
    // policies select whichever release is newest when the job runs.
    if (
      rollForward !== undefined &&
      (typeof rollForward !== "string" ||
        !["disable", "patch", "feature", "minor", "major"].includes(
          rollForward,
        ))
    )
      throw new Error("global.json rollForward selects a floating .NET SDK");
    return stableVersion(sdk["version"]);
  }
  if (runtime === "go" && path.posix.basename(file) === "go.mod") {
    const goLines = text.split(/\r?\n/).filter((line) => /^\s*go\b/.test(line));
    const toolchainLines = text
      .split(/\r?\n/)
      .filter((line) => /^\s*toolchain\b/.test(line));
    if (goLines.length !== 1 || toolchainLines.length > 1)
      throw new Error("Unclassifiable Go runtime directives");
    const version = /^\s*go\s+(\S+)\s*(?:\/\/.*)?$/.exec(
      goLines.at(0) ?? "",
    )?.[1];
    const go = stableVersion(version);
    if (toolchainLines.length === 0) return go;
    const toolchain = /^\s*toolchain\s+(\S+)\s*(?:\/\/.*)?$/.exec(
      toolchainLines.at(0) ?? "",
    )?.[1];
    if (toolchain === undefined)
      throw new Error("Unclassifiable Go toolchain directive");
    if (!toolchain.startsWith("go"))
      throw new Error("Unclassifiable Go toolchain directive");
    return stableVersion(toolchain.slice(2));
  }
  if (file.endsWith(".toml")) {
    const value: unknown = parseToml(text);
    if (!changedRecord(value))
      throw new Error("Unclassifiable setup runtime TOML");
    if (runtime === "rust" && changedRecord(value["toolchain"]))
      return setupRuntimeVersion(value["toolchain"]["channel"]);
    if (runtime === "python")
      return setupRuntimeVersion(value["python-version"]);
    throw new Error("Unclassifiable setup runtime TOML");
  }
  return setupRuntimeVersion(text);
};

const setupRuntimeVersions = (snapshot: GitSnapshot) => {
  const versions: { file: string; runtime: string; version: string }[] = [];
  const step = (value: unknown, file: string, checkouts: CheckoutScope) => {
    if (!changedRecord(value) || typeof value["uses"] !== "string") return;
    const action = value["uses"].split("@").at(0)?.toLowerCase();
    let runtime = /(?:^|\/)setup-([^/]+)$/.exec(action ?? "")?.[1];
    // A wrapper such as `setup-bun-cached` sets up the runtime its name starts with.
    const wrapped = ["bun", "node", "python", "go", "java"].find((candidate) =>
      runtime?.startsWith(`${candidate}-`),
    );
    if (wrapped !== undefined) runtime = wrapped;
    if (action === "dtolnay/rust-toolchain") runtime = "rust";
    if (runtime === undefined) return;
    const raw = value["with"];
    if (!changedRecord(raw))
      throw new Error(`Missing setup runtime selector: ${file}:${runtime}`);
    const inputs = new Map<string, unknown>();
    for (const [key, input] of Object.entries(raw)) {
      const folded = key.toLowerCase();
      if (inputs.has(folded))
        throw new Error(`Duplicate setup input: ${file}:${folded}`);
      inputs.set(folded, input);
    }
    let selected = false;
    for (const [key, input] of inputs) {
      const globalJson = runtime === "dotnet" && key === "global-json-file";
      if (
        !globalJson &&
        !/(?:^|-)version(?:-file)?$/.test(key) &&
        !["toolchain", "toolchain-file", "rust-toolchain-file"].includes(key)
      )
        continue;
      if (["bun", "node", "python", "go", "java"].includes(runtime)) {
        if (key === `${runtime}-version` || key === `${runtime}-version-file`)
          selected = true;
      } else if (runtime === "rust") {
        if (
          [
            "toolchain",
            "toolchain-file",
            "rust-toolchain-file",
            "rust-version",
            "rust-version-file",
          ].includes(key)
        )
          selected = true;
      } else if (
        globalJson ||
        key === "version" ||
        key === "version-file" ||
        key === `${runtime}-version` ||
        key === `${runtime}-version-file`
      )
        selected = true;
      const inputRuntime =
        ["bun", "node", "python", "go", "java", "rust"].find((candidate) =>
          key.startsWith(`${candidate}-`),
        ) ?? runtime;
      let version: string;
      if (key.endsWith("-file")) {
        if (
          typeof input !== "string" ||
          input.trim() === "" ||
          input.includes("${{")
        )
          throw new Error("Unclassifiable setup version-file declaration");
        version = setupRuntimeFileVersion({
          snapshot,
          file: resolveCheckoutSelector(input, checkouts),
          runtime: inputRuntime,
        });
      } else version = setupRuntimeVersion(input);
      versions.push({ file, runtime: inputRuntime, version });
    }
    if (!selected)
      throw new Error(`Missing setup runtime selector: ${file}:${runtime}`);
  };
  const visit = (value: unknown, file: string) => {
    if (Array.isArray(value)) {
      for (const entry of value) visit(entry, file);
      return;
    }
    if (!changedRecord(value)) return;
    for (const [key, entry] of Object.entries(value)) {
      if (key === "steps" && Array.isArray(entry)) {
        visitStepsInOrder(entry, new Map(), (child, checkouts) =>
          step(child, file, checkouts),
        );
      } else visit(entry, file);
    }
  };
  for (const file of snapshot.entries.keys()) {
    if (githubAutomationFileKind(file) === undefined) continue;
    const document = parseDocument(snapshotText({ snapshot, file }));
    if (document.errors.length > 0)
      throw new Error("Unreadable workflow declaration");
    visit(document.toJS({ maxAliasCount: 100 }), file);
  }
  return versions;
};

const stableBunImageVersion = (image: string) => {
  const match = /^oven\/bun(?::([^@]+))?(?:@[^\s]+)?$/.exec(image);
  if (match === null) return undefined;
  const version = match[1]?.replace(/-(?:alpine|slim|debian|distroless)$/, "");
  return stableVersion(version);
};

const assertLiteralDockerImages = (text: string) => {
  const defaults = new Map<string, string>();
  for (const line of text.replace(/\\\r?\n/g, " ").split(/\r?\n/)) {
    const arg = /^\s*ARG\s+([A-Za-z_]\w*)(?:=(\S+))?\s*(?:#.*)?$/i.exec(line);
    if (arg?.[1]) {
      const value = arg[2];
      if (value !== undefined && /^[A-Za-z0-9_.:/@+-]+$/.test(value))
        defaults.set(arg[1], value);
      else defaults.delete(arg[1]);
    }
    const image = /^\s*FROM\s+(?:--[^\s]+\s+)*(\S+)/i.exec(line)?.[1];
    if (image === undefined) continue;
    const expanded = image.replace(
      /\$\{([A-Za-z_]\w*)\}|\$([A-Za-z_]\w*)/g,
      (
        original: string,
        braced: string | undefined,
        plain: string | undefined,
      ) => defaults.get(braced ?? plain ?? "") ?? original,
    );
    if (expanded.includes("$"))
      throw new Error("Unclassifiable Docker image selector");
    stableBunImageVersion(expanded);
  }
};

type ParsedSnapshot = {
  tools: ReturnType<typeof inventory>;
  current: { bun: string[]; typescript: string[] };
};
const parseSnapshot = (snapshot: GitSnapshot): ParsedSnapshot => {
  const tools = inventory();
  const bunVersions = new Set<string>();
  const bunRanges: string[] = [];
  const manifests = new Map<string, Record<string, unknown>>();
  const locks = new Map<string, ChangedLock>();
  const workspacePatterns = new Map<string, unknown>();
  const typescript = new Set<string>();
  const selectedFiles = selectorFiles(snapshot);
  for (const { file, runtime, version } of setupRuntimeVersions(snapshot)) {
    let tool: ToolchainChangedTool = "shared";
    if (runtime === "bun") tool = "bun";
    else if (runtime === "node") tool = "node";
    tools[tool].add(`setup-runtime:${file}:${runtime}:${version}`);
  }
  const compilerNames = compilerInstallationNames(snapshot);
  for (const patch of compilerPatches(snapshot)) {
    tools.typescript.add(
      `compiler-patch:${patch.file}:${patch.name}:${stableJson(patch.metadata)}`,
    );
    if (patch.reference !== undefined)
      tools.typescript.add(
        `compiler-patch-source:${patch.reference}:${snapshotText({ snapshot, file: patch.reference })}`,
      );
  }
  const addBun = (value: string) => {
    const version = exactBun(value);
    bunVersions.add(version);
    tools.bun.add(version);
  };
  const catalogs = (file: string, value: Record<string, unknown>) => {
    for (const field of ["catalog", "catalogs"]) {
      if (value[field] === undefined) continue;
      // Catalog names and aliases need their owner's lockfile to classify; unknown
      // entries conservatively report a change through the shared category.
      tools.shared.add(`${file}:${field}:${stableJson(value[field])}`);
      const visit = (entry: unknown, at: string) => {
        if (!changedRecord(entry)) return;
        for (const [name, specifier] of Object.entries(entry)) {
          const target =
            typeof specifier === "string"
              ? packageTarget({ name, specifier })
              : name;
          if (changedPackageTool(target) === "typescript")
            tools.typescript.add(
              `${file}:${at}:${name}:${stableJson(specifier)}`,
            );
          visit(specifier, `${at}:${name}`);
        }
      };
      visit(value[field], field);
    }
  };
  for (const file of snapshot.entries.keys()) {
    const text = snapshotText({ snapshot, file });
    const name = path.posix.basename(file);
    if (compilerPatchPackageFile(file, compilerNames))
      tools.typescript.add(`patch-package:${file}:${text}`);
    for (const tool of selectedFiles.get(file) ?? [])
      tools[tool].add(`selector-file:${file}:${text}`);
    if (name === "package.json") {
      const manifest = parseChangedJson(text);
      if (!changedRecord(manifest))
        throw new Error(`Invalid tracked manifest: ${file}`);
      if (
        typeof manifest["name"] === "string" &&
        changedPackageTool(manifest["name"]) === "typescript"
      )
        throw new Error(
          `Tracked compiler source has no immutable artifact identity: ${file}`,
        );

      manifests.set(file, manifest);
      catalogs(file, manifest);
      if (changedRecord(manifest["workspaces"]))
        catalogs(`${file}:workspaces`, manifest["workspaces"]);
    } else if (name === ".npmrc") {
      for (const line of text.split(/\r?\n/)) {
        if (!/^\s*(?:use-node-version|node-version)\s*=/i.test(line)) continue;
        if (line.includes("${"))
          throw new Error("Unclassifiable npm Node selector");
        const selector =
          /^\s*(?:use-node-version|node-version)\s*=\s*(.*?)\s*$/i.exec(
            line,
          )?.[1];
        tools.node.add(`${file}:${stableVersion(selector)}`);
      }
    } else if (name === "pnpm-workspace.yaml") {
      const document = parseDocument(text);
      if (document.errors.length > 0)
        throw new Error("Invalid pnpm workspace YAML");
      const workspace: unknown = document.toJS({ maxAliasCount: 100 });
      if (!changedRecord(workspace))
        throw new Error("Invalid pnpm workspace configuration");
      workspacePatterns.set(path.posix.dirname(file), workspace["packages"]);
      catalogs(file, workspace);
      for (const key of ["useNodeVersion", "nodeVersion"]) {
        if (workspace[key] !== undefined)
          tools.node.add(`${file}:${key}:${stableVersion(workspace[key])}`);
      }
    } else if (
      [
        "bun.lock",
        "pnpm-lock.yaml",
        "package-lock.json",
        "npm-shrinkwrap.json",
        "yarn.lock",
      ].includes(name)
    )
      locks.set(file, parseChangedLock({ file, text }));
    else if (name === "bun.lockb") {
      if (
        !snapshot.entries.has(
          path.posix.join(path.posix.dirname(file), "bun.lock"),
        )
      )
        throw new Error(
          "Binary Bun lockfile cannot be resolved without executing Bun",
        );
    } else if (name === ".bun-version") addBun(text.trim());
    else if (otherRuntimeFiles.has(name)) tools.shared.add(`${file}:${text}`);
    else if (name === ".node-version" || name === ".nvmrc")
      tools.node.add(`${file}:${stableVersion(text)}`);
    else if (name === "toolchain.json") {
      const policy = parseChangedJson(text);
      if (!changedRecord(policy))
        throw new Error("Invalid shared toolchain policy");
      tools.shared.add(`${file}:${stableJson(policy)}`);
      if (typeof policy["bun"] === "string") addBun(policy["bun"]);
    } else if (name === ".tool-versions") {
      tools.bun.add(`${file}:${text}`);
      tools.typescript.add(`${file}:${text}`);
      for (const line of text.split(/\r?\n/)) {
        const [tool, ...versions] = line.trim().split(/\s+/);
        const value = versions.join(" ").split("#")[0]?.trim();
        if (tool === "bun" && value) addBun(value);
        if (tool === "node" || tool === "nodejs")
          tools.node.add(`${file}:${stableVersion(value)}`);
      }
    } else if (isMiseConfigPath(file)) {
      tools.bun.add(`${file}:${text}`);
      tools.typescript.add(`${file}:${text}`);
      const parsed: unknown = parseToml(text);
      if (changedRecord(parsed) && changedRecord(parsed["tools"])) {
        for (const [tool, selector] of Object.entries(parsed["tools"])) {
          const value = changedRecord(selector)
            ? selector["version"]
            : selector;
          const values = Array.isArray(value) ? value : [value];
          if (tool === "bun" || tool === "core:bun")
            for (const version of values) {
              if (typeof version !== "string")
                throw new Error("Unresolved mise Bun selector");
              addBun(version);
            }
          if (["node", "nodejs", "core:node"].includes(tool)) {
            if (values.length === 0)
              throw new Error("Unresolved mise Node selector");
            for (const version of values)
              tools.node.add(`${file}:${stableVersion(version)}`);
          }
        }
      }
    } else if (githubAutomationFileKind(file) !== undefined) {
      tools.shared.add(`${file}:${text}`);
      tools.bun.add(`${file}:${text}`);
      tools.typescript.add(`${file}:${text}`);
    } else if (isDockerDefinitionPath(file)) {
      assertLiteralDockerImages(text);
      tools.shared.add(`${file}:${text}`);
      tools.node.add(`${file}:${text}`);
      tools.bun.add(`${file}:${text}`);
      tools.typescript.add(`${file}:${text}`);
      for (const match of text.matchAll(
        /^\s*FROM\s+(?:--[^\s]+\s+)*oven\/bun:([\w.+-]+)/gim,
      )) {
        const tag = match[1];
        if (tag !== undefined) {
          const version = stableBunImageVersion(`oven/bun:${tag}`);
          if (version !== undefined) addBun(version);
        }
      }
    } else if (containerDefinition(file)) {
      for (const document of parseAllDocuments(text)) {
        if (document.errors.length > 0) {
          if (
            isComposeDefinitionPath(file) ||
            /(?:^|\n)\s*(?:apiVersion|kind)\s*:/.test(text)
          )
            throw new Error(`Unreadable container declaration: ${file}`);
          continue;
        }
        const value: unknown = document.toJS({ maxAliasCount: 100 });
        const container = containerDocumentImages(value, file);
        if (container === undefined) {
          if (isComposeDefinitionPath(file))
            throw new Error(`Unclassifiable Compose declaration: ${file}`);
          continue;
        }
        for (const { image } of container.images) {
          if (typeof image !== "string" || image.includes("$"))
            throw new Error(`Unclassifiable container image selector: ${file}`);
          stableBunImageVersion(image);
        }
        for (const tool of ["bun", "node", "typescript", "shared"] as const)
          tools[tool].add(`${file}:${text}`);
      }
    }
  }
  const activeManifest = (file: string) => {
    if (file === "package.json") return true;
    const directory = path.posix.dirname(file);
    if (
      [
        "bun.lock",
        "pnpm-lock.yaml",
        "package-lock.json",
        "npm-shrinkwrap.json",
        "yarn.lock",
      ].some((name) => locks.has(path.posix.join(directory, name)))
    )
      return true;
    const owners = [...manifests]
      .filter(
        ([ownerFile, owner]) =>
          owner["workspaces"] !== undefined &&
          isAncestor(path.posix.dirname(ownerFile), directory),
      )
      .map(([ownerFile, owner]) => ({
        directory: path.posix.dirname(ownerFile),
        patterns: changedRecord(owner["workspaces"])
          ? owner["workspaces"]["packages"]
          : owner["workspaces"],
      }));
    const pnpmOwner = [...workspacePatterns]
      .filter(([ownerDirectory]) => isAncestor(ownerDirectory, directory))
      .sort(([a], [b]) => directoryDepth(b) - directoryDepth(a))
      .at(0);
    if (pnpmOwner)
      return workspaceContains({
        directory: pnpmOwner[0],
        file,
        patterns: pnpmOwner[1],
        rootMembership: "implicit",
      });
    const owner = owners
      .sort((a, b) => directoryDepth(b.directory) - directoryDepth(a.directory))
      .at(0);
    if (owner)
      return workspaceContains({
        directory: owner.directory,
        file,
        patterns: owner.patterns,
        rootMembership: "implicit",
      });
    for (const [lockFile, lock] of locks) {
      const relative =
        path.posix.relative(path.posix.dirname(lockFile), directory) || ".";
      if (Object.hasOwn(lock.importers, relative)) return true;
    }
    return false;
  };
  for (const [file, manifest] of manifests) {
    const active = activeManifest(file);
    const manager = manifest["packageManager"];
    if (manager !== undefined) {
      if (typeof manager !== "string")
        throw new Error(`Unclassifiable package manager: ${file}`);
      if (manager.startsWith("bun@")) addBun(manager.slice(4));
      else tools.shared.add(`${file}:packageManager:${manager}`);
    }
    for (const field of ["volta", "devEngines"]) {
      if (manifest[field] === undefined) continue;
      for (const tool of ["bun", "node", "typescript", "shared"] as const)
        tools[tool].add(`${file}:${field}:${stableJson(manifest[field])}`);
    }
    const engines = manifest["engines"];
    if (changedRecord(engines)) {
      if (typeof engines["node"] === "string")
        tools.node.add(`${file}:${engines["node"]}`);
      if (typeof engines["bun"] === "string") {
        if (!validRange(engines["bun"]))
          throw new Error("Invalid Bun engine selector");
        bunRanges.push(engines["bun"]);
        tools.bun.add(`${file}:engines.bun:${engines["bun"]}`);
        if (valid(engines["bun"]) !== null) addBun(engines["bun"]);
      }
    }
    // Peer declarations do not install a compiler. Excluded manifests have no
    // modeled workspace lock owner, so preserve their declarations conservatively.
    for (const field of active
      ? ["peerDependencies"]
      : [...installedFields, "peerDependencies"]) {
      const declarations = manifest[field];
      if (declarations === undefined) continue;
      if (!changedRecord(declarations))
        throw new Error(`Invalid toolchain declarations: ${file}:${field}`);
      for (const [dependency, specifier] of Object.entries(declarations)) {
        if (typeof specifier !== "string")
          throw new Error(
            `Unclassifiable toolchain declaration: ${file}:${dependency}`,
          );
        const tool =
          changedPackageTool(packageTarget({ name: dependency, specifier })) ??
          changedPackageTool(dependency) ??
          (compilerNames.has(dependency) ? "typescript" : undefined);
        if (tool !== undefined)
          tools[tool].add(`${file}:${field}:${dependency}:${specifier}`);
      }
    }
    if (!active) continue;
    const ownName = manifest["name"];
    const ownVersion = manifest["version"];
    if (
      typeof ownName === "string" &&
      changedPackageTool(ownName) === "shared" &&
      typeof ownVersion === "string"
    )
      tools.shared.add(`${ownName}@${ownVersion}`);
    for (const field of installedFields) {
      const dependencies = manifest[field];
      if (dependencies === undefined) continue;
      if (!changedRecord(dependencies))
        throw new Error(`Invalid manifest dependency table: ${file}`);
      for (const [dependency, specifier] of Object.entries(dependencies)) {
        if (typeof specifier !== "string")
          throw new Error(`Invalid dependency specifier: ${file}`);
        const declaredTarget = packageTarget({ name: dependency, specifier });
        if (
          changedPackageTool(declaredTarget) === undefined &&
          changedPackageTool(dependency) === undefined &&
          !compilerNames.has(dependency)
        )
          continue;
        const effectiveSpecifier = effectiveCatalogSpecifier({
          snapshot,
          file,
          dependency,
          specifier,
        });
        const name = packageTarget({
          name: dependency,
          specifier: effectiveSpecifier,
        });
        const tool =
          changedPackageTool(name) ??
          changedPackageTool(dependency) ??
          (compilerNames.has(dependency) ? "typescript" : undefined);
        if (tool === undefined) continue;
        const sourceSpecifier = effectiveSpecifier.startsWith("npm:")
          ? effectiveSpecifier.slice(4 + name.length + 1)
          : effectiveSpecifier;
        if (
          tool === "typescript" &&
          (/^(?:link:|portal:|workspace:)/i.test(sourceSpecifier) ||
            (/^(?:file:|\.{1,2}\/|\/)/i.test(sourceSpecifier) &&
              !/\.(?:tgz|tar\.gz)(?:[?#].*)?$/i.test(sourceSpecifier)))
        )
          throw new Error(
            `Compiler source has no immutable identity: ${file}:${dependency}`,
          );
        if (tool === "typescript")
          tools.typescript.add(
            `${file}:${field}:${dependency}:specifier:${specifier}`,
          );
        const candidates = [...locks]
          .filter(([lockFile]) => {
            const relative = path.posix.relative(
              path.posix.dirname(lockFile),
              path.posix.dirname(file),
            );
            return relative !== ".." && !relative.startsWith("../");
          })
          .sort(
            ([a], [b]) =>
              directoryDepth(path.posix.dirname(b)) -
              directoryDepth(path.posix.dirname(a)),
          );
        const nearest = candidates.at(0);
        if (!nearest)
          throw new Error(`Missing toolchain lockfile: ${file}:${dependency}`);
        const lockDirectory = path.posix.dirname(nearest[0]);
        const owner = [...manifests]
          .filter(
            ([ownerFile, ownerManifest]) =>
              typeof ownerManifest["packageManager"] === "string" &&
              isAncestor(
                path.posix.dirname(ownerFile),
                path.posix.dirname(file),
              ),
          )
          .sort(
            ([a], [b]) =>
              directoryDepth(path.posix.dirname(b)) -
              directoryDepth(path.posix.dirname(a)),
          )
          .at(0);
        const ownerManager = owner?.[1]["packageManager"];
        const sameOwner = candidates.filter(
          ([candidate]) => path.posix.dirname(candidate) === lockDirectory,
        );
        const selectedLocks = sameOwner.filter(([candidate]) => {
          if (typeof ownerManager !== "string") return true;
          const lockName = path.posix.basename(candidate);
          if (ownerManager.startsWith("bun@")) return lockName === "bun.lock";
          if (ownerManager.startsWith("pnpm@"))
            return lockName === "pnpm-lock.yaml";
          if (ownerManager.startsWith("yarn@")) return lockName === "yarn.lock";
          if (ownerManager.startsWith("npm@"))
            return (
              lockName === "package-lock.json" ||
              lockName === "npm-shrinkwrap.json"
            );
          return false;
        });
        const selected = selectedLocks.at(0);
        if (selectedLocks.length !== 1 || !selected)
          throw new Error(
            `Ambiguous or missing effective lockfile: ${file}:${dependency}`,
          );
        const [lockFile, lock] = selected;
        const resolved = boundResolution({
          lockFile,
          lock,
          file,
          manifest,
          dependency,
          name,
        });
        if (
          tool === "typescript" &&
          resolved.some((item) => item.name !== name)
        )
          throw new Error(
            `Compiler lock name does not match effective declaration: ${file}:${dependency}`,
          );
        if (
          tool === "typescript" &&
          nonRegistryResolution(sourceSpecifier) &&
          resolved.some((item) => item.sourceProof.type !== "immutable")
        )
          throw new Error(
            `Compiler source has no immutable identity: ${file}:${dependency}`,
          );
        if (
          tool === "typescript" &&
          /^(?:git(?:\+[^:]+)?:|github:|gitlab:|bitbucket:|ssh:|git@)/i.test(
            sourceSpecifier,
          ) &&
          resolved.some(
            (item) =>
              !/(?:git(?:\+[^:]+)?:|github:|gitlab:|bitbucket:|ssh:|git@|\.git(?:#|["\\]))/i.test(
                item.identity,
              ),
          )
        )
          throw new Error(
            `Compiler Git source has no matching immutable identity: ${file}:${dependency}`,
          );
        const range = effectiveSpecifier.startsWith("npm:")
          ? effectiveSpecifier.slice(effectiveSpecifier.lastIndexOf("@") + 1)
          : effectiveSpecifier;
        // A registry range a workspace member satisfies links that member;
        // its manifest version is the resolved version.
        const resolvedVersion = (version: string): unknown =>
          version.startsWith("workspace:")
            ? manifests.get(
                path.posix.join(
                  lockDirectory,
                  version.slice("workspace:".length),
                  "package.json",
                ),
              )?.["version"]
            : version;
        if (
          validRange(range) &&
          !resolved.some((item) => {
            const version = resolvedVersion(item.version);
            return (
              typeof version === "string" &&
              valid(version) !== null &&
              satisfies(version, range)
            );
          })
        )
          throw new Error(
            `Toolchain lock resolution does not satisfy manifest: ${file}:${dependency}`,
          );
        for (const item of resolved)
          tools[tool].add(
            `${file}:${dependency}=>${item.location}:${item.name}@${item.version}:${item.identity}`,
          );
      }
    }
  }
  for (const [lockFile, lock] of locks) {
    for (const item of lock.resolutions) {
      tools[item.tool].add(
        `${lockFile}:${item.location}:${item.dependency}=>${item.name}@${item.version}:${item.identity}`,
      );
      if (item.tool === "typescript")
        typescript.add(`${item.name}@${item.version}`);
    }
    if (path.posix.basename(lockFile) !== "pnpm-lock.yaml") continue;
    for (const [directory, dependencies] of Object.entries(lock.importers))
      for (const [dependency, version] of Object.entries(dependencies)) {
        // Importer versions are resolved descriptors, not npm alias specs.
        // Local/non-registry dependencies must never be reinterpreted as aliases.
        const namedTool = changedPackageTool(dependency);
        const nonRegistry = nonRegistryResolution(version);
        const registryName = importerRegistryName({ dependency, version });
        const tool =
          (registryName === undefined
            ? undefined
            : changedPackageTool(registryName)) ??
          namedTool ??
          (nonRegistry
            ? undefined
            : lock.resolutions.find((item) => item.dependency === dependency)
                ?.tool);
        if (tool !== undefined)
          tools[tool].add(
            `${lockFile}:importer:${directory}:${dependency}:${version}`,
          );
      }
  }
  if (bunVersions.size > 1)
    throw new Error("Conflicting Bun runtime versions in tracked declarations");
  const bun = [...bunVersions].sort();
  if (bunRanges.length > 0 && bun.length === 0)
    throw new Error("Bun engine range has no exact runtime declaration");
  for (const range of bunRanges)
    if (!bun.every((version) => satisfies(version, range)))
      throw new Error("Bun runtime does not satisfy tracked engine range");
  return { tools, current: { bun, typescript: [...typescript].sort() } };
};

export const detectToolchainChanges = async ({
  repo,
  since,
}: {
  repo: string;
  since: string;
}): Promise<ToolchainChanges> => {
  try {
    const refs = await Promise.all(
      [since, "HEAD"].map(async (ref) => {
        const { stdout } = await git(
          "git",
          ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`],
          { cwd: repo, encoding: "utf8" },
        );
        const oid = stdout.trim();
        if (!/^[a-f0-9]{40,64}$/.test(oid))
          throw new Error("Invalid Git commit response");
        return oid;
      }),
    );
    const previousRef = refs.at(0);
    const currentRef = refs.at(1);
    if (!previousRef || !currentRef)
      throw new Error("Missing Git comparison snapshot");
    const [previousEntries, currentEntries] = await Promise.all([
      readTree({ repo, ref: previousRef }),
      readTree({ repo, ref: currentRef }),
    ]);
    const snapshots = await readSnapshots({
      repo,
      trees: [previousEntries, currentEntries],
    });
    const previousSnapshot = snapshots.at(0);
    const currentSnapshot = snapshots.at(1);
    if (!previousSnapshot || !currentSnapshot)
      throw new Error("Missing toolchain snapshot");
    const previous = parseSnapshot(previousSnapshot);
    const current = parseSnapshot(currentSnapshot);
    const tools = toolchainChangedTools.filter(
      (tool) =>
        stableJson([...previous.tools[tool]].sort()) !==
        stableJson([...current.tools[tool]].sort()),
    );
    return {
      status: "compared",
      changed: tools.length > 0,
      tools,
      current: current.current,
    };
  } catch (error) {
    return {
      status: "unreadable",
      changed: true,
      tools: [...toolchainChangedTools],
      error:
        error instanceof Error
          ? error.message
          : "Unreadable toolchain Git snapshot",
    };
  }
};
