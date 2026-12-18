// `test-timing/no-real-time-wait` in a file that installs fake timers through
// an undeclared `vi` global.

vi.useFakeTimers();
// expect-clean: test-timing/no-real-time-wait
await new Promise((resolve) => setTimeout(resolve, 5));
