// Passive regression fixture for `no-direct-test-state`: each
// `oxlint-disable-next-line` suppresses a write the rule MUST flag.

// Only source modules are read, and a module that does not exist is none.
import data from "../config/data.json";
import styles from "../config/styles.css";
import { settings } from "../config/indexed";
import { absent } from "../config/absent";

data.A = 1;
styles.A = 1;
// oxlint-disable-next-line no-direct-test-state/no-direct-test-state
settings.A = 1;
absent.A = 1;
