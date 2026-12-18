import { expect, test } from "bun:test";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// The rule treats an async `expect` callback like a synchronous one because
// Bun's throw matchers await the promise it returns. This pins that runtime
// behavior: if a Bun upgrade made named matchers pass on a wrong rejection or
// a normal return, async callbacks would need reporting again.
const CASES = `
import { expect, test } from "bun:test";

const tick = () => new Promise((resolve) => setTimeout(resolve, 1));

test("wrong class", () => {
  expect(async () => { throw new RangeError("r"); }).toThrow(TypeError);
});
test("wrong class after a timer", () => {
  expect(async () => { await tick(); throw new RangeError("r"); }).toThrow(TypeError);
});
test("normal return", () => {
  expect(async () => 1).toThrow(TypeError);
});
test("normal return after a timer", () => {
  expect(async () => { await tick(); }).toThrow(TypeError);
});
test("wrong message", () => {
  expect(async () => { throw new RangeError("r"); }).toThrow("other");
});
test("negated with a rejection", () => {
  expect(async () => { throw new RangeError("r"); }).not.toThrow();
});
test("matching class", () => {
  expect(async () => { throw new TypeError("t"); }).toThrow(TypeError);
});
test("matching class after a timer", () => {
  expect(async () => { await tick(); throw new TypeError("t"); }).toThrow(TypeError);
});
test("unnamed matches any rejection", () => {
  expect(async () => { throw new RangeError("r"); }).toThrow();
});
`;

const TESTCASE = /<testcase name="([^"]+)"[^>]*?(\/>|>[\s\S]*?<\/testcase>)/gu;

test("Bun's throw matchers await an async callback", () => {
  const directory = mkdtempSync(path.join(tmpdir(), "async-throw-"));
  try {
    writeFileSync(path.join(directory, "cases.test.ts"), CASES);
    const report = path.join(directory, "report.xml");
    // The JUnit report keeps one record per case whatever the console
    // format, which colour and CI variables change.
    const result = Bun.spawnSync({
      cmd: [
        process.execPath,
        "test",
        "./cases.test.ts",
        "--reporter=junit",
        `--reporter-outfile=${report}`,
      ],
      cwd: directory,
      stderr: "pipe",
      stdout: "pipe",
    });
    const outcomes = Object.fromEntries(
      [...readFileSync(report, "utf8").matchAll(TESTCASE)].map(
        ([, name, body]) => [
          name,
          body?.includes("<failure") === true ? "fail" : "pass",
        ],
      ),
    );
    expect({ exitCode: result.exitCode, outcomes }).toEqual({
      exitCode: 1,
      outcomes: {
        "wrong class": "fail",
        "wrong class after a timer": "fail",
        "normal return": "fail",
        "normal return after a timer": "fail",
        "wrong message": "fail",
        "negated with a rejection": "fail",
        "matching class": "pass",
        "matching class after a timer": "pass",
        "unnamed matches any rejection": "pass",
      },
    });
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
});
