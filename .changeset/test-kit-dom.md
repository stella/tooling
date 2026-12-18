---
"@stll/test-kit": minor
---

Add `@stll/test-kit/dom`: `unregisterDomEnvironment()` removes the happy-dom globals only after React's scheduler has run every queued task, and `drainReactScheduler()` runs that drain alone. `@happy-dom/global-registrator` and `react-dom` are optional peers needed only by this entry.
