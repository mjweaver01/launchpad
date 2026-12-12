import { defineStore } from 'pinia';
import { ref } from 'vue';

const STORAGE_KEY = 'accentColor';

/**
 * Accent colours the user can pick. The scales themselves live in main.css
 * under :root[data-accent='<id>']; `swatch` is only the dot shown in the
 * picker. Black follows the text colour, since its main step is near-black in
 * light mode and near-white in dark mode.
 */
export const ACCENTS = [
  { id: 'black', label: 'Black', swatch: 'var(--color-fg)' },
  { id: 'indigo', label: 'Indigo', swatch: 'oklch(0.53 0.18 280)' },
  { id: 'blue', label: 'Blue', swatch: 'oklch(0.53 0.18 255)' },
  { id: 'teal', label: 'Teal', swatch: 'oklch(0.53 0.126 195)' },
  { id: 'green', label: 'Green', swatch: 'oklch(0.53 0.153 155)' },
  { id: 'orange', label: 'Orange', swatch: 'oklch(0.53 0.162 50)' },
  { id: 'rose', label: 'Rose', swatch: 'oklch(0.53 0.18 10)' },
] as const;

export type AccentId = (typeof ACCENTS)[number]['id'];
export const DEFAULT_ACCENT: AccentId = 'black';

const isAccentId = (value: unknown): value is AccentId =>
  ACCENTS.some(accent => accent.id === value);

/** App-wide accent colour, applied as a data-accent attribute on <html>. */
export const useAccentStore = defineStore('accent', () => {
  const accentId = ref<AccentId>(DEFAULT_ACCENT);

  const apply = () => {
    document.documentElement.dataset.accent = accentId.value;
  };

  const initialize = () => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (isAccentId(saved)) accentId.value = saved;
    } catch {
      /* storage unavailable */
    }
    apply();
  };

  const setAccent = (id: AccentId) => {
    accentId.value = id;
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* storage unavailable */
    }
    apply();
  };

  return { accentId, initialize, setAccent };
});
