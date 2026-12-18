#!/usr/bin/env bun
// CI gate: catches stale workspace `"version"` fields cached in bun.lock.
//
// Why this exists: `bun install` (even non-frozen) does NOT rewrite the
// `"version"` field bun.lock records for an already-present workspace entry
// when only that package's own package.json version changed — it only
// re-resolves dependency ranges. `bun install --frozen-lockfile` (what CI
// runs everywhere) validates that the dependency graph still satisfies the
// lockfile; it does not compare workspace self-versions either. So neither
// the normal install path nor the frozen-lockfile CI gate ever notices a
// workspace's recorded version drifting behind its package.json — and
// `bun pm pack` reads the *lockfile's* cached version when resolving
// workspace:* ranges for publish, so a stale entry silently ships a wrong
// dependency range (see the @stll/docx-core ^0.4.0-vs-0.5.0 incident this
// script was added to prevent).
//
// The same blind spot covers every other field bun.lock copies from a
// manifest: workspace dependency specs (a release that bumps @stll/time
// rewrites test-kit's dependency on it), peer ranges, optional peers, and the
// root `trustedDependencies`, `overrides` and `patchedDependencies`.
//
// This script is the single owner of keeping bun.lock in step with the
// manifests: check-only by default for CI. `--write` repairs self-versions
// byte for byte, then runs `bun install --lockfile-only` when a recorded
// manifest field is stale, and fails if anything still differs.

import { readdir } from "node:fs/promises";
import { join } from "node:path";

import {
  lockfileManifestDrift,
  syncWorkspaceVersions,
} from "./lib/bun-lock-workspace-versions";
import { workspaceVersionOutputs } from "./lib/release-generated-paths";
import { syncWorkspaceToolchainPins } from "./lib/toolchain-workspace-versions";

const ROOT = join(import.meta.dirname, "..");

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const readJson = async (path: string): Promise<Record<string, unknown>> => {
  const value: unknown = JSON.parse(await Bun.file(path).text());
  if (!isRecord(value)) throw new Error(`${path} must contain a JSON object`);
  return value;
};

const packagesDir = join(ROOT, "packages");
const entries = await readdir(packagesDir, { withFileTypes: true });
const workspaceDirs = entries
  .filter((entry) => entry.isDirectory())
  .map((entry) => `packages/${entry.name}`)
  .sort();

const lockText = await Bun.file(
  join(ROOT, workspaceVersionOutputs.lockfile),
).text();

const args = process.argv.slice(2);
const invalidArgs = args.filter((arg) => arg !== "--write");
if (invalidArgs.length > 0 || args.length > 1) {
  throw new Error(
    "Usage: bun scripts/check-lockfile-workspace-versions.ts [--write]",
  );
}
const write = args[0] === "--write";
const expectedVersions = new Map<string, string>();
const packageNames = new Map<string, string>();
const manifests = new Map<string, Record<string, unknown>>([
  ["", await readJson(join(ROOT, "package.json"))],
]);

for (const workspaceDir of workspaceDirs) {
  // A directory under packages/ is not necessarily a real workspace: skip
  // it (rather than crash the guard) if its package.json is missing or
  // fails to parse.
  const pkg = await readJson(join(ROOT, workspaceDir, "package.json")).catch(
    () => null,
  );
  if (pkg === null) continue;
  const name = pkg["name"];
  const version = pkg["version"];
  if (typeof name !== "string" || typeof version !== "string") continue;

  manifests.set(workspaceDir, pkg);
  expectedVersions.set(workspaceDir, version);
  packageNames.set(workspaceDir, name);
}

const toolchainPath = join(ROOT, workspaceVersionOutputs.toolchain);
const toolchainResult = syncWorkspaceToolchainPins({
  policyText: await Bun.file(toolchainPath).text(),
  workspaceVersions: new Map(
    [...expectedVersions].map(([directory, version]) => {
      const name = packageNames.get(directory);
      if (name === undefined)
        throw new Error(`missing workspace name: ${directory}`);
      return [name, version];
    }),
  ),
});
if (!write && toolchainResult.mismatches.length > 0) {
  for (const { name, expected, actual } of toolchainResult.mismatches)
    console.error(
      `toolchain.json: ${name} must match its release version ${expected}, found ${String(actual)}`,
    );
  process.exit(1);
}

const result = syncWorkspaceVersions(lockText, expectedVersions);
const unrepairable = result.mismatches.filter(({ actual }) => actual === null);

