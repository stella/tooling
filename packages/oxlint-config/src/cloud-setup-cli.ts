#!/usr/bin/env node
import { constants } from "node:fs";
import { open, readFile, realpath } from "node:fs/promises";
import { join } from "node:path";

import { cloudSetupPath, generateCloudSetup } from "./cloud-setup";
import {
  cloudClaudeSettingsPath,
  cloudSessionStartFix,
  mergeCloudClaudeSettings,
} from "./cloud-setup-claude";
import {
  checkGeneratedOutput,
  generationDiagnostics,
  writeGeneratedFile,
} from "./generated-file";
import { repositoryBun } from "./toolchain-bun";
import {
  parseToolchainConfiguration,
  readToolchainInputs,
} from "./toolchain-guard";
import { cloudNodeRelease } from "./toolchain-node";
import { parseToolchainPolicy } from "./toolchain-schema";

const usage =
  "Usage: stll-cloud-setup (run from repository root)\n       stll-cloud-setup --help";
const readClaudeSettings = async (destination: string) => {
  try {
    if ((await checkGeneratedOutput(destination)) === undefined)
      return undefined;
    const input = await open(
      destination,
      constants.O_RDONLY | constants.O_NOFOLLOW,
    );
    try {
      const opened = await input.stat();
      if (!opened.isFile() || opened.nlink !== 1)
        throw new Error(
          "settings must be a single-link regular repository file",
        );
      return { text: await input.readFile("utf8"), mode: opened.mode & 0o777 };
    } finally {
      await input.close();
    }
  } catch (error) {
    throw new Error(
      `cannot safely merge ${cloudClaudeSettingsPath}: ${error instanceof Error ? error.message : String(error)}; ${cloudSessionStartFix}`,
      { cause: error },
    );
  }
};

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// Work on the source declaration. The parsed form fills defaults and omits
// details that belong to other toolchain commands.
const withoutNodePins = (input: unknown) => {
  if (!record(input) || !record(input["cloud"]))
    throw new Error("Missing cloud declaration");
  const cloud = input["cloud"];
  const archives = cloud["runtimeArchiveSha256"];
  if (!record(archives)) throw new Error("Missing runtime archive declaration");
  delete archives["node"];
  if (Object.keys(archives).length === 0) delete cloud["runtimeArchiveSha256"];
  return JSON.stringify(input, null, 2) + "\n";
};

const main = async () => {
  const args = process.argv.slice(2);
  if (args.length === 1 && args.at(0) === "--help") {
    process.stdout.write(`${usage}\n`);
    return;
  }
  if (args.length !== 0) throw new Error(usage);
  const root = await realpath(process.cwd());
  const { files, diagnostics } = readToolchainInputs(root);
  const destination = join(root, cloudSetupPath);
  const settingsDestination = join(root, cloudClaudeSettingsPath);
  // Validate settings separately to retain actionable merge diagnostics.
  const settings = await readClaudeSettings(settingsDestination);
  const remainingDiagnostics = await generationDiagnostics({
    diagnostics,
    outputs: [
      { relative: cloudSetupPath, destination },
      { relative: cloudClaudeSettingsPath, destination: settingsDestination },
    ],
  });
  if (remainingDiagnostics.length > 0)
    throw new Error(
      remainingDiagnostics
        .map(
          ({ path, message }) =>
            `${path}: ${message}${path === cloudClaudeSettingsPath ? `; ${cloudSessionStartFix}` : ""}`,
        )
        .join("\n"),
    );
  const text = files["stll-toolchain.json"];
  if (text === undefined)
    throw new Error("requires tracked stll-toolchain.json");
  const { cloud, rustExceptions } = parseToolchainConfiguration(
    JSON.parse(text),
  );
  if (cloud === undefined)
    throw new Error("requires an explicit cloud declaration");
  const nodeVersion = files[".node-version"];
  const sharedPolicy = parseToolchainPolicy(
    JSON.parse(
      await readFile(new URL("../toolchain.json", import.meta.url), "utf8"),
    ),
  );
  const policy = {
    ...sharedPolicy,
    bun: repositoryBun(sharedPolicy.bun, files["package.json"]),
  };
  const selected = nodeVersion?.trim();
  const target =
    selected === undefined ? undefined : cloudNodeRelease(policy, selected);
  const local = cloud.runtimeArchiveSha256?.node;
  const shared =
    target === undefined ? undefined : policy.nodeArchiveSha256[target];
  let migrated: string | undefined;
  if (local && shared && selected !== undefined) {
    const pins = local[selected];
    if (
      !pins ||
      (selected === target &&
        (pins.amd64 !== shared.amd64 || pins.arm64 !== shared.arm64))
    )
      throw new Error(
        "Review conflicting cloud.runtimeArchiveSha256.node before updating Node",
      );
    migrated = withoutNodePins(JSON.parse(text));
  }
  const effective =
    migrated === undefined
      ? cloud
      : parseToolchainConfiguration(JSON.parse(migrated)).cloud;
  if (!effective) throw new Error("Missing cloud declaration");
  const script = generateCloudSetup({
    policy,
    cloud: effective,
    nodeVersion: target,
    files,
    rustExceptions,
  });
  const mergedSettings = mergeCloudClaudeSettings(settings?.text);
  const updates = [];
  for (const [file, contents] of [
    ["stll-toolchain.json", migrated],
    [
      ".node-version",
      target === undefined || selected === target ? undefined : target + "\n",
    ],
  ] as const) {
    if (contents === undefined) continue;
    const path = join(root, file);
    const current = await checkGeneratedOutput(path);
    if (!current) throw new Error(`Missing tracked ${file}`);
    updates.push({
      destination: path,
      text: contents,
      mode: current.mode & 0o777,
    });
  }
  for (const update of updates) await writeGeneratedFile(update);
  await writeGeneratedFile({ destination, text: script, mode: 0o755 });
  if (mergedSettings !== settings?.text)
    await writeGeneratedFile({
      destination: settingsDestination,
      text: mergedSettings,
      mode: settings?.mode ?? 0o644,
    });
  process.stdout.write(
    `Generated ${cloudSetupPath} and ${cloudClaudeSettingsPath}\n`,
  );
};

main().catch((error: unknown) => {
  process.stderr.write(
    `cloud-setup: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
