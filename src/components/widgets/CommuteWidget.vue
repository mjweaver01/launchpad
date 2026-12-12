<script setup lang="ts">
import { computed, ref } from 'vue';
import { Car, RefreshCw, Settings } from 'lucide-vue-next';
import { useWidgetOptions } from '@/composables/useWidgetOptions';
import { usePolledData } from '@/composables/usePolledData';
import { useWeatherStore } from '../../stores';
import WidgetCard from './WidgetCard.vue';
import WidgetSettingsPanel from './WidgetSettingsPanel.vue';
import IconButton from '../ui/IconButton.vue';
import UiButton from '../ui/UiButton.vue';
import UiSelect from '../ui/UiSelect.vue';
import EmptyState from '../ui/EmptyState.vue';
import ErrorState from '../ui/ErrorState.vue';
import Spinner from '../ui/Spinner.vue';

/** Travel time to one saved place right now, with traffic when driving. */
const props = withDefaults(defineProps<{ widgetId?: string }>(), { widgetId: 'commute' });

const MODES = [
  { value: 'DRIVE', label: 'Driving' },
  { value: 'TRANSIT', label: 'Transit' },
  { value: 'BICYCLE', label: 'Cycling' },
  { value: 'WALK', label: 'Walking' },
];

interface Commute {
  duration: number | null;
  typicalDuration: number | null;
  distanceMeters: number | null;
  via: string;
}

const { options, update } = useWidgetOptions(props.widgetId, () => ({
  /** What to call the destination: "Work". */
  label: '',
  destination: '',
  /** Blank: wherever the device is. */
  origin: '',
  mode: 'DRIVE',
}));

const weatherStore = useWeatherStore();

const { data, loading, error, refresh } = usePolledData<Commute>({
  key: () =>
    options.value.destination
      ? `commute_${options.value.mode}_${options.value.origin}_${options.value.destination}`
      : null,
  ttl: 5 * 60 * 1000,
  load: async () => {
    let origin = options.value.origin;
    if (!origin) {
      // The same position the weather widget uses
      const here = await weatherStore.loadCoordinates();
      origin = `${here.lat},${here.lon}`;
    }
    const query = new URLSearchParams({
      origin,
      destination: options.value.destination,
      mode: options.value.mode,
    });
    const response = await fetch(`/.netlify/functions/commute?${query}`);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || `HTTP error! status: ${response.status}`);
    return body;
  },
});

const showSettings = ref(false);
// Typed values are saved when the field loses focus, not on every keystroke,
// so a half-typed address is never looked up
const draft = ref({ label: '', destination: '', origin: '' });
const openSettings = () => {
  draft.value = {
    label: options.value.label,
    destination: options.value.destination,
    origin: options.value.origin,
  };
  showSettings.value = true;
};
const saveDraft = () =>
  update({
    label: draft.value.label.trim(),
    destination: draft.value.destination.trim(),
    origin: draft.value.origin.trim(),
  });
const closeSettings = () => {
  saveDraft();
  showSettings.value = false;
};

const minutes = (seconds: number) => Math.max(1, Math.round(seconds / 60));

const formatDuration = (seconds: number) => {
  const total = minutes(seconds);
  if (total < 60) return `${total} min`;
  const rest = total % 60;
  return rest ? `${Math.floor(total / 60)} h ${rest} min` : `${Math.floor(total / 60)} h`;
};

const destinationName = computed(() => options.value.label || options.value.destination);

const summary = computed(() => {
  const parts: string[] = [];
  if (data.value?.distanceMeters)
    parts.push(`${(data.value.distanceMeters / 1609.344).toFixed(1)} mi`);
  if (data.value?.via) parts.push(`via ${data.value.via}`);
  return parts.join(' ');
});

/** Minutes that traffic adds over the usual drive; 0 when it is about normal. */
const delay = computed(() => {
  const commute = data.value;
  if (!commute?.duration || !commute.typicalDuration || options.value.mode !== 'DRIVE') return 0;
  const extra = Math.round((commute.duration - commute.typicalDuration) / 60);
  return extra >= 2 ? extra : 0;
});
</script>

<template>
  <WidgetCard
    title="Commute"
    :icon="Car"
    widgetName="commute"
    displayName="Commute"
    bodyClass="flex flex-col justify-center"
  >
    <template #actions>
      <IconButton
        v-if="options.destination"
        :icon="RefreshCw"
        :spin="loading"
        :disabled="loading"
        label="Refresh travel time"
        @click="refresh"
      />
      <IconButton
        :icon="Settings"
        label="Settings"
        @click="showSettings ? closeSettings() : openSettings()"
      />
    </template>

    <WidgetSettingsPanel :open="showSettings" @close="closeSettings">
      <div>
        <label class="ui-label" :for="`commute-destination-${widgetId}`">Destination</label>
        <input
          :id="`commute-destination-${widgetId}`"
          v-model="draft.destination"
          type="text"
          placeholder="Address or place"
          maxlength="200"
          class="ui-input w-full"
          @change="saveDraft"
        />
      </div>
      <div>
        <label class="ui-label" :for="`commute-label-${widgetId}`">Name (optional)</label>
        <input
          :id="`commute-label-${widgetId}`"
          v-model="draft.label"
          type="text"
          placeholder="Work"
          maxlength="40"
          class="ui-input w-full"
          @change="saveDraft"
        />
      </div>
      <div>
        <label class="ui-label" :for="`commute-origin-${widgetId}`">From</label>
        <input
          :id="`commute-origin-${widgetId}`"
          v-model="draft.origin"
          type="text"
          placeholder="Current location"
          maxlength="200"
          class="ui-input w-full"
          @change="saveDraft"
        />
        <p class="text-xs text-fg-subtle mt-1">Leave blank to start from where this device is.</p>
      </div>
      <div>
        <UiSelect
          :id="`commute-mode-${widgetId}`"
          label="Travel by"
          :model-value="options.mode"
          :options="MODES"
          @update:model-value="update({ mode: String($event) })"
        />
      </div>
    </WidgetSettingsPanel>

    <EmptyState
      v-if="!options.destination"
      :icon="Car"
      title="Where to?"
      description="Set a destination to see how long it takes to get there right now."
    >
      <UiButton v-if="!showSettings" variant="primary" @click="openSettings">
        Set destination
      </UiButton>
    </EmptyState>

    <div v-else-if="loading && !data" class="text-center py-8">
      <Spinner :size="28" />
    </div>

    <!-- A failed refresh keeps showing the time we already have -->
    <ErrorState v-else-if="error && !data" :message="error" @retry="refresh" />

    <div v-else-if="data?.duration" class="text-center">
      <p class="text-xs uppercase tracking-wider font-semibold text-fg-muted truncate">
        To {{ destinationName }}
      </p>
      <p class="mt-1 text-4xl font-semibold text-fg tabular-nums leading-tight">
        {{ formatDuration(data.duration) }}
      </p>
      <p v-if="summary" class="mt-1 text-sm text-fg-muted truncate">{{ summary }}</p>
      <p
        v-if="options.mode === 'DRIVE'"
        class="mt-2 text-xs font-medium"
        :class="delay ? 'text-danger' : 'text-success'"
      >
        {{ delay ? `+${delay} min in traffic` : 'Usual traffic' }}
      </p>
    </div>
  </WidgetCard>
</template>
