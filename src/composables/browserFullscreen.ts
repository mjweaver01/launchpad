import { ref } from 'vue';

// Browser fullscreen hides the URL bar and Android's system bars in a normal
// Chrome tab. Browsers only allow it from a user gesture, so it is requested
// from the click that opens full screen mode (header link) and from the
// control bar button, never on page load or on every tap: that also fired on
// the Exit button, and the request could finish after leaving the page,
// leaving the dashboard stuck in fullscreen.
// The installed app already launches fullscreen (manifest), so skip it there.
export const canUseBrowserFullscreen =
  document.fullscreenEnabled && !window.matchMedia('(display-mode: fullscreen)').matches;

export const isBrowserFullscreen = ref(!!document.fullscreenElement);
document.addEventListener(
  'fullscreenchange',
  () => (isBrowserFullscreen.value = !!document.fullscreenElement)
);

// Shared so leaving can wait for a request started anywhere (e.g. the header).
let pendingFullscreen: Promise<void> | null = null;

/** Call synchronously inside a click handler, or the browser refuses. */
export const requestBrowserFullscreen = () => {
  if (!canUseBrowserFullscreen || document.fullscreenElement || pendingFullscreen) return;
  pendingFullscreen = document.documentElement
    .requestFullscreen({ navigationUI: 'hide' })
    .catch(() => {
      /* denied or unsupported: the page still works in a normal window */
    })
    .finally(() => (pendingFullscreen = null));
};

/** Leave browser fullscreen, including a request that hasn't finished yet. */
export const exitBrowserFullscreen = async () => {
  if (pendingFullscreen) await pendingFullscreen;
  if (document.fullscreenElement) await document.exitFullscreen().catch(() => {});
};

export const toggleBrowserFullscreen = () => {
  if (document.fullscreenElement) exitBrowserFullscreen();
  else requestBrowserFullscreen();
};
