<script setup lang="ts">
import { Mail, RefreshCw, MailCheck } from 'lucide-vue-next';
import { useNow } from '@/composables/useNow';
import { timeAgo } from '@/utils/date';
import { graphFetch } from '@/utils/graph';
import { useGraphResource } from '@/composables/useGraphResource';
import WidgetCard from './WidgetCard.vue';
import MicrosoftConnect from './MicrosoftConnect.vue';
import IconButton from '../ui/IconButton.vue';
import UiPill from '../ui/UiPill.vue';
import EmptyState from '../ui/EmptyState.vue';
import ErrorState from '../ui/ErrorState.vue';
import Spinner from '../ui/Spinner.vue';

/** The Outlook inbox: unread count and the latest messages. */
const SCOPES = ['Mail.Read'];

interface GraphMessage {
  id: string;
  subject?: string;
  bodyPreview?: string;
  receivedDateTime: string;
  isRead?: boolean;
  webLink?: string;
  from?: { emailAddress?: { name?: string; address?: string } };
}

interface Inbox {
  unread: number;
  messages: Array<{
    id: string;
    from: string;
    subject: string;
    preview: string;
    time: string;
    unread: boolean;
    url?: string;
  }>;
}

const loadInbox = async (): Promise<Inbox> => {
  const [folder, list] = await Promise.all([
    graphFetch<{ unreadItemCount?: number }>('/me/mailFolders/inbox?$select=unreadItemCount'),
    graphFetch<{ value: GraphMessage[] }>(
      `/me/mailFolders/inbox/messages?$top=15&$select=id,subject,from,receivedDateTime,isRead,bodyPreview,webLink&$orderby=${encodeURIComponent('receivedDateTime desc')}`
    ),
  ]);

  return {
    unread: folder.unreadItemCount ?? 0,
    messages: list.value.map(message => ({
      id: message.id,
      from: message.from?.emailAddress?.name || message.from?.emailAddress?.address || 'Unknown',
      subject: message.subject || '(no subject)',
      preview: (message.bodyPreview ?? '').replace(/\s+/g, ' ').trim(),
      time: message.receivedDateTime,
      unread: message.isRead === false,
      url: message.webLink,
    })),
  };
};

const clock = useNow();
const { data, loading, error, status, refresh } = useGraphResource({
  cacheKey: 'mail',
  scopes: SCOPES,
  ttl: 5 * 60 * 1000,
  load: loadInbox,
});
</script>

<template>
  <WidgetCard title="Mail" :icon="Mail" widgetName="mail" displayName="Mail">
    <template v-if="status === 'ready'" #actions>
      <UiPill v-if="data?.unread" variant="brand">{{ data.unread }} unread</UiPill>
      <IconButton
        :icon="RefreshCw"
        :spin="loading"
        :disabled="loading"
        label="Refresh mail"
        @click="refresh"
      />
    </template>

    <MicrosoftConnect
      v-if="status !== 'ready'"
      :icon="Mail"
      title="Connect Outlook mail"
      description="See how many emails are unread and the latest in your inbox."
      :scopes="SCOPES"
      :status="status"
    />

    <div v-else-if="loading && !data" class="text-center py-8">
      <Spinner :size="28" />
      <p class="text-sm text-fg-muted mt-3">Loading your inbox…</p>
    </div>

    <!-- A failed refresh keeps showing the mail we already have -->
    <ErrorState v-else-if="error && !data" :message="error" @retry="refresh" />

    <EmptyState
      v-else-if="!data?.messages.length"
      :icon="MailCheck"
      title="Inbox empty"
      description="New mail will show here."
    />

    <div v-else class="space-y-1.5">
      <component
        :is="message.url ? 'a' : 'div'"
        v-for="message in data.messages"
        :key="message.id"
        :href="message.url"
        target="_blank"
        rel="noopener noreferrer"
        class="flex items-start gap-2.5 rounded-lg border border-border bg-surface px-3 py-2 transition-colors hover:bg-surface-2"
      >
        <span
          class="mt-1.5 h-2 w-2 shrink-0 rounded-full"
          :class="message.unread ? 'bg-brand-600' : 'bg-transparent'"
          :aria-label="message.unread ? 'Unread' : undefined"
        ></span>
        <div class="min-w-0 flex-1">
          <div class="flex items-baseline justify-between gap-2">
            <h4
              class="text-sm text-fg truncate"
              :class="message.unread ? 'font-semibold' : 'font-medium'"
            >
              {{ message.from }}
            </h4>
            <span class="text-xs text-fg-subtle tabular-nums shrink-0">
              {{ timeAgo(message.time, clock) }}
            </span>
          </div>
          <p class="text-xs truncate" :class="message.unread ? 'text-fg' : 'text-fg-muted'">
            {{ message.subject }}
          </p>
          <p v-if="message.preview" class="text-xs text-fg-subtle truncate">
            {{ message.preview }}
          </p>
        </div>
      </component>
    </div>
  </WidgetCard>
</template>
