import { execFileSync } from "node:child_process";
import { join, posix } from "node:path";

import { readGitTrackedOutput } from "./git-tracked-output";
import { rustWorkspaceMembers, safeManifest } from "./rust-workspace-members";

const manifestName = "Cargo.toml";

/** One Cargo root; members are relative to its directory. */
export type CargoRoot = {
  directory: string;
  kind: "single-crate" | "workspace";
  members: string[];
};

export const governedManifests = (roots: readonly CargoRoot[]) =>
  new Set(
    roots.flatMap(({ directory, members }) =>
      [manifestName, ...members].map((file) => posix.join(directory, file)),
    ),
  );

/** Git decides what belongs to the repository; a failed read propagates. */
export const trackedRustFiles = (repository: string) => {
  // From a subdirectory Git lists only that subtree.
  const prefix = execFileSync("git", ["rev-parse", "--show-prefix"], {
    cwd: repository,
    encoding: "utf8",
    timeout: 60_000,
  }).trim();
  if (prefix !== "")
    throw new Error(
      `run stll-rust-policy from the repository root, not ${prefix}`,
    );
  // An unmerged index lists a path once per stage.
  const files = [
    ...new Set(readGitTrackedOutput(repository, "paths").split("\0")),
  ].sort();
  return {
    manifests: files.filter((file) => posix.basename(file) === manifestName),
    configurations: files.filter((file) =>
      /^\.?(?:clippy|rustfmt)\.toml$/u.test(posix.basename(file)),
    ),
  };
};

/** Derive every Cargo root: workspace manifests, then crates outside them all. */
export const repositoryCargoRoots = async (
  repository: string,
  manifests: readonly string[],
) => {
  if (manifests.length === 0)
    throw new Error("repository kind requires a tracked Cargo.toml");
  const documents = new Map<string, Record<string, unknown>>();
  for (const file of manifests) {
    const document = await safeManifest(repository, posix.dirname(file));
    if (document === undefined)
      throw new Error(
        `missing tracked manifest: ${file}; restore it or remove it from Git`,
      );
    documents.set(file, document);
  }
  const roots: CargoRoot[] = [];
  const owners = new Map<string, string>();
  for (const [file, document] of documents) {
    if (!("workspace" in document)) continue;
    const directory = posix.dirname(file);
    const members = await rustWorkspaceMembers(
      join(repository, directory),
      document,
    );
    for (const member of members) {
      const path = posix.join(directory, member);
      const isNestedRoot =
        path !== file && Object.hasOwn(documents.get(path) ?? {}, "workspace");
      const owner = isNestedRoot ? path : owners.get(path);
      if (owner !== undefined)
        throw new Error(
          `${path} belongs to two Cargo workspaces (${file} and ${owner}); add it to workspace.exclude in one of them`,
        );
      owners.set(path, file);
    }
    roots.push({ directory, kind: "workspace", members });
  }
  for (const [file, document] of documents)
    if (!("workspace" in document) && !owners.has(file))
      roots.push({
        directory: posix.dirname(file),
        kind: "single-crate",
        members: [],
      });
  return roots;
};

/** Clippy and rustfmt read only the nearest file, so each one must carry the policy. */
export const governingConfigurations = (
  configurations: readonly string[],
  governed: ReadonlySet<string>,
) =>
  configurations.filter((file) => {
    const directory = posix.dirname(file);
    return (
      directory === "." ||
      [...governed].some((manifest) => manifest.startsWith(`${directory}/`))
    );
  });
