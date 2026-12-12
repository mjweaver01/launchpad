<script setup lang="ts">
import { computed } from 'vue';
import { MessagesSquare, RefreshCw, MessageSquareOff } from 'lucide-vue-next';
import { useNow } from '@/composables/useNow';
import { timeAgo } from '@/utils/date';
import { graphFetch, getMyId, bodyText, GraphError } from '@/utils/graph';
import { useGraphResource } from '@/composables/useGraphResource';
import WidgetCard from './WidgetCard.vue';
import MicrosoftConnect from './MicrosoftConnect.vue';
import IconButton from '../ui/IconButton.vue';
import UiPill from '../ui/UiPill.vue';
import EmptyState from '../ui/EmptyState.vue';
import ErrorState from '../ui/ErrorState.vue';
import Spinner from '../ui/Spinner.vue';

/** Recent Teams chats (one-to-one, group and meeting chats), unread ones marked. */
const SCOPES = ['Chat.Read'];

interface GraphChat {
  id: string;
  topic?: string | null;
  chatType?: string;
  webUrl?: string;
  viewpoint?: { isHidden?: boolean; lastMessageReadDateTime?: string } | null;
  lastMessagePreview?: {
    createdDateTime: string;
    isDeleted?: boolean;
    body?: { content?: string; contentType?: string };
    from?: {
      user?: { id?: string; displayName?: string } | null;
      application?: { displayName?: string } | null;
    } | null;
  } | null;
  members?: Array<{ displayName?: string; userId?: string }>;
}

interface ChatSummary {
  id: string;
  name: string;
  /** Who wrote the last message; empty when it was the user or a system notice. */
  sender: string;
  preview: string;
  time: string;
  unread: boolean;
  url?: string;
}

const chatName = (chat: GraphChat, myId: string): string => {
  if (chat.topic) return chat.topic;
  const others = (chat.members ?? [])
    .filter(member => member.userId !== myId && member.displayName)
    .map(member => member.displayName as string);
  if (others.length > 3) return `${others.slice(0, 3).join(', ')} +${others.length - 3}`;
  if (others.length) return others.join(', ');
  // No member list: the other person is known only if they wrote last
  const from = chat.lastMessagePreview?.from?.user;
  if (from?.displayName && from.id !== myId) return from.displayName;
  return chat.chatType === 'meeting' ? 'Meeting chat' : 'Chat';
};

const loadChats = async (): Promise<ChatSummary[]> => {
  const myId = await getMyId();
  const path = (expand: string) =>
    `/me/chats?$expand=${expand}&$top=20&$orderby=${encodeURIComponent('lastMessagePreview/createdDateTime desc')}`;

  let result: { value: GraphChat[] };
  try {
    result = await graphFetch(path('lastMessagePreview,members'));
  } catch (err) {
    // Some tenants refuse two expansions in one call; names then come from the last sender
    if (!(err instanceof GraphError) || err.status !== 400) throw err;
    result = await graphFetch(path('lastMessagePreview'));
  }

  return result.value
    .filter(chat => chat.lastMessagePreview && !chat.viewpoint?.isHidden)
    .map(chat => {
      const last = chat.lastMessagePreview as NonNullable<GraphChat['lastMessagePreview']>;
      const fromMe = last.from?.user?.id === myId;
      const readAt = chat.viewpoint?.lastMessageReadDateTime;
      const sender = fromMe
        ? 'You'
        : (last.from?.user?.displayName ?? last.from?.application?.displayName ?? '');
      return {
        id: chat.id,
        name: chatName(chat, myId),
        sender,
        preview: last.isDeleted ? 'Message deleted' : bodyText(last.body) || 'Sent an attachment',
        time: last.createdDateTime,
        unread:
          !fromMe && !!last.from && (!readAt || new Date(last.createdDateTime) > new Date(readAt)),
        url: chat.webUrl,
      };
    });
};

const clock = useNow();
const { data, loading, error, status, refresh } = useGraphResource({
  cacheKey: 'chats',
  scopes: SCOPES,
  ttl: 2 * 60 * 1000,
  load: loadChats,
});

const unreadCount = computed(() => data.value?.filter(chat => chat.unread).length ?? 0);
</script>

<template>
  <WidgetCard title="Messages" :icon="MessagesSquare" widgetName="messages" displayName="Messages">
    <template v-if="status === 'ready'" #actions>
      <UiPill v-if="unreadCount" variant="brand">{{ unreadCount }} unread</UiPill>
      <IconButton
        :icon="RefreshCw"
        :spin="loading"
        :disabled="loading"
        label="Refresh messages"
        @click="refresh"
      />
    </template>

    <MicrosoftConnect
      v-if="status !== 'ready'"
      :icon="MessagesSquare"
      title="Connect Teams chats"
      description="See your latest Teams chats and which ones are unread."
      :scopes="SCOPES"
      :status="status"
    />

    <div v-else-if="loading && !data" class="text-center py-8">
      <Spinner :size="28" />
      <p class="text-sm text-fg-muted mt-3">Loading your chats…</p>
    </div>

    <!-- A failed refresh keeps showing the chats we already have -->
    <ErrorState v-else-if="error && !data" :message="error" @retry="refresh" />

    <EmptyState
      v-else-if="!data?.length"
      :icon="MessageSquareOff"
      title="No chats"
      description="Your recent Teams chats will show here."
    />

    <div v-else class="space-y-1.5">
      <component
        :is="chat.url ? 'a' : 'div'"
        v-for="chat in data"
        :key="chat.id"
        :href="chat.url"
        target="_blank"
        rel="noopener noreferrer"
        class="flex items-start gap-2.5 rounded-lg border border-border bg-surface px-3 py-2 transition-colors hover:bg-surface-2"
      >
        <span
          class="mt-1.5 h-2 w-2 shrink-0 rounded-full"
          :class="chat.unread ? 'bg-brand-600' : 'bg-transparent'"
          :aria-label="chat.unread ? 'Unread' : undefined"
        ></span>
        <div class="min-w-0 flex-1">
          <div class="flex items-baseline justify-between gap-2">
            <h4
              class="text-sm text-fg truncate"
              :class="chat.unread ? 'font-semibold' : 'font-medium'"
            >
              {{ chat.name }}
            </h4>
            <span class="text-xs text-fg-subtle tabular-nums shrink-0">
              {{ timeAgo(chat.time, clock) }}
            </span>
          </div>
          <p class="text-xs truncate" :class="chat.unread ? 'text-fg' : 'text-fg-muted'">
            <template v-if="chat.sender && chat.sender !== chat.name">{{ chat.sender }}: </template
            >{{ chat.preview }}
          </p>
        </div>
      </component>
    </div>
  </WidgetCard>
</template>
