import { readFile, realpath } from "node:fs/promises";
import { join, posix } from "node:path";

import { checkGeneratedOutput, writeGeneratedFile } from "./generated-file";
import {
  memberOwnershipHeader,
  ownershipHeader,
  previousMemberPaths,
  removePreviousMemberPolicy,
  resetPolicy,
} from "./rust-policy-ownership";
import {
  type CargoRoot,
  governedManifests,
  governingConfigurations,
  repositoryCargoRoots,
  trackedRustFiles,
} from "./rust-policy-roots";
import { parseRustToml } from "./rust-toml";
import { rustWorkspaceMembers, safeManifest } from "./rust-workspace-members";

declare const STLL_RUST_TEMPLATES: Record<string, string>;
const array = (value: unknown): value is unknown[] => Array.isArray(value);
const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const keys = (value: Record<string, unknown>, allowed: string[]) => {
  if (Object.keys(value).some((key) => !allowed.includes(key)))
    throw new Error("unknown Rust policy input field");
};
const policyKinds = ["single-crate", "workspace", "repository"] as const;
/** Each entry names one manifest, so a new crate is never excluded implicitly. */
const parseExclusions = (input: unknown) => {
  if (!array(input)) throw new Error("exclusions must be an array");
  const files = new Set<string>();
  for (const entry of input) {
    if (!record(entry)) throw new Error("exclusion must be an object");
    keys(entry, ["file", "reason"]);
    const { file, reason } = entry;
    if (
      typeof file !== "string" ||
      typeof reason !== "string" ||
      reason.trim().length === 0
    )
      throw new Error("exclusions require file and nonempty reason");
    if (files.has(file))
      throw new Error(`duplicate Rust policy exclusion: ${file}`);
    files.add(file);
  }
  return files;
};
const clippyHosts = ["linux", "macos", "windows"] as const;
/** Each entry limits how Clippy runs on one Cargo root. */
const parseClippy = (input: unknown) => {
  if (!array(input)) throw new Error("clippy must be an array");
  const roots = new Map<
    string,
    {
      hosts: (typeof clippyHosts)[number][] | undefined;
      features: string[] | undefined;
      targets: string[] | undefined;
      reason: string;
    }
  >();
  for (const entry of input) {
    if (!record(entry)) throw new Error("clippy entry must be an object");
    keys(entry, ["file", "hosts", "features", "targets", "reason"]);
    const { file, reason } = entry;
    if (
      typeof file !== "string" ||
      typeof reason !== "string" ||
      reason.trim().length === 0 ||
      (entry["hosts"] === undefined &&
        entry["features"] === undefined &&
        entry["targets"] === undefined)
    )
      throw new Error(
        "clippy entries require file, nonempty reason, and hosts, features or targets",
      );
    if (roots.has(file)) throw new Error(`duplicate clippy entry: ${file}`);
    const hosts = optionalList(entry["hosts"])?.map((name) => {
      const host = clippyHosts.find((known) => known === name);
      if (host === undefined)
        throw new Error(`clippy hosts must be ${clippyHosts.join(", ")}`);
      return host;
    });
    const features = optionalList(entry["features"])?.map((feature) => {
      if (typeof feature !== "string" || !/^[^\s,-][^\s,]*$/u.test(feature))
        throw new Error("clippy features must be Cargo feature names");
      return feature;
    });
    const targets = optionalList(entry["targets"])?.map((target) => {
      if (typeof target !== "string" || !/^[a-z0-9][\w.-]*$/u.test(target))
        throw new Error("clippy targets must be Rust target triples");
      return target;
    });
    roots.set(file, { hosts, features, targets, reason });
  }
  return roots;
};
const optionalList = (value: unknown) => {
  if (value === undefined) return undefined;
  if (
    !array(value) ||
    value.length === 0 ||
    new Set(value).size !== value.length
  )
    throw new Error(
      "clippy hosts, features and targets must be nonempty unique arrays",
    );
  return value;
};
export const parseRustPolicy = (input: unknown) => {
  if (!record(input)) throw new Error("Rust policy input must be an object");
  keys(input, ["kind", "clippy", "exceptions", "exclusions", "testRunner"]);
  const testRunner = input["testRunner"];
  if (
    testRunner !== undefined &&
    testRunner !== "cargo" &&
    testRunner !== "nextest"
  )
    throw new Error("testRunner must be cargo or nextest");
  const kind = policyKinds.find((known) => known === input["kind"]);
  if (kind === undefined)
    throw new Error("kind must be single-crate, workspace or repository");
  const exceptions = input["exceptions"] ?? [];
  if (!Array.isArray(exceptions))
    throw new Error("exceptions must be an array");
  const parsedExceptions = exceptions.map((entry: unknown) => {
    if (!record(entry)) throw new Error("exception must be an object");
    keys(entry, ["file", "path", "value", "reason", "mode"]);
    if (
      typeof entry["file"] !== "string" ||
      !Array.isArray(entry["path"]) ||
      entry["path"].length === 0 ||
      !entry["path"].every(
        (part: unknown) => typeof part === "string" && part.length > 0,
      ) ||
      !("value" in entry) ||
      typeof entry["reason"] !== "string" ||
      entry["reason"].trim().length === 0
    )
      throw new Error(
        "exceptions require file, nonempty path, value and reason",
      );
    const mode = entry["mode"] === undefined ? "replace" : entry["mode"];
    if (mode !== "replace" && mode !== "append")
      throw new Error("invalid Rust policy exception mode");
    const path = entry["path"].map((part: unknown) => {
      if (typeof part !== "string") throw new Error("invalid exception path");
      return part;
    });
    return { file: entry["file"], path, value: entry["value"], mode };
  });
  return {
    kind,
    testRunner,
    exceptions: parsedExceptions,
    clippy: parseClippy(input["clippy"] ?? []),
    exclusions: parseExclusions(input["exclusions"] ?? []),
  };
};
const merge = (
  target: Record<string, unknown>,
  policy: Record<string, unknown>,
) => {
  for (const [key, value] of Object.entries(policy)) {
    if (!record(value)) {
      target[key] = value;
      continue;
    }
    const existing = target[key];
    if (existing !== undefined && !record(existing))
      throw new Error(`policy table conflicts with value: ${key}`);
    const table = record(existing) ? existing : {};
    merge(table, value);
    target[key] = table;
  }
};
const requirePolicyTable = (value: unknown): Record<string, unknown> => {
  if (!record(value))
    throw new Error("exception path must name an existing policy value");
  return value;
};
export const rustTemplate = async (name: string) => {
  const text =
    typeof STLL_RUST_TEMPLATES === "undefined"
      ? await readFile(
          new URL(`../../../rust/${name}`, import.meta.url),
          "utf8",
        )
      : STLL_RUST_TEMPLATES[name];
  if (text === undefined) throw new Error(`missing Rust template: ${name}`);
  return parseRustToml(text);
};
const optionalText = async (path: string) => {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT")
      return undefined;
    throw error;
  }
};
type CheckExclusionsOptions = {
  exclusions: ReadonlySet<string>;
  manifests: readonly string[];
  governed: ReadonlySet<string>;
};
const checkExclusions = ({
  exclusions,
  manifests,
  governed,
}: CheckExclusionsOptions) => {
  for (const file of exclusions) {
    if (!manifests.includes(file))
      throw new Error(
        `exclusion matches no tracked Cargo.toml: ${file}; correct the path or remove the entry`,
      );
    if (governed.has(file))
      throw new Error(
        `excluded manifest belongs to a governed Cargo root: ${file}; remove it from workspace.members, or add it to workspace.exclude when only a glob or path dependency selects it; otherwise remove the exclusion`,
      );
  }
};
const checkClippyRoots = (
  clippy: ReadonlyMap<string, unknown>,
  roots: readonly CargoRoot[],
) => {
  const manifests = new Set(
    roots.map(({ directory }) => posix.join(directory, "Cargo.toml")),
  );
  for (const file of clippy.keys())
    if (!manifests.has(file))
      throw new Error(
        `clippy entry matches no Cargo root: ${file}; correct the path or remove the entry`,
      );
};
export const uncoveredManifests = (files: readonly string[]) =>
  `Cargo manifests outside the Rust policy: ${files.join(", ")}; add them to workspace.members, or set "kind" to "repository" to cover every Cargo root, then run stll-rust-policy. Exclude only vendored third-party crates, under "exclusions" with a reason`;
