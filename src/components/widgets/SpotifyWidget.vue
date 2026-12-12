<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue';
import { Music, LogOut, Pause } from 'lucide-vue-next';
import {
  spotifyClientId,
  isSpotifySignedIn,
  signInToSpotify,
  signOutOfSpotify,
  spotifyFetch,
} from '@/utils/spotify';
import WidgetCard from './WidgetCard.vue';
import IconButton from '../ui/IconButton.vue';
import UiButton from '../ui/UiButton.vue';
import EmptyState from '../ui/EmptyState.vue';

/** What the user's Spotify account is playing, on any of their devices. Display only. */
const POLL_INTERVAL = 10_000;

interface CurrentlyPlaying {
  is_playing: boolean;
  progress_ms: number | null;
  item: {
    name: string;
    duration_ms: number;
    external_urls?: { spotify?: string };
    // A track has artists and an album; a podcast episode has a show
    artists?: Array<{ name: string }>;
    album?: { name: string; images?: Array<{ url: string }> };
    show?: { name: string };
    images?: Array<{ url: string }>;
  } | null;
}

const playing = ref<CurrentlyPlaying | null>(null);
const error = ref('');
const loaded = ref(false);
/** When `playing` was fetched, to move the progress bar between polls. */
const fetchedAt = ref(0);
const now = ref(Date.now());

let poller: ReturnType<typeof setInterval> | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;

const signedIn = computed(() => isSpotifySignedIn());

const poll = async () => {
  // A hidden page (screen off, another tab) has no one to show it to
  if (!isSpotifySignedIn() || document.hidden) return;
  try {
    playing.value = await spotifyFetch<CurrentlyPlaying>(
      '/me/player/currently-playing?additional_types=episode'
    );
    fetchedAt.value = Date.now();
    error.value = '';
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not reach Spotify';
  } finally {
    loaded.value = true;
  }
};

const item = computed(() => playing.value?.item ?? null);
const artwork = computed(
  () => item.value?.album?.images?.[0]?.url ?? item.value?.images?.[0]?.url ?? ''
);
const byline = computed(
  () => item.value?.artists?.map(artist => artist.name).join(', ') || item.value?.show?.name || ''
);

const progressMs = computed(() => {
  if (!playing.value || !item.value) return 0;
  const base = playing.value.progress_ms ?? 0;
  const elapsed = playing.value.is_playing ? now.value - fetchedAt.value : 0;
  return Math.min(item.value.duration_ms, base + Math.max(0, elapsed));
});

const formatMs = (ms: number) => {
  const seconds = Math.floor(ms / 1000);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
};

const signIn = () =>
  signInToSpotify().catch(err => {
    error.value = err instanceof Error ? err.message : 'Could not start sign-in';
  });

const signOut = () => {
  signOutOfSpotify();
  playing.value = null;
  loaded.value = false;
};

onMounted(() => {
  poll();
  poller = setInterval(poll, POLL_INTERVAL);
  ticker = setInterval(() => {
    now.value = Date.now();
  }, 1000);
  document.addEventListener('visibilitychange', poll);
});

onUnmounted(() => {
  if (poller) clearInterval(poller);
  if (ticker) clearInterval(ticker);
  document.removeEventListener('visibilitychange', poll);
});
</script>

<template>
  <WidgetCard
    title="Now Playing"
    :icon="Music"
    widgetName="spotify"
    displayName="Now Playing"
    bodyClass="flex flex-col justify-center"
  >
    <template v-if="signedIn" #actions>
      <IconButton :icon="LogOut" label="Disconnect Spotify" @click="signOut" />
    </template>

    <EmptyState
      v-if="!signedIn"
      :icon="Music"
      title="Connect Spotify"
      description="See what is playing on your Spotify account."
    >
      <UiButton v-if="spotifyClientId" variant="primary" @click="signIn">
        Sign in with Spotify
      </UiButton>
      <p v-else class="text-sm text-fg-muted">
        Spotify sign-in is not set up. Add a Spotify client ID to <code>.env</code>.
      </p>
      <p v-if="error" class="text-sm text-danger mt-3">{{ error }}</p>
    </EmptyState>

    <div v-else-if="item" class="flex items-center gap-4">
      <img
        v-if="artwork"
        :src="artwork"
        alt=""
        class="h-24 w-24 shrink-0 rounded-lg object-cover shadow-sm"
      />
      <div class="min-w-0 flex-1">
        <a
          :href="item.external_urls?.spotify"
          target="_blank"
          rel="noopener noreferrer"
          class="block text-base font-semibold text-fg truncate hover:underline"
        >
          {{ item.name }}
        </a>
        <p class="text-sm text-fg-muted truncate">{{ byline }}</p>
        <p v-if="item.album?.name" class="text-xs text-fg-subtle truncate">
          {{ item.album.name }}
        </p>
        <div class="mt-3 h-1 w-full overflow-hidden rounded-full bg-surface-2">
          <div
            class="h-full rounded-full bg-brand-600 transition-[width] duration-1000 ease-linear"
            :style="{ width: `${(progressMs / item.duration_ms) * 100}%` }"
          ></div>
        </div>
        <div class="mt-1 flex items-center justify-between text-xs text-fg-subtle tabular-nums">
          <span>{{ formatMs(progressMs) }}</span>
          <span v-if="!playing?.is_playing" class="inline-flex items-center gap-1">
            <Pause class="h-3 w-3" /> Paused
          </span>
          <span>{{ formatMs(item.duration_ms) }}</span>
        </div>
      </div>
    </div>

    <EmptyState
      v-else-if="error"
      :icon="Music"
      title="Could not reach Spotify"
      :description="error"
    />

    <EmptyState
      v-else-if="loaded"
      :icon="Music"
      title="Nothing playing"
      description="Start something on Spotify and it will show here."
    />
  </WidgetCard>
</template>
