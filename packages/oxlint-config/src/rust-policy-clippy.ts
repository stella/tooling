import { spawnSync } from "node:child_process";
import { realpath } from "node:fs/promises";
import { join, posix } from "node:path";

import {
  parseRustPolicy,
  policyTargets,
  rustTemplate,
  uncoveredManifests,
} from "./rust-policy";

const cargoTimeout = 45 * 60_000;

const hostOf = (platform: NodeJS.Platform) => {
  if (platform === "darwin") return "macos";
  if (platform === "win32") return "windows";
  return platform;
};

/** The generated ci-clippy alias, with declared features replacing all of them. */
const clippyArguments = (
  config: Record<string, unknown>,
  features: readonly string[] | undefined,
) => {
  const aliases = new Map(Object.entries(config["alias"] ?? {}));
  const alias: unknown = aliases.get("ci-clippy");
  if (typeof alias !== "string") throw new Error("missing Cargo Clippy alias");
  const words = alias.split(" ");
  if (features === undefined) return words;
  const position = words.indexOf("--all-features");
  if (position < 0) throw new Error("Cargo Clippy alias must select features");
  return words.toSpliced(position, 1, "--features", features.join(","));
};

/** Run Cargo inside the root, where its own toolchain and Cargo settings apply. */
const cargoPasses = (directory: string, arguments_: readonly string[]) => {
  const { error, status } = spawnSync("cargo", arguments_, {
    cwd: directory,
    stdio: "inherit",
    timeout: cargoTimeout,
  });
  if (error === undefined) return status === 0;
  if ("code" in error && error.code === "ETIMEDOUT") {
    process.stderr.write(
      `cargo ${arguments_.join(" ")} exceeded ${cargoTimeout / 60_000} minutes\n`,
    );
    return false;
  }
  throw new Error(`cannot run cargo: ${error.message}`);
};

type RunRustClippyOptions = {
  root: string;
  input: unknown;
  /** One root manifest; it must be able to run on this host. */
  only: string | undefined;
};
/** Format-check and lint every governed Cargo root, returning the failed ones. */
export const runRustClippy = async ({
  root,
  input,
  only,
}: RunRustClippyOptions) => {
  const policy = parseRustPolicy(input);
  const repository = await realpath(root);
  const { roots, uncovered } = await policyTargets({
    repository,
    policy,
    mode: "check",
  });
  if (uncovered.length > 0) throw new Error(uncoveredManifests(uncovered));
  const manifests = roots
    .map(({ directory }) => posix.join(directory, "Cargo.toml"))
    .sort();
  if (only !== undefined && !manifests.includes(only))
    throw new Error(
      `--root matches no Cargo root: ${only}; choose one of ${manifests.join(", ")}`,
    );
  const config = await rustTemplate("cargo-config.toml");
  const host = hostOf(process.platform);
  const passed: string[] = [];
  const failed: string[] = [];
  const details: string[] = [];
  const notRun: string[] = [];
  for (const manifest of only === undefined ? manifests : [only]) {
    const override = policy.clippy.get(manifest);
    if (
      override?.hosts !== undefined &&
      !override.hosts.some((known) => known === host)
    ) {
      notRun.push(
        `${manifest}: requires ${override.hosts.join(" or ")} (${override.reason})`,
      );
      continue;
    }
    const clippy = clippyArguments(config, override?.features);
    const steps = [
      // --all would also format path dependencies outside the workspace.
      ["fmt", "--", "--check"],
      clippy,
      ...(override?.targets ?? []).map((target) =>
        clippy.toSpliced(1, 0, "--target", target),
      ),
    ];
    const directory = join(repository, posix.dirname(manifest));
    const failures: string[] = [];
    for (const step of steps) {
      const command = `cargo ${step.join(" ")}`;
      process.stdout.write(`\n==> ${manifest}: ${command}\n`);
      if (!cargoPasses(directory, step)) failures.push(command);
    }
    if (failures.length === 0) passed.push(manifest);
    else {
      failed.push(manifest);
      details.push(`${manifest}: ${failures.join("; ")}`);
    }
  }
  process.stdout.write(
    [
      `\nRust policy Clippy on ${host}: ${passed.length} passed, ${failed.length} failed, ${notRun.length} not run`,
      ...passed.map((line) => `  passed   ${line}`),
      ...details.map((line) => `  FAILED   ${line}`),
      ...notRun.map((line) => `  NOT RUN  ${line}`),
      "",
    ].join("\n"),
  );
  if (passed.length === 0 && failed.length === 0)
    throw new Error(`no selected Cargo root can run on ${host}`);
  return failed;
};
