<script setup lang="ts">
import { computed, ref } from 'vue';
import { BookOpen, Shuffle, Settings } from 'lucide-vue-next';
import { useNow } from '@/composables/useNow';
import { useWidgetOptions } from '@/composables/useWidgetOptions';
import { usePolledData } from '@/composables/usePolledData';
import WidgetCard from './WidgetCard.vue';
import WidgetSettingsPanel from './WidgetSettingsPanel.vue';
import IconButton from '../ui/IconButton.vue';
import UiSelect from '../ui/UiSelect.vue';
import ErrorState from '../ui/ErrorState.vue';
import Spinner from '../ui/Spinner.vue';

/**
 * A Bible verse for the day: one of the references below, chosen by the date,
 * with its text loaded from bible-api.com in a public-domain translation, or
 * from Crossway's API in the ESV.
 */
const props = withDefaults(defineProps<{ widgetId?: string }>(), { widgetId: 'verse' });

// bible-api.com only carries translations that are free to share. The ESV is
// copyrighted and comes from Crossway's own API through the esv function.
const TRANSLATIONS = [
  { value: 'esv', label: 'English Standard Version' },
  { value: 'web', label: 'World English Bible' },
  { value: 'kjv', label: 'King James Version' },
  { value: 'asv', label: 'American Standard Version' },
  { value: 'bbe', label: 'Bible in Basic English' },
];

const REFERENCES = [
  'Genesis 1:1',
  'Deuteronomy 31:6',
  'Joshua 1:9',
  'Ruth 1:16',
  '1 Samuel 2:8',
  'Psalm 16:8',
  'Psalm 19:14',
  'Psalm 23:1-3',
  'Psalm 23:4',
  'Psalm 27:1',
  'Psalm 34:8',
  'Psalm 34:18',
  'Psalm 37:4',
  'Psalm 46:1',
  'Psalm 46:10',
  'Psalm 51:10',
  'Psalm 56:3',
  'Psalm 56:8',
  'Psalm 90:12',
  'Psalm 91:1-2',
  'Psalm 100:4-5',
  'Psalm 103:11-12',
  'Psalm 118:24',
  'Psalm 119:105',
  'Psalm 121:1-2',
  'Psalm 139:13-14',
  'Proverbs 3:5-6',
  'Proverbs 16:3',
  'Proverbs 17:17',
  'Proverbs 18:10',
  'Proverbs 22:6',
  'Proverbs 27:17',
  'Ecclesiastes 3:1',
  'Ecclesiastes 4:9-10',
  'Isaiah 26:3',
  'Isaiah 40:31',
  'Isaiah 41:10',
  'Isaiah 43:2',
  'Jeremiah 29:11',
  'Lamentations 3:22-23',
  'Micah 6:8',
  'Zephaniah 3:17',
  'Matthew 5:14-16',
  'Matthew 6:26',
  'Matthew 6:33-34',
  'Matthew 7:7',
  'Matthew 9:37-38',
  'Matthew 11:28-30',
  'Matthew 18:20',
  'Matthew 22:37-39',
  'Matthew 28:19-20',
  'Mark 1:17',
  'Mark 5:34',
  'Mark 10:27',
  'Luke 16:10',
  'John 1:1',
  'John 3:16',
  'John 5:24',
  'John 8:12',
  'John 11:25-26',
  'John 13:34-35',
  'John 14:6',
  'John 14:27',
  'John 15:5',
  'John 15:15',
  'John 16:33',
  'Romans 3:23-24',
  'Romans 5:8',
  'Romans 8:28',
  'Romans 8:38-39',
  'Romans 12:2',
  'Romans 15:13',
  '1 Corinthians 1:10',
  '1 Corinthians 10:13',
  '1 Corinthians 12:12',
  '1 Corinthians 13:4-7',
  '1 Corinthians 16:13-14',
  '2 Corinthians 1:3-4',
  '2 Corinthians 4:16-18',
  '2 Corinthians 5:17',
  '2 Corinthians 12:9',
  'Galatians 2:20',
  'Galatians 5:22-23',
  'Galatians 6:2',
  'Ephesians 2:8-9',
  'Ephesians 3:20',
  'Ephesians 5:15-16',
  'Philippians 1:6',
  'Philippians 2:3-4',
  'Philippians 4:4',
  'Philippians 4:6-7',
  'Philippians 4:13',
  'Colossians 3:23',
  '1 Thessalonians 5:16-18',
  '2 Timothy 1:7',
  'Hebrews 3:15',
  'Hebrews 11:1',
  'Hebrews 12:1-2',
  'Hebrews 13:8',
  'James 1:5',
  'James 1:17',
  '1 Peter 1:15-16',
  '1 Peter 5:7',
  '1 John 1:9',
  '1 John 4:18-19',
  'Revelation 21:4',
];

