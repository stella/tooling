// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag. The
// environment host and the builtins that write into it are reached through
// the global object, a local, destructuring or `.bind`.

const { process: host } = globalThis;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
global.process.env.A = "x";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
host.env.A = "x";
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
globalThis.Object.assign(process.env, { A: "x" });
const { assign } = Object;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
assign(process.env, { A: "x" });
const write = Reflect.set.bind(Reflect);
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
write(process.env, "A", "x");
declare const keep: typeof Reflect.set;
// oxlint-disable-next-line no-useless-assignment -- fixture: an earlier value a closure could keep
let put = Reflect.set;
put = keep;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
put(process.env, "A", "x");
