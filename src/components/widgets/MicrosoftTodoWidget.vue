<script setup lang="ts">
import { ref } from 'vue';
import { ListTodo, RefreshCw, Plus, ListChecks, Star } from 'lucide-vue-next';
import { graphFetch } from '@/utils/graph';
import { useGraphResource } from '@/composables/useGraphResource';
import WidgetCard from './WidgetCard.vue';
import MicrosoftConnect from './MicrosoftConnect.vue';
import IconButton from '../ui/IconButton.vue';
import UiButton from '../ui/UiButton.vue';
import EmptyState from '../ui/EmptyState.vue';
import ErrorState from '../ui/ErrorState.vue';
import Spinner from '../ui/Spinner.vue';

/**
 * Open tasks from the default Microsoft To Do list. Tasks can be added and
 * completed here; deleting is left to To Do itself.
 */
const SCOPES = ['Tasks.ReadWrite'];

interface GraphTask {
  id: string;
  title: string;
  importance?: string;
  createdDateTime?: string;
  dueDateTime?: { dateTime: string; timeZone: string } | null;
}

interface Task {
  id: string;
  title: string;
  important: boolean;
  /** YYYY-MM-DD */
  due?: string;
  created: string;
}

interface TaskList {
  listId: string;
  listName: string;
  tasks: Task[];
}

const toTask = (task: GraphTask): Task => ({
  id: task.id,
  title: task.title,
  important: task.importance === 'high',
  due: task.dueDateTime?.dateTime.slice(0, 10),
  created: task.createdDateTime ?? '',
});

/** Due soonest first, then tasks with no due date, newest first. */
const sortTasks = (tasks: Task[]) =>
  [...tasks].sort((a, b) => {
    if (a.due !== b.due) return (a.due ?? '9999').localeCompare(b.due ?? '9999');
    return b.created.localeCompare(a.created);
  });

const loadTasks = async (): Promise<TaskList> => {
  const lists = await graphFetch<{
    value: Array<{ id: string; displayName: string; wellknownListName?: string }>;
  }>('/me/todo/lists');
  const list = lists.value.find(l => l.wellknownListName === 'defaultList') ?? lists.value[0];
  if (!list) throw new Error('No Microsoft To Do list found');

  const tasks = await graphFetch<{ value: GraphTask[] }>(
    `/me/todo/lists/${list.id}/tasks?$top=50&$filter=${encodeURIComponent("status ne 'completed'")}`
  );
  return { listId: list.id, listName: list.displayName, tasks: sortTasks(tasks.value.map(toTask)) };
};

const { data, loading, error, status, refresh, set } = useGraphResource({
  cacheKey: 'todo',
  scopes: SCOPES,
  ttl: 5 * 60 * 1000,
  load: loadTasks,
});

const newTitle = ref('');
const saving = ref(false);
const actionError = ref('');
/** Tasks being marked complete, shown ticked until Microsoft confirms. */
const completing = ref(new Set<string>());

const addTask = async () => {
  const title = newTitle.value.trim();
  const list = data.value;
  if (!title || !list || saving.value) return;

  saving.value = true;
  actionError.value = '';
  try {
    const created = await graphFetch<GraphTask>(`/me/todo/lists/${list.listId}/tasks`, {
      method: 'POST',
      body: JSON.stringify({ title }),
    });
    // data may have been reloaded while saving
    const latest = data.value ?? list;
    set({ ...latest, tasks: sortTasks([toTask(created), ...latest.tasks]) });
    newTitle.value = '';
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Could not add the task';
  } finally {
    saving.value = false;
  }
};

const completeTask = async (task: Task) => {
  const list = data.value;
  if (!list || completing.value.has(task.id)) return;

  completing.value = new Set(completing.value).add(task.id);
  actionError.value = '';
  try {
    await graphFetch(`/me/todo/lists/${list.listId}/tasks/${task.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'completed' }),
    });
    const latest = data.value ?? list;
    set({ ...latest, tasks: latest.tasks.filter(t => t.id !== task.id) });
  } catch (err) {
    actionError.value = err instanceof Error ? err.message : 'Could not complete the task';
  } finally {
    const next = new Set(completing.value);
    next.delete(task.id);
    completing.value = next;
  }
};

const formatDue = (due: string) => {
  const [y, m, d] = due.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};

const isOverdue = (due: string) => {
  const now = new Date();
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  return due < today;
};
</script>

<template>
  <WidgetCard
    :title="data?.listName ? `To Do · ${data.listName}` : 'To Do'"
    :icon="ListTodo"
    widgetName="microsoft-todo"
    displayName="Microsoft To Do"
  >
    <template v-if="status === 'ready'" #actions>
      <span v-if="data" class="text-xs text-fg-muted tabular-nums"
        >{{ data.tasks.length }} open</span
      >
      <IconButton
        :icon="RefreshCw"
        :spin="loading"
        :disabled="loading"
        label="Refresh tasks"
        @click="refresh"
      />
    </template>

    <MicrosoftConnect
      v-if="status !== 'ready'"
      :icon="ListTodo"
      title="Connect Microsoft To Do"
      description="See your open tasks, add new ones and tick them off."
      :scopes="SCOPES"
      :status="status"
    />

    <div v-else-if="loading && !data" class="text-center py-8">
      <Spinner :size="28" />
      <p class="text-sm text-fg-muted mt-3">Loading your tasks…</p>
    </div>

    <!-- A failed refresh keeps showing the tasks we already have -->
    <ErrorState v-else-if="error && !data" :message="error" @retry="refresh" />

    <template v-else-if="data">
      <form class="mb-4" @submit.prevent="addTask">
        <div class="flex gap-2">
          <input
            v-model="newTitle"
            type="text"
            placeholder="Add a task…"
            maxlength="200"
            class="ui-input flex-1"
          />
          <UiButton
            type="submit"
            variant="primary"
            :disabled="!newTitle.trim() || saving"
            :leading-icon="Plus"
          >
            Add
          </UiButton>
        </div>
        <p v-if="actionError" class="text-xs text-danger mt-2">{{ actionError }}</p>
      </form>

      <EmptyState
        v-if="data.tasks.length === 0"
        :icon="ListChecks"
        title="Nothing to do"
        description="Open tasks from Microsoft To Do will show here."
      />

      <div v-else class="space-y-1.5">
        <div
          v-for="task in data.tasks"
          :key="task.id"
          class="flex items-center gap-3 rounded-lg border border-border bg-surface px-3 py-2 transition-colors hover:bg-surface-2"
          :class="{ 'opacity-60': completing.has(task.id) }"
        >
          <button
            class="shrink-0 w-5 h-5 rounded-md border-2 transition-colors"
            :class="
              completing.has(task.id)
                ? 'bg-brand-600 border-brand-600'
                : 'border-border-strong hover:border-brand-500'
            "
            :disabled="completing.has(task.id)"
            :aria-label="`Mark ${task.title} as complete`"
            @click="completeTask(task)"
          ></button>
          <div class="flex-1 min-w-0 text-sm text-fg truncate">{{ task.title }}</div>
          <Star
            v-if="task.important"
            class="h-3.5 w-3.5 shrink-0 text-warning"
            aria-label="Important"
          />
          <span
            v-if="task.due"
            class="text-xs tabular-nums shrink-0"
            :class="isOverdue(task.due) ? 'text-danger' : 'text-fg-muted'"
          >
            {{ formatDue(task.due) }}
          </span>
        </div>
      </div>
    </template>
  </WidgetCard>
</template>
