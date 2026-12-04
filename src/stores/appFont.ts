import { defineStore } from 'pinia';
import { ref } from 'vue';
import { DEFAULT_APP_FONT, getFont, isFontId, type FontId } from '../assets/fonts';

const STORAGE_KEY = 'appFont';
const TEXT_SCALE_KEY = 'appTextScale';

/** Text size range (slider), as a multiple of the browser's default font size. */
export const TEXT_SCALE_LIMITS = { min: 0.8, max: 2, step: 0.05 } as const;
const DEFAULT_TEXT_SCALE = 1;
/** Clamp to the range and snap to the step; null if not a number. */
const toTextScale = (value: number): number | null => {
  if (!Number.isFinite(value) || value <= 0) return null;
  const { min, max, step } = TEXT_SCALE_LIMITS;
  const snapped = Math.round(value / step) * step;
  return Math.round(Math.min(max, Math.max(min, snapped)) * 100) / 100;
};

/**
 * App-wide font and text size. The font is applied by overriding the
 * --font-sans and --font-display variables; the text size by scaling the root
 * font size, which every rem-based size follows (like the browser's own font
 * size setting, but only for this app).
 */
export const useAppFontStore = defineStore('appFont', () => {
  const fontId = ref<FontId>(DEFAULT_APP_FONT);
  const textScale = ref<number>(DEFAULT_TEXT_SCALE);

  const apply = () => {
    const root = document.documentElement.style;
    if (fontId.value === DEFAULT_APP_FONT) {
      // Fall back to the stacks defined in main.css.
      root.removeProperty('--font-sans');
      root.removeProperty('--font-display');
      return;
    }
    const { stack } = getFont(fontId.value);
    root.setProperty('--font-sans', stack);
    root.setProperty('--font-display', stack);
  };

  // A percentage, so it builds on the browser's default instead of replacing it.
  const applyTextScale = () => {
    const root = document.documentElement.style;
    if (textScale.value === DEFAULT_TEXT_SCALE) root.removeProperty('font-size');
    else root.setProperty('font-size', `${textScale.value * 100}%`);
  };

  const initialize = () => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (isFontId(saved)) fontId.value = saved;
      const savedScale = toTextScale(Number(localStorage.getItem(TEXT_SCALE_KEY)));
      if (savedScale !== null) textScale.value = savedScale;
    } catch {
      /* storage unavailable */
    }
    apply();
    applyTextScale();
  };

  const setFont = (id: FontId) => {
    fontId.value = id;
    try {
      localStorage.setItem(STORAGE_KEY, id);
    } catch {
      /* storage unavailable */
    }
    apply();
  };

  const setTextScale = (value: number) => {
    const scale = toTextScale(value);
    if (scale === null) return;
    textScale.value = scale;
    try {
      localStorage.setItem(TEXT_SCALE_KEY, String(scale));
    } catch {
      /* storage unavailable */
    }
    applyTextScale();
  };

  return { fontId, textScale, initialize, setFont, setTextScale };
});
