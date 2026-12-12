<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useRouter, useRoute } from 'vue-router';
import { Check, X } from 'lucide-vue-next';
import { useCalendarStore } from '../stores';
import type { CalendarProvider } from '../stores/types';
import Spinner from '../components/ui/Spinner.vue';
import UiButton from '../components/ui/UiButton.vue';

const props = defineProps<{ provider: CalendarProvider }>();
const providerLabel = props.provider === 'microsoft' ? 'Microsoft' : 'Google';

const router = useRouter();
const route = useRoute();
const calendarStore = useCalendarStore();

const loading = ref(true);
const success = ref(false);
const error = ref('');

const goHome = () => router.push('/');

const handleCallback = async () => {
  try {
    const code = route.query.code as string;
    const errorParam = route.query.error as string;
    if (errorParam) {
      const description = route.query.error_description as string | undefined;
      throw new Error(`Authentication cancelled: ${description || errorParam}`);
    }
    if (!code) throw new Error('No authorization code received');
    if (
      props.provider === 'microsoft' &&
      !calendarStore.consumeMicrosoftAuthState(route.query.state as string | undefined)
    ) {
      throw new Error('This sign-in was not started from this page. Please try again.');
    }

    await calendarStore.handleAuthCallback(code, props.provider);
    success.value = true;
    loading.value = false;
    setTimeout(() => router.push('/'), 1500);
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Unknown error occurred';
    loading.value = false;
  }
};

onMounted(handleCallback);
</script>

<template>
  <main class="min-h-screen flex items-center justify-center px-4">
    <div class="ui-card w-full max-w-sm p-8 text-center">
      <div v-if="loading" class="space-y-4">
        <Spinner :size="32" />
        <h2 class="text-base font-semibold text-fg">
          Connecting your calendar
        </h2>
        <p class="text-sm text-fg-muted">
          Finishing sign-in with {{ providerLabel }}.
        </p>
      </div>

      <div v-else-if="success" class="space-y-4">
        <div
          class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-soft text-success"
        >
          <Check class="h-6 w-6" stroke-width="2.5" />
        </div>
        <h2 class="text-base font-semibold text-fg">Calendar connected</h2>
        <p class="text-sm text-fg-muted">Redirecting to your dashboard…</p>
      </div>

      <div v-else-if="error" class="space-y-4">
        <div
          class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-danger-soft text-danger"
        >
          <X class="h-6 w-6" stroke-width="2.5" />
        </div>
        <h2 class="text-base font-semibold text-fg">Connection failed</h2>
        <p class="text-sm text-danger">{{ error }}</p>
        <UiButton variant="primary" @click="goHome">Back to dashboard</UiButton>
      </div>
    </div>
  </main>
</template>