interface Verse {
  reference: string;
  text: string;
  translation: string;
}

const { options, update } = useWidgetOptions(props.widgetId, () => ({ translation: 'web' }));

const clock = useNow();
/** Steps on from today's verse; back to 0 on reload. */
const skipped = ref(0);

/** Days since 1 Jan 1970 in the device's timezone, so the verse changes at local midnight. */
const dayNumber = computed(() => {
  const now = new Date(clock.value);
  return Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86_400_000);
});
const reference = computed(() => REFERENCES[(dayNumber.value + skipped.value) % REFERENCES.length]);

const { data, loading, error, refresh } = usePolledData<Verse>({
  key: () => `verse_${options.value.translation}_${reference.value}`,
  // The text of a verse does not change
  ttl: 7 * 24 * 60 * 60 * 1000,
  load: async () => {
    if (options.value.translation === 'esv') {
      const esv = await fetch(`/.netlify/functions/esv?q=${encodeURIComponent(reference.value)}`);
      const body = await esv.json().catch(() => ({}));
      if (!esv.ok) throw new Error(body.error || `Could not load the verse (HTTP ${esv.status})`);
      // Crossway asks for the text to be marked as ESV wherever it is quoted
      return { reference: body.reference, text: body.text, translation: 'ESV' };
    }

    const response = await fetch(
      `https://bible-api.com/${encodeURIComponent(reference.value)}?translation=${options.value.translation}`
    );
    const body = await response.json().catch(() => ({}));
    if (!response.ok)
      throw new Error(body.error || `Could not load the verse (HTTP ${response.status})`);
    return {
      reference: body.reference,
      text: String(body.text).replace(/\s+/g, ' ').trim(),
      translation: body.translation_name,
    };
  },
});

const showSettings = ref(false);
</script>

<template>
  <WidgetCard
    title="Verse"
    :icon="BookOpen"
    widgetName="verse"
    displayName="Verse"
    bodyClass="flex flex-col justify-center"
  >
    <template #actions>
      <IconButton :icon="Shuffle" label="Another verse" :disabled="loading" @click="skipped++" />
      <IconButton :icon="Settings" label="Settings" @click="showSettings = !showSettings" />
    </template>

    <WidgetSettingsPanel :open="showSettings" @close="showSettings = false">
      <div>
        <UiSelect
          :id="`verse-translation-${widgetId}`"
          label="Translation"
          :model-value="options.translation"
          :options="TRANSLATIONS"
          @update:model-value="update({ translation: String($event) })"
        />
      </div>
    </WidgetSettingsPanel>

    <div v-if="loading && !data" class="text-center py-8">
      <Spinner :size="28" />
    </div>

    <ErrorState v-else-if="error && !data" :message="error" @retry="refresh" />

    <figure v-else-if="data" class="text-center">
      <blockquote class="font-serif text-lg leading-relaxed text-fg text-balance">
        {{ data.text }}
      </blockquote>
      <figcaption class="mt-3 text-sm font-semibold text-fg-muted">
        {{ data.reference }}
        <span class="block text-xs font-normal text-fg-subtle">{{ data.translation }}</span>
      </figcaption>
    </figure>
  </WidgetCard>
</template>
