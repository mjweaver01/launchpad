import { onMounted, ref, shallowRef, watch } from 'vue';
import { CacheStorage } from '../stores/storage';
import { useNow } from './useNow';

// The last result stays on the device this long, to show at once on the next
// visit while a fresh copy loads.
const STORAGE_DURATION = 24 * 60 * 60 * 1000;
// After a failed load, wait this long before trying again on our own
const RETRY_DELAY = 2 * 60 * 1000;

/**
 * Data a widget loads from the network and keeps fresh while the page stays
 * open: loaded when the widget appears, reloaded once older than `ttl`.
 */
export function usePolledData<T>(options: {
  /**
   * Identifies what is being loaded (for example "scores_nfl"); the cached
   * result is stored under it and a change loads afresh. Null: nothing to
   * load yet, for example a widget that is not set up.
   */
  key: () => string | null;
  /** How long a result counts as fresh (ms). May depend on the data: live scores go stale sooner. */
  ttl: number | ((data: T) => number);
  load: () => Promise<T>;
}) {
  const clock = useNow();

  const data = shallowRef<T | null>(null);
  const loading = ref(false);
  const error = ref('');
  let loadedAt = 0;
  let failedAt = 0;
  // Counts loads, so the answer to a superseded one is dropped
  let generation = 0;

  const storageKey = (key: string) => `poll_${key}`;

  const ttl = () =>
    typeof options.ttl === 'function'
      ? data.value === null
        ? 0
        : options.ttl(data.value)
      : options.ttl;

  const load = async (force = false) => {
    const key = options.key();
    if (!key) return;
    if (!force) {
      if (loading.value) return;
      if (data.value !== null && Date.now() - loadedAt < ttl()) return;
      if (Date.now() - failedAt < RETRY_DELAY) return;
    }

    const mine = ++generation;
    loading.value = true;
    try {
      const value = await options.load();
      if (mine !== generation) return;
      data.value = value;
      loadedAt = Date.now();
      failedAt = 0;
      error.value = '';
      CacheStorage.set<T>(storageKey(key), {
        data: value,
        timestamp: loadedAt,
        expiresAt: loadedAt + STORAGE_DURATION,
      });
    } catch (err) {
      if (mine !== generation) return;
      error.value = err instanceof Error ? err.message : 'Failed to load';
      failedAt = Date.now();
    } finally {
      if (mine === generation) loading.value = false;
    }
  };

  /** Start over for the current key: show what is stored for it, then load. */
  const reset = () => {
    generation++;
    loading.value = false;
    data.value = null;
    error.value = '';
    loadedAt = 0;
    failedAt = 0;

    const key = options.key();
    if (!key) return;
    const stored = CacheStorage.get<T>(storageKey(key));
    if (stored) {
      data.value = stored.data;
      loadedAt = stored.timestamp;
    }
    load();
  };

  onMounted(reset);
  watch(options.key, reset);
  watch(clock, () => load());

  return { data, loading, error, refresh: () => load(true) };
}
