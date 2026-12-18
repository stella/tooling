// `no-dropped-fake-timers` on the undeclared `jest` and `vi` globals a test
// runner provides.

// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
jest.useRealTimers();
// oxlint-disable-next-line no-dropped-fake-timers/no-dropped-fake-timers
vi.clearAllTimers();
