// Run a task now, then again a set time after each run finishes, so slow replies never overlap.
export function poll(task: () => Promise<void>, delay: number) {
  let timer: ReturnType<typeof setTimeout>;
  let running = false;
  let again = false;
  let stopped = false;
  async function now() {
    clearTimeout(timer);
    if (stopped) return;
    // A request during a run needs a fresh result, because the current one may predate it.
    if (running) {
      again = true;
      return;
    }
    running = true;
    do {
      again = false;
      await task().catch(() => {});
    } while (again && !stopped);
    running = false;
    if (!stopped) timer = setTimeout(now, delay);
  }
  function stop() {
    stopped = true;
    clearTimeout(timer);
  }
  return { now, stop };
}
