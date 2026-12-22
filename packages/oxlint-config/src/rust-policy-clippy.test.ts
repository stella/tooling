import { expect, test } from "bun:test";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { parseRustPolicy } from "./rust-policy";

const cli = fileURLToPath(new URL("./rust-policy-cli.ts", import.meta.url));
const crate = (name: string, extra = "") =>
  `[package]\nname = "${name}"\nversion = "0.1.0"\nedition = "2024"\n${extra}`;
const repository = { kind: "repository" };
const format = "fmt -- --check";
const lint =
  "clippy --workspace --all-targets --all-features --locked -- -D warnings";
const [currentHost, otherHost] =
  process.platform === "darwin" ? ["macos", "windows"] : ["linux", "macos"];

/** Logs directory and arguments; fails the "crate subcommand" pairs in the fail file. */
const fakeCargo = `#!/bin/sh
printf '%s|%s\\n' "$(basename "$PWD")" "$*" >> "$FAKE_CARGO/log"
echo "fake output for $(basename "$PWD") $1"
case "$*" in
  *"--target missing-"*) echo "error: target may not be installed" >&2; exit 101 ;;
esac
! grep -qx "$(basename "$PWD") $1" "$FAKE_CARGO/fail"
`;

type Fixture = {
  root: string;
  put: (files: Record<string, string>) => Promise<void>;
  run: (
    input: unknown,
    args?: string[],
  ) => Promise<{ status: number | null; output: string; calls: string[] }>;
  fail: (lines: string[]) => Promise<void>;
  /** Replaces the whole search path with Git and the given directories. */
  hideCargo: () => Promise<void>;
};
const fixture = async (
  files: Record<string, string>,
  body: (fixture: Fixture) => Promise<void>,
) => {
  const root = await mkdtemp(join(tmpdir(), "rust-clippy-"));
  const tools = await mkdtemp(join(tmpdir(), "rust-clippy-cargo-"));
  const log = join(tools, "log");
  const put = async (entries: Record<string, string>) => {
    for (const [file, text] of Object.entries(entries)) {
      await mkdir(join(root, dirname(file)), { recursive: true });
      await writeFile(join(root, file), text);
    }
    execFileSync("git", ["add", "--", ...Object.keys(entries)], { cwd: root });
  };
  let path = `${join(tools, "bin")}${delimiter}${process.env["PATH"] ?? ""}`;
  try {
    execFileSync("git", ["init", "-q"], { cwd: root });
    await put(files);
    await mkdir(join(tools, "bin"));
    await writeFile(join(tools, "bin/cargo"), fakeCargo, { mode: 0o755 });
    await writeFile(join(tools, "fail"), "");
    await body({
      root,
      put,
      fail: (lines) => writeFile(join(tools, "fail"), lines.join("\n")),
      hideCargo: async () => {
        const git = Bun.which("git");
        if (git === null) throw new Error("Git is required");
        await rm(join(tools, "bin/cargo"));
        await writeFile(
          join(tools, "bin/git"),
          `#!/bin/sh\nexec '${git}' "$@"\n`,
          { mode: 0o755 },
        );
        path = join(tools, "bin");
      },
      run: async (input, args = ["--clippy"]) => {
        await writeFile(
          join(root, "stll-rust-policy.json"),
          JSON.stringify(input),
        );
        await writeFile(log, "");
        const result = spawnSync(process.execPath, [cli, ...args], {
          cwd: root,
          encoding: "utf8",
          env: { ...process.env, PATH: path, FAKE_CARGO: tools },
        });
        return {
          status: result.status,
          output: result.stdout + result.stderr,
          calls: (await readFile(log, "utf8")).split("\n").filter(Boolean),
        };
      },
    });
  } finally {
    await rm(root, { recursive: true, force: true });
    await rm(tools, { recursive: true, force: true });
  }
};
const three = {
  "a/Cargo.toml": crate("a"),
  "b/Cargo.toml": crate("b", "[workspace]\n"),
  "c/Cargo.toml": crate("c"),
};

