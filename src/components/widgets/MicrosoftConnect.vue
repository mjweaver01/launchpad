<script setup lang="ts">
import type { Component } from 'vue';
import { useCalendarStore } from '../../stores';
import type { GraphStatus } from '../../composables/useGraphResource';
import UiButton from '../ui/UiButton.vue';

/** Shown by a Microsoft-backed widget until the account is signed in and has allowed what the widget reads. */
defineProps<{
  icon: Component;
  title: string;
  description: string;
  /** Graph permissions the widget needs. */
  scopes: string[];
  status: GraphStatus;
}>();

const calendarStore = useCalendarStore();
const isConfigured = calendarStore.availableProviders.some(option => option.id === 'microsoft');
</script>

<template>
  <div class="text-center py-6">
    <div
      class="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-fg-muted"
    >
      <component :is="icon" class="h-6 w-6" />
    </div>
    <h3 class="text-sm font-semibold text-fg mb-1">{{ title }}</h3>
    <p class="text-sm text-fg-muted max-w-sm mx-auto leading-relaxed mb-5">
      {{ description }}
    </p>
    <UiButton
      v-if="isConfigured"
      variant="primary"
      @click="calendarStore.signIn('microsoft', scopes)"
    >
      {{ status === 'needs-access' ? 'Allow access' : 'Sign in with Microsoft' }}
    </UiButton>
    <p v-else class="text-sm text-fg-muted">
      Microsoft sign-in is not set up. Add a Microsoft client ID to <code>.env</code>.
    </p>
    <p
      v-if="isConfigured && calendarStore.isSignedIn && calendarStore.provider === 'google'"
      class="text-xs text-fg-subtle mt-3 max-w-sm mx-auto"
    >
      This replaces the Google account the Calendar widget is signed in with.
    </p>
    <p v-if="calendarStore.error" class="text-sm text-danger mt-3">{{ calendarStore.error }}</p>
  </div>
</template>
