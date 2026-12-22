<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { Video, CalendarClock, MapPin, CalendarCheck } from 'lucide-vue-next';
import { useNow } from '@/composables/useNow';
import { useAutoRefresh } from '@/composables/useAutoRefresh';
import { eventEnd } from '@/utils/date';
import { useCalendarStore } from '../../stores';
import WidgetCard from './WidgetCard.vue';
import UiButton from '../ui/UiButton.vue';
import EmptyState from '../ui/EmptyState.vue';

/** The meeting happening now, or the next one, from whichever calendar is connected. */
const calendarStore = useCalendarStore();
const clock = useNow();

// All-day events are not meetings to be on time for
const meetings = computed(() =>
  (calendarStore.calendarCache?.data.events ?? [])
    .filter(event => event.start.dateTime)
    .map(event => ({
      event,
      start: new Date(event.start.dateTime as string),
      end: eventEnd(event),
    }))
    .sort((a, b) => a.start.getTime() - b.start.getTime())
);

const current = computed(() =>
  meetings.value.find(m => m.start.getTime() <= clock.value && clock.value < m.end.getTime())
);
const upcoming = computed(() => meetings.value.find(m => m.start.getTime() > clock.value));
const featured = computed(() => current.value ?? upcoming.value);
/** What comes after a meeting that is under way. */
const after = computed(() => (current.value ? upcoming.value : undefined));

const duration = (ms: number) => {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 60) return `${minutes} min`;
  const rest = minutes % 60;
  return rest ? `${Math.floor(minutes / 60)} h ${rest} min` : `${Math.floor(minutes / 60)} h`;
};

const formatTime = (date: Date) =>
  date.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });

/** Days from today to the date, by the calendar and not by 24-hour spans. */
const daysAway = (date: Date) => {
  const today = new Date(clock.value);
  const from = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const to = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
};

const countdown = computed(() => {
  const meeting = featured.value;
  if (!meeting) return '';
  if (meeting === current.value)
    return `Now · ends in ${duration(meeting.end.getTime() - clock.value)}`;
  const days = daysAway(meeting.start);
  if (days === 0) return `In ${duration(meeting.start.getTime() - clock.value)}`;
  if (days === 1) return 'Tomorrow';
  return meeting.start.toLocaleDateString('en-US', { weekday: 'long' });
});

const load = () => calendarStore.loadCalendar().catch(() => {});

onMounted(() => {
  calendarStore.initializeFromStorage();
  load();
});

// Reloads only once the calendar's 15-minute cache has expired
useAutoRefresh(load);
</script>

<template>
  <WidgetCard
    title="Next Meeting"
    :icon="CalendarClock"
    widgetName="next-meeting"
    displayName="Next Meeting"
    bodyClass="flex flex-col justify-center"
  >
    <EmptyState
      v-if="!calendarStore.isSignedIn"
      :icon="CalendarClock"
      title="Connect your calendar"
      description="Shows the meeting you are in or the next one, with a button to join."
    >
      <div class="flex flex-wrap justify-center gap-2">
        <UiButton
          v-for="option in calendarStore.availableProviders"
          :key="option.id"
          variant="primary"
          @click="calendarStore.signIn(option.id)"
        >
          Sign in with {{ option.label }}
        </UiButton>
      </div>
    </EmptyState>

    <div v-else-if="featured" class="text-center">
      <p
        class="text-xs uppercase tracking-wider font-semibold tabular-nums"
        :class="current ? 'text-success' : 'text-fg-muted'"
      >
        {{ countdown }}
      </p>
      <h3 class="mt-1 text-xl font-semibold text-fg leading-snug line-clamp-2">
        {{ featured.event.summary }}
      </h3>
      <p class="mt-1 text-sm text-fg-muted tabular-nums">
        {{ formatTime(featured.start) }} – {{ formatTime(featured.end) }}
      </p>
      <p
        v-if="featured.event.location"
        class="mt-1 text-xs text-fg-subtle flex items-center justify-center gap-1"
      >
        <MapPin class="h-3 w-3 shrink-0" />
        <span class="truncate">{{ featured.event.location }}</span>
      </p>
      <a
        v-if="featured.event.joinUrl"
        :href="featured.event.joinUrl"
        target="_blank"
        rel="noopener noreferrer"
        class="ui-btn ui-btn-primary mt-4 inline-flex"
      >
        <Video class="ui-btn-icon" />
        Join
      </a>
      <p v-if="after" class="mt-4 text-xs text-fg-muted truncate">
        Then {{ after.event.summary }} at {{ formatTime(after.start) }}
      </p>
    </div>

    <EmptyState
      v-else-if="calendarStore.error && !calendarStore.calendarCache"
      :icon="CalendarClock"
      title="Could not load your calendar"
      :description="calendarStore.error"
    />

    <EmptyState
      v-else
      :icon="CalendarCheck"
      title="No meetings coming up"
      description="Nothing with a start time in the next week."
    />
  </WidgetCard>
</template>