if (
  write &&
  unrepairable.length === 0 &&
  toolchainResult.mismatches.length > 0
) {
  await Bun.write(toolchainPath, toolchainResult.text);
  console.log(
    `toolchain.json workspace-version sync: updated ${toolchainResult.mismatches.length} owned tool(s).`,
  );
}

const lockfilePath = join(ROOT, workspaceVersionOutputs.lockfile);
if (write && unrepairable.length === 0 && result.text !== lockText) {
  await Bun.write(lockfilePath, result.text);
  console.log(
    `bun.lock workspace-version sync: updated ${result.mismatches.length} workspace(s).`,
  );
}

const manifestDrift = async () =>
  lockfileManifestDrift({
    lockfile: Bun.JSONC.parse(await Bun.file(lockfilePath).text()),
    manifests,
  });

const driftLocation = (workspace: string | null) => {
  if (workspace === null) return "bun.lock";
  return workspace === "" ? "(root)" : workspace;
};

let drift = await manifestDrift();
const refreshed = write && unrepairable.length === 0 && drift.length > 0;
if (refreshed) {
  // Bun refreshes the fields it copies from manifests on a lockfile-only
  // install, and changes nothing else when only those fields are stale.
  const installed = Bun.spawnSync({
    cmd: [process.execPath, "install", "--lockfile-only"],
    cwd: ROOT,
    stdout: "inherit",
    stderr: "inherit",
    timeout: 10 * 60_000,
  });
  if (installed.exitCode !== 0) {
    const changed =
      (await Bun.file(lockfilePath).text()) === lockText
        ? "bun.lock is unchanged"
        : "bun.lock differs from its state before this run";
    throw new Error(
      `bun install --lockfile-only failed (exit code ${String(installed.exitCode)}, signal ${String(installed.signalCode)}); ${changed}`,
    );
  }
  drift = await manifestDrift();
  if (drift.length === 0)
    console.log(
      "bun.lock manifest sync: refreshed the recorded manifest fields.",
    );
}

const driftLines = drift.map(
  ({ workspace, field, expected, actual }) =>
    `  - ${driftLocation(workspace)} ${field}: package.json has ${JSON.stringify(expected)}, bun.lock has ${JSON.stringify(actual)}`,
);
if (drift.length > 0 && refreshed) {
  console.error(
    [
      "bun.lock still differs from the manifests after bun install --lockfile-only:",
      "",
      ...driftLines,
      "",
      "Bun does not record these fields as the manifests state them, so --write cannot repair them.",
      "Change the manifest field to a form Bun records, or extend lockfileManifestDrift in",
      "scripts/lib/bun-lock-workspace-versions.ts if Bun stores an equivalent form.",
    ].join("\n"),
  );
  process.exitCode = 1;
} else if (drift.length > 0) {
  console.error(
    [
      "bun.lock manifest drift detected (bun install --frozen-lockfile does not compare these):",
      "",
      ...driftLines,
      "",
      "Refresh it with:",
      "",
      "    bun scripts/check-lockfile-workspace-versions.ts --write",
      "",
      "Then commit the refreshed bun.lock.",
    ].join("\n"),
  );
  process.exitCode = 1;
}

if (write && unrepairable.length === 0) {
  if (drift.length === 0) console.log("bun.lock sync: current. OK.");
  process.exit();
}

const mismatches = result.mismatches.map(({ workspace, expected, actual }) =>
  actual === null
    ? `${packageNames.get(workspace)} (${workspace}): no writable bun.lock version entry found`
    : `${packageNames.get(workspace)} (${workspace}): package.json is ${expected}, bun.lock has ${actual}`,
);

if (mismatches.length > 0) {
  console.error(
    [
      "bun.lock workspace-version drift detected:",
      "",
      ...mismatches.map((line) => `  - ${line}`),
      "",
      write
        ? "The lockfile shape is incomplete; workspace entries must exist before they can be synchronized."
        : "A plain `bun install` will not fix cached workspace self-versions. Synchronize them with:",
      "",
      "    bun scripts/check-lockfile-workspace-versions.ts --write",
      "    bun install --frozen-lockfile",
      "",
      "Then commit the refreshed bun.lock.",
    ].join("\n"),
  );
  process.exit(1);
}

if (drift.length > 0) process.exit(1);

console.log(
  "bun.lock check: workspace versions and recorded manifest fields match. OK.",
);
