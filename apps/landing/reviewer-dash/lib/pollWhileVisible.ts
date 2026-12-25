// Runs a read on a timer while the tab is showing. A hidden tab asks nothing; coming back reads at once. One call is in flight at a
// time, so there is only ever one timer. Returns the function that stops it.
export function pollWhileVisible(
  read: () => Promise<void>,
  delayMs: number,
  page: Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">,
): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  let stopped = false;
  const visible = () => page.visibilityState === "visible";
  const schedule = () => {
    clearTimeout(timer);
    if (!stopped && visible()) timer = setTimeout(tick, delayMs);
  };
  const tick = async () => {
    clearTimeout(timer);
    if (stopped || running) return;
    running = true;
    try {
      await read();
    } finally {
      running = false;
      schedule();
    }
  };
  const onVisibility = () => {
    if (visible()) void tick();
    else clearTimeout(timer);
  };
  page.addEventListener("visibilitychange", onVisibility);
  schedule();
  return () => {
    stopped = true;
    clearTimeout(timer);
    page.removeEventListener("visibilitychange", onVisibility);
  };
}
