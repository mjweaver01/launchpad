import { onMounted, onUnmounted, watch } from 'vue';
import { useNow } from './useNow';

/**
 * Keeps a widget's data fresh for as long as the widget is on screen: calls
 * `load` on every tick of the shared clock (30 seconds) and when the tab is
 * looked at again. A hidden tab is skipped, so it makes no requests.
 *
 * `load` is called often and must decide for itself whether anything is due:
 * it should do nothing while the data is fresh, while a load is under way,
 * and for a while after a failure. Going by the age of the data, not by time
 * since the page loaded, means a reload can't leave old data up for another
 * full interval.
 *
 * The first load, when the widget appears, is the widget's own to make.
 */
export function useAutoRefresh(load: () => unknown) {
  const clock = useNow();

  const run = () => {
    if (!document.hidden) load();
  };

  watch(clock, run);
  onMounted(() => document.addEventListener('visibilitychange', run));
  onUnmounted(() => document.removeEventListener('visibilitychange', run));
}