type PolicyTargetsOptions = {
  repository: string;
  policy: ReturnType<typeof parseRustPolicy>;
  mode: "write" | "check";
};
type PolicyTargets = {
  roots: CargoRoot[];
  configurations: string[];
  uncovered: string[];
};
/** Resolve what the policy governs and which tracked manifests it does not reach. */
export const policyTargets = async ({
  repository,
  policy: { kind, clippy, exclusions },
  mode,
}: PolicyTargetsOptions): Promise<PolicyTargets> => {
  if (kind === "repository") {
    const { manifests, configurations } = trackedRustFiles(repository);
    const roots = await repositoryCargoRoots(
      repository,
      manifests.filter((file) => !exclusions.has(file)),
    );
    checkClippyRoots(clippy, roots);
    const governed = governedManifests(roots);
    checkExclusions({ exclusions, manifests, governed });
    return {
      roots,
      configurations: governingConfigurations(configurations, governed),
      uncovered: [],
    };
  }
  const manifest = await safeManifest(repository, ".");
  if (manifest === undefined)
    throw new Error(
      `${kind} kind requires a root Cargo.toml; use repository kind for Cargo roots in subdirectories`,
    );
  const members =
    kind === "workspace"
      ? await rustWorkspaceMembers(repository, manifest)
      : [];
  const roots: CargoRoot[] = [{ directory: ".", kind, members }];
  checkClippyRoots(clippy, roots);
  // Generation needs Git only to validate exclusions.
  if (mode === "write" && exclusions.size === 0)
    return { roots, configurations: [], uncovered: [] };
  const { manifests } = trackedRustFiles(repository);
  // Otherwise an empty index would look like full coverage.
  if (!manifests.includes("Cargo.toml"))
    throw new Error(
      "the root Cargo.toml is not tracked by Git; run git add Cargo.toml, or restore the Git index if it is missing",
    );
  const governed = governedManifests(roots);
  checkExclusions({ exclusions, manifests, governed });
  return {
    roots,
    configurations: [],
    uncovered:
      mode === "write"
        ? []
        : manifests.filter(
            (file) => !governed.has(file) && !exclusions.has(file),
          ),
  };
};
type RootPlan = CargoRoot & { previousMembers: string[] };
type GenerateRustPolicyOptions = {
  root: string;
  input: unknown;
  mode: "write" | "check";
};
export const generateRustPolicy = async ({
  root,
  input,
  mode,
}: GenerateRustPolicyOptions) => {
  const policy = parseRustPolicy(input);
  const repository = await realpath(root);
  const { roots, configurations, uncovered } = await policyTargets({
    repository,
    policy,
    mode,
  });
  const failures: string[] = [];
  if (uncovered.length > 0) failures.push(uncoveredManifests(uncovered));
  const outputs = new Map<string, Record<string, unknown>>();
  const rootPlans = new Map<string, RootPlan>();
  const memberFiles = new Set<string>();
  for (const { directory, kind, members } of roots) {
    const file = posix.join(directory, "Cargo.toml");
    const source = await readFile(join(repository, file), "utf8");
    const cargoPolicy = await rustTemplate(
      kind === "workspace" ? "cargo-workspace.toml" : "cargo-root.toml",
    );
    const workspace = parseRustToml(source)["workspace"];
    const generatedWorkspace = cargoPolicy["workspace"];
    // Cargo's resolver belongs to the project; the template supplies a default.
    if (
      record(workspace) &&
      record(generatedWorkspace) &&
      workspace["resolver"] !== undefined
    )
      generatedWorkspace["resolver"] = workspace["resolver"];
    for (const member of members)
      memberFiles.add(posix.join(directory, member));
    if (memberFiles.has(file))
      merge(cargoPolicy, { lints: { workspace: true } });
    outputs.set(file, cargoPolicy);
    rootPlans.set(file, {
      kind,
      directory,
      members,
      previousMembers: previousMemberPaths(source),
    });
  }
  const config = await rustTemplate("cargo-config.toml");
  if (policy.testRunner === "nextest") {
    const aliases = config["alias"];
    if (!record(aliases)) throw new Error("missing Cargo aliases");
    aliases["ci-test"] =
      "nextest run --workspace --all-features --locked --cargo-profile ci";
    // Nextest does not discover doctests.
    aliases["ci-test-doc"] =
      "test --workspace --all-features --locked --doc --profile ci";
  }
  // Cargo, Clippy and rustfmt search parent directories: root files serve every crate.
  outputs.set(".cargo/config.toml", config);
  for (const file of new Set([
    "rustfmt.toml",
    "clippy.toml",
    ...configurations,
  ]))
    outputs.set(
      file,
      await rustTemplate(posix.basename(file).replace(/^\./u, "")),
    );
  for (const member of memberFiles)
    if (!rootPlans.has(member))
      outputs.set(member, { lints: { workspace: true } });
  const seen = new Set<string>();
  for (const exception of policy.exceptions) {
    const signature = JSON.stringify([exception.file, exception.path]);
    if (seen.has(signature)) throw new Error("duplicate Rust policy exception");
    seen.add(signature);
    let table = outputs.get(exception.file);
    if (table === undefined)
      throw new Error("exception file is not a generated output");
    if (
      exception.path.length === 2 &&
      exception.path.at(0) === "lints" &&
      exception.path.at(1) === "workspace"
    )
      throw new Error(
        "workspace lint inheritance is structural and cannot be excepted",
      );
    const last = exception.path.at(-1);
    for (const key of exception.path.slice(0, -1)) {
      if (!Object.hasOwn(table, key))
        throw new Error("exception path must name an existing policy value");
      table = requirePolicyTable(table[key]);
    }
    if (
      last === undefined ||
      !Object.hasOwn(table, last) ||
      record(table[last])
    )
      throw new Error("exception must replace a policy leaf");
    const previous = table[last];
    if (
      typeof previous !== typeof exception.value ||
      Array.isArray(previous) !== Array.isArray(exception.value) ||
      exception.value === null
    )
      throw new Error("exception must preserve the policy value type");
    if (exception.mode === "append") {
      if (!array(previous) || !array(exception.value))
        throw new Error("append requires a policy array");
      table[last] = [...previous, ...exception.value];
    } else {
      table[last] = exception.value;
    }
  }
  const plans = [];
  const localLints: string[] = [];
  const retired = new Set(
    [...rootPlans.values()]
      .flatMap(({ directory, previousMembers }) =>
        previousMembers.map((member) => posix.join(directory, member)),
      )
      .filter((file) => !outputs.has(file)),
  );
  for (const file of [...outputs.keys(), ...retired]) {
    const owned = outputs.get(file);
    const destination = join(repository, file);
    let parent = repository;
    for (const segment of file.split("/").slice(0, -1)) {
      parent = join(parent, segment);
      await checkGeneratedOutput(join(parent, ".stll-path-check"));
    }
    const stat = await checkGeneratedOutput(destination);
    const current = await optionalText(destination);
    if (owned === undefined && current === undefined) continue;
    if (file.endsWith("Cargo.toml") && current === undefined)
      throw new Error(`missing manifest: ${file}`);
    const document = current === undefined ? {} : parseRustToml(current);
    const rootPlan = rootPlans.get(file);
    if (rootPlan?.kind === "workspace" && !record(document["workspace"]))
      throw new Error("workspace kind requires a workspace manifest");
    if (rootPlan?.kind === "single-crate" && "workspace" in document)
      throw new Error("use workspace kind for workspace manifests");
    if (owned === undefined) {
      if (current === undefined)
        throw new Error("retired member source missing");
      if (removePreviousMemberPolicy(file, current, document) === "unmanaged")
        continue;
    } else {
      resetPolicy(file, current, document, owned);
      // Reset has removed generated lints, so only project values remain here.
      const lints = document["lints"];
      if (
        memberFiles.has(file) &&
        record(lints) &&
        Object.keys(lints).some((key) => key !== "workspace")
      )
        localLints.push(file);
      if (
        rootPlan?.kind === "single-crate" &&
        record(lints) &&
        lints["workspace"] === true
      )
        throw new Error(
          `single-crate lints cannot inherit workspace policy: ${file}; remove lints.workspace`,
        );
      merge(document, owned);
    }
    const indexHeader =
      rootPlan === undefined ? "" : memberOwnershipHeader(rootPlan.members);
    const text = `# Generated by stll-rust-policy; edit policy input for exceptions.\n${ownershipHeader(file, owned ?? {})}${indexHeader}${Bun.TOML.stringify(document)}`;
    plans.push({
      file,
      destination,
      text,
      current,
      mode: stat === undefined ? 0o644 : stat.mode & 0o777,
    });
  }
  if (localLints.length > 0)
    failures.push(
      `remove local lint tables before workspace inheritance: ${localLints.join(", ")}`,
    );
  if (failures.length > 0) throw new Error(failures.join("\n"));
  const drift = plans
    .filter(({ text, current }) => text !== current)
    .map(({ file }) => file);
  if (mode === "check") return drift;
  const journals = [];
  const dependents = [];
  for (const plan of plans) {
    const rootPlan = rootPlans.get(plan.file);
    if (rootPlan === undefined) {
      dependents.push(plan);
      continue;
    }
    const { members, previousMembers } = rootPlan;
    const union = [...new Set([...previousMembers, ...members])].sort();
    const journalText = plan.text.replace(
      memberOwnershipHeader(members),
      memberOwnershipHeader(union),
    );
    journals.push({ plan, journalText });
  }
  // Write ahead every cleanup obligation, including pending new enrollments.
  for (const { plan, journalText } of journals)
    if (journalText !== plan.current)
      await writeGeneratedFile({ ...plan, text: journalText });
  for (const plan of dependents)
    if (plan.text !== plan.current) await writeGeneratedFile(plan);
  // Retire obligations only after every affected member has been written.
  for (const { plan, journalText } of journals)
    if (plan.text !== journalText) await writeGeneratedFile(plan);
  return drift;
};
