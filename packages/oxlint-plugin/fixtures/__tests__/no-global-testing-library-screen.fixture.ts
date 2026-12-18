// Passive regression fixture for
// `bun-test-hygiene/no-global-testing-library-screen`.
//
// Each `oxlint-disable-next-line` suppresses a binding the rule MUST flag; if
// the rule regresses, the unused directive fails the lint run.

// oxlint-disable-next-line bun-test-hygiene/no-global-testing-library-screen
import { render, screen } from "@testing-library/react";
import { render as renderView, within } from "@testing-library/react";

import { screen as localScreen } from "./local-screen";

// oxlint-disable-next-line bun-test-hygiene/no-global-testing-library-screen
const { screen: other } = await import("@testing-library/dom");
// expect-clean: bun-test-hygiene/no-global-testing-library-screen
const { render: loadedRender } = await import("@testing-library/react");
// expect-clean: bun-test-hygiene/no-global-testing-library-screen
const { screen: unrelated } = await import("./local-screen");

const view = renderView(null);
void [render, screen, other, loadedRender, unrelated, localScreen];
void [view.getByRole, within(view.container)];
