import { expect, test } from "bun:test";
import { writeFile } from "node:fs/promises";
import path from "node:path";

import { stateLeakMessage, TEST_STATE_LEAK_MARKER } from "./state-leaks.ts";
import { useTestTmpDir } from "./tmp.ts";

const tmp = useTestTmpDir("state-leaks");

const runWithPreload = async (preload: string, source: string) => {
  await writeFile(
    tmp().join("leaks.test.ts"),
    `import { afterEach, beforeEach, expect, jest, test } from "bun:test";
import { createTestState } from ${JSON.stringify(path.join(import.meta.dir, "test-state.ts"))};
const key = "STLL_TEST_KIT_LEAK_PROBE";
${source}
`,
  );
  // A preload inherited through BUN_OPTIONS stays out of the fixture run.
  const { BUN_OPTIONS: _options, ...environment } = process.env;
  const child = Bun.spawn(
    [
      process.execPath,
      "test",
      "--preload",
      path.join(import.meta.dir, preload),
      "./leaks.test.ts",
    ],
    {
      cwd: tmp().path,
      env: environment,
      timeout: 25_000,
      stdout: "pipe",
      stderr: "pipe",
    },
  );
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ]);
  return { exitCode, output: stdout + stderr };
};

const LEAKING = `
test("leaks an env key", () => {
  process.env[key] = "leaked";
});
test("sees the original env", () => {
  expect(process.env[key]).toBeUndefined();
});
test("leaves fake timers on", () => {
  jest.useFakeTimers();
});
test("runs on real timers", () => {
  expect(jest.isFakeTimers()).toBe(false);
});
`;

test("a leaking test fails and the next test starts from the restored state", async () => {
  const run = await runWithPreload("preload.ts", LEAKING);
  expect(run.exitCode).toBe(1);
  expect(run.output).toContain(
    `${TEST_STATE_LEAK_MARKER} leaks.test.ts changed process.env STLL_TEST_KIT_LEAK_PROBE; restored.`,
  );
  expect(run.output).toContain("leaks.test.ts left fake timers on; restored.");
  expect(run.output).toContain("(fail) leaks an env key");
  expect(run.output).toContain("(fail) leaves fake timers on");
  // The tests after each leak pass: they start from the restored state.
  expect(run.output).toContain(" 2 pass");
  expect(run.output).toContain(" 2 fail");
}, 30_000);

test("report mode prints each leak, restores it and passes", async () => {
  const run = await runWithPreload("preload-report.ts", LEAKING);
  expect(run.exitCode).toBe(0);
  expect(run.output.split(TEST_STATE_LEAK_MARKER)).toHaveLength(3);
  expect(run.output).toContain(" 4 pass");
}, 30_000);

test("report mode never fails a run, even when a pending fake timer would throw", async () => {
  const run = await runWithPreload(
    "preload-report.ts",
    `
test("leaves a throwing timer behind", () => {
  jest.useFakeTimers();
  setTimeout(() => {
    throw new RangeError("pending timer threw");
  }, 1000);
});
test("runs on real timers", () => {
  expect(jest.isFakeTimers()).toBe(false);
});
`,
  );
  expect(run.output).toContain(
    `${TEST_STATE_LEAK_MARKER} leaks.test.ts left fake timers on with 1 pending timer, discarded unrun; restored.`,
  );
  expect(run.output).toContain(" 2 pass");
  expect(run.exitCode).toBe(0);
}, 30_000);

test("enforce mode drains pending fake timers and fails the test", async () => {
  const run = await runWithPreload(
    "preload.ts",
    `
test("leaves a throwing timer behind", () => {
  jest.useFakeTimers();
  setTimeout(() => {
    throw new RangeError("pending timer threw");
  }, 1000);
});
test("runs on real timers", () => {
  expect(jest.isFakeTimers()).toBe(false);
});
`,
  );
  expect(run.output).toContain("RangeError: pending timer threw");
  expect(run.output).toContain(
    `${TEST_STATE_LEAK_MARKER} leaks.test.ts left fake timers on; restored.`,
  );
  expect(run.output).toContain(" 1 pass");
  expect(run.output).toContain(" 1 fail");
}, 30_000);

test("writes undone by a fixture or the file's own hooks are no leak", async () => {
  const run = await runWithPreload(
    "preload.ts",
    `
const state = createTestState({ file: import.meta.path, config: {} });
test("through the fixture", () => {
  state.setEnv(key, "fixture");
});
let saved: string | undefined;
beforeEach(() => {
  saved = process.env[key];
});
afterEach(() => {
  if (saved === undefined) {
    delete process.env[key];
  } else {
    process.env[key] = saved;
  }
  jest.useRealTimers();
});
test("restored by hand", () => {
  process.env[key] = "by hand";
  jest.useFakeTimers();
});
`,
  );
  expect(run.output).not.toContain(TEST_STATE_LEAK_MARKER);
  expect(run.exitCode).toBe(0);
}, 30_000);

test("a leaked TZ is restored to the zone the run started in", async () => {
  const run = await runWithPreload(
    "preload.ts",
    `
const januaryOffset = () => new Date(Date.UTC(2024, 0, 15)).getTimezoneOffset();
const original = januaryOffset();
test("leaks a zone", () => {
  process.env.TZ = "America/New_York";
  expect(januaryOffset()).toBe(300);
});
test("starts in the original zone", () => {
  expect(januaryOffset()).toBe(original);
});
`,
  );
  expect(run.output.split(TEST_STATE_LEAK_MARKER)).toHaveLength(2);
  expect(run.output).toContain(
    `${TEST_STATE_LEAK_MARKER} leaks.test.ts changed process.env TZ; restored.`,
  );
  expect(run.output).toContain(" 1 pass");
  expect(run.output).toContain(" 1 fail");
}, 30_000);

test("the leak message names keys, never values", () => {
  expect(
    stateLeakMessage({
      file: "a.test.ts",
      envKeys: [],
      fakeTimers: { type: "none" },
    }),
  ).toBeUndefined();
  expect(
    stateLeakMessage({
      file: undefined,
      envKeys: ["A", "B"],
      fakeTimers: { type: "drained" },
    }),
  ).toBe(
    `${TEST_STATE_LEAK_MARKER} a test changed process.env A, B and left fake timers on; restored. Write env through createTestState and scope fake timers with useFakeTimers.`,
  );
});
