import { panic } from "better-result";

import { type Clock, systemClock } from "./clock.ts";

const TRANSIENT_RESET_CODES = new Set([
  "ECONNRESET",
  "EPIPE",
  "UND_ERR_SOCKET",
]);

const TRANSIENT_RESET_MESSAGE =
  /(?:(?:^|[\s:(])(?:(?:read|write|connect|recv|send|shutdown)\s+(?:ECONNRESET|EPIPE)|socket hang up)|(?:^|:\s*)(?:ECONNRESET|EPIPE|UND_ERR_SOCKET))(?:$|[\s),.:;])/u;

const MAX_CAUSE_DEPTH = 6;

const ownCode = (value: object): string | undefined => {
  const code: unknown = Reflect.get(value, "code");
  return typeof code === "string" ? code : undefined;
};

/**
 * True when `error` (or a nested `cause`) represents a transient loopback
 * socket reset such as a stale HTTP/1.1 keep-alive socket closed by a local
 * dev server under parallel test workers (e.g. Playwright's
 * `_wrapApiCall: read ECONNRESET`).
 */
export const isTransientLoopbackReset = (error: unknown): boolean => {
  let current: unknown = error;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH; depth += 1) {
    if (current === null || current === undefined) {
      return false;
    }
    if (typeof current === "string") {
      return TRANSIENT_RESET_MESSAGE.test(current);
    }
    if (typeof current !== "object") {
      return false;
    }
    const code = ownCode(current);
    if (code !== undefined && TRANSIENT_RESET_CODES.has(code)) {
      return true;
    }
    const message: unknown = Reflect.get(current, "message");
    if (typeof message === "string" && TRANSIENT_RESET_MESSAGE.test(message)) {
      return true;
    }
    current = Reflect.get(current, "cause");
  }
  return false;
};

export type RetryLoopbackOptions = {
  /** Maximum attempts including the initial try. Defaults to 3. */
  attempts?: number;
  /** Delay before each retry on `clock`. Defaults to 25 ms. */
  delayMs?: number;
  clock?: Clock;
};

const DEFAULT_ATTEMPTS = 3;
const DEFAULT_DELAY_MS = 25;

/**
 * Retries an idempotent loopback request (such as Playwright's `route.fetch()`
 * against a local Vite/Bun dev server) when it fails with a transient socket
 * reset. Any non-reset error propagates immediately without retry.
 */
export const retryLoopbackRequest = async <T>(
  request: () => Promise<T>,
  {
    attempts = DEFAULT_ATTEMPTS,
    delayMs = DEFAULT_DELAY_MS,
    clock = systemClock,
  }: RetryLoopbackOptions = {},
): Promise<T> => {
  if (!Number.isInteger(attempts) || attempts < 1) {
    panic("retryLoopbackRequest attempts must be a positive integer");
  }
  if (!Number.isFinite(delayMs) || delayMs < 0) {
    panic("retryLoopbackRequest delayMs must be a non-negative finite number");
  }
  let attempt = 0;
  for (;;) {
    attempt += 1;
    try {
      return await request();
    } catch (error: unknown) {
      if (attempt >= attempts || !isTransientLoopbackReset(error)) {
        throw error;
      }
      if (delayMs > 0) {
        await clock.sleep(delayMs);
      }
    }
  }
};
