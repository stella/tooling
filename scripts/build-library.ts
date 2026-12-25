import { accessSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";

import config from "../packages/oxlint-config/package.json";
import plugin from "../packages/oxlint-plugin/package.json";
import time from "../packages/time/package.json";

const packages = path.resolve(import.meta.dirname, "../packages");
const manifest = [config, plugin, time].find(
  (candidate) =>
    path.resolve(packages, candidate.name.slice("@stll/".length)) ===
    process.cwd(),
);
if (!manifest) throw new Error("Run the dual build from a tooling library");

const entries = new Set<string>();
const addEntries = (value: unknown) => {
  if (typeof value === "string" && value.endsWith(".mjs")) {
    entries.add(
      value.replace(/^\.\/dist\//u, "src/").replace(/\.mjs$/u, ".ts"),
    );
  } else if (value !== null && typeof value === "object") {
    for (const item of Object.values(value)) addEntries(item);
  }
};
addEntries(manifest.exports);
if ("bin" in manifest) addEntries(manifest.bin);

const define: Record<string, string> = {};
if (manifest === config) {
  define["STLL_RUST_TEMPLATES"] = JSON.stringify(
    Object.fromEntries(
      [
        "cargo-root.toml",
        "cargo-workspace.toml",
        "cargo-config.toml",
        "rustfmt.toml",
        "clippy.toml",
      ].map((name) => [
        name,
        readFileSync(new URL(`../rust/${name}`, import.meta.url), "utf8"),
      ]),
    ),
  );
}

rmSync("dist", { recursive: true, force: true });
for (const format of ["esm", "cjs"] as const) {
  const esm = format === "esm";
  const result = await Bun.build({
    entrypoints: [...entries].toSorted(),
    format,
    root: "src",
    outdir: "dist",
    packages: "external",
    target: "node",
    sourcemap: "linked",
    // A runtime loads only one of the time entries, so they share no state. A
    // shared chunk redeclares their branded type, and Bun then omits the AOT
    // source.
    splitting: esm && manifest !== time,
    dts: true,
    naming: {
      entry: esm ? "[name].mjs" : "[name].cjs",
      chunk: "chunk-[hash].mjs",
    },
    // Bun otherwise substitutes the build machine's source URL in CommonJS.
    ...(esm || manifest !== config
      ? { define }
      : {
          define: { ...define, "import.meta.url": "__stllModuleURL" },
          banner:
            'const __stllModuleURL = require("node:url").pathToFileURL(__filename).href;',
        }),
  });
  for (const output of result.outputs) {
    if ((await output.text()).includes(process.cwd())) {
      throw new Error(`Build path in ${output.path}`);
    }
  }
}

if (manifest === time) {
  // Bun can omit typed bundles while still emitting JS and declarations.
  accessSync(time.exports["."].bun.aot);
}
