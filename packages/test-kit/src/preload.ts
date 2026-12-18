// Bun test preload: `preload = ["@stll/test-kit/preload"]` in bunfig `[test]`.
// The kit's run-wide guards in one entry; list it first so the watchdog also
// covers a block in a later preload. A suite that needs another network policy
// composes `@stll/test-kit/watchdog`, `installNetworkGuard` and
// `installStateLeakCheck` in its own preload instead.
import "./watchdog.ts";
import "./forbid-network.ts";
import { installStateLeakCheck } from "./state-leaks.ts";

installStateLeakCheck("enforce");
