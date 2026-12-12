<script setup lang="ts">
import { computed, ref } from 'vue';
import { GitPullRequest, RefreshCw, LogOut, GitPullRequestDraft } from 'lucide-vue-next';
import { useNow } from '@/composables/useNow';
import { usePolledData } from '@/composables/usePolledData';
import { timeAgo } from '@/utils/date';
import { CacheStorage } from '../../stores/storage';
import WidgetCard from './WidgetCard.vue';
import IconButton from '../ui/IconButton.vue';
import UiButton from '../ui/UiButton.vue';
import EmptyState from '../ui/EmptyState.vue';
import ErrorState from '../ui/ErrorState.vue';
import Spinner from '../ui/Spinner.vue';

/**
 * Open pull requests waiting for the user's review, and their own. Signs in
 * with a personal access token the user pastes in; it stays in this browser
 * and goes only to api.github.com.
 */
const TOKEN_KEY = 'launchpad_github_token';
const DATA_KEY = 'github_prs';

interface SearchItem {
  id: number;
  number: number;
  title: string;
  html_url: string;
  repository_url: string;
  updated_at: string;
  draft?: boolean;
  user?: { login?: string };
}

interface PullRequest {
  id: number;
  number: number;
  title: string;
  url: string;
  repo: string;
  author: string;
  updated: string;
  draft: boolean;
}

interface PullRequests {
  toReview: PullRequest[];
  mine: PullRequest[];
}

const readToken = () => {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
};

const token = ref(readToken());
const tokenInput = ref('');

const search = async (query: string): Promise<PullRequest[]> => {
  const response = await fetch(
    `https://api.github.com/search/issues?per_page=20&sort=updated&q=${encodeURIComponent(query)}`,
    {
      headers: {
        Authorization: `Bearer ${token.value}`,
        Accept: 'application/vnd.github+json',
      },
    }
  );
  if (response.status === 401)
    throw new Error('GitHub rejected the token. Disconnect and paste a new one.');
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || `GitHub error (HTTP ${response.status})`);

  return (body.items as SearchItem[]).map(item => ({
    id: item.id,
    number: item.number,
    title: item.title,
    url: item.html_url,
    // ".../repos/owner/name" → "owner/name"
    repo: item.repository_url.split('/').slice(-2).join('/'),
    author: item.user?.login ?? '',
    updated: item.updated_at,
    draft: item.draft === true,
  }));
};

const clock = useNow();
const { data, loading, error, refresh } = usePolledData<PullRequests>({
  key: () => (token.value ? DATA_KEY : null),
  ttl: 5 * 60 * 1000,
  load: async () => {
    const [toReview, mine] = await Promise.all([
      search('is:open is:pr archived:false review-requested:@me'),
      search('is:open is:pr archived:false author:@me'),
    ]);
    return { toReview, mine };
  },
});

const saveToken = () => {
  const value = tokenInput.value.trim();
  if (!value) return;
  try {
    localStorage.setItem(TOKEN_KEY, value);
  } catch {
    /* storage unavailable: the token lasts until the page closes */
  }
  tokenInput.value = '';
  token.value = value;
};

const disconnect = () => {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable */
  }
  CacheStorage.remove(`poll_${DATA_KEY}`);
  token.value = '';
};

const sections = computed(() => [
  { title: 'Waiting for your review', items: data.value?.toReview ?? [], showAuthor: true },
  { title: 'Your pull requests', items: data.value?.mine ?? [], showAuthor: false },
]);
const isEmpty = computed(() => sections.value.every(section => section.items.length === 0));
</script>

<template>
  <WidgetCard title="GitHub" :icon="GitPullRequest" widgetName="github" displayName="GitHub">
    <template v-if="token" #actions>
      <IconButton
        :icon="RefreshCw"
        :spin="loading"
        :disabled="loading"
        label="Refresh pull requests"
        @click="refresh"
      />
      <IconButton :icon="LogOut" label="Disconnect GitHub" @click="disconnect" />
    </template>

    <div v-if="!token" class="text-center py-6">
      <div
        class="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-surface-2 text-fg-muted"
      >
        <GitPullRequest class="h-6 w-6" />
      </div>
      <h3 class="text-sm font-semibold text-fg mb-1">Connect GitHub</h3>
      <p class="text-sm text-fg-muted max-w-sm mx-auto leading-relaxed mb-4">
        Paste a personal access token that can read pull requests (a classic token with the
        <code>repo</code> scope, or a fine-grained one with read access to pull requests). It is
        kept in this browser only.
      </p>
      <form class="flex gap-2 max-w-sm mx-auto" @submit.prevent="saveToken">
        <input
          v-model="tokenInput"
          type="password"
          placeholder="Personal access token"
          autocomplete="off"
          class="ui-input flex-1 min-w-0"
        />
        <UiButton type="submit" variant="primary" :disabled="!tokenInput.trim()">Connect</UiButton>
      </form>
    </div>

    <div v-else-if="loading && !data" class="text-center py-8">
      <Spinner :size="28" />
    </div>

    <!-- A failed refresh keeps showing the pull requests we already have -->
    <ErrorState v-else-if="error && !data" :message="error" @retry="refresh" />

    <EmptyState
      v-else-if="isEmpty"
      :icon="GitPullRequest"
      title="Nothing open"
      description="No pull requests are waiting for your review, and you have none open."
    />

    <div v-else class="space-y-5">
      <template v-for="section in sections" :key="section.title">
        <section v-if="section.items.length">
          <h3 class="text-[0.7rem] uppercase tracking-wider font-semibold text-fg-muted mb-2">
            {{ section.title }} · {{ section.items.length }}
          </h3>
          <div class="space-y-1.5">
            <a
              v-for="pull in section.items"
              :key="pull.id"
              :href="pull.url"
              target="_blank"
              rel="noopener noreferrer"
              class="flex items-start gap-2.5 rounded-lg border border-border bg-surface px-3 py-2 transition-colors hover:bg-surface-2"
            >
              <component
                :is="pull.draft ? GitPullRequestDraft : GitPullRequest"
                class="mt-0.5 h-4 w-4 shrink-0"
                :class="pull.draft ? 'text-fg-subtle' : 'text-success'"
              />
              <div class="min-w-0 flex-1">
                <p class="text-sm font-medium text-fg truncate">{{ pull.title }}</p>
                <p class="text-xs text-fg-muted truncate">
                  {{ pull.repo }} #{{ pull.number }}
                  <template v-if="section.showAuthor && pull.author"> · {{ pull.author }}</template>
                </p>
              </div>
              <span class="text-xs text-fg-subtle tabular-nums shrink-0">
                {{ timeAgo(pull.updated, clock) }}
              </span>
            </a>
          </div>
        </section>
      </template>
    </div>
  </WidgetCard>
</template>
