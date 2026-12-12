<script setup lang="ts">
import { computed } from 'vue';
import { CircleUser, RefreshCw } from 'lucide-vue-next';
import { graphFetch } from '@/utils/graph';
import { useGraphResource } from '@/composables/useGraphResource';
import WidgetCard from './WidgetCard.vue';
import MicrosoftConnect from './MicrosoftConnect.vue';
import IconButton from '../ui/IconButton.vue';
import ErrorState from '../ui/ErrorState.vue';
import Spinner from '../ui/Spinner.vue';

/** The user's own Teams status: available, busy, in a call and so on. */
const SCOPES = ['Presence.Read'];

interface Presence {
  availability: string;
  activity: string;
}

const { data, loading, error, status, refresh } = useGraphResource({
  cacheKey: 'presence',
  scopes: SCOPES,
  ttl: 60 * 1000,
  load: async (): Promise<Presence> => {
    const presence = await graphFetch<Presence>('/me/presence');
    return { availability: presence.availability, activity: presence.activity };
  },
});

/** "DoNotDisturb" → "Do not disturb", "InACall" → "In a call" */
const humanize = (value: string) => {
  if (!value || value === 'PresenceUnknown') return 'Unknown';
  const words = value
    .replace(/([A-Z])/g, ' $1')
    .trim()
    .toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

const TONES: Record<string, string> = {
  Available: 'bg-success',
  AvailableIdle: 'bg-success',
  Busy: 'bg-danger',
  BusyIdle: 'bg-danger',
  DoNotDisturb: 'bg-danger',
  Away: 'bg-warning',
  BeRightBack: 'bg-warning',
};

const tone = computed(() => TONES[data.value?.availability ?? ''] ?? 'bg-fg-subtle');
const label = computed(() => humanize((data.value?.availability ?? '').replace(/Idle$/, '')));
/** The activity adds detail only when it differs: "Busy" + "In a call". */
const detail = computed(() => {
  const activity = humanize(data.value?.activity ?? '');
  return activity !== label.value && activity !== 'Unknown' ? activity : '';
});
</script>

<template>
  <WidgetCard
    title="Status"
    :icon="CircleUser"
    widgetName="presence"
    displayName="Status"
    bodyClass="flex flex-col justify-center"
  >
    <template v-if="status === 'ready'" #actions>
      <IconButton
        :icon="RefreshCw"
        :spin="loading"
        :disabled="loading"
        label="Refresh status"
        @click="refresh"
      />
    </template>

    <MicrosoftConnect
      v-if="status !== 'ready'"
      :icon="CircleUser"
      title="Connect Teams status"
      description="See the status Teams is showing for you."
      :scopes="SCOPES"
      :status="status"
    />

    <div v-else-if="loading && !data" class="text-center py-8">
      <Spinner :size="28" />
    </div>

    <!-- A failed refresh keeps showing the status we already have -->
    <ErrorState v-else-if="error && !data" :message="error" @retry="refresh" />

    <div v-else-if="data" class="flex items-center justify-center gap-4">
      <span class="h-5 w-5 shrink-0 rounded-full" :class="tone"></span>
      <div class="min-w-0">
        <p class="text-2xl font-semibold text-fg leading-tight">{{ label }}</p>
        <p v-if="detail" class="text-sm text-fg-muted">{{ detail }}</p>
      </div>
    </div>
  </WidgetCard>
</template>
