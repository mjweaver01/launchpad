<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue';
import { Image as ImageIcon, ImagePlus, Settings, X } from 'lucide-vue-next';
import { useWidgetOptions } from '@/composables/useWidgetOptions';
import { photos, loadPhotos, addPhotos, removePhoto } from '@/utils/photoLibrary';
import WidgetCard from './WidgetCard.vue';
import IconButton from '../ui/IconButton.vue';
import UiButton from '../ui/UiButton.vue';
import UiSelect from '../ui/UiSelect.vue';
import UiToggle from '../ui/UiToggle.vue';
import EmptyState from '../ui/EmptyState.vue';

/** A slideshow of photos picked from this device. The photos never leave it. */
const props = withDefaults(defineProps<{ widgetId?: string }>(), { widgetId: 'photo-frame' });

const INTERVALS = [
  { value: 10, label: 'Every 10 seconds' },
  { value: 30, label: 'Every 30 seconds' },
  { value: 60, label: 'Every minute' },
  { value: 300, label: 'Every 5 minutes' },
  { value: 900, label: 'Every 15 minutes' },
  { value: 3600, label: 'Every hour' },
];

const FITS = [
  { value: 'cover', label: 'Fill the frame (crops edges)' },
  { value: 'contain', label: 'Show the whole photo' },
];

const { options, update } = useWidgetOptions(props.widgetId, () => ({
  intervalSeconds: 30,
  fit: 'cover',
  shuffle: true,
}));

const currentId = ref<string | null>(null);
const current = computed(
  () => photos.value.find(photo => photo.id === currentId.value) ?? photos.value[0] ?? null
);

const advance = () => {
  const list = photos.value;
  if (list.length < 2) return;
  const index = list.findIndex(photo => photo.id === current.value?.id);
  let next = (index + 1) % list.length;
  if (options.value.shuffle) {
    // Any photo but the one showing
    next = (index + 1 + Math.floor(Math.random() * (list.length - 1))) % list.length;
  }
  currentId.value = list[next].id;
};

let timer: ReturnType<typeof setInterval> | null = null;
const restartTimer = () => {
  if (timer) clearInterval(timer);
  timer = setInterval(advance, options.value.intervalSeconds * 1000);
};
watch(() => options.value.intervalSeconds, restartTimer);

const error = ref('');
const adding = ref(false);
const fileInput = ref<HTMLInputElement | null>(null);

const onFilesChosen = async (event: Event) => {
  const input = event.target as HTMLInputElement;
  const files = [...(input.files ?? [])];
  // Clear it, so choosing the same file again still fires a change
  input.value = '';
  if (!files.length) return;

  adding.value = true;
  error.value = '';
  try {
    const failed = await addPhotos(files);
    if (failed) {
      error.value = `${failed} ${failed === 1 ? 'file' : 'files'} could not be read as ${failed === 1 ? 'an image' : 'images'}.`;
    }
  } catch (err) {
    error.value = err instanceof Error ? err.message : 'Could not save the photos';
  } finally {
    adding.value = false;
  }
};

const showSettings = ref(false);

onMounted(() => {
  loadPhotos().catch(() => {
    error.value = 'Photos cannot be stored in this browser.';
  });
  restartTimer();
});

onUnmounted(() => {
  if (timer) clearInterval(timer);
});
</script>

<template>
  <WidgetCard
    title="Photos"
    :icon="ImageIcon"
    widgetName="photo-frame"
    displayName="Photo Frame"
    bodyClass="relative"
  >
    <template #actions>
      <IconButton :icon="Settings" label="Settings" @click="showSettings = !showSettings" />
    </template>

    <input
      ref="fileInput"
      type="file"
      accept="image/*"
      multiple
      class="hidden"
      @change="onFilesChosen"
    />

    <div v-if="showSettings" class="space-y-4">
      <div>
        <div class="flex items-center justify-between mb-2">
          <span class="ui-label mb-0!">Photos · {{ photos.length }}</span>
          <UiButton
            size="sm"
            :leading-icon="ImagePlus"
            :disabled="adding"
            @click="fileInput?.click()"
          >
            {{ adding ? 'Adding…' : 'Add photos' }}
          </UiButton>
        </div>
        <div v-if="photos.length" class="grid grid-cols-4 gap-1.5">
          <div v-for="photo in photos" :key="photo.id" class="relative aspect-square">
            <img :src="photo.url" alt="" class="h-full w-full rounded-md object-cover" />
            <button
              class="absolute right-0.5 top-0.5 rounded-full bg-black/60 p-0.5 text-white hover:bg-black/80"
              aria-label="Remove photo"
              @click="removePhoto(photo.id)"
            >
              <X class="h-3 w-3" />
            </button>
          </div>
        </div>
        <p v-if="error" class="text-xs text-danger mt-2">{{ error }}</p>
      </div>
      <div>
        <UiSelect
          :id="`photo-interval-${widgetId}`"
          label="Change photo"
          :model-value="options.intervalSeconds"
          :options="INTERVALS"
          @update:model-value="update({ intervalSeconds: Number($event) })"
        />
      </div>
      <div>
        <UiSelect
          :id="`photo-fit-${widgetId}`"
          label="Fit"
          :model-value="options.fit"
          :options="FITS"
          @update:model-value="update({ fit: String($event) })"
        />
      </div>
      <UiToggle
        label="Shuffle"
        :model-value="options.shuffle"
        @update:model-value="update({ shuffle: $event })"
      />
      <UiButton variant="primary" block @click="showSettings = false">Done</UiButton>
    </div>

    <EmptyState
      v-else-if="!current"
      :icon="ImageIcon"
      title="No photos yet"
      description="Pick photos from this device to show as a slideshow. They stay on this device."
    >
      <UiButton
        variant="primary"
        :leading-icon="ImagePlus"
        :disabled="adding"
        @click="fileInput?.click()"
      >
        {{ adding ? 'Adding…' : 'Add photos' }}
      </UiButton>
      <p v-if="error" class="text-sm text-danger mt-3">{{ error }}</p>
    </EmptyState>

    <!-- Fills the card edge to edge, over the body's padding -->
    <div v-else class="absolute inset-0 overflow-hidden bg-black" @click="advance">
      <Transition name="photo-fade">
        <img
          :key="current.id"
          :src="current.url"
          alt=""
          class="absolute inset-0 h-full w-full"
          :class="options.fit === 'contain' ? 'object-contain' : 'object-cover'"
        />
      </Transition>
    </div>
  </WidgetCard>
</template>

<style scoped>
.photo-fade-enter-active,
.photo-fade-leave-active {
  transition: opacity 1.2s ease;
}
.photo-fade-enter-from,
.photo-fade-leave-to {
  opacity: 0;
}
</style>
