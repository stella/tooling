import { describe, expect, test } from "bun:test";
import { cp, mkdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import { createTestTmpDir } from "./tmp.ts";

// drizzle-orm (for `@stll/test-kit/db`), happy-dom and react-dom (for
// `@stll/test-kit/dom`) are optional peers. This installs the built package
// next to its runtime dependencies, without them, and imports each entry the
// way a consumer would.
const packageRoot = path.resolve(import.meta.dir, "..");
const resolveFrom = (specifier: string, from: string): string =>
  path.dirname(Bun.resolveSync(`${specifier}/package.json`, from));

const runModule = (cwd: string, source: string) =>
  Bun.spawnSync({
    cmd: [process.execPath, "-e", source],
    cwd,
    stderr: "pipe",
    stdout: "pipe",
  });

const importEntries = (cwd: string, entries: readonly string[]) =>
  runModule(
    cwd,
    `for (const entry of ${JSON.stringify(entries)}) await import(entry);`,
  );

// Builds from the current sources first, so the check never reads a missing
// or stale `dist`.
const build = (directory: string) => {
  const result = Bun.spawnSync({
    cmd: [process.execPath, "run", "build"],
    cwd: directory,
    stderr: "pipe",
    stdout: "pipe",
  });
  expect(result.exitCode).toBe(0);
};

describe("optional peers", () => {
  test("entries load without optional peers; /db and /dom name the peer they need", async () => {
    build(resolveFrom("@stll/time", packageRoot));
    build(packageRoot);
    await using consumer = await createTestTmpDir("kit-consumer");
    const modules = consumer.join("node_modules");
    const installed = path.join(modules, "@stll", "test-kit");
    await mkdir(installed, { recursive: true });
    for (const file of ["package.json", "dist"]) {
      await cp(path.join(packageRoot, file), path.join(installed, file), {
        recursive: true,
      });
    }
    // Real copies of the runtime dependencies, so module resolution cannot
    // walk back into this workspace and find its dev dependencies.
    const runtime = {
      "@stll/time": resolveFrom("@stll/time", packageRoot),
      "better-result": resolveFrom("better-result", packageRoot),
    };
    const timeRoot = runtime["@stll/time"];
    const timeDependencies = {
      "temporal-polyfill": resolveFrom("temporal-polyfill", timeRoot),
    };
    for (const [name, source] of Object.entries({
      ...runtime,
      ...timeDependencies,
    })) {
      const target = path.join(modules, name);
      await mkdir(path.dirname(target), { recursive: true });
      await cp(source, target, {
        recursive: true,
        filter: (from) =>
          !path.relative(source, from).split(path.sep).includes("node_modules"),
      });
    }
    // The polyfill's own dependencies, as an installer would hoist them.
    for (const name of ["temporal-spec", "temporal-utils"]) {
      const source = resolveFrom(name, timeDependencies["temporal-polyfill"]);
      await symlink(source, path.join(modules, name), "dir");
    }

    const core = importEntries(consumer.path, [
      "@stll/test-kit",
      "@stll/test-kit/budget",
      "@stll/test-kit/env-write-guard",
      "@stll/test-kit/forbid-network",
      "@stll/test-kit/retry-loopback",
      "@stll/test-kit/test-state",
    ]);
    expect(core.stderr.toString()).toBe("");
    expect(core.exitCode).toBe(0);

    // Preload entries register test hooks, so they load inside `bun test`.
    for (const entry of [
      "@stll/test-kit/preload",
      "@stll/test-kit/preload-report",
      "@stll/test-kit/watchdog",
    ]) {
      const file = consumer.join("preload-entry.test.ts");
      await writeFile(
        file,
        `import "${entry}";\nimport { test } from "bun:test";\ntest("loads", () => {});\n`,
      );
      const loaded = Bun.spawnSync({
        cmd: [process.execPath, "test", file],
        cwd: consumer.path,
        stderr: "pipe",
        stdout: "pipe",
      });
      expect({ entry, exitCode: loaded.exitCode }).toEqual({
        entry,
        exitCode: 0,
      });
    }

    const db = importEntries(consumer.path, ["@stll/test-kit/db"]);
    expect(db.exitCode).not.toBe(0);
    expect(db.stderr.toString()).toContain("drizzle-orm");

    // `/dom` loads without either peer; each function names the one it needs.
    const dom = runModule(
      consumer.path,
      `const { drainReactScheduler, unregisterDomEnvironment } = await import("@stll/test-kit/dom");
for (const run of [drainReactScheduler, unregisterDomEnvironment]) {
  const outcome = await run().then(() => "resolved", (error) => error.message);
  console.log(outcome);
}`,
    );
    expect(dom.stderr.toString()).toBe("");
    expect(dom.exitCode).toBe(0);
    expect(dom.stdout.toString()).toBe(
      [
        "@stll/test-kit/dom needs react-dom: add it to the project's dependencies",
        "@stll/test-kit/dom needs @happy-dom/global-registrator: add it to the project's dependencies",
        "",
      ].join("\n"),
    );
  }, 60_000);
});
