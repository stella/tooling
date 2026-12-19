import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { resolveNuxtPublishTarget } from "./publish-build-target-nuxt";
import { resolveVitePublishTarget } from "./publish-build-target-vite";
import {
  type PublishPacker,
  type PublishTarget,
  resolveManifestContract,
} from "./publish-contract";

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const exportPaths = (value: unknown): string[] => {
  if (typeof value === "string") return [value];
  if (value === null || value === undefined) return [];
  if (Array.isArray(value))
    return value.flatMap((item: unknown) => exportPaths(item));
  if (record(value)) return Object.values(value).flatMap(exportPaths);
  throw new Error("Invalid package export declaration");
};

const publishBuildScript = "build";
export const publishBuildLifecycleScripts = [
  `pre${publishBuildScript}`,
  `post${publishBuildScript}`,
] as const;
const assertPublishBuildLifecycle = (manifest: Record<string, unknown>) => {
  const scripts = manifest["scripts"];
  if (!record(scripts)) return;
  for (const script of publishBuildLifecycleScripts) {
    if (Object.hasOwn(scripts, script))
      throw new Error(
        `Publish target resolver does not support lifecycle script ${script}`,
      );
  }
};

/** JSON and declaration-only packages have no emitted JavaScript target. */
export const assetOnlyTarget = (
  manifest: unknown,
  packer: PublishPacker,
): PublishTarget | undefined => {
  if (!record(manifest)) throw new Error("Package manifest must be an object");
  assertPublishBuildLifecycle(manifest);
  if (record(manifest["scripts"]) && manifest["scripts"]["build"] !== undefined)
    return undefined;
  const published = resolveManifestContract({
    manifest,
    packer,
    target: { type: "types-only" },
  });
  const paths = (
    ["exports", "main", "module", "types", "typings", "bin"] as const
  ).flatMap((key) => exportPaths(published.entryPoints[key]));
  if (
    paths.length === 0 ||
    paths.some((item) => !/(?:\.json|\.d\.(?:ts|mts|cts))$/.test(item))
  )
    return undefined;
  return { type: "types-only" };
};

/** Supported build commands have no shell composition or runtime relocation. */
export const supportedPublishBuildCommand = (build: string) => {
  const command = build.replace(/[ \t]+/g, " ").replace(/^ | $/g, "");
  if (
    /^bun build (?:src\/[a-z][a-z0-9-]*\.ts )+--outdir=dist --target=bun --packages=external --splitting --sourcemap=linked --entry-naming='\[name\]\.mjs' --dts$/u.test(
      command,
    )
  )
    return "bun";
  switch (command) {
    case "vite build":
      return "vite";
    case "nuxt-module-build build":
      return "nuxt-module-build";
  }
  throw new Error(
    "Publish target resolver requires an exact single invocation: a Bun ESM library build, vite build, or nuxt-module-build build; shell composition, launchers, filters and CLI overrides are unsupported",
  );
};

export const resolvePublishBuildTarget = async (
  directory: string,
  packer: PublishPacker,
): Promise<PublishTarget> => {
  const manifest: unknown = JSON.parse(
    readFileSync(path.join(directory, "package.json"), "utf8"),
  );
  const assets = assetOnlyTarget(manifest, packer);
  if (assets !== undefined) return assets;
  if (
    !record(manifest) ||
    !record(manifest["scripts"]) ||
    typeof manifest["scripts"]["build"] !== "string"
  )
    throw new Error(
      "A JavaScript package needs an explicitly supported build command",
    );
  // Only this checkout owns the dual-format builder. A consumer's identically
  // named script is arbitrary code and cannot establish a publish target.
  if (
    manifest["scripts"]["build"] === "bun ../../scripts/build-library.ts" &&
    ["time", "oxlint-config", "oxlint-plugin"].some(
      (library) =>
        path.resolve(directory) ===
        fileURLToPath(new URL(`../../${library}`, import.meta.url)),
    )
  )
    return { type: "javascript", targets: ["esnext"] };
  const compiler = supportedPublishBuildCommand(manifest["scripts"]["build"]);
  switch (compiler) {
    case "bun":
      // --target=bun selects the runtime without lowering the ECMAScript version.
      return { type: "javascript", targets: ["esnext"] };
    case "vite":
      return await resolveVitePublishTarget(directory);
    case "nuxt-module-build":
      return resolveNuxtPublishTarget(directory);
    default:
      compiler satisfies never;
      throw new Error("Unsupported publish build command");
  }
};
