---
"@stll/test-kit": minor
---

Add `retryLoopbackRequest` and `isTransientLoopbackReset` helpers for retrying idempotent loopback requests (such as Playwright `route.fetch()` against a local dev server) on transient `ECONNRESET` / `EPIPE` / `UND_ERR_SOCKET` socket resets.
