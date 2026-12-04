import { defineStore } from 'pinia';
import { ref } from 'vue';
import { DEFAULT_APP_FONT, getFont, isFontId, type FontId } from '../assets/fonts';

const STORAGE_KEY = 'appFont';
const TEXT_SCALE_KEY = 'appTextScale';

/** Text size choices, as a multiple of the browser's default font size. */
export const TEXT_SCALES = [0.9, 1, 1.1, 1.25, 1.4, 1.5, 1.75] as const;
const DEFAULT_TEXT_SCALE = 1;
const isTextScale = (value: number) => (TEXT_SCALES as readonly number[]).includes(value);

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
      const savedScale = Number(localStorage.getItem(TEXT_SCALE_KEY));
      if (isTextScale(savedScale)) textScale.value = savedScale;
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

  const setTextScale = (scale: number) => {
    if (!isTextScale(scale)) return;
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
