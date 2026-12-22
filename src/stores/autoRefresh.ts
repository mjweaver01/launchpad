interface AutoRefreshOptions {
  /** Names the data in the console when a refresh fails. */
  name: string;
  /** True while the data on screen is new enough to leave alone. */
  isFresh: () => boolean;
  /** True while a fetch is already under way. */
  isLoading: () => boolean;
  /** Fetches the data again. */
  refresh: () => Promise<unknown>;
  /** How long to wait after a failed refresh before trying again. */
  retryInterval: number;
}

const CHECK_INTERVAL = 60 * 1000;

/**
 * Keeps a store's data fresh while something on screen is showing it.
 *
 * It goes by the age of the data, not by time since the page loaded, so a
 * reload can't leave old data up for another full interval. Once a minute,
 * and whenever the tab is looked at again, it refreshes data that is no
 * longer fresh.
 *
 * Each widget showing the data calls start() when mounted and stop() when
 * unmounted; the timer runs while at least one is on screen.
 */
export function createAutoRefresh(options: AutoRefreshOptions) {
  let users = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastFailureAt = 0;

  const refreshIfStale = () => {
    // A hidden tab waits until it is looked at again
    if (document.hidden || options.isLoading() || options.isFresh()) return;
    // Don't hammer the API during an outage or once its allowance is spent
    if (Date.now() - lastFailureAt < options.retryInterval) return;
    options.refresh().catch(err => {
      lastFailureAt = Date.now();
      console.error(`${options.name} auto-refresh failed:`, err);
    });
  };

  const start = () => {
    users++;
    if (users > 1) return;
    timer = setInterval(refreshIfStale, CHECK_INTERVAL);
    document.addEventListener('visibilitychange', refreshIfStale);
    refreshIfStale();
  };

  const stop = () => {
    users = Math.max(0, users - 1);
    if (users > 0) return;
    if (timer) clearInterval(timer);
    timer = null;
    document.removeEventListener('visibilitychange', refreshIfStale);
  };

  return { start, stop };
}
