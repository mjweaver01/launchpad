import { defineStore } from 'pinia';
import { ref, computed, watch, onUnmounted } from 'vue';
import { useDarkModeStore } from './darkMode';
import { useRedHueStore } from './redHue';
import { useLocationStore } from './location';

const RAD = Math.PI / 180;

/**
 * Sunrise and sunset as local hours of the day (0-24, fractional), using
 * NOAA's sunrise equation; accurate to a few minutes. The old formula
 * returned UTC hours and a wrong day length, so in Columbus in December it
 * put sunrise at 1:22 PM and sunset at 9:41 PM.
 * Polar day or night clamps to the sun up or down all day.
 */
function getSunTimes(lat: number, lon: number, date: Date) {
  const day = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dayOfYear =
    Math.round((day.getTime() - new Date(date.getFullYear(), 0, 1).getTime()) / 86400000) + 1;
  // Fractional year (radians)
  const g = ((2 * Math.PI) / 365) * (dayOfYear - 1);
  // Equation of time (minutes) and solar declination (radians)
  const eqTime =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(g) -
      0.032077 * Math.sin(g) -
      0.014615 * Math.cos(2 * g) -
      0.040849 * Math.sin(2 * g));
  const decl =
    0.006918 -
    0.399912 * Math.cos(g) +
    0.070257 * Math.sin(g) -
    0.006758 * Math.cos(2 * g) +
    0.000907 * Math.sin(2 * g) -
    0.002697 * Math.cos(3 * g) +
    0.00148 * Math.sin(3 * g);
  // Hour angle (degrees) of the sun's upper edge at the horizon, refraction included
  const cosHa =
    Math.cos(90.833 * RAD) / (Math.cos(lat * RAD) * Math.cos(decl)) -
    Math.tan(lat * RAD) * Math.tan(decl);
  const ha = Math.acos(Math.max(-1, Math.min(1, cosHa))) / RAD;

  // UTC minutes to local hours, with this date's offset (handles DST)
  const offsetMinutes = -new Date(day.getTime() + 12 * 3600000).getTimezoneOffset();
  const toLocalHour = (utcMinutes: number) => normalizeHour((utcMinutes + offsetMinutes) / 60);

  return {
    sunrise: toLocalHour(720 - 4 * (lon + ha) - eqTime),
    sunset: toLocalHour(720 - 4 * (lon - ha) - eqTime),
  };
}

function normalizeHour(hour: number): number {
  while (hour < 0) hour += 24;
  while (hour >= 24) hour -= 24;
  return hour;
}

export type ThemeLevel = 'normal' | 'dark' | 'redshift';

const OVERRIDE_KEY = 'themeManualOverride';
const OVERRIDE_EXPIRES_KEY = 'themeManualOverrideExpiresAt';

