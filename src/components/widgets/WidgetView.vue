<script setup lang="ts">
import { computed, type Component } from 'vue';
import { getWidgetPadding, type Widget } from '../../stores/widgets';
import TimeWidget from './TimeWidget.vue';
import WeatherWidget from './WeatherWidget.vue';
import NewsWidget from './NewsWidget.vue';
import TodoWidget from './TodoWidget.vue';
import SearchWidget from './SearchWidget.vue';
import CalendarWidget from './CalendarWidget.vue';
import WaterReminderWidget from './WaterReminderWidget.vue';
import NextMeetingWidget from './NextMeetingWidget.vue';
import MessagesWidget from './MessagesWidget.vue';
import MailWidget from './MailWidget.vue';
import MicrosoftTodoWidget from './MicrosoftTodoWidget.vue';
import PresenceWidget from './PresenceWidget.vue';
import MarketsWidget from './MarketsWidget.vue';
import SportsWidget from './SportsWidget.vue';
import PackagesWidget from './PackagesWidget.vue';
import CommuteWidget from './CommuteWidget.vue';
import GitHubWidget from './GitHubWidget.vue';
import PomodoroWidget from './PomodoroWidget.vue';
import SpotifyWidget from './SpotifyWidget.vue';
import PhotoFrameWidget from './PhotoFrameWidget.vue';
import VerseWidget from './VerseWidget.vue';

/** Renders the component for a widget instance (dashboard and full screen). */
const props = defineProps<{ widget: Widget }>();

const COMPONENTS: Record<string, Component> = {
  TimeWidget,
  WeatherWidget,
  NewsWidget,
  TodoWidget,
  SearchWidget,
  CalendarWidget,
  WaterReminderWidget,
  NextMeetingWidget,
  MessagesWidget,
  MailWidget,
  MicrosoftTodoWidget,
  PresenceWidget,
  MarketsWidget,
  SportsWidget,
  PackagesWidget,
  CommuteWidget,
  GitHubWidget,
  PomodoroWidget,
  SpotifyWidget,
  PhotoFrameWidget,
  VerseWidget,
};

// Widgets with per-instance settings need their instance id.
const TAKES_WIDGET_ID = new Set([
  'TimeWidget',
  'WeatherWidget',
  'WaterReminderWidget',
  'MarketsWidget',
  'SportsWidget',
  'PackagesWidget',
  'CommuteWidget',
  'PomodoroWidget',
  'PhotoFrameWidget',
  'VerseWidget',
]);

const component = computed(() => COMPONENTS[props.widget.component]);
const paddingStyle = computed(() => ({
  '--widget-padding': `${getWidgetPadding(props.widget)}px`,
}));
const instanceProps = computed(() =>
  TAKES_WIDGET_ID.has(props.widget.component) ? { widgetId: props.widget.id } : {}
);
</script>

<template>
  <component :is="component" v-if="component" v-bind="instanceProps" :style="paddingStyle" />
</template>
