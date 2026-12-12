<script setup lang="ts">
import { computed, ref, watch, onMounted, onUnmounted } from 'vue';
import { Sun, Moon, Wand2, Sunset } from 'lucide-vue-next';
import { useAutoThemeStore, type ThemeLevel } from '../stores/autoTheme';
import { useDarkModeStore } from '../stores/darkMode';
import { useRedHueStore } from '../stores/redHue';
import { useAppFontStore, TEXT_SCALE_LIMITS } from '../stores/appFont';
import { useAccentStore, ACCENTS } from '../stores/accent';
import { fontSelectOptions, type FontId } from '../assets/fonts';
import UiToggle from './ui/UiToggle.vue';
import UiButton from './ui/UiButton.vue';
import UiSelect from './ui/UiSelect.vue';

/** Theme controls shown in the header and full screen theme popups. */
const autoThemeStore = useAutoThemeStore();
const darkModeStore = useDarkModeStore();
const redHueStore = useRedHueStore();
const appFontStore = useAppFontStore();
const accentStore = useAccentStore();
// The slider shows the value while dragging and applies it on release:
// resizing the page mid-drag would move the slider out from under the finger.
const localTextScale = ref(appFontStore.textScale);
watch(
  () => appFontStore.textScale,
  v => (localTextScale.value = v)
);
const textScaleLabel = computed(() => {
  const percent = `${Math.round(localTextScale.value * 100)}%`;
  return localTextScale.value === 1 ? `${percent} (default)` : percent;
});

const isDarkMode = computed({
  get: () => darkModeStore.isDarkMode,
  set: () => darkModeStore.toggleDarkMode(),
});
const isRedHue = computed({
  get: () => redHueStore.isRedHue,
  set: () => redHueStore.toggleRedHue(),
});
const isAutoTheme = computed({
  get: () => autoThemeStore.isAutoThemeEnabled,
  set: () => autoThemeStore.toggleAutoTheme(),
});

const LEVEL_LABELS: Record<ThemeLevel, string> = {
  normal: 'Light',
  dark: 'Dark',
  redshift: 'Red shift',
};
const themeOptions: ThemeLevel[] = ['normal', 'dark', 'redshift'];

// Re-evaluate time-based labels while the popup is open.
const now = ref(Date.now());
let tick: ReturnType<typeof setInterval> | null = null;
onMounted(() => (tick = setInterval(() => (now.value = Date.now()), 30_000)));
onUnmounted(() => tick && clearInterval(tick));

const formatHour = (hour: number) => {
  const wholeHour = Math.floor(hour);
  const minutes = Math.round((hour - wholeHour) * 60);
  const period = wholeHour >= 12 ? 'PM' : 'AM';
  const display = wholeHour > 12 ? wholeHour - 12 : wholeHour === 0 ? 12 : wholeHour;
  return `${display}:${String(minutes).padStart(2, '0')} ${period}`;
};

const status = computed(() => {
  void now.value;
  const label = LEVEL_LABELS[autoThemeStore.effectiveThemeLevel];
  const at = autoThemeStore.overrideExpiresAt;
  if (autoThemeStore.manualOverride && at !== null) {
    const until = new Date(at).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return `${label} until ${until}, then back to the schedule`;
  }
  return `${label} now, following the schedule`;
});

const setOverride = (level: ThemeLevel) =>
  autoThemeStore.setManualOverride(autoThemeStore.manualOverride === level ? null : level);

const localStart = ref(autoThemeStore.redshiftStartHour);
const localEnd = ref(autoThemeStore.redshiftEndHour);
watch(
  () => autoThemeStore.redshiftStartHour,
  v => (localStart.value = v)
);
watch(
  () => autoThemeStore.redshiftEndHour,
  v => (localEnd.value = v)
);
const saveRedshiftHours = () =>
  autoThemeStore.updateRedshiftTimes(localStart.value, localEnd.value);

const followSun = computed({
  get: () => autoThemeStore.useSunSchedule,
  set: (v: boolean) => autoThemeStore.setUseSunSchedule(v),
});
const localLightStart = ref(autoThemeStore.customLightStartHour);
const localDarkStart = ref(autoThemeStore.customDarkStartHour);
watch(
  () => autoThemeStore.customLightStartHour,
  v => (localLightStart.value = v)
);
watch(
  () => autoThemeStore.customDarkStartHour,
  v => (localDarkStart.value = v)
);
// The schedule's times are set rarely, so they sit behind "Edit schedule" and
// the everyday view is just the toggles, status and overrides.
const editingSchedule = ref(false);

const saveDayHours = () =>
  autoThemeStore.updateDayTimes(localLightStart.value, localDarkStart.value);
</script>

