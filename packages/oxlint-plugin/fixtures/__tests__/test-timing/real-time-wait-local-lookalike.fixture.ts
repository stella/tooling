// `test-timing/no-real-time-wait`: a local object named `jest` installs no
// fake timers, so the waits stay real.

const jest = { useFakeTimers() {} };
jest.useFakeTimers();
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
await new Promise((resolve) => setTimeout(resolve, 5));
// oxlint-disable-next-line test-timing/no-real-time-wait -- fixture
setTimeout(() => {}, 10);
