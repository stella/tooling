---
"@stll/test-kit": patch
---

Replace `await using` with `try`/`finally` in `withTestTmpDir` so `@stll/test-kit` parses cleanly under Node/Playwright loaders.
