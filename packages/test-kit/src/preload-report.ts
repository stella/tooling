// `@stll/test-kit/preload` with state leaks printed instead of failed, to
// count them before enforcing. Network access still fails.
import "./watchdog.ts";
import "./forbid-network.ts";
import { installStateLeakCheck } from "./state-leaks.ts";

installStateLeakCheck("report");