test("every root runs in its own directory and every failure is reported", async () => {
  await fixture(three, async ({ run, fail }) => {
    const calls = ["a", "b", "c"].flatMap((name) => [
      `${name}|${format}`,
      `${name}|${lint}`,
    ]);
    const passing = await run(repository);
    expect(passing.status, passing.output).toBe(0);
    expect(passing.calls).toEqual(calls);
    expect(passing.output).toContain("3 passed, 0 failed, 0 not run");
    await fail(["b clippy", "c fmt"]);
    const failing = await run(repository);
    expect(failing.status).toBe(1);
    expect(failing.calls).toEqual(calls);
    expect(failing.output).toContain("1 passed, 2 failed, 0 not run");
    expect(failing.output).toContain(`FAILED   b/Cargo.toml: cargo ${lint}`);
    expect(failing.output).toContain(`FAILED   c/Cargo.toml: cargo ${format}`);
    // Each heading precedes the output of its command.
    expect(
      failing.output.indexOf("==> b/Cargo.toml: cargo clippy"),
    ).toBeLessThan(failing.output.indexOf("fake output for b clippy"));
  });
});

test("a new crate runs without registration, and members run with their root", async () => {
  await fixture(
    {
      "Cargo.toml": '[workspace]\nmembers = ["member"]\n',
      "member/Cargo.toml": crate("member"),
    },
    async ({ put, run }) => {
      expect((await run(repository)).calls).toHaveLength(2);
      await put({ "added/Cargo.toml": crate("added") });
      const result = await run(repository);
      expect(result.status, result.output).toBe(0);
      expect(result.calls.filter((call) => call.startsWith("added|"))).toEqual([
        `added|${format}`,
        `added|${lint}`,
      ]);
      expect(result.calls.some((call) => call.startsWith("member|"))).toBe(
        false,
      );
      // A single-root input must not pass while a crate is outside it.
      const uncovered = await run({ kind: "workspace" });
      expect(uncovered.status).toBe(1);
      expect(uncovered.calls).toEqual([]);
      expect(uncovered.output).toContain("added/Cargo.toml");
    },
  );
});

test("a root for another host is reported as not run and never as passed", async () => {
  await fixture(three, async ({ run }) => {
    const entry = (file: string, host = otherHost) => ({
      file,
      hosts: [host],
      reason: "Links system libraries",
    });
    const input = { ...repository, clippy: [entry("b/Cargo.toml")] };
    const result = await run(input);
    expect(result.status, result.output).toBe(0);
    expect(result.calls.some((call) => call.startsWith("b|"))).toBe(false);
    expect(result.output).toContain("2 passed, 0 failed, 1 not run");
    expect(result.output).toContain(
      `NOT RUN  b/Cargo.toml: requires ${otherHost} (Links system libraries)`,
    );
    const selected = await run(input, ["--clippy", "--root", "b/Cargo.toml"]);
    expect(selected.status).toBe(1);
    expect(selected.calls).toEqual([]);
    const none = await run({
      ...repository,
      clippy: Object.keys(three).map((file) => entry(file)),
    });
    expect(none.status).toBe(1);
    expect(none.output).toContain("no selected Cargo root can run");
    const here = await run(
      { ...repository, clippy: [entry("b/Cargo.toml", currentHost)] },
      ["--clippy", "--root", "b/Cargo.toml"],
    );
    expect(here.status, here.output).toBe(0);
    expect(here.calls).toEqual([`b|${format}`, `b|${lint}`]);
  });
});

test("declared features replace all features for one root", async () => {
  await fixture(three, async ({ run }) => {
    const { calls } = await run({
      ...repository,
      clippy: [
        {
          file: "b/Cargo.toml",
          features: ["one", "two"],
          reason: "The probe feature fails Clippy by design",
        },
      ],
    });
    expect(calls).toContain(`a|${lint}`);
    expect(calls).toContain(
      `b|${lint.replace("--all-features", "--features one,two")}`,
    );
  });
});

