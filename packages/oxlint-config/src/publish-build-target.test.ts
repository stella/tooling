import { expect, test } from "bun:test";
import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  assetOnlyTarget,
  publishBuildLifecycleScripts,
  resolvePublishBuildTarget,
  supportedPublishBuildCommand,
} from "./publish-build-target";
import { assertReviewedVitePlugins } from "./publish-build-target-vite";
import {
  checkPublishContract,
  resolveManifestContract,
} from "./publish-contract";

test("declaration and JSON assets explicitly have no JavaScript target", () => {
  expect(
    assetOnlyTarget({ exports: { "./base.json": "./base.json" } }, "npm"),
  ).toEqual({ type: "types-only" });
  expect(assetOnlyTarget({ types: "./dist/index.d.ts" }, "npm")).toEqual({
    type: "types-only",
  });
  for (const manifest of [
    { exports: { ".": "./dist/index.js" } },
    { types: "./dist/index.d.ts", main: "./dist/index.js" },
    { exports: { ".": "./base.json" }, scripts: { build: "generate" } },
    {},
  ])
    expect(assetOnlyTarget(manifest, "npm")).toBeUndefined();
});

test("asset classification follows actual publish overrides in both directions", () => {
  expect(() =>
    assetOnlyTarget(
      {
        exports: { ".": "./base.json" },
        publishConfig: { exports: { ".": "./dist/index.js" } },
      },
      "npm",
    ),
  ).toThrow("npm pack does not apply differing publishConfig.exports");
  expect(() =>
    assetOnlyTarget(
      {
        exports: { ".": "./source/index.js" },
        publishConfig: { exports: { ".": "./base.json" } },
      },
      "npm",
    ),
  ).toThrow("npm pack does not apply differing publishConfig.exports");
  expect(
    assetOnlyTarget(
      {
        exports: { ".": "./base.json" },
        publishConfig: { exports: { ".": "./dist/index.js" } },
      },
      "pnpm",
    ),
  ).toBeUndefined();
  expect(
    assetOnlyTarget(
      {
        exports: { ".": "./source/index.js" },
        publishConfig: { exports: { ".": "./base.json" } },
      },
      "pnpm",
    ),
  ).toEqual({ type: "types-only" });
  expect(
    assetOnlyTarget(
      {
        exports: { ".": { types: "./index.d.ts", default: "./base.json" } },
        publishConfig: {
          exports: { ".": { types: "./index.d.ts", default: "./index.js" } },
        },
      },
      "pnpm",
    ),
  ).toBeUndefined();
});

test("publish lifecycle hooks fail before asset returns or configuration imports", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "publish-lifecycle-"));
  const marker = path.join(directory, "config-imported");
  try {
    writeFileSync(
      path.join(directory, "vite.config.mjs"),
      `import {writeFileSync} from 'node:fs';writeFileSync(${JSON.stringify(marker)}, 'yes');export default {build:{target:'es2022'}};\n`,
    );
    for (const packer of ["npm", "pnpm"] as const)
      for (const lifecycle of publishBuildLifecycleScripts) {
        for (const value of ["", null, undefined])
          expect(() =>
            assetOnlyTarget(
              {
                exports: { ".": "./base.json" },
                scripts: { [lifecycle]: value },
              },
              packer,
            ),
          ).toThrow(`lifecycle script ${lifecycle}`);
        for (const manifest of [
          {
            name: "published-assets",
            exports: { ".": "./base.json" },
            scripts: { [lifecycle]: "emit-later" },
          },
          {
            name: "published-javascript",
            type: "module",
            main: "./dist/index.js",
            scripts: { build: "vite build", [lifecycle]: "emit-later" },
          },
        ]) {
          expect(() => assetOnlyTarget(manifest, packer)).toThrow(
            `lifecycle script ${lifecycle}`,
          );
          writeFileSync(
            path.join(directory, "package.json"),
            JSON.stringify(manifest),
          );
          await assert.rejects(
            resolvePublishBuildTarget(directory, packer),
            new RegExp(`lifecycle script ${lifecycle}`, "u"),
          );
        }
      }
    expect(existsSync(marker)).toBe(false);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("unsupported build commands fail before loading a consumer configuration", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "publish-unsupported-"));
  try {
    writeFileSync(
      path.join(directory, "tsdown.config.ts"),
      'throw new Error("unsupported configuration executed");\n',
    );
    for (const build of [
      "tsdown",
      "tsdown --target node26",
      "rm -rf dist && tsdown",
    ]) {
      writeFileSync(
        path.join(directory, "package.json"),
        JSON.stringify({ types: "./dist/index.d.ts", scripts: { build } }),
      );
      await expect(resolvePublishBuildTarget(directory, "npm")).rejects.toThrow(
        "exact single invocation",
      );
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

test("Vite binds native plugin versions and callbacks to the reviewed pipeline", () => {
  const brand = Symbol.for("rolldown.BuiltinPlugin");
  const version = { value: "1.4.0" };
  const manifest = (
    descriptor: PropertyDescriptor,
    key: PropertyKey = brand,
  ) => {
    class Manifest {
      name = "builtin:vite-manifest";
      _options = { cssEntries: () => ({}) };
    }
    Object.defineProperty(Manifest.prototype, key, descriptor);
    return new Manifest();
  };
  const reviewed = [manifest(version)];
  const check = (plugin: unknown) =>
    assertReviewedVitePlugins({ reviewed, resolved: [plugin] });
  check(manifest(version));
  const changed = manifest(version);
  changed._options.cssEntries = () => ({ unexpected: true });
  for (const plugin of [
    changed,
    manifest({ value: "1.5.0" }),
    manifest({ ...version, writable: true }),
    manifest({ get: () => version.value }),
    manifest(version, Symbol("rolldown.BuiltinPlugin")),
    manifest(version, String(brand)),
    Object.defineProperty(manifest(version), brand, version),
  ])
    expect(() => check(plugin)).toThrow(/Vite hook/u);
});

test("Vite resolves TypeScript imports and checks the final transform against the consumer floor", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "publish-vite-"));
  const require = createRequire(import.meta.url);
  try {
    mkdirSync(path.join(directory, "node_modules"));
    symlinkSync(
      path.dirname(require.resolve("vite/package.json")),
      path.join(directory, "node_modules/vite"),
    );
    const manifest = {
      name: "example-target",
      type: "module",
      scripts: { build: "vite build" },
      engines: { node: ">=20.19.0" },
    };
    writeFileSync(
      path.join(directory, "package.json"),
      JSON.stringify(manifest),
    );
    writeFileSync(
      path.join(directory, "target.ts"),
      "export const target: string = 'node26';\n",
    );
    writeFileSync(
      path.join(directory, "vite.config.ts"),
      [
        "import { defineConfig } from 'vite';",
        "import { target } from './target.ts';",
        "export default defineConfig({ build: { target: 'es2022', rolldownOptions: { transform: { target } } } });",
      ].join("\n"),
    );
    const target = await resolvePublishBuildTarget(directory, "npm");
    expect(target).toEqual({ type: "javascript", targets: ["node26"] });
    expect(
      checkPublishContract({
        manifest,
        packer: "npm",
        target,
        contract: resolveManifestContract({ manifest, target, packer: "npm" }),
        policy: { node: "22.12.0", typescript: "6.0.3" },
      }),
    ).toMatchObject([{ field: "target" }]);
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}, 15_000);

