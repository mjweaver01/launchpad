import { computed } from 'vue';
import { useWidgetSettingsStore } from '../stores/widgetSettings';

/**
 * Settings of one widget instance, kept with the other per-instance settings
 * so a duplicated widget gets its own copy. Stored values are laid over
 * `defaults`, so a setting added later has a value for widgets saved earlier.
 */
export function useWidgetOptions<T extends object>(widgetId: string, defaults: () => T) {
  const store = useWidgetSettingsStore();

  const options = computed<T>(() => ({ ...defaults(), ...store.getOptions(widgetId) }) as T);

  const update = (patch: Partial<T>) =>
    store.setOptions(widgetId, patch as Record<string, unknown>);

  return { options, update };
}