test("listed targets run after the host and fail by name", async () => {
  await fixture(three, async ({ run }) => {
    const input = (targets: string[]) => ({
      ...repository,
      clippy: [
        {
          file: "b/Cargo.toml",
          features: ["one"],
          targets,
          reason: "Exports exist only for these targets",
        },
      ],
    });
    const host = lint.replace("--all-features", "--features one");
    const targeted = (target: string) =>
      host.replace("clippy", `clippy --target ${target}`);
    const passing = await run(
      input(["wasm32-unknown-unknown", "wasm32-wasip1"]),
    );
    expect(passing.status, passing.output).toBe(0);
    expect(passing.calls).toEqual([
      `a|${format}`,
      `a|${lint}`,
      `b|${format}`,
      `b|${host}`,
      `b|${targeted("wasm32-unknown-unknown")}`,
      `b|${targeted("wasm32-wasip1")}`,
      `c|${format}`,
      `c|${lint}`,
    ]);
    const failing = await run(input(["missing-one", "wasm32-wasip1"]));
    expect(failing.status).toBe(1);
    expect(failing.calls).toHaveLength(8);
    expect(failing.output).toContain("error: target may not be installed");
    expect(failing.output).toContain(
      `FAILED   b/Cargo.toml: cargo ${targeted("missing-one")}\n`,
    );
    expect(failing.output).toContain("2 passed, 1 failed, 0 not run");
  });
});

test("Clippy entries are validated by every mode", async () => {
  const file = "a/Cargo.toml";
  const reason = "Fixture";
  for (const clippy of [
    {},
    [{ file, reason }],
    [{ file, hosts: ["linux"] }],
    [{ file, hosts: ["linux"], reason: " " }],
    [{ file, hosts: [], reason }],
    [{ file, hosts: ["linux", "linux"], reason }],
    [{ file, hosts: ["solaris"], reason }],
    [{ file, features: ["--all-features"], reason }],
    [{ file, features: ["a,b"], reason }],
    [{ file, features: ["a"], reason, extra: true }],
    ...["--release", "wasm32 unknown", "wasm32\n", "", "a,b", "./a.json"].map(
      (target) => [{ file, targets: [target], reason }],
    ),
    [{ file, targets: [], reason }],
    [
      { file, features: ["a"], reason },
      { file, features: ["b"], reason },
    ],
  ])
    expect(() => parseRustPolicy({ ...repository, clippy })).toThrow();
  await fixture(
    {
      "Cargo.toml": '[workspace]\nmembers = ["a"]\n',
      "a/Cargo.toml": crate("a"),
    },
    async ({ root, run }) => {
      for (const kind of ["workspace", "repository"])
        for (const args of [[], ["--check"], ["--clippy"]]) {
          const result = await run(
            { kind, clippy: [{ file, features: ["a"], reason }] },
            args,
          );
          expect(result.status).toBe(1);
          expect(result.output).toContain(
            "clippy entry matches no Cargo root: a/Cargo.toml",
          );
          expect(result.calls).toEqual([]);
        }
      expect(await Bun.file(join(root, "clippy.toml")).exists()).toBe(false);
    },
  );
});

test("a Cargo that cannot start is an error", async () => {
  await fixture(three, async ({ run, hideCargo }) => {
    await hideCargo();
    const result = await run(repository);
    expect(result.status).toBe(1);
    expect(result.output).toContain("cannot run cargo");
    expect(result.output).not.toContain("NOT RUN");
  });
});

test("Clippy alone never writes, and --check stops on drift before Cargo", async () => {
  await fixture(three, async ({ root, run }) => {
    await run(repository);
    expect(await Bun.file(join(root, "clippy.toml")).exists()).toBe(false);
    const drift = await run(repository, ["--check", "--clippy"]);
    expect(drift.status).toBe(1);
    expect(drift.output).toContain("Rust policy drift");
    expect(drift.calls).toEqual([]);
    expect((await run(repository, [])).status).toBe(0);
    const clean = await run(repository, ["--check", "--clippy"]);
    expect(clean.status, clean.output).toBe(0);
    expect(clean.calls).toHaveLength(6);
    for (const args of [
      ["--root", "a/Cargo.toml"],
      ["--clippy", "--root"],
      ["--clippy", "--root", "missing/Cargo.toml"],
    ])
      expect((await run(repository, args)).status).toBe(1);
  });
});
