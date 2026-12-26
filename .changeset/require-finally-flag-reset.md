---
"@stll/oxlint-plugin": minor
---

Add the `require-finally-flag-reset` plugin with `flagResetPluginSpecifiers` and `flagResetRules`. It reports a flag set to `true` and later to `false` in one statement list when a call, `new`, `await`, `yield` or `throw` comes in between, for a binding from outside the function or a property. A reset in a `finally`, work captured by `Result.try`, `Result.tryPromise` or a `catch`, state setter calls and flags local to the function are allowed.
