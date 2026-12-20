// A completion-based timer prevents slow requests from stacking up.
export function createDashboardRefresh({
  refresh,
  isVisible,
  intervalMs = 30_000,
  schedule = (callback, delay) => setTimeout(callback, delay),
  cancel = clearTimeout,
}: {
  refresh: (signal: AbortSignal) => Promise<void>;
  isVisible: () => boolean;
  intervalMs?: number;
  schedule?: (callback: () => void, delay: number) => ReturnType<typeof setTimeout>;
  cancel?: (timer: ReturnType<typeof setTimeout>) => void;
}) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;

  function clearTimer() {
    if (timer === undefined) return;
    cancel(timer);
    timer = undefined;
  }

  async function refreshNow() {
    if (controller.signal.aborted || running || !isVisible()) return;
    clearTimer();
    running = true;
    try {
      await refresh(controller.signal);
    } finally {
      running = false;
      if (!controller.signal.aborted && isVisible()) {
        timer = schedule(() => {
          timer = undefined;
          // The caller handles displayable errors.
          void refreshNow().catch(() => {});
        }, intervalMs);
      }
    }
  }

  return {
    refreshNow,
    visibilityChanged() {
      if (!isVisible()) clearTimer();
      else void refreshNow().catch(() => {});
    },
    stop() {
      clearTimer();
      controller.abort();
    },
  };
}
