import { computed, onMounted, ref, shallowRef, watch } from 'vue';
import { useCalendarStore } from '../stores/calendar';
import { CacheStorage } from '../stores/storage';
import { useNow } from './useNow';

/** signed-out: no Microsoft account. needs-access: signed in, but this widget's permissions were not allowed yet. */
export type GraphStatus = 'signed-out' | 'needs-access' | 'ready';

interface Stored<T> {
  /** Whose data this is, so one account never sees another's. */
  account: string;
  value: T;
}

// The last result stays on the device this long, to show at once on the next
// visit while a fresh copy loads.
const STORAGE_DURATION = 24 * 60 * 60 * 1000;
// After a failed load, wait this long before trying again on our own
const RETRY_DELAY = 2 * 60 * 1000;

/**
 * Data a widget reads from Microsoft Graph: loaded when the widget appears,
 * reloaded once it is older than `ttl` for as long as the page stays open,
 * and dropped when the account signs out.
 */
export function useGraphResource<T>(options: {
  cacheKey: string;
  /** Graph permissions the widget needs. */
  scopes: string[];
  /** How long a result counts as fresh (ms). */
  ttl: number;
  load: () => Promise<T>;
}) {
  const calendarStore = useCalendarStore();
  const clock = useNow();
  const storageKey = `graph_${options.cacheKey}`;

  const data = shallowRef<T | null>(null);
  const loading = ref(false);
  const error = ref('');
  let loadedAt = 0;
  let failedAt = 0;

  const account = computed(() => calendarStore.authState.userInfo?.email ?? '');

  const status = computed<GraphStatus>(() => {
    if (!calendarStore.isSignedIn || calendarStore.provider !== 'microsoft') return 'signed-out';
    return calendarStore.hasScopes(options.scopes) ? 'ready' : 'needs-access';
  });

  /** Replace the data, for example after the widget changed something itself. */
  const set = (value: T) => {
    data.value = value;
    loadedAt = Date.now();
    CacheStorage.set<Stored<T>>(storageKey, {
      data: { account: account.value, value },
      timestamp: loadedAt,
      expiresAt: loadedAt + STORAGE_DURATION,
    });
  };

  const load = async (force = false) => {
    if (status.value !== 'ready' || loading.value) return;
    if (!force) {
      if (Date.now() - loadedAt < options.ttl) return;
      if (Date.now() - failedAt < RETRY_DELAY) return;
    }

    loading.value = true;
    try {
      set(await options.load());
      error.value = '';
      failedAt = 0;
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to load';
      failedAt = Date.now();
    } finally {
      loading.value = false;
    }
  };

  const refresh = () => load(true);

  onMounted(() => {
    calendarStore.initializeFromStorage();
    const stored = CacheStorage.get<Stored<T>>(storageKey);
    if (stored && status.value === 'ready' && stored.data.account === account.value) {
      data.value = stored.data.value;
      loadedAt = stored.timestamp;
    }
    load();
  });

  watch(clock, () => load());

  watch(status, value => {
    if (value === 'ready') {
      load();
      return;
    }
    data.value = null;
    error.value = '';
    loadedAt = 0;
    CacheStorage.remove(storageKey);
  });

  return { data, loading, error, status, refresh, set };
}
