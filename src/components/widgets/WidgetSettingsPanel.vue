<script setup lang="ts">
import UiButton from '../ui/UiButton.vue';

/** The settings box a widget opens at its top from the gear button in its header. */
defineProps<{ open: boolean }>();
defineEmits<{ (e: 'close'): void }>();
</script>

<template>
  <div v-if="open" class="mb-5 rounded-xl border border-border bg-surface-2 p-4">
    <h3 class="text-sm font-semibold text-fg mb-3">Settings</h3>
    <div class="space-y-4 mb-4">
      <slot />
    </div>
    <UiButton variant="primary" block @click="$emit('close')">Done</UiButton>
  </div>
</template>
