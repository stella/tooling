// A project's own Playwright wrapper, named by path in the fixture options.
export const test = { setTimeout: (_ms: number): void => {} };

export const expect = (_value: unknown) => ({
  toBeVisible: async (_options?: unknown): Promise<void> => {},
});
