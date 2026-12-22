import { expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "smol-toml";

import { generateRustPolicy, parseRustPolicy } from "./rust-policy";

const crate = (name: string, extra = "") =>
  `[package]\nname = "${name}"\nversion = "0.1.0"\nedition = "2024"\n${extra}`;
const single = { kind: "single-crate" };
const workspace = { kind: "workspace" };
const repository = { kind: "repository" };

const put = async (root: string, files: Record<string, string>) => {
  for (const [file, text] of Object.entries(files)) {
    await mkdir(join(root, dirname(file)), { recursive: true });
    await writeFile(join(root, file), text);
  }
};
const track = (root: string, files: string[]) =>
  execFileSync("git", ["add", "--", ...files], { cwd: root });
/** A Git repository whose given files are all tracked. */
const fixture = async (
  files: Record<string, string>,
  run: (root: string) => Promise<void>,
) => {
  const root = await mkdtemp(join(tmpdir(), "rust-coverage-"));
  try {
    execFileSync("git", ["init", "-q"], { cwd: root });
    await put(root, files);
    track(root, Object.keys(files));
    await run(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
};
const write = (root: string, input: unknown) =>
  generateRustPolicy({ root, input, mode: "write" });
const check = (root: string, input: unknown) =>
  generateRustPolicy({ root, input, mode: "check" });
const read = async (root: string, file: string) =>
  parse(await readFile(join(root, file), "utf8"));
const inherited = { lints: { workspace: true } };
const crateLints = { lints: { rust: { unsafe_code: "deny" } } };
const workspaceLints = { workspace: crateLints };

test("the check names every tracked manifest outside a single Cargo root", async () => {
  await fixture(
    {
      "Cargo.toml": '[workspace]\nmembers = ["crates/*"]\n',
      "crates/a/Cargo.toml": crate("a"),
      "fuzz/Cargo.toml": crate("fuzz", "[workspace]\n"),
      "benchmarks/adapter/Cargo.toml": crate(
        "adapter",
        '[lints.rust]\nunsafe_code = "allow"\n',
      ),
    },
    async (root) => {
      await write(root, workspace);
      const failure = check(root, workspace);
      await expect(failure).rejects.toThrow(
        "outside the Rust policy: benchmarks/adapter/Cargo.toml, fuzz/Cargo.toml;",
      );
      await expect(failure).rejects.toThrow('set "kind" to "repository"');
      await expect(failure).rejects.toThrow('"exclusions" with a reason');
    },
  );
});

test("an unchanged single-root input keeps passing when it covers every manifest", async () => {
  await fixture({ "Cargo.toml": crate("only") }, async (root) => {
    await write(root, single);
    expect(await check(root, single)).toEqual([]);
    // The same tree needs no regeneration under derived roots.
    expect(await check(root, repository)).toEqual([]);
  });
  await fixture(
    {
      "Cargo.toml": '[workspace]\nmembers = ["a"]\n',
      "a/Cargo.toml": crate("a"),
    },
    async (root) => {
      await write(root, workspace);
      expect(await check(root, workspace)).toEqual([]);
      expect(await check(root, repository)).toEqual([]);
    },
  );
});

test("only tracked manifests need coverage", async () => {
  await fixture({ "Cargo.toml": crate("only") }, async (root) => {
    for (const input of [single, repository]) {
      await put(root, { "scratch/Cargo.toml": crate("scratch") });
      await write(root, input);
      expect(await check(root, input)).toEqual([]);
      expect(await readFile(join(root, "scratch/Cargo.toml"), "utf8")).toBe(
        crate("scratch"),
      );
    }
    track(root, ["scratch/Cargo.toml"]);
    await expect(check(root, single)).rejects.toThrow("scratch/Cargo.toml");
    expect(await check(root, repository)).toEqual(["scratch/Cargo.toml"]);
  });
});

test("every workspace member with its own lint table is named", async () => {
  const local = '[lints.rust]\nunsafe_code = "allow"\n';
  await fixture(
    {
      "Cargo.toml": '[workspace]\nmembers = ["a", "b"]\n',
      "a/Cargo.toml": crate("a", local),
      "b/Cargo.toml": crate("b", local),
      "fuzz/Cargo.toml": crate("fuzz", "[workspace]\n"),
    },
    async (root) => {
      const failure = check(root, workspace);
      await expect(failure).rejects.toThrow("a/Cargo.toml, b/Cargo.toml");
      await expect(failure).rejects.toThrow("fuzz/Cargo.toml");
      await expect(check(root, repository)).rejects.toThrow(
        "remove local lint tables before workspace inheritance: a/Cargo.toml, b/Cargo.toml",
      );
    },
  );
});

test("a monorepo without a root manifest derives every Cargo root", async () => {
  await fixture(
    {
      "apps/shell/Cargo.toml": crate(
        "shell",
        '[workspace]\nmembers = ["crates/*"]\nexclude = ["tool"]\n[dependencies]\nengine = { path = "../../packages/engine" }\n',
      ),
      "apps/shell/crates/core/Cargo.toml": crate("core"),
      "apps/shell/tool/Cargo.toml": crate("tool"),
      "packages/engine/Cargo.toml": crate("engine"),
      "packages/reader/Cargo.toml": crate(
        "reader",
        '[lints.rust]\nunsafe_code = "allow"\n',
      ),
    },
    async (root) => {
      await expect(check(root, single)).rejects.toThrow("repository kind");
      expect((await check(root, repository)).sort()).toEqual([
        ".cargo/config.toml",
        "apps/shell/Cargo.toml",
        "apps/shell/crates/core/Cargo.toml",
        "apps/shell/tool/Cargo.toml",
        "clippy.toml",
        "packages/engine/Cargo.toml",
        "packages/reader/Cargo.toml",
        "rustfmt.toml",
      ]);
      await write(root, repository);
      expect(await check(root, repository)).toEqual([]);
      expect(await read(root, "apps/shell/Cargo.toml")).toMatchObject({
        ...workspaceLints,
        ...inherited,
      });
      expect(
        await read(root, "apps/shell/crates/core/Cargo.toml"),
      ).toMatchObject(inherited);
      for (const file of [
        "apps/shell/tool/Cargo.toml",
        "packages/engine/Cargo.toml",
        "packages/reader/Cargo.toml",
      ])
        expect(await read(root, file)).toMatchObject(crateLints);
    },
  );
});

test("a repository whose only crate is in a subdirectory is covered", async () => {
  await fixture({ "parser/Cargo.toml": crate("parser") }, async (root) => {
    await write(root, repository);
    expect(await check(root, repository)).toEqual([]);
    expect(await read(root, "parser/Cargo.toml")).toMatchObject(crateLints);
    expect(await Bun.file(join(root, "Cargo.toml")).exists()).toBe(false);
  });
});

test("exceptions address nested Cargo roots by path", async () => {
  await fixture(
    { "Cargo.toml": crate("a"), "fuzz/Cargo.toml": crate("fuzz") },
    async (root) => {
      const input = {
        ...repository,
        exceptions: [
          {
            file: "fuzz/Cargo.toml",
            path: ["lints", "rust", "unsafe_code"],
            value: "allow",
            reason: "Fuzz entry points export symbols",
          },
        ],
      };
      await write(root, input);
      expect(await check(root, input)).toEqual([]);
      expect(await read(root, "Cargo.toml")).toMatchObject(crateLints);
      expect(await read(root, "fuzz/Cargo.toml")).toMatchObject({
        lints: { rust: { unsafe_code: "allow" } },
      });
    },
  );
});

test("a crate moves between standalone and member roles without manual cleanup", async () => {
  const standalone = '[workspace]\nmembers = ["a"]\nexclude = ["b"]\n';
  const joined = '[workspace]\nmembers = ["a", "b"]\n';
  await fixture(
    {
      "Cargo.toml": standalone,
      "a/Cargo.toml": crate("a"),
      "b/Cargo.toml": crate("b"),
    },
    async (root) => {
      const setRoot = async (text: string) => {
        const path = join(root, "Cargo.toml");
        const current = await readFile(path, "utf8");
        // The generated comments record ownership and stay with the file.
        const header = current
          .split("\n")
          .filter((line) => line.startsWith("#"));
        await writeFile(path, [...header, text].join("\n"));
      };
      await write(root, repository);
      expect(await read(root, "b/Cargo.toml")).toMatchObject(crateLints);
      await setRoot(joined);
      await write(root, repository);
      expect((await read(root, "b/Cargo.toml"))["lints"]).toEqual({
        workspace: true,
      });
      expect(await check(root, repository)).toEqual([]);
      await setRoot(standalone);
      await write(root, repository);
      expect(await read(root, "b/Cargo.toml")).toMatchObject(crateLints);
      expect(await check(root, repository)).toEqual([]);
    },
  );
});

test("a manifest claimed by two workspaces fails before writes", async () => {
  const files = {
    "Cargo.toml": '[workspace]\nmembers = ["a"]\n',
    "a/Cargo.toml": crate("a", "[workspace]\n"),
  };
  await fixture(files, async (root) => {
    await expect(write(root, repository)).rejects.toThrow(
      "a/Cargo.toml belongs to two Cargo workspaces",
    );
    expect(await readFile(join(root, "a/Cargo.toml"), "utf8")).toBe(
      files["a/Cargo.toml"],
    );
  });
});

test("nested Clippy and rustfmt files carry the policy they would otherwise replace", async () => {
  await fixture(
    {
      "packages/a/Cargo.toml": crate("a"),
      "packages/a/clippy.toml": 'msrv = "1.80"\n',
      "packages/.rustfmt.toml": "max_width = 120\n",
      "fixtures/clippy.toml": "",
      "vendor/b/Cargo.toml": crate("b"),
      "vendor/b/rustfmt.toml": "",
    },
    async (root) => {
      const input = {
        ...repository,
        exclusions: [{ file: "vendor/b/Cargo.toml", reason: "Vendored" }],
        exceptions: [
          {
            file: "packages/a/clippy.toml",
            path: ["stack-size-threshold"],
            value: 1024,
            reason: "Small worker stacks",
          },
        ],
      };
      await write(root, input);
      expect(await check(root, input)).toEqual([]);
      const shared = await read(root, "clippy.toml");
      expect(await read(root, "packages/a/clippy.toml")).toEqual({
        ...shared,
        msrv: "1.80",
        "stack-size-threshold": 1024,
      });
      expect(await read(root, "packages/.rustfmt.toml")).toEqual(
        await read(root, "rustfmt.toml"),
      );
      for (const file of ["fixtures/clippy.toml", "vendor/b/rustfmt.toml"])
        expect(await readFile(join(root, file), "utf8")).toBe("");
    },
  );
});

test("exclusions leave vendored manifests untouched under every kind", async () => {
  const vendored = crate("vendored", '[lints.rust]\nunsafe_code = "allow"\n');
  const exclusions = [
    { file: "vendor/x/Cargo.toml", reason: "Vendored third-party crate" },
  ];
  await fixture(
    { "Cargo.toml": crate("only"), "vendor/x/Cargo.toml": vendored },
    async (root) => {
      for (const input of [single, repository]) {
        await write(root, { ...input, exclusions });
        expect(await check(root, { ...input, exclusions })).toEqual([]);
        expect(await readFile(join(root, "vendor/x/Cargo.toml"), "utf8")).toBe(
          vendored,
        );
      }
      // An exclusion never extends to a neighbouring manifest.
      await put(root, { "vendor/x/y/Cargo.toml": crate("y") });
      track(root, ["vendor/x/y/Cargo.toml"]);
      await expect(check(root, { ...single, exclusions })).rejects.toThrow(
        "vendor/x/y/Cargo.toml",
      );
    },
  );
});

test("exclusions require a reason and a tracked, ungoverned manifest", async () => {
  const file = "vendor/x/Cargo.toml";
  for (const exclusions of [
    [{ file }],
    [{ file, reason: "  " }],
    [{ reason: "Vendored" }],
    [{ file, reason: "Vendored", extra: true }],
    [
      { file, reason: "Vendored" },
      { file, reason: "Again" },
    ],
    {},
  ])
    expect(() => parseRustPolicy({ ...single, exclusions })).toThrow(
      /exclusion|unknown/u,
    );
  await fixture(
    {
      "Cargo.toml": '[workspace]\nmembers = ["a"]\n',
      "a/Cargo.toml": crate("a"),
    },
    async (root) => {
      await write(root, workspace);
      for (const input of [workspace, repository]) {
        const excluding = (path: string) =>
          check(root, {
            ...input,
            exclusions: [{ file: path, reason: "Vendored" }],
          });
        for (const path of [file, "vendor", "./a/Cargo.toml"])
          await expect(excluding(path)).rejects.toThrow(
            `exclusion matches no tracked Cargo.toml: ${path}`,
          );
        await expect(excluding("a/Cargo.toml")).rejects.toThrow(
          "remove it from workspace.members, or add it to workspace.exclude when only a glob or path dependency selects it",
        );
      }
    },
  );
});

test("the check requires a tracked root manifest", async () => {
  for (const [input, manifest] of [
    [single, crate("only")],
    [workspace, crate("only", "[workspace]\n")],
  ] as const)
    await fixture({ "Cargo.toml": manifest }, async (root) => {
      await write(root, input);
      expect(await check(root, input)).toEqual([]);
      // Git reads a missing index as an empty one.
      await rm(join(root, ".git/index"));
      await expect(check(root, input)).rejects.toThrow("git add Cargo.toml");
      await put(root, { "other/Cargo.toml": crate("other") });
      track(root, ["other/Cargo.toml"]);
      await expect(check(root, input)).rejects.toThrow("git add Cargo.toml");
    });
});

test("generation rejects invalid exclusions before writes", async () => {
  const files = {
    "Cargo.toml": '[workspace]\nmembers = ["a"]\n',
    "a/Cargo.toml": crate("a"),
  };
  await fixture(files, async (root) => {
    for (const file of ["a/Cargo.toml", "vendor/x/Cargo.toml"])
      for (const input of [workspace, repository])
        await expect(
          write(root, { ...input, exclusions: [{ file, reason: "Vendored" }] }),
        ).rejects.toThrow();
    for (const [file, text] of Object.entries(files))
      expect(await readFile(join(root, file), "utf8")).toBe(text);
    expect(await Bun.file(join(root, "clippy.toml")).exists()).toBe(false);
  });
});

test("unreadable repository state fails instead of reporting no manifests", async () => {
  await fixture({ "crate/Cargo.toml": crate("a") }, async (root) => {
    await write(root, repository);
    await expect(check(join(root, "crate"), single)).rejects.toThrow(
      "from the repository root",
    );
    await rm(join(root, "crate/Cargo.toml"));
    await expect(check(root, repository)).rejects.toThrow(
      "missing tracked manifest: crate/Cargo.toml",
    );
    track(root, ["crate/Cargo.toml"]);
    await expect(check(root, repository)).rejects.toThrow(
      "requires a tracked Cargo.toml",
    );
    await put(root, { "Cargo.toml": crate("a") });
    await write(root, single);
    await writeFile(join(root, ".git/index"), "corrupt");
    await expect(check(root, single)).rejects.toThrow();
    await rm(join(root, ".git"), { recursive: true });
    await expect(check(root, single)).rejects.toThrow();
  });
});

test("the CLI reports uncovered manifests and a new crate by path", async () => {
  await fixture(
    {
      "Cargo.toml": crate("only"),
      "fuzz/Cargo.toml": crate("fuzz", "[workspace]\n"),
    },
    async (root) => {
      const cli = fileURLToPath(
        new URL("./rust-policy-cli.ts", import.meta.url),
      );
      const invoke = (args: string[]) =>
        spawnSync(process.execPath, [cli, ...args], {
          cwd: root,
          encoding: "utf8",
        });
      const config = join(root, "stll-rust-policy.json");
      await writeFile(config, JSON.stringify(single));
      expect(invoke([]).status).toBe(0);
      const uncovered = invoke(["--check"]);
      expect(uncovered.status).toBe(1);
      expect(uncovered.stderr).toContain("fuzz/Cargo.toml");
      await writeFile(config, JSON.stringify(repository));
      const drift = invoke(["--check"]);
      expect(drift.status).toBe(1);
      expect(drift.stderr).toContain("fuzz/Cargo.toml; run stll-rust-policy");
      expect(invoke([]).status).toBe(0);
      expect(invoke(["--check"]).status).toBe(0);
    },
  );
});
