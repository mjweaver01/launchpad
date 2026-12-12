<script setup lang="ts">
import { computed, ref } from 'vue';
import { Trophy, RefreshCw, Settings } from 'lucide-vue-next';
import { useWidgetOptions } from '@/composables/useWidgetOptions';
import { usePolledData } from '@/composables/usePolledData';
import WidgetCard from './WidgetCard.vue';
import WidgetSettingsPanel from './WidgetSettingsPanel.vue';
import IconButton from '../ui/IconButton.vue';
import UiPill from '../ui/UiPill.vue';
import UiSelect from '../ui/UiSelect.vue';
import EmptyState from '../ui/EmptyState.vue';
import ErrorState from '../ui/ErrorState.vue';
import Spinner from '../ui/Spinner.vue';

/** The current games of one league: live scores, finals and start times. */
const props = withDefaults(defineProps<{ widgetId?: string }>(), { widgetId: 'sports' });

const LEAGUES = [
  { value: 'nfl', label: 'NFL' },
  { value: 'nba', label: 'NBA' },
  { value: 'mlb', label: 'MLB' },
  { value: 'nhl', label: 'NHL' },
  { value: 'wnba', label: 'WNBA' },
  { value: 'ncaaf', label: 'College football' },
  { value: 'ncaam', label: "Men's college basketball" },
  { value: 'mls', label: 'MLS' },
  { value: 'epl', label: 'Premier League' },
];

interface Game {
  id: string;
  start: string;
  state: 'pre' | 'in' | 'post';
  detail: string;
  broadcast?: string;
  teams: Array<{
    abbreviation: string;
    name: string;
    logo?: string;
    score: string | null;
    winner: boolean;
  }>;
}

const { options, update } = useWidgetOptions(props.widgetId, () => ({ league: 'nfl' }));
const leagueLabel = computed(
  () => LEAGUES.find(league => league.value === options.value.league)?.label ?? ''
);

const { data, loading, error, refresh } = usePolledData<Game[]>({
  key: () => `scores_${options.value.league}`,
  // Every minute while a game is on, otherwise every ten
  ttl: games => (games.some(game => game.state === 'in') ? 60 * 1000 : 10 * 60 * 1000),
  load: async () => {
    const response = await fetch(`/.netlify/functions/scores?league=${options.value.league}`);
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || `HTTP error! status: ${response.status}`);
    return body.games;
  },
});

const showSettings = ref(false);

const ORDER = { in: 0, pre: 1, post: 2 };
/** Live games first, then upcoming by start time, then finished. */
const games = computed(() =>
  [...(data.value ?? [])].sort(
    (a, b) => ORDER[a.state] - ORDER[b.state] || a.start.localeCompare(b.start)
  )
);

/** When a game starts, in the device's timezone: "7:30 PM" today, "Sun 1:00 PM" otherwise. */
const formatStart = (iso: string) => {
  const start = new Date(iso);
  const time = start.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  if (start.toDateString() === new Date().toDateString()) return time;
  return `${start.toLocaleDateString('en-US', { weekday: 'short' })} ${time}`;
};
</script>

<template>
  <WidgetCard
    :title="leagueLabel ? `Scores · ${leagueLabel}` : 'Scores'"
    :icon="Trophy"
    widgetName="sports"
    displayName="Scores"
  >
    <template #actions>
      <IconButton
        :icon="RefreshCw"
        :spin="loading"
        :disabled="loading"
        label="Refresh scores"
        @click="refresh"
      />
      <IconButton :icon="Settings" label="Settings" @click="showSettings = !showSettings" />
    </template>

    <WidgetSettingsPanel :open="showSettings" @close="showSettings = false">
      <div>
        <UiSelect
          :id="`sports-league-${widgetId}`"
          label="League"
          :model-value="options.league"
          :options="LEAGUES"
          @update:model-value="update({ league: String($event) })"
        />
      </div>
    </WidgetSettingsPanel>

    <div v-if="loading && !data" class="text-center py-8">
      <Spinner :size="28" />
    </div>

    <!-- A failed refresh keeps showing the scores we already have -->
    <ErrorState v-else-if="error && !data" :message="error" @retry="refresh" />

    <EmptyState
      v-else-if="games.length === 0"
      :icon="Trophy"
      title="No games"
      :description="`Nothing on the ${leagueLabel} schedule right now.`"
    />

    <div v-else class="space-y-2">
      <article
        v-for="game in games"
        :key="game.id"
        class="flex items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2"
      >
        <div class="min-w-0 flex-1 space-y-1">
          <div
            v-for="team in game.teams"
            :key="team.abbreviation"
            class="flex items-center gap-2 text-sm"
            :class="game.state === 'post' && !team.winner ? 'text-fg-muted' : 'text-fg font-medium'"
          >
            <img
              v-if="team.logo"
              :src="team.logo"
              alt=""
              class="h-5 w-5 shrink-0 object-contain"
              loading="lazy"
            />
            <span class="truncate flex-1">{{ team.name }}</span>
            <span v-if="team.score !== null" class="tabular-nums font-semibold">
              {{ team.score }}
            </span>
          </div>
        </div>
        <div class="w-24 shrink-0 text-right text-xs text-fg-muted">
          <UiPill v-if="game.state === 'in'" variant="success">{{ game.detail }}</UiPill>
          <template v-else-if="game.state === 'post'">{{ game.detail }}</template>
          <template v-else>
            <p class="tabular-nums">{{ formatStart(game.start) }}</p>
            <p v-if="game.broadcast" class="text-fg-subtle truncate">{{ game.broadcast }}</p>
          </template>
        </div>
      </article>
    </div>
  </WidgetCard>
</template>