export const useAutoThemeStore = defineStore('autoTheme', () => {
  const darkModeStore = useDarkModeStore();
  const redHueStore = useRedHueStore();
  const locationStore = useLocationStore();

  // State
  const isAutoThemeEnabled = ref(false);
  const currentThemeLevel = ref<ThemeLevel>('normal');
  const manualOverride = ref<ThemeLevel | null>(null);
  /** When the manual override ends (ms timestamp): the next scheduled change. */
  const overrideExpiresAt = ref<number | null>(null);
  const redshiftStartHour = ref(22); // 10 PM default
  const redshiftEndHour = ref(6); // 6 AM default
  /** Light/dark follow sunrise and sunset; when false, the custom hours below. */
  const useSunSchedule = ref(true);
  const customLightStartHour = ref(7); // 7 AM default
  const customDarkStartHour = ref(19); // 7 PM default

  let updateInterval: ReturnType<typeof setInterval> | null = null;

  // Computed
  const effectiveThemeLevel = computed(() => {
    return manualOverride.value || currentThemeLevel.value;
  });

  // Today's date, so sun times move on each day (the page stays open for days
  // on a nightstand). Refreshed by updateTheme, which runs every minute.
  const today = ref(new Date().toDateString());

  const sunTimes = computed(() => {
    void today.value;
    const location = locationStore.currentLocation;
    if (!location?.coordinates) {
      // Default times if no location available
      return { sunrise: 6.5, sunset: 19.5 }; // 6:30 AM, 7:30 PM
    }

    const { lat, lon } = location.coordinates;
    return getSunTimes(lat, lon, new Date());
  });

  /** When light mode starts and dark mode starts, from the sun or custom hours. */
  const dayTimes = computed(() =>
    useSunSchedule.value
      ? { lightStart: sunTimes.value.sunrise, darkStart: sunTimes.value.sunset }
      : { lightStart: customLightStartHour.value, darkStart: customDarkStartHour.value }
  );

  const themeSchedule = computed(() => {
    const { lightStart: sunrise, darkStart: sunset } = dayTimes.value;

    return {
      normal: { start: sunrise, end: sunset },
      dark: { start: sunset, end: redshiftStartHour.value },
      redshift: { start: redshiftStartHour.value, end: redshiftEndHour.value },
    };
  });

  // Actions
  const hourOf = (date: Date): number =>
    date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;

  /** Scheduled theme level at a given hour of the day (0-24, fractional). */
  const levelAtHour = (hour: number): ThemeLevel => {
    const schedule = themeSchedule.value;

    // Handle redshift time (can cross midnight)
    if (redshiftStartHour.value > redshiftEndHour.value) {
      // Crosses midnight (e.g., 22:00 to 06:00)
      if (hour >= redshiftStartHour.value || hour < redshiftEndHour.value) {
        return 'redshift';
      }
    } else {
      // Same day (e.g., 02:00 to 06:00)
      if (hour >= redshiftStartHour.value && hour < redshiftEndHour.value) {
        return 'redshift';
      }
    }

    // Check for dark mode time
    if (hour >= schedule.dark.start || hour < schedule.normal.start) {
      return 'dark';
    }

    // Default to normal (daylight)
    return 'normal';
  };

  const determineThemeLevel = (): ThemeLevel => levelAtHour(hourOf(new Date()));

  /**
   * Timestamp of the next moment the scheduled level differs from the one in
   * effect at `from`. Used to expire a manual override at the next scheduled
   * change, so a late-night tap doesn't stick into the next day.
   */
  const nextScheduleChange = (from: Date): number => {
    const startLevel = levelAtHour(hourOf(from));
    const { lightStart, darkStart } = dayTimes.value;
    const boundaries = [lightStart, darkStart, redshiftStartHour.value, redshiftEndHour.value];

    const candidates = boundaries
      .map(hour => {
        const at = new Date(from);
        at.setHours(0, Math.round(hour * 60), 0, 0);
        if (at <= from) at.setDate(at.getDate() + 1);
        return at;
      })
      .sort((a, b) => a.getTime() - b.getTime());

    for (const at of candidates) {
      // Check a minute past the boundary to avoid rounding at the edge.
      if (levelAtHour(hourOf(new Date(at.getTime() + 60_000))) !== startLevel) {
        return at.getTime();
      }
    }
    return from.getTime() + 24 * 60 * 60 * 1000;
  };

  const applyThemeLevel = (level: ThemeLevel) => {
    switch (level) {
      case 'normal':
        if (darkModeStore.isDarkMode) {
          darkModeStore.toggleDarkMode();
        }
        if (redHueStore.isRedHue) {
          redHueStore.toggleRedHue();
        }
        break;

      case 'dark':
        if (!darkModeStore.isDarkMode) {
          darkModeStore.toggleDarkMode();
        }
        if (redHueStore.isRedHue) {
          redHueStore.toggleRedHue();
        }
        break;

      case 'redshift':
        if (!darkModeStore.isDarkMode) {
          darkModeStore.toggleDarkMode();
        }
        if (!redHueStore.isRedHue) {
          redHueStore.toggleRedHue();
        }
        break;
    }

    currentThemeLevel.value = level;
  };

  const persistOverride = () => {
    if (manualOverride.value && overrideExpiresAt.value !== null) {
      localStorage.setItem(OVERRIDE_KEY, manualOverride.value);
      localStorage.setItem(OVERRIDE_EXPIRES_KEY, String(overrideExpiresAt.value));
    } else {
      localStorage.removeItem(OVERRIDE_KEY);
      localStorage.removeItem(OVERRIDE_EXPIRES_KEY);
    }
  };

  const clearOverride = () => {
    manualOverride.value = null;
    overrideExpiresAt.value = null;
    persistOverride();
  };

  /**
   * Apply the scheduled level (or an unexpired manual override).
   * `force` applies it even when the level hasn't changed. That matters at
   * startup: dark mode and red shift are restored from storage as they were
   * last session, while currentThemeLevel starts at 'normal', so without
   * forcing, last night's red shift would stay on all day.
   */
  const updateTheme = (force = false) => {
    if (!isAutoThemeEnabled.value) return;

    const dateKey = new Date().toDateString();
    if (dateKey !== today.value) today.value = dateKey;

    if (
      manualOverride.value &&
      overrideExpiresAt.value !== null &&
      Date.now() >= overrideExpiresAt.value
    ) {
      clearOverride();
      force = true;
    }

    const level = manualOverride.value ?? determineThemeLevel();
    if (force || level !== currentThemeLevel.value) {
      applyThemeLevel(level);
    }
  };

  const enableAutoTheme = () => {
    isAutoThemeEnabled.value = true;
    localStorage.setItem('autoThemeEnabled', 'true');

    // Apply theme immediately, even if the level looks unchanged
    updateTheme(true);

    // Set up periodic updates (every minute)
    if (updateInterval) {
      clearInterval(updateInterval);
    }
    updateInterval = setInterval(() => updateTheme(), 60000);
  };

  const disableAutoTheme = () => {
    isAutoThemeEnabled.value = false;
    clearOverride();
    localStorage.setItem('autoThemeEnabled', 'false');

    if (updateInterval) {
      clearInterval(updateInterval);
      updateInterval = null;
    }
  };

  const toggleAutoTheme = () => {
    if (isAutoThemeEnabled.value) {
      disableAutoTheme();
    } else {
      enableAutoTheme();
    }
  };

  /** Set a manual override that lasts until the next scheduled change. */
  const setManualOverride = (level: ThemeLevel | null) => {
    if (level) {
      manualOverride.value = level;
      overrideExpiresAt.value = nextScheduleChange(new Date());
      persistOverride();
      applyThemeLevel(level);
    } else {
      clearOverride();
      updateTheme(true);
    }
  };

  const onScheduleChanged = () => {
    // The schedule moved, so an active override ends at the new next change.
    if (manualOverride.value) {
      overrideExpiresAt.value = nextScheduleChange(new Date());
      persistOverride();
    }

    if (isAutoThemeEnabled.value) {
      updateTheme();
    }
  };

  const updateRedshiftTimes = (startHour: number, endHour: number) => {
    redshiftStartHour.value = startHour;
    redshiftEndHour.value = endHour;
    localStorage.setItem('redshiftStartHour', startHour.toString());
    localStorage.setItem('redshiftEndHour', endHour.toString());
    onScheduleChanged();
  };

  const setUseSunSchedule = (value: boolean) => {
    useSunSchedule.value = value;
    localStorage.setItem('themeUseSunSchedule', String(value));
    onScheduleChanged();
  };

  const updateDayTimes = (lightStartHour: number, darkStartHour: number) => {
    customLightStartHour.value = lightStartHour;
    customDarkStartHour.value = darkStartHour;
    localStorage.setItem('themeLightStartHour', lightStartHour.toString());
    localStorage.setItem('themeDarkStartHour', darkStartHour.toString());
    onScheduleChanged();
  };

  const readHour = (key: string, fallback: number): number => {
    const value = parseFloat(localStorage.getItem(key) ?? '');
    return Number.isFinite(value) && value >= 0 && value < 24 ? value : fallback;
  };

  const initializeAutoTheme = () => {
    // Load settings from localStorage
    isAutoThemeEnabled.value = localStorage.getItem('autoThemeEnabled') === 'true';

    // parseFloat, not parseInt: the sliders step in half hours (21.5 = 9:30 PM)
    redshiftStartHour.value = readHour('redshiftStartHour', 22);
    redshiftEndHour.value = readHour('redshiftEndHour', 6);
    useSunSchedule.value = localStorage.getItem('themeUseSunSchedule') !== 'false';
    customLightStartHour.value = readHour('themeLightStartHour', 7);
    customDarkStartHour.value = readHour('themeDarkStartHour', 19);

    const savedOverride = localStorage.getItem(OVERRIDE_KEY);
    if (savedOverride && ['normal', 'dark', 'redshift'].includes(savedOverride)) {
      manualOverride.value = savedOverride as ThemeLevel;
      const savedExpiry = Number(localStorage.getItem(OVERRIDE_EXPIRES_KEY));
      // Overrides saved before expiry existed get one now, ending at the next change.
      overrideExpiresAt.value =
        Number.isFinite(savedExpiry) && savedExpiry > 0
          ? savedExpiry
          : nextScheduleChange(new Date());
      persistOverride();
    }

    // If auto-theme is enabled, start the system (expired overrides clear here)
    if (isAutoThemeEnabled.value) {
      enableAutoTheme();
    }
  };

  // Cleanup function
  const cleanup = () => {
    if (updateInterval) {
      clearInterval(updateInterval);
    }
  };

  // Watch for location changes to update sun times
  watch(
    () => locationStore.currentLocation,
    () => {
      if (isAutoThemeEnabled.value) {
        updateTheme();
      }
    }
  );

  return {
    // State
    isAutoThemeEnabled,
    currentThemeLevel,
    effectiveThemeLevel,
    manualOverride,
    overrideExpiresAt,
    redshiftStartHour,
    redshiftEndHour,
    useSunSchedule,
    customLightStartHour,
    customDarkStartHour,

    // Computed
    sunTimes,
    dayTimes,
    themeSchedule,

    // Actions
    enableAutoTheme,
    disableAutoTheme,
    toggleAutoTheme,
    setManualOverride,
    updateRedshiftTimes,
    setUseSunSchedule,
    updateDayTimes,
    initializeAutoTheme,
    updateTheme,
    cleanup,
  };
});
