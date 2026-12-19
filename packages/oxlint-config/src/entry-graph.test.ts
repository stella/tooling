import { expect, test } from "bun:test";
import { cp, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import manifest from "../package.json";

const graphImports = async (entry: URL) => {
  const result = await Bun.build({
    entrypoints: [fileURLToPath(entry)],
    packages: "external",
    target: "node",
    metafile: true,
  });
  if (result.metafile === undefined)
    throw new Error("Bun.build returned no metafile for the entry graph");
  return new Set(
    Object.values(result.metafile.inputs).flatMap(({ imports }) =>
      imports.map(({ path }) => path),
    ),
  );
};

const toolingDependencies = ["yaml", "picomatch", "smol-toml"];

test("lint entry excludes tooling parsers while the Dependabot subpath retains them", async () => {
  const root = await graphImports(new URL("./index.ts", import.meta.url));
  const tooling = await graphImports(
    new URL("./dependabot.ts", import.meta.url),
  );
  for (const dependency of toolingDependencies) {
    expect(root.has(dependency), dependency).toBe(false);
    expect(tooling.has(dependency), dependency).toBe(true);
  }
  expect(manifest.exports["./dependabot"].import.default).toBe(
    "./dist/dependabot.mjs",
  );
  expect(manifest.exports["./dependabot"].require.default).toBe(
    "./dist/dependabot.cjs",
  );
});

test.skipIf(process.env["CI"] !== "true")(
  "published lint entry graphs exclude tooling parsers",
  async () => {
    for (const target of [
      manifest.exports["."].import.default,
      manifest.exports["."].require.default,
    ]) {
      const imports = await graphImports(
        new URL(`../${target}`, import.meta.url),
      );
      for (const dependency of toolingDependencies)
        expect(imports.has(dependency), dependency).toBe(false);
    }
  },
);

test.skipIf(process.env["CI"] !== "true")(
  "Bun loads the published preset without an external linter",
  async () => {
    const root = await mkdtemp(join(tmpdir(), "bun-preset-"));
    try {
      const target = join(root, "node_modules", manifest.name);
      await mkdir(target, { recursive: true });
      await cp(new URL("../dist", import.meta.url), join(target, "dist"), {
        recursive: true,
      });
      await writeFile(join(target, "package.json"), JSON.stringify(manifest));
      await writeFile(
        join(root, "bunfig.toml"),
        '[install]\nauto = "disable"\n',
      );
      await writeFile(
        join(root, "oxlint.config.ts"),
        'import { library, bunRules, bunTestRules, type LintConfig } from "@stll/oxlint-config";\nexport default library({rules: {...bunRules, ...bunTestRules}}) satisfies LintConfig;',
      );
      await writeFile(
        join(root, "example.test.ts"),
        'import { test, expect } from "bun:test";\ntest.only("focused", () => { expect(1); });',
      );
      await writeFile(
        join(root, "tsconfig.json"),
        JSON.stringify({
          compilerOptions: {
            strict: true,
            types: [],
            module: "preserve",
            target: "esnext",
            skipLibCheck: false,
          },
          files: ["oxlint.config.ts"],
        }),
      );
      const check = Bun.spawnSync(
        [process.execPath, "check", "--all", "--no-pretty"],
        { cwd: root, timeout: 15_000 },
      );
      expect(
        check.exitCode,
        check.stdout.toString() + check.stderr.toString(),
      ).toBe(0);
      const result = Bun.spawnSync(
        [
          process.execPath,
          "lint",
          "--no-script",
          "--format=json",
          "example.test.ts",
        ],
        { cwd: root, timeout: 15_000 },
      );
      const output = result.stdout.toString();
      expect(result.exitCode, result.stderr.toString()).toBe(1);
      expect(output).toContain("no-focused-tests");
      expect(output).toContain("valid-expect");
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  20_000,
);
