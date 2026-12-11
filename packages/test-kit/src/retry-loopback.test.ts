import { describe, expect, test } from "bun:test";

import { createTestClock } from "./clock.ts";
import {
  isTransientLoopbackReset,
  retryLoopbackRequest,
} from "./retry-loopback.ts";

describe("isTransientLoopbackReset", () => {
  test("recognizes Playwright _wrapApiCall ECONNRESET and errno codes", () => {
    expect(
      isTransientLoopbackReset(new Error("_wrapApiCall: read ECONNRESET")),
    ).toBe(true);
    expect(
      isTransientLoopbackReset(
        Object.assign(new Error("reset"), { code: "ECONNRESET" }),
      ),
    ).toBe(true);
    expect(
      isTransientLoopbackReset(
        new Error("request failed", {
          cause: Object.assign(new Error("closed"), { code: "UND_ERR_SOCKET" }),
        }),
      ),
    ).toBe(true);
    expect(isTransientLoopbackReset(new Error("socket hang up"))).toBe(true);
  });

  test("rejects ordinary application, URL, and assertion errors", () => {
    expect(isTransientLoopbackReset(new Error("404 Not Found"))).toBe(false);
    expect(
      isTransientLoopbackReset(
        new Error("HTTP 404 for http://127.0.0.1/ECONNRESET"),
      ),
    ).toBe(false);
    expect(
      isTransientLoopbackReset(
        new Error("HTTP 404 for http://127.0.0.1/EPIPE"),
      ),
    ).toBe(false);
    expect(isTransientLoopbackReset(new TypeError("invalid URL"))).toBe(false);
    expect(isTransientLoopbackReset(null)).toBe(false);
    expect(isTransientLoopbackReset(undefined)).toBe(false);
  });
});

describe("retryLoopbackRequest", () => {
  test("retries transient ECONNRESET and resolves once the server answers", async () => {
    const clock = createTestClock();
    let calls = 0;
    const pending = retryLoopbackRequest(
      async () => {
        calls += 1;
        if (calls < 3) {
          throw new Error("_wrapApiCall: read ECONNRESET");
        }
        return await Promise.resolve("ok");
      },
      { attempts: 3, delayMs: 25, clock },
    );

    await clock.advance(25);
    await clock.advance(25);
    expect(await pending).toBe("ok");
    expect(calls).toBe(3);
  });

  test("propagates non-reset errors immediately without retrying", async () => {
    const clock = createTestClock();
    let calls = 0;
    const failure = new Error("500 Internal Server Error");
    const error = await retryLoopbackRequest(
      async () => {
        calls += 1;
        return await Promise.reject(failure);
      },
      { attempts: 3, delayMs: 25, clock },
    ).then(
      () => undefined,
      (caught: unknown) => caught,
    );
    expect(error).toBe(failure);
    expect(calls).toBe(1);
  });

  test("rethrows the final reset error when attempts are exhausted", async () => {
    const clock = createTestClock();
    let calls = 0;
    const pending = retryLoopbackRequest(
      async () => {
        calls += 1;
        return await Promise.reject(
          new Error(`_wrapApiCall: read ECONNRESET (#${calls})`),
        );
      },
      { attempts: 2, delayMs: 10, clock },
    );
    const outcome = pending.then(
      () => undefined,
      (error: unknown) => error,
    );
    await clock.advance(10);
    const error = await outcome;
    expect(error).toBeInstanceOf(Error);
    expect(error instanceof Error ? error.message : "").toContain(
      "ECONNRESET (#2)",
    );
    expect(calls).toBe(2);
  });
});