<template>
  <div class="space-y-4">
    <div>
      <span id="accent-label" class="ui-label">Accent color</span>
      <div role="radiogroup" aria-labelledby="accent-label" class="flex flex-wrap gap-2">
        <button
          v-for="accent in ACCENTS"
          :key="accent.id"
          type="button"
          role="radio"
          :aria-checked="accentStore.accentId === accent.id"
          :aria-label="accent.label"
          :title="accent.label"
          class="flex h-7 w-7 items-center justify-center rounded-full border-2 transition-colors"
          :class="
            accentStore.accentId === accent.id
              ? 'border-fg'
              : 'border-transparent hover:border-border-strong'
          "
          @click="accentStore.setAccent(accent.id)"
        >
          <span class="h-5 w-5 rounded-full" :style="{ backgroundColor: accent.swatch }"></span>
        </button>
      </div>
    </div>
    <UiSelect
      id="app-font"
      label="Font"
      :model-value="appFontStore.fontId"
      :options="fontSelectOptions"
      @change="v => appFontStore.setFont(v as FontId)"
    />
    <div>
      <label class="ui-label flex justify-between" for="app-text-size">
        <span>Text size</span>
        <span class="tabular-nums text-fg-muted">{{ textScaleLabel }}</span>
      </label>
      <input
        id="app-text-size"
        v-model.number="localTextScale"
        type="range"
        :min="TEXT_SCALE_LIMITS.min"
        :max="TEXT_SCALE_LIMITS.max"
        :step="TEXT_SCALE_LIMITS.step"
        class="ui-range"
        @change="appFontStore.setTextScale(localTextScale)"
        @dblclick="appFontStore.setTextScale(1)"
      />
    </div>
    <UiToggle v-model="isDarkMode" label="Dark mode" :icon-off="Sun" :icon-on="Moon" />
    <UiToggle
      v-model="isRedHue"
      label="Red shift"
      description="Filter blue light at night"
      :icon-on="Sunset"
      :icon-off="Sunset"
    />
    <UiToggle
      v-model="isAutoTheme"
      label="Auto"
      description="Switch by time of day"
      :icon-on="Wand2"
      :icon-off="Wand2"
    />

    <template v-if="autoThemeStore.isAutoThemeEnabled">
      <div class="border-t border-border pt-4 space-y-4">
        <p class="text-xs text-fg-muted">{{ status }}</p>

        <div class="rounded-lg border border-border divide-y divide-border text-sm">
          <div class="flex justify-between items-center px-3 py-2">
            <span class="text-fg-muted">Light</span>
            <span class="text-fg tabular-nums">
              {{ formatHour(autoThemeStore.dayTimes.lightStart) }} –
              {{ formatHour(autoThemeStore.dayTimes.darkStart) }}
            </span>
          </div>
          <div class="flex justify-between items-center px-3 py-2">
            <span class="text-fg-muted">Dark</span>
            <span class="text-fg tabular-nums">
              {{ formatHour(autoThemeStore.dayTimes.darkStart) }} –
              {{ formatHour(autoThemeStore.redshiftStartHour) }}
            </span>
          </div>
          <div class="flex justify-between items-center px-3 py-2">
            <span class="text-fg-muted">Red shift</span>
            <span class="text-fg tabular-nums">
              {{ formatHour(autoThemeStore.redshiftStartHour) }} –
              {{ formatHour(autoThemeStore.redshiftEndHour) }}
            </span>
          </div>
        </div>
        <p class="text-xs text-fg-muted -mt-2">
          {{
            autoThemeStore.useSunSchedule
              ? 'Light and dark follow sunrise and sunset.'
              : 'Light and dark use your own times.'
          }}
          Red shift is dark plus a red filter.
        </p>

        <div>
          <h4 class="ui-label">Override for now</h4>
          <div class="grid grid-cols-3 gap-2">
            <UiButton
              v-for="level in themeOptions"
              :key="level"
              :variant="autoThemeStore.manualOverride === level ? 'primary' : 'secondary'"
              size="sm"
              @click="setOverride(level)"
            >
              {{ LEVEL_LABELS[level] }}
            </UiButton>
          </div>
          <p class="text-xs text-fg-muted mt-1.5">Lasts until the schedule next changes.</p>
        </div>

        <UiButton
          variant="ghost"
          size="sm"
          :aria-expanded="editingSchedule"
          aria-controls="theme-schedule-editor"
          @click="editingSchedule = !editingSchedule"
        >
          {{ editingSchedule ? 'Done editing schedule' : 'Edit schedule' }}
        </UiButton>

        <div v-if="editingSchedule" id="theme-schedule-editor" class="space-y-3">
          <UiToggle
            v-model="followSun"
            label="Follow sunrise and sunset"
            description="Off to set light and dark times yourself"
          />
          <template v-if="!autoThemeStore.useSunSchedule">
            <div>
              <label class="ui-label flex justify-between" for="light-start">
                <span>Light starts</span>
                <span class="tabular-nums text-fg-muted">{{ formatHour(localLightStart) }}</span>
              </label>
              <input
                id="light-start"
                v-model.number="localLightStart"
                type="range"
                min="4"
                max="11"
                step="0.5"
                class="ui-range"
                @change="saveDayHours"
              />
            </div>
            <div>
              <label class="ui-label flex justify-between" for="dark-start">
                <span>Dark starts</span>
                <span class="tabular-nums text-fg-muted">{{ formatHour(localDarkStart) }}</span>
              </label>
              <input
                id="dark-start"
                v-model.number="localDarkStart"
                type="range"
                min="15"
                max="23"
                step="0.5"
                class="ui-range"
                @change="saveDayHours"
              />
            </div>
          </template>
          <div>
            <label class="ui-label flex justify-between" for="redshift-start">
              <span>Red shift starts</span>
              <span class="tabular-nums text-fg-muted">{{ formatHour(localStart) }}</span>
            </label>
            <input
              id="redshift-start"
              v-model.number="localStart"
              type="range"
              min="18"
              max="23"
              step="0.5"
              class="ui-range"
              @change="saveRedshiftHours"
            />
          </div>
          <div>
            <label class="ui-label flex justify-between" for="redshift-end">
              <span>Red shift ends</span>
              <span class="tabular-nums text-fg-muted">{{ formatHour(localEnd) }}</span>
            </label>
            <input
              id="redshift-end"
              v-model.number="localEnd"
              type="range"
              min="4"
              max="10"
              step="0.5"
              class="ui-range"
              @change="saveRedshiftHours"
            />
          </div>
        </div>
      </div>
    </template>
  </div>
</template>
