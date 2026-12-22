#!/usr/bin/env bun
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";

import { generateRustPolicy } from "./rust-policy";
import { runRustClippy } from "./rust-policy-clippy";

const usage =
  "Usage: stll-rust-policy [--check] [--clippy [--root <Cargo.toml>]] [--config <path>]\nRun from the repository root; default input: stll-rust-policy.json";
const main = async () => {
  const args = process.argv.slice(2);
  if (args.length === 1 && args.at(0) === "--help") {
    process.stdout.write(`${usage}\n`);
    return;
  }
  const values = new Map<string, string>();
  const seen = new Set<string>();
  for (let index = 0; index < args.length; index++) {
    const arg = args.at(index);
    if (arg === undefined || seen.has(arg)) throw new Error(usage);
    seen.add(arg);
    if (arg === "--check" || arg === "--clippy") continue;
    if (arg !== "--config" && arg !== "--root") throw new Error(usage);
    const path = args.at(++index);
    if (path === undefined || path.startsWith("--")) throw new Error(usage);
    values.set(arg, path);
  }
  const clippy = seen.has("--clippy");
  if (values.has("--root") && !clippy) throw new Error(usage);
  // Direct Node invocations of the published ESM and CommonJS bins must
  // produce exactly the same bytes as the Bun shebang, including in --check.
  if (!Object.hasOwn(process.versions, "bun")) {
    const child = spawnSync("bun", process.argv.slice(1), {
      stdio: "inherit",
      // Each Cargo command has its own limit; this bounds the whole run.
      timeout: clippy ? 6 * 60 * 60_000 : 60_000,
    });
    if (child.error !== undefined) throw child.error;
    process.exitCode = child.status ?? 1;
    return;
  }
  const root = process.cwd();
  const input: unknown = JSON.parse(
    await readFile(values.get("--config") ?? "stll-rust-policy.json", "utf8"),
  );
  const mode = seen.has("--check") ? "check" : "write";
  if (mode === "check" || !clippy) {
    const drift = await generateRustPolicy({ root, input, mode });
    if (mode === "check" && drift.length > 0)
      throw new Error(
        `Rust policy drift: ${drift.join(", ")}; run stll-rust-policy`,
      );
  }
  if (!clippy) return;
  const failed = await runRustClippy({
    root,
    input,
    only: values.get("--root"),
  });
  if (failed.length > 0)
    throw new Error(
      `Cargo roots failing format or Clippy: ${failed.join(", ")}`,
    );
};
main().catch((error: unknown) => {
  process.stderr.write(
    `rust-policy: ${error instanceof Error ? error.message : String(error)}\n`,
  );
  process.exitCode = 1;
});
