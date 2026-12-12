import { ref, type Ref } from 'vue';

const now = ref(Date.now());
let timer: ReturnType<typeof setInterval> | null = null;

/**
 * The current time (ms timestamp) as a ref that ticks every 30 seconds.
 * Reading it in a computed or watch makes time-based state (overdue, "now",
 * a new day) update on its own on a page that stays open for days.
 * One timer is shared by the whole app.
 */
export function useNow(): Readonly<Ref<number>> {
  if (!timer) {
    timer = setInterval(() => {
      now.value = Date.now();
    }, 30_000);
  }
  return now;
}
