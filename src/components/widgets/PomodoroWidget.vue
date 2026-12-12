<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { Timer, Play, Pause, RotateCcw, SkipForward, Settings } from 'lucide-vue-next';
import { localDateKey } from '@/utils/date';
import { useWidgetOptions } from '@/composables/useWidgetOptions';
import WidgetCard from './WidgetCard.vue';
import WidgetSettingsPanel from './WidgetSettingsPanel.vue';
import IconButton from '../ui/IconButton.vue';
import UiButton from '../ui/UiButton.vue';
import UiToggle from '../ui/UiToggle.vue';

/**
 * A focus timer: work for a stretch, take a short break, and a longer one
 * after every fourth stretch. The end time is saved, so a running timer
 * survives a reload.
 */
const props = withDefaults(defineProps<{ widgetId?: string }>(), { widgetId: 'pomodoro' });

type Phase = 'focus' | 'break';
const SESSIONS_PER_ROUND = 4;

const { options, update } = useWidgetOptions(props.widgetId, () => ({
  focusMinutes: 25,
  breakMinutes: 5,
  longBreakMinutes: 15,
  sound: true,
  phase: 'focus' as Phase,
  /** When the running phase ends (ms timestamp); null while paused or not started. */
  endsAt: null as number | null,
  /** Time left in a paused phase (ms); null when the phase has not been started. */
  remainingMs: null as number | null,
  /** Focus stretches finished on `completedDay`. */
  completed: 0,
  completedDay: '',
}));

const now = ref(Date.now());
let ticker: ReturnType<typeof setInterval> | null = null;

const completedToday = computed(() =>
  options.value.completedDay === localDateKey(new Date(now.value)) ? options.value.completed : 0
);

const isLongBreak = computed(
  () => completedToday.value > 0 && completedToday.value % SESSIONS_PER_ROUND === 0
);

const phaseLength = computed(() => {
  const { phase, focusMinutes, breakMinutes, longBreakMinutes } = options.value;
  if (phase === 'focus') return focusMinutes * 60_000;
  return (isLongBreak.value ? longBreakMinutes : breakMinutes) * 60_000;
});

const running = computed(() => options.value.endsAt !== null);

const remaining = computed(() => {
  if (options.value.endsAt !== null) return Math.max(0, options.value.endsAt - now.value);
  return options.value.remainingMs ?? phaseLength.value;
});

