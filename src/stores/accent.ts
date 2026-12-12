import { defineStore } from 'pinia';
import { ref } from 'vue';

const STORAGE_KEY = 'accentColor';

/**
 * Accent colours the user can pick. The scales themselves live in main.css
 * under :root[data-accent='<id>']; `swatch` is only the dot shown in the
 * picker. Black follows the text colour, since its main step is near-black in
 * light mode and near-white in dark mode. `icon` is the same colour as a hex
 * value, for the browser tab icon.
 */
export const ACCENTS = [
  { id: 'black', label: 'Black', swatch: 'var(--color-fg)', icon: '#171717' },
  { id: 'indigo', label: 'Indigo', swatch: 'oklch(0.53 0.18 280)', icon: '#5c57d0' },
  { id: 'blue', label: 'Blue', swatch: 'oklch(0.53 0.18 255)', icon: '#0069d0' },
  { id: 'teal', label: 'Teal', swatch: 'oklch(0.53 0.126 195)', icon: '#008182' },
  { id: 'green', label: 'Green', swatch: 'oklch(0.53 0.153 155)', icon: '#008441' },
  { id: 'orange', label: 'Orange', swatch: 'oklch(0.53 0.162 50)', icon: '#b14600' },
  { id: 'rose', label: 'Rose', swatch: 'oklch(0.53 0.18 10)', icon: '#bb2c54' },
] as const;

export type AccentId = (typeof ACCENTS)[number]['id'];
export const DEFAULT_ACCENT: AccentId = 'black';

const isAccentId = (value: unknown): value is AccentId =>
  ACCENTS.some(accent => accent.id === value);

/** The tab icon (public/favicon.svg) with its tile in the given colour. */
const faviconSvg = (fill: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="14.08" fill="${fill}"/><g transform="translate(14.08 14.08) scale(1.4933)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09"/><path d="M9 12a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.4 22.4 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 .05 5 .05"/></g></svg>`;

// The .ico fallback is black. It is taken out of the page while a coloured
// accent is active, so the browser can't pick it over the coloured SVG.
let icoLink: HTMLLinkElement | null = null;

/** Recolour the browser tab icon. Home screen icons are fixed files and stay black. */
const applyFavicon = (id: AccentId) => {
  const svgLink = document.querySelector<HTMLLinkElement>('link[rel="icon"][type="image/svg+xml"]');
  if (!svgLink) return;
  icoLink ??= document.querySelector<HTMLLinkElement>('link[rel="icon"][sizes="any"]');
  if (id === DEFAULT_ACCENT) {
    svgLink.href = '/favicon.svg';
    if (icoLink && !icoLink.isConnected) svgLink.after(icoLink);
    return;
  }
  const { icon } = ACCENTS.find(accent => accent.id === id)!;
  svgLink.href = `data:image/svg+xml,${encodeURIComponent(faviconSvg(icon))}`;
  icoLink?.remove();
};

/** App-wide accent colour, applied as a data-accent attribute on <html>. */
export const useAccentStore = defineStore('accent', () => {
  const accentId = ref<AccentId>(DEFAULT_ACCENT);

  const apply = () => {
    document.documentElement.dataset.accent = accentId.value;
    applyFavicon(accentId.value);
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
