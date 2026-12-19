import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { bunRules, library } from "./index";

test("brand checks use the consumer's module and exported type", async () => {
  const rule = "bun/no-cast-to-brand";
  expect(bunRules).not.toHaveProperty(rule);
  const { rules } = library({
    rules: {
      ...bunRules,
      [rule]: ["error", { branded: [{ module: "src/ids", type: "UserId" }] }],
    },
  });
  const cwd = await mkdtemp(join(tmpdir(), "brand-check-"));
  try {
    await mkdir(join(cwd, "src"));
    await writeFile(
      join(cwd, ".oxlintrc.json"),
      JSON.stringify({ rules: { [rule]: rules[rule] } }),
    );
    await writeFile(
      join(cwd, "src/ids.ts"),
      "export type UserId = string & { readonly brand: unique symbol };\nexport const parse = (s: string) => s as UserId;\n",
    );
    await writeFile(
      join(cwd, "src/consumer.ts"),
      'import type { UserId } from "./ids";\nexport const bypass = (s: string) => s as UserId;\n',
    );
    const lint = (file: string) =>
      Bun.spawnSync(
        [process.execPath, "lint", "--no-script", "-c", ".oxlintrc.json", file],
        { cwd },
      );
    expect(lint("src/ids.ts").exitCode).toBe(0);
    const result = lint("src/consumer.ts");
    expect(result.exitCode).toBe(1);
    expect(result.stdout.toString() + result.stderr.toString()).toContain(
      "no-cast-to-brand",
    );
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
});
