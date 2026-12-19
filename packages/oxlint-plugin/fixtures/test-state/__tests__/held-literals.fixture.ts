// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

// A literal holding state shares every key, fresh values included.
import { env } from "@fixture-config/env";

// Accepted fail-closed false positive: keep test-owned objects out of a
// literal that holds state.
const held = { settings: env, owned: { value: 0 } };
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
held.owned.value = 1;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
held.settings.PROVIDER = "remote";
// oxlint-disable-next-line require-yield -- an iterator that only swaps a key is the case under test
function* swap(this: { owned: object }) {
  this.owned = process.env;
}
const iterated = { shared: process.env, owned: {}, [Symbol.iterator]: swap };
void [...iterated];
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
iterated.owned.FLAG = "x";
const method = {
  shared: process.env,
  owned: {},
  replace() {
    this.owned = process.env;
  },
};
const methodAlias = method;
methodAlias.replace();
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
method.owned.FLAG = "x";
const getter = {
  shared: process.env,
  get owned() {
    return process.env;
  },
};
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
getter.owned.FLAG = "x";
const fresh = { owned: { value: 0 } };
fresh.owned.value = 1;
