interface RefreshIfStaleOptions {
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

/**
 * Makes a store's "refresh if stale" action, for widgets to hand to
 * useAutoRefresh. It is safe to call often: it does nothing while the data is
 * fresh or loading, and backs off after a failure so an outage or a spent
 * allowance isn't retried on every call.
 *
 * The back-off covers these automatic refreshes only. Anything the user asks
 * for (a refresh button, another page) goes through the store's own loaders.
 */
export function createRefreshIfStale(options: RefreshIfStaleOptions) {
  let lastFailureAt = 0;

  return () => {
    if (options.isLoading() || options.isFresh()) return;
    if (Date.now() - lastFailureAt < options.retryInterval) return;
    options.refresh().catch(err => {
      lastFailureAt = Date.now();
      console.error(`${options.name} auto-refresh failed:`, err);
    });
  };
}