const display = computed(() => {
  const seconds = Math.ceil(remaining.value / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
});

const progress = computed(() => 1 - remaining.value / phaseLength.value);

const phaseLabel = computed(() => {
  if (options.value.phase === 'focus') return 'Focus';
  return isLongBreak.value ? 'Long break' : 'Break';
});

/** Three short tones. Browsers only allow sound after the page has been tapped or clicked. */
const chime = () => {
  try {
    const context = new AudioContext();
    [0, 0.25, 0.5].forEach(offset => {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 880;
      gain.gain.setValueAtTime(0.15, context.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, context.currentTime + offset + 0.2);
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(context.currentTime + offset);
      oscillator.stop(context.currentTime + offset + 0.2);
    });
    setTimeout(() => context.close(), 1500);
  } catch {
    /* no audio available */
  }
};

/** Move to the other phase, stopped. A finished focus stretch counts toward today's total. */
const nextPhase = (countIt: boolean) => {
  const wasFocus = options.value.phase === 'focus';
  const today = localDateKey();
  update({
    phase: wasFocus ? 'break' : 'focus',
    endsAt: null,
    remainingMs: null,
    ...(wasFocus && countIt ? { completed: completedToday.value + 1, completedDay: today } : {}),
  });
};

const tick = () => {
  now.value = Date.now();
  if (options.value.endsAt !== null && now.value >= options.value.endsAt) {
    // Stay quiet if the phase ended a while ago, while the page was closed
    const justEnded = now.value - options.value.endsAt < 5000;
    nextPhase(true);
    if (justEnded && options.value.sound) chime();
  }
};

const start = () => {
  now.value = Date.now();
  update({ endsAt: now.value + remaining.value, remainingMs: null });
};
const pause = () => update({ endsAt: null, remainingMs: remaining.value });
const reset = () => update({ endsAt: null, remainingMs: null });

// Tick only while the timer runs. Another copy of this widget (dashboard and
// full screen) may have started or stopped it, so follow the saved state.
watch(
  running,
  isRunning => {
    if (isRunning && !ticker) ticker = setInterval(tick, 250);
    if (!isRunning && ticker) {
      clearInterval(ticker);
      ticker = null;
    }
  },
  { immediate: true }
);

onMounted(tick);
onUnmounted(() => {
  if (ticker) clearInterval(ticker);
});

const showSettings = ref(false);

/** Changing a length restarts the phase it applies to, unless that phase is running. */
const setMinutes = (key: 'focusMinutes' | 'breakMinutes' | 'longBreakMinutes', event: Event) => {
  const value = Number((event.target as HTMLInputElement).value);
  update({ [key]: value, ...(running.value ? {} : { remainingMs: null }) });
};
</script>

<template>
  <WidgetCard
    title="Focus Timer"
    :icon="Timer"
    widgetName="pomodoro"
    displayName="Focus Timer"
    bodyClass="flex flex-col justify-center"
  >
    <template #actions>
      <span class="text-xs text-fg-muted tabular-nums">{{ completedToday }} today</span>
      <IconButton :icon="Settings" label="Settings" @click="showSettings = !showSettings" />
    </template>

    <WidgetSettingsPanel :open="showSettings" @close="showSettings = false">
      <div>
        <label class="ui-label flex justify-between">
          <span>Focus</span>
          <span class="tabular-nums text-fg-muted">{{ options.focusMinutes }} min</span>
        </label>
        <input
          type="range"
          class="ui-range"
          min="5"
          max="90"
          step="5"
          :value="options.focusMinutes"
          @input="setMinutes('focusMinutes', $event)"
        />
      </div>
      <div>
        <label class="ui-label flex justify-between">
          <span>Break</span>
          <span class="tabular-nums text-fg-muted">{{ options.breakMinutes }} min</span>
        </label>
        <input
          type="range"
          class="ui-range"
          min="1"
          max="30"
          step="1"
          :value="options.breakMinutes"
          @input="setMinutes('breakMinutes', $event)"
        />
      </div>
      <div>
        <label class="ui-label flex justify-between">
          <span>Long break, after every {{ SESSIONS_PER_ROUND }}</span>
          <span class="tabular-nums text-fg-muted">{{ options.longBreakMinutes }} min</span>
        </label>
        <input
          type="range"
          class="ui-range"
          min="5"
          max="60"
          step="5"
          :value="options.longBreakMinutes"
          @input="setMinutes('longBreakMinutes', $event)"
        />
      </div>
      <UiToggle
        label="Sound when time is up"
        :model-value="options.sound"
        @update:model-value="update({ sound: $event })"
      />
    </WidgetSettingsPanel>

    <div class="text-center">
      <p
        class="text-xs uppercase tracking-wider font-semibold"
        :class="options.phase === 'focus' ? 'text-fg-muted' : 'text-success'"
      >
        {{ phaseLabel }}
      </p>
      <p class="mt-1 text-5xl font-semibold text-fg tabular-nums leading-tight">{{ display }}</p>
      <div class="mx-auto mt-3 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-surface-2">
        <div
          class="h-full rounded-full transition-[width] duration-300 ease-linear"
          :class="options.phase === 'focus' ? 'bg-brand-600' : 'bg-success'"
          :style="{ width: `${Math.min(100, Math.max(0, progress * 100))}%` }"
        ></div>
      </div>
      <div class="mt-4 flex items-center justify-center gap-2">
        <UiButton v-if="running" variant="primary" :leading-icon="Pause" @click="pause">
          Pause
        </UiButton>
        <UiButton v-else variant="primary" :leading-icon="Play" @click="start">
          {{ options.remainingMs === null ? 'Start' : 'Resume' }}
        </UiButton>
        <IconButton :icon="RotateCcw" label="Restart this phase" @click="reset" />
        <IconButton
          :icon="SkipForward"
          :label="options.phase === 'focus' ? 'Skip to break' : 'Skip to focus'"
          @click="nextPhase(false)"
        />
      </div>
    </div>
  </WidgetCard>
</template>