test("the dual build is bound to the tooling checkout", async () => {
  const directory = mkdtempSync(path.join(tmpdir(), "publish-dual-"));
  try {
    const member = path.join(directory, "packages/time");
    mkdirSync(member, { recursive: true });
    const data = readFileSync(
      new URL("../../time/package.json", import.meta.url),
      "utf8",
    );
    writeFileSync(path.join(member, "package.json"), data);
    await expect(resolvePublishBuildTarget(member, "npm")).rejects.toThrow(
      "exact single invocation",
    );
    await expect(
      resolvePublishBuildTarget(
        fileURLToPath(new URL("../../time", import.meta.url)),
        "npm",
      ),
    ).resolves.toEqual({
      type: "javascript",
      targets: ["esnext"],
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});

const bunLibraryBuild =
  "bun build src/index.ts src/worker.ts --outdir=dist --target=bun --packages=external --splitting --sourcemap=linked --entry-naming='[name].mjs' --dts";

test("Bun library builds reject target and entry overrides", () => {
  for (const command of [
    bunLibraryBuild.replace("--target=bun", "--target=node"),
    bunLibraryBuild.replace("src/index.ts", "../other.ts"),
    bunLibraryBuild.replace("src/index.ts", "src/../other.ts"),
    bunLibraryBuild.replace("src/index.ts", "$(entry)"),
    bunLibraryBuild.replace("src/index.ts", "--preload=script.ts"),
    bunLibraryBuild.replace("src/index.ts", "src/*.ts"),
    bunLibraryBuild + " --format=cjs",
  ]) {
    expect(() => supportedPublishBuildCommand(command)).toThrow(
      "exact single invocation",
    );
  }
});

test("build command grammar accepts only an entire supported invocation", () => {
  for (const [command, expected] of [
    [bunLibraryBuild, "bun"],
    ["vite build", "vite"],
    ["nuxt-module-build build", "nuxt-module-build"],
  ] as const) {
    expect(supportedPublishBuildCommand(command)).toBe(expected);
    expect(
      supportedPublishBuildCommand(`  ${command.replace(" ", "\t")}  `),
    ).toBe(expected);
    for (const composed of [
      `cd other && ${command}`,
      `${command} && copy-output`,
      `${command}; copy-output`,
      `NODE_ENV=production ${command}`,
      `(${command})`,
      `pnpm -C other exec ${command}`,
      `pnpm --dir other exec ${command}`,
      `bun --filter library ${command}`,
      `${command}\ncopy-output`,
      `${command}\n`,
    ])
      expect(() => supportedPublishBuildCommand(composed)).toThrow(
        "exact single invocation",
      );
  }
});
