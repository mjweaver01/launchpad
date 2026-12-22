<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue';
import AppHeader from './components/AppHeader.vue';
import {
  useWeatherStore,
  useNewsStore,
  useDarkModeStore,
  useRedHueStore,
  useAutoThemeStore,
  CacheStorage,
  useCalendarStore,
} from './stores';

const weatherStore = useWeatherStore();
const newsStore = useNewsStore();
const calendarStore = useCalendarStore();
const darkModeStore = useDarkModeStore();
const redHueStore = useRedHueStore();
const autoThemeStore = useAutoThemeStore();

// No refresh timer here: each widget keeps its own data fresh while it is on
// screen (see useAutoRefresh).

onMounted(() => {
  CacheStorage.clearExpired();
  weatherStore.initializeFromStorage();
  newsStore.initializeFromStorage();
  darkModeStore.initializeDarkMode();
  redHueStore.initializeRedHue();
  calendarStore.initializeFromStorage();
  autoThemeStore.initializeAutoTheme();
});

onUnmounted(() => {
  autoThemeStore.cleanup();
});
</script>

<template>
  <div
    class="min-h-screen bg-surface-2 text-fg transition-colors duration-200"
  >
    <AppHeader v-if="$route.name !== 'Full Screen'" />
    <router-view />
    <div class="red-hue" v-if="redHueStore.isRedHue"></div>
  </div>
</template>
