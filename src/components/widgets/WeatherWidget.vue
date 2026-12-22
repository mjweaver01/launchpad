<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue';
import { useNow } from '@/composables/useNow';
import {
  CloudSun,
  RefreshCw,
  MapPin,
  Sun,
  Moon,
  CloudFog,
  Wind,
  Droplets,
  Snowflake,
  CloudRain,
  CloudSnow,
  CloudLightning,
  Cloud,
} from 'lucide-vue-next';
import type { Component } from 'vue';
import { Settings2, Copy, Trash2 } from 'lucide-vue-next';
import {
  useWeatherStore,
  useLocationStore,
  useWidgetSettingsStore,
  useWidgetStore,
  useDarkModeStore,
} from '../../stores';
import type { WeatherLayout } from '../../stores/widgetSettings';
import { WEATHER_REFRESH_INTERVAL } from '../../stores/types';
import { useAutoRefresh } from '../../composables/useAutoRefresh';
import WidgetCard from './WidgetCard.vue';
import IconButton from '../ui/IconButton.vue';
import WidgetPaddingSetting from './WidgetPaddingSetting.vue';
import UiButton from '../ui/UiButton.vue';
import Popover from '../ui/Popover.vue';
import { usePopover } from '../../composables/usePopover';
import UiSelect from '../ui/UiSelect.vue';
import UiToggle from '../ui/UiToggle.vue';
import Spinner from '../ui/Spinner.vue';
import ErrorState from '../ui/ErrorState.vue';

const props = withDefaults(defineProps<{ widgetId?: string }>(), { widgetId: 'weather' });

const weatherStore = useWeatherStore();
const locationStore = useLocationStore();
const darkModeStore = useDarkModeStore();
const widgetSettingsStore = useWidgetSettingsStore();
const layout = ref<WeatherLayout>(widgetSettingsStore.getWeatherSettings(props.widgetId).layout);
const compactScale = ref(widgetSettingsStore.getWeatherSettings(props.widgetId).compactScale);
const showLocation = ref(widgetSettingsStore.getWeatherSettings(props.widgetId).showLocation);
const colorIcons = ref(widgetSettingsStore.getWeatherSettings(props.widgetId).colorIcons);

const setColorIcons = (value: boolean) => {
  colorIcons.value = value;
  widgetSettingsStore.setWeatherSettings(props.widgetId, { colorIcons: value });
};

const setShowLocation = (value: boolean) => {
  showLocation.value = value;
  widgetSettingsStore.setWeatherSettings(props.widgetId, { showLocation: value });
};

const onCompactScale = (event: Event) => {
  compactScale.value = Number((event.target as HTMLInputElement).value);
  widgetSettingsStore.setWeatherSettings(props.widgetId, { compactScale: compactScale.value });
};
const settingsPopover = usePopover();

const layoutOptions = [
  { label: 'Full: details, hourly, map', value: 'full' },
  { label: 'Summary: conditions and next hours', value: 'summary' },
  { label: 'Compact: icon and temperature', value: 'compact' },
];

const widgetStore = useWidgetStore();

const duplicate = () => {
  widgetStore.duplicateWidget(props.widgetId);
  settingsPopover.close();
};

const remove = () => {
  settingsPopover.close();
  widgetStore.removeWidget(props.widgetId);
};

const setLayout = (value: WeatherLayout) => {
  layout.value = value;
  widgetSettingsStore.setWeatherSettings(props.widgetId, { layout: value });
};
const cachedMapImage = ref<string | null>(null);

const coordinates = computed(() => weatherStore.coordinatesCache?.data || null);
const weatherData = computed(() => weatherStore.weatherCache?.data || null);

// Hours still to come or in progress: the forecast is cached for up to an
// hour, so its first entries can have passed by the time it is shown.
const clock = useNow();
const upcomingHours = computed(() =>
  (weatherData.value?.hourlyForecast ?? []).filter(
    hour => new Date(hour.time).getTime() + 60 * 60 * 1000 > clock.value
  )
);

