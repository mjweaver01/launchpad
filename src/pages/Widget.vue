<script setup lang="ts">
import { computed } from 'vue';
import { useRoute } from 'vue-router';
import { AlertTriangle } from 'lucide-vue-next';
import WeatherWidget from '../components/widgets/WeatherWidget.vue';
import CalendarWidget from '../components/widgets/CalendarWidget.vue';
import NewsWidget from '../components/widgets/NewsWidget.vue';
import TodoWidget from '../components/widgets/TodoWidget.vue';
import SearchWidget from '../components/widgets/SearchWidget.vue';
import TimeWidget from '../components/widgets/TimeWidget.vue';
import WaterReminderWidget from '../components/widgets/WaterReminderWidget.vue';
import NextMeetingWidget from '../components/widgets/NextMeetingWidget.vue';
import MessagesWidget from '../components/widgets/MessagesWidget.vue';
import MailWidget from '../components/widgets/MailWidget.vue';
import MicrosoftTodoWidget from '../components/widgets/MicrosoftTodoWidget.vue';
import PresenceWidget from '../components/widgets/PresenceWidget.vue';
import MarketsWidget from '../components/widgets/MarketsWidget.vue';
import SportsWidget from '../components/widgets/SportsWidget.vue';
import PackagesWidget from '../components/widgets/PackagesWidget.vue';
import CommuteWidget from '../components/widgets/CommuteWidget.vue';
import GitHubWidget from '../components/widgets/GitHubWidget.vue';
import PomodoroWidget from '../components/widgets/PomodoroWidget.vue';
import SpotifyWidget from '../components/widgets/SpotifyWidget.vue';
import PhotoFrameWidget from '../components/widgets/PhotoFrameWidget.vue';
import VerseWidget from '../components/widgets/VerseWidget.vue';
import EmptyState from '../components/ui/EmptyState.vue';

const route = useRoute();

const widgetMap = {
  weather: WeatherWidget,
  calendar: CalendarWidget,
  news: NewsWidget,
  todo: TodoWidget,
  search: SearchWidget,
  time: TimeWidget,
  water: WaterReminderWidget,
  'water-reminder': WaterReminderWidget,
  'next-meeting': NextMeetingWidget,
  messages: MessagesWidget,
  mail: MailWidget,
  'microsoft-todo': MicrosoftTodoWidget,
  presence: PresenceWidget,
  markets: MarketsWidget,
  sports: SportsWidget,
  packages: PackagesWidget,
  commute: CommuteWidget,
  github: GitHubWidget,
  pomodoro: PomodoroWidget,
  spotify: SpotifyWidget,
  'photo-frame': PhotoFrameWidget,
  verse: VerseWidget,
};

const availableWidgets = Object.keys(widgetMap);

// Widgets with per-instance settings; the page shows the built-in instance, whose id is the route name.
const WITH_INSTANCE_SETTINGS = new Set([
  'time',
  'weather',
  'water',
  'water-reminder',
  'markets',
  'sports',
  'packages',
  'commute',
  'pomodoro',
  'photo-frame',
  'verse',
]);

const currentWidget = computed(() => {
  const widgetName = (route.params.name as string)?.toLowerCase();
  return widgetMap[widgetName as keyof typeof widgetMap] || null;
});

const widgetInstanceId = computed(() => {
  const widgetName = (route.params.name as string)?.toLowerCase();
  if (widgetName === 'water') return 'water-reminder';
  return widgetName ?? 'time';
});

const widgetInstanceProps = computed(() => {
  const widgetName = (route.params.name as string)?.toLowerCase();
  if (WITH_INSTANCE_SETTINGS.has(widgetName)) {
    return { widgetId: widgetInstanceId.value };
  }
  return {};
});
</script>

<template>
  <main class="mx-auto max-w-4xl px-4 sm:px-6 py-6">
    <!-- A set height (screen minus header and padding) so widgets like the clock can fill it -->
    <div v-if="currentWidget" class="h-[calc(100dvh-6.5rem)]">
      <component :is="currentWidget" v-bind="widgetInstanceProps" class="w-full" />
    </div>
    <div v-else class="rounded-2xl border border-border bg-surface p-8">
      <EmptyState
        :icon="AlertTriangle"
        title="Widget not found"
        :description="`No widget named “${$route.params.name}”. Available: ${availableWidgets.join(', ')}.`"
      />
    </div>
  </main>
</template>