// Weather that is two refreshes old means refreshing is failing. The layouts
// stay as they are; the refresh button turns amber and its tooltip says how
// old the weather is.
const staleAge = computed(() => {
  const fetchedAt = weatherStore.weatherCache?.timestamp;
  if (!fetchedAt) return null;
  const age = clock.value - fetchedAt;
  if (age < 2 * WEATHER_REFRESH_INTERVAL) return null;
  const minutes = Math.floor(age / 60_000);
  return minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} hr ago`;
});
const refreshLabel = computed(() =>
  staleAge.value ? `Updated ${staleAge.value} · Refresh weather` : 'Refresh weather'
);

// The hours shown in the full layout's row.
const hourlyTiles = computed(() => upcomingHours.value.slice(0, 12));
// Chance of rain is shown for every hour (0% included) when any shown hour
// has one, so the tiles line up; with none at all the line is left out.
const showPrecip = computed(() =>
  hourlyTiles.value.some(hour => Math.round(hour.precipitationProbability) > 0)
);

const celsiusToFahrenheit = (c: number) => Math.round((c * 9) / 5 + 32);
// The weather API reports wind in km/h; shown in mph to go with °F.
const kmhToMph = (kmh: number) => Math.round(kmh * 0.621371);

const ICON_MAP: Record<string, Component> = {
  'clear-day': Sun,
  'clear-night': Moon,
  'partly-cloudy-day': CloudSun,
  'partly-cloudy-night': Cloud,
  cloudy: Cloud,
  rain: CloudRain,
  'showers-day': CloudRain,
  'showers-night': CloudRain,
  snow: CloudSnow,
  'snow-showers-day': CloudSnow,
  'snow-showers-night': CloudSnow,
  'thunder-rain': CloudLightning,
  'thunder-showers-day': CloudLightning,
  'thunder-showers-night': CloudLightning,
  fog: CloudFog,
  wind: Wind,
  sleet: Snowflake,
  hail: Snowflake,
};
const getWeatherIcon = (icon: string): Component => ICON_MAP[icon] ?? CloudSun;

// Color treatment for the compact layout icon: a filled orange sun
// with yellow rays, pale moon, grey clouds, blue rain and so on.
/** Icon color class: by condition, or the theme color when that is turned off. */
const getIconTone = (icon: string): string => {
  if (!colorIcons.value) return 'wx-theme';
  if (icon === 'clear-day') return 'wx-sun';
  if (icon === 'clear-night') return 'wx-moon';
  if (icon.startsWith('thunder')) return 'wx-storm';
  if (icon.includes('rain') || icon.startsWith('showers')) return 'wx-rain';
  if (icon.includes('snow') || icon === 'sleet' || icon === 'hail') return 'wx-snow';
  if (icon === 'partly-cloudy-day') return 'wx-sun-cloud';
  return 'wx-cloud';
};

const formatHourTime = (timeString: string) => {
  const date = new Date(timeString);
  return date.toLocaleTimeString('en-US', { hour: 'numeric', hour12: true });
};

type MapTheme = 'light' | 'dark';

// Light keeps the original key format so already-cached maps stay valid.
const getCacheKey = (lat: number, lon: number, theme: MapTheme) =>
  `weather-map-${theme === 'dark' ? 'dark-' : ''}${lat.toFixed(4)}-${lon.toFixed(4)}`;

const cleanupOldCachedImages = () => {
  try {
    const keys = Object.keys(localStorage);
    const mapCacheKeys = keys.filter(key => key.startsWith('weather-map-'));
    if (mapCacheKeys.length > 5) {
      mapCacheKeys.slice(0, mapCacheKeys.length - 5).forEach(k => localStorage.removeItem(k));
    }
  } catch (error) {
    console.warn('Failed to cleanup old cached images:', error);
  }
};

const getStaticMapFromBackend = async (
  lat: number,
  lon: number,
  theme: MapTheme
): Promise<string> => {
  const params = new URLSearchParams({
    lat: lat.toString(),
    lon: lon.toString(),
    zoom: '12',
    size: '400x150',
    theme,
  });
  const response = await fetch(`/.netlify/functions/static-map?${params}`);
  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ error: 'Unknown error' }));
    throw new Error(errorData.error || `HTTP ${response.status}`);
  }
  const data = await response.json();
  return data.image;
};

const mapTheme = computed<MapTheme>(() => (darkModeStore.isDarkMode ? 'dark' : 'light'));

let mapRequestId = 0;
const loadCachedMapImage = async (lat: number, lon: number, theme: MapTheme) => {
  const requestId = ++mapRequestId;
  const cacheKey = getCacheKey(lat, lon, theme);
  const cached = localStorage.getItem(cacheKey);
  if (cached) {
    cachedMapImage.value = cached;
    return;
  }
  try {
    const base64Image = await getStaticMapFromBackend(lat, lon, theme);
    cleanupOldCachedImages();
    localStorage.setItem(cacheKey, base64Image);
    // A theme or location change while fetching started a newer request.
    if (requestId === mapRequestId) cachedMapImage.value = base64Image;
  } catch (error) {
    console.error('Failed to load and cache map image:', error);
    if (requestId === mapRequestId) cachedMapImage.value = null;
  }
};

const handleMapError = (event: Event) => {
  // Hide the map's box too: it keeps a minimum height of its own.
  const img = event.target as HTMLImageElement;
  (img.parentElement ?? img).style.display = 'none';
};

watch(
  [coordinates, mapTheme, showLocation],
  ([newCoords, theme, show]) => {
    // No map request while location (and so the map) is hidden.
    if (newCoords && show) loadCachedMapImage(newCoords.lat, newCoords.lon, theme);
  },
  { immediate: true }
);

const loadWeather = async (force = false) => {
  await weatherStore.loadWeather(force);
};

const retryLocation = () => loadWeather(true);

onMounted(() => {
  const weatherSettings = widgetSettingsStore.getWeatherSettings(props.widgetId);
  layout.value = weatherSettings.layout;
  compactScale.value = weatherSettings.compactScale;
  showLocation.value = weatherSettings.showLocation;
  colorIcons.value = weatherSettings.colorIcons;
  weatherStore.initializeFromStorage();
  if (!weatherStore.weatherCache?.data) loadWeather();
  weatherStore.refreshIfStale();
});

useAutoRefresh(weatherStore.refreshIfStale);
</script>

<template>
  <WidgetCard
    title="Weather"
    :icon="CloudSun"
    widgetName="weather"
    displayName="Weather"
    :body-class="layout === 'compact' ? 'flex! flex-col items-center justify-center' : ''"
  >
    <template #actions>
      <IconButton
        :icon="Settings2"
        label="Weather settings"
        :aria-expanded="settingsPopover.isOpen.value"
        @click="settingsPopover.toggle"
      />
      <IconButton
        :icon="RefreshCw"
        :spin="weatherStore.loading"
        :disabled="weatherStore.loading"
        :label="refreshLabel"
        :class="{ 'text-warning': staleAge }"
        @click="loadWeather(true)"
      />
    </template>

    <div v-if="weatherStore.loading && !weatherData" class="text-center py-8">
      <Spinner :size="32" />
      <p class="text-sm text-fg-muted mt-3">Getting your location…</p>
    </div>

    <!-- A failed refresh keeps showing the weather we already have -->
    <ErrorState
      v-else-if="weatherStore.error && !weatherData"
      :message="weatherStore.error"
      retry-label="Try again"
      @retry="retryLocation"
    />

    <div
      v-else-if="weatherData && layout === 'compact'"
      class="weather-compact"
      :style="{ '--wx-scale': compactScale / 100 }"
      :aria-label="`${celsiusToFahrenheit(weatherData.temperature)} degrees, ${weatherData.description}`"
    >
      <div class="weather-compact-inner">
        <component
          :is="getWeatherIcon(weatherData.icon)"
          class="weather-compact-icon"
          :class="getIconTone(weatherData.icon)"
          stroke-width="1.75"
        />
        <div class="weather-compact-temp">{{ celsiusToFahrenheit(weatherData.temperature) }}°</div>
      </div>
    </div>

    <div v-else-if="weatherData && layout === 'summary'" class="weather-fit weather-fit-summary">
      <div class="weather-content">
        <div class="weather-hero">
          <div class="weather-hero-text">
            <span class="weather-temp">{{ celsiusToFahrenheit(weatherData.temperature) }}°</span>
            <div class="weather-feels">
              Feels like {{ celsiusToFahrenheit(weatherData.feelsLike) }}°
            </div>
          </div>
          <div class="weather-hero-side">
            <component
              :is="getWeatherIcon(weatherData.icon)"
              class="weather-icon"
              :class="getIconTone(weatherData.icon)"
              stroke-width="1.5"
            />
            <div class="weather-description">{{ weatherData.description }}</div>
          </div>
        </div>
        <div v-if="upcomingHours.length > 0" class="weather-summary-hours">
          <div
            v-for="(hour, index) in upcomingHours.slice(0, 5)"
            :key="index"
            class="weather-summary-hour"
          >
            <div class="weather-hour-time text-fg-muted tabular-nums">
              {{ formatHourTime(hour.time) }}
            </div>
            <component
              :is="getWeatherIcon(hour.icon)"
              class="weather-hour-icon"
              :class="getIconTone(hour.icon)"
              stroke-width="1.75"
            />
            <div class="weather-summary-hour-temp font-semibold text-fg tabular-nums">
              {{ celsiusToFahrenheit(hour.temperature) }}°
            </div>
          </div>
        </div>
      </div>
    </div>

    <div
      v-else-if="weatherData"
      class="weather-fit weather-fit-full"
      :class="{ 'weather-no-location': !showLocation }"
    >
      <div class="weather-content">
        <div class="weather-hero">
          <div class="weather-hero-text">
            <span class="weather-temp">{{ celsiusToFahrenheit(weatherData.temperature) }}°</span>
            <div class="weather-feels">
              {{ weatherData.temperature }}°C · Feels like
              {{ celsiusToFahrenheit(weatherData.feelsLike) }}°
            </div>
          </div>
          <div class="weather-hero-side">
            <component
              :is="getWeatherIcon(weatherData.icon)"
              class="weather-icon"
              :class="getIconTone(weatherData.icon)"
              stroke-width="1.5"
            />
            <div class="weather-description">{{ weatherData.description }}</div>
          </div>
        </div>

        <div class="weather-stats">
          <div class="weather-stat border border-border bg-surface-2">
            <div class="weather-stat-head">
              <Droplets class="weather-stat-icon text-fg-muted" />
              <span class="weather-stat-label text-fg-muted">Humidity</span>
            </div>
            <span class="weather-stat-value font-semibold text-fg tabular-nums">
              {{ Math.round(weatherData.humidity) }}%
            </span>
          </div>
          <div class="weather-stat border border-border bg-surface-2">
            <div class="weather-stat-head">
              <Wind class="weather-stat-icon text-fg-muted" />
              <span class="weather-stat-label text-fg-muted">Wind</span>
            </div>
            <span class="weather-stat-value font-semibold text-fg tabular-nums">
              {{ kmhToMph(weatherData.windSpeed)
              }}<span class="weather-stat-unit font-normal"> mph</span>
            </span>
          </div>
        </div>

        <div v-if="upcomingHours.length > 0" class="weather-hourly -mx-6 px-6 overflow-x-auto">
          <div class="weather-hourly-row" style="min-width: max-content">
            <div
              v-for="(hour, index) in hourlyTiles"
              :key="index"
              class="weather-hourly-tile border border-border bg-surface"
            >
              <div class="weather-hour-time text-fg-muted tabular-nums">
                {{ formatHourTime(hour.time) }}
              </div>
              <component
                :is="getWeatherIcon(hour.icon)"
                class="weather-hour-icon"
                :class="getIconTone(hour.icon)"
                stroke-width="1.75"
              />
              <div class="weather-hourly-temp font-semibold text-fg tabular-nums">
                {{ celsiusToFahrenheit(hour.temperature) }}°
              </div>
              <div
                v-if="showPrecip"
                class="weather-hourly-precip tabular-nums"
                :class="
                  hour.precipitationProbability >= 0.5
                    ? 'text-brand-600 dark:text-brand-400'
                    : 'text-fg-subtle'
                "
              >
                {{ Math.round(hour.precipitationProbability) }}%
              </div>
            </div>
          </div>
        </div>

        <div
          v-if="showLocation && locationStore.formattedLocation"
          class="weather-location border border-border bg-surface-2"
        >
          <MapPin class="weather-location-icon text-fg-muted" />
          <div class="min-w-0">
            <div class="weather-location-name font-medium text-fg truncate">
              {{ locationStore.formattedLocation }}
            </div>
            <div class="weather-location-coords text-fg-subtle tabular-nums">
              {{ coordinates?.lat.toFixed(4) }}, {{ coordinates?.lon.toFixed(4) }}
            </div>
          </div>
        </div>

        <div
          v-if="showLocation && coordinates && cachedMapImage"
          class="weather-map border border-border"
        >
          <img
            :src="cachedMapImage"
            :alt="`Map of ${locationStore.formattedLocation || weatherData.location}`"
            @error="handleMapError"
          />
        </div>
      </div>
    </div>

    <Popover
      :open="settingsPopover.isOpen.value"
      :anchor="settingsPopover.anchor.value"
      title="Weather settings"
      @close="settingsPopover.close"
    >
      <div class="space-y-4">
        <UiSelect
          id="weather-layout"
          label="Layout"
          :model-value="layout"
          :options="layoutOptions"
          @change="v => setLayout(v as WeatherLayout)"
        />
        <div v-if="layout === 'compact'">
          <label class="ui-label flex justify-between" for="weather-compact-scale">
            <span>Icon and temperature size</span>
            <span class="tabular-nums text-fg-muted">{{ compactScale }}%</span>
          </label>
          <input
            id="weather-compact-scale"
            type="range"
            class="ui-range"
            min="50"
            max="150"
            step="5"
            :value="compactScale"
            @input="onCompactScale"
          />
        </div>
        <UiToggle
          label="Weather colors"
          description="Off to use the theme color for icons"
          :model-value="colorIcons"
          @update:model-value="setColorIcons"
        />
        <UiToggle
          v-if="layout === 'full'"
          label="Location"
          :model-value="showLocation"
          @update:model-value="setShowLocation"
        />
        <WidgetPaddingSetting :widget-id="widgetId" />
        <div class="flex gap-2">
          <UiButton variant="secondary" size="sm" :leading-icon="Copy" @click="duplicate">
            Duplicate
          </UiButton>
          <UiButton
            v-if="widgetStore.isRemovable(widgetId)"
            variant="danger"
            size="sm"
            :leading-icon="Trash2"
            @click="remove"
          >
            Remove
          </UiButton>
        </div>
      </div>
    </Popover>
  </WidgetCard>
</template>

<style scoped>
/* Compact: icon and temperature tile. Like the clock, it fills the card body:
   a size container, so the icon and temperature scale from the card's width
   and height (cqw/cqh), whichever runs out first. It used to be capped by the
   viewport height, so past a certain width a wide card stopped growing.
   At 100% the stack is at most 85cqh tall (55 icon + 3 gap + 27 text); the
   size setting scales that, and the last term in each min() stops a large
   setting from spilling out of the card (62 + 3 + 30 = 95cqh).
   On the phone dashboard cards have no set height, where a size container
   would collapse, hence the min-height there (as for the clock). */
.weather-compact {
  container-type: size;
  flex: 1 1 auto;
  width: 100%;
  min-height: 18rem;
  display: flex;
  align-items: center;
  justify-content: center;
}
.weather-compact-inner {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: min(4cqw, 3cqh);
}
@media (min-width: 768px) {
  .weather-compact {
    min-height: 2rem;
  }
}

.weather-compact-icon {
  flex-shrink: 0;
  width: min(55cqw * var(--wx-scale, 1), 55cqh * var(--wx-scale, 1), 62cqh);
  height: min(55cqw * var(--wx-scale, 1), 55cqh * var(--wx-scale, 1), 62cqh);
}

.weather-compact-temp {
  font-family: var(--font-sans);
  font-weight: 800;
  font-size: min(26cqw * var(--wx-scale, 1), 27cqh * var(--wx-scale, 1), 30cqh);
  line-height: 1;
  color: var(--color-fg);
  font-variant-numeric: tabular-nums;
  /* Optically center: the degree sign adds width on the right only. */
  padding-left: 0.25em;
}

/* Wide card (e.g. full screen beside a narrow clock): put the icon beside the
   temperature, so the tile keeps growing with the width instead of stopping at
   what fits stacked in the height. Width budget at 100%: 40 icon + 4 gap +
   about 2.3em of text (24cqw) = 99cqw for a two-digit temperature. */
@container (min-aspect-ratio: 5 / 4) {
  .weather-compact-inner {
    flex-direction: row;
  }
  .weather-compact-icon {
    width: min(40cqw * var(--wx-scale, 1), 80cqh * var(--wx-scale, 1), 90cqh);
    height: min(40cqw * var(--wx-scale, 1), 80cqh * var(--wx-scale, 1), 90cqh);
  }
  .weather-compact-temp {
    font-size: min(24cqw * var(--wx-scale, 1), 55cqh * var(--wx-scale, 1), 62cqh);
    padding-left: 0;
  }
}

/* Icon color tones. Lucide icons draw with stroke=currentColor and fill=none;
   setting fill fills closed shapes (sun disc, cloud body) but not the rays. */
/* Theme color: one color for every condition. */
.wx-theme {
  color: var(--color-brand-600);
}
:global(.dark) .wx-theme {
  color: var(--color-brand-400);
}
.wx-sun {
  color: #facc15;
  fill: #f59e0b;
}
.wx-sun-cloud {
  color: #fbbf24;
  fill: color-mix(in oklch, var(--color-fg-muted) 35%, transparent);
}
.wx-moon {
  color: var(--color-fg);
  fill: color-mix(in oklch, var(--color-fg) 85%, transparent);
}
.wx-cloud {
  color: var(--color-fg-muted);
  fill: color-mix(in oklch, var(--color-fg-muted) 35%, transparent);
}
.wx-rain {
  color: #60a5fa;
}
.wx-snow {
  color: #7dd3fc;
}
.wx-storm {
  color: #facc15;
}

/* Summary and full layouts. Like the clock, they scale with the card: every
   size below is in em of one base size, the font size of .weather-content,
   which grows with the card's width and height, whichever runs out first.
   They used to be capped at fixed sizes, so a wide full screen card only made
   the map bigger.
   - Width: 3cqw lays the content out about 33em wide.
   - Height: 100cqh / --wx-rows. The rows are more than the layout needs, so
     height is left over for the hero (see below), which matters most.
   - Floor: never below 1rem (the dashboard size); a card too small for that
     scrolls, as before.
   On the phone dashboard cards have no set height, where a size container
   would collapse, so below 768px it stays at 1rem (the clock uses the same
   breakpoint). */
.weather-fit {
  container-type: inline-size;
}
@media (min-width: 768px) {
  .weather-fit {
    container-type: size;
    height: 100%;
  }
  /* --wx-rest: height in em of everything but the hero (map at its minimum),
     measured. --wx-rows: the base size's height budget; the layout needs about
     rest + 6.6, and the difference is the hero's room to grow. */
  .weather-fit-full {
    --wx-rows: 45;
    --wx-rest: 27;
  }
  /* Without the location box (about 4.5em) and the map (its 6em minimum plus
     1em margin), the hero gets that room too. */
  .weather-fit-full.weather-no-location {
    --wx-rest: 15.5;
  }
  .weather-fit-summary {
    --wx-rows: 24;
    --wx-rest: 9;
  }
  /* The main temperature and icon take whatever height the rest leaves, so
     on a big card they grow well past the base size. The hero's top row is about
     6.6 units tall (the temperature's line is 6.3, the icon 6.2). Their width is capped by the cqw limits on
     .weather-temp and .weather-icon; never smaller than the floor above. */
  .weather-fit .weather-hero {
    --wx-hero: max(1em, min(4cqw, 1.3333rem), (100cqh - var(--wx-rest) * 1em) / 6.6);
  }
}

.weather-content {
  font-size: max(1rem, min(3cqw, 100cqh / var(--wx-rows, 1000)));
  display: flex;
  flex-direction: column;
  min-height: 100%;
}

/* Summary, and full without location and map, are short: center them when
   the card has room to spare (full otherwise fills it with the map). */
.weather-fit-summary .weather-content,
.weather-no-location .weather-content {
  justify-content: center;
}

.weather-summary-hours {
  display: grid;
  grid-template-columns: repeat(5, minmax(0, 1fr));
  gap: 0.375em;
  margin-top: 1em;
  text-align: center;
}

.weather-summary-hour {
  border-radius: 0.5em;
  border: 1px solid var(--color-border);
  padding: 0.5em 0.25em;
}

.weather-summary-hour-temp {
  font-size: 0.875em;
}

.weather-hour-time {
  font-size: 0.75em;
  line-height: 1.35;
}

.weather-hour-icon {
  display: block;
  width: 1.5em;
  height: 1.5em;
  margin: 0.25em auto;
}

/* The condition ("Clear") sits under the icon it describes, centered on it;
   a long one ("Rain, Partially cloudy") wraps within the icon's width. */
.weather-description {
  font-size: 0.8em;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-fg-muted);
  line-height: 1.2;
  text-align: center;
  text-wrap: balance;
}

/* --wx-hero: the unit for the main temperature and icon only ("feels like"
   and the °C reading stay at the base size). It is substituted where used, so
   its em is the base size there. Floor: the sizes before scaling (temperature
   up to 8rem at 24cqw). */
.weather-hero {
  --wx-hero: max(1em, min(4cqw, 1.3333rem));
  /* Two rows: the temperature and icon share the first, centered on each
     other; their captions share the second, so the captions line up too. The
     icon's column gives way when the temperature needs the room. */
  display: grid;
  grid-template-columns: minmax(0, auto) minmax(0, min(6.2 * var(--wx-hero), 31cqw));
  justify-content: space-between;
  align-items: center;
  gap: 0.5em 0.75em;
  min-width: 0;
}

/* The two columns are only groupings in the markup: their children are placed
   straight into the hero grid, column by column. */
.weather-hero-text,
.weather-hero-side {
  display: contents;
}
.weather-hero-text > * {
  grid-column: 1;
  justify-self: center;
}
.weather-hero-side > * {
  grid-column: 2;
  justify-self: center;
}
.weather-temp,
.weather-icon {
  grid-row: 1;
}
.weather-feels,
.weather-description {
  grid-row: 2;
  align-self: start;
}

/* The temperature and icon are sized to look the same height: digits are
   about 0.73em tall and the icon's drawing fills about 83% of its box, so a
   7-unit temperature (5.1 tall) pairs with a 6.2-unit icon (5.15 tall).
   The cqw caps let the two fill about 90% of the row's width: "55°" is about
   1.65em wide, so 1.65 x 35 + 31 = 89cqw, plus the gap.
   A wider reading (three digits or a minus sign) shrinks the icon instead of
   overflowing. */
.weather-temp {
  font-weight: 700;
  color: var(--color-fg);
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.03em;
  line-height: 0.9;
  font-size: min(7 * var(--wx-hero), 35cqw);
}

.weather-icon {
  width: 100%;
  height: auto;
  aspect-ratio: 1;
}

.weather-feels {
  font-size: 0.8em;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: var(--color-fg-muted);
  line-height: 1.2;
  text-align: center;
  text-wrap: balance;
}

.weather-stats {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5em;
  margin-top: 1em;
}

/* Very narrow cards: give each stat the full row so labels never truncate. */
@container (max-width: 15rem) {
  .weather-stats {
    grid-template-columns: minmax(0, 1fr);
  }
}

/* Label sits above the value so the two never compete for width —
   side-by-side they collided on narrow cards. */
.weather-stat {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 0.2em;
  padding: 0.6em 0.85em 0.65em;
  border-radius: 0.75em;
}

.weather-stat-head {
  display: flex;
  align-items: center;
  gap: 0.375em;
  min-width: 0;
}

.weather-stat-label {
  font-size: 0.6875em;
  font-weight: 500;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  line-height: 1.2;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.weather-stat-icon {
  width: 0.875em;
  height: 0.875em;
  flex-shrink: 0;
}

.weather-stat-value {
  font-size: 1.25em;
  line-height: 1.1;
  letter-spacing: -0.02em;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.weather-stat-unit {
  font-size: 0.7em;
}

.weather-hourly {
  margin-top: 1em;
}

.weather-hourly-row {
  display: flex;
  gap: 0.5em;
  padding-bottom: 0.25em;
}

.weather-hourly-tile {
  flex-shrink: 0;
  width: 4.5em;
  padding: 0.5em;
  border-radius: 0.5em;
  text-align: center;
}

.weather-hourly-temp {
  font-size: 1em;
  line-height: 1.5;
}

.weather-hourly-precip {
  font-size: 0.75em;
  line-height: 1.35;
}

.weather-location {
  margin-top: 1em;
  display: flex;
  align-items: center;
  gap: 0.5em;
  padding: 0.75em;
  border-radius: 0.75em;
}

.weather-location-icon {
  width: 1em;
  height: 1em;
  flex-shrink: 0;
}

.weather-location-name {
  font-size: 1em;
  line-height: 1.5;
}

.weather-location-coords {
  font-size: 0.875em;
  line-height: 1.4;
}

/* The map fills whatever height is left instead of growing with the width
   (which pushed everything else off a wide card). It keeps a minimum: its
   natural 400x150 shape, or 6em, whichever is smaller. */
.weather-map {
  position: relative;
  margin-top: 1em;
  flex: 1 1 auto;
  min-height: min(37.5cqw, 6em);
  /* Same corners as the location tile above it */
  border-radius: 0.75em;
  overflow: hidden;
}

.weather-map img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
</style>
