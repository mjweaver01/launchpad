<script setup lang="ts">
import { ref } from 'vue';
import { Package, Plus, Trash2, ExternalLink } from 'lucide-vue-next';
import { useWidgetOptions } from '@/composables/useWidgetOptions';
import WidgetCard from './WidgetCard.vue';
import UiButton from '../ui/UiButton.vue';
import EmptyState from '../ui/EmptyState.vue';

/**
 * Tracking numbers to keep an eye on. The carrier is worked out from the
 * number's format and each row opens that carrier's tracking page; the widget
 * does not fetch delivery status itself, which would take a paid tracking API.
 */
const props = withDefaults(defineProps<{ widgetId?: string }>(), { widgetId: 'packages' });

interface TrackedPackage {
  id: string;
  number: string;
  label: string;
}

interface Carrier {
  name: string;
  pattern: RegExp;
  url: (number: string) => string;
}

// Checked in order: the first format that fits wins
const CARRIERS: Carrier[] = [
  {
    name: 'UPS',
    pattern: /^1Z[0-9A-Z]{16}$/,
    url: n => `https://www.ups.com/track?tracknum=${n}`,
  },
  {
    name: 'Amazon',
    pattern: /^TB[ACM]\d{12}$/,
    url: n => `https://track.amazon.com/tracking/${n}`,
  },
  {
    name: 'USPS',
    pattern: /^(9[2345]\d{20,24}|[A-Z]{2}\d{9}US)$/,
    url: n => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`,
  },
  {
    name: 'FedEx',
    pattern: /^(\d{12}|\d{15}|\d{20})$/,
    url: n => `https://www.fedex.com/fedextrack/?trknbr=${n}`,
  },
  {
    name: 'DHL',
    pattern: /^\d{10,11}$/,
    url: n => `https://www.dhl.com/us-en/home/tracking.html?tracking-id=${n}`,
  },
];

const carrierFor = (number: string) => CARRIERS.find(carrier => carrier.pattern.test(number));

const trackingUrl = (number: string) =>
  carrierFor(number)?.url(encodeURIComponent(number)) ??
  `https://www.google.com/search?q=${encodeURIComponent(number)}`;

const { options, update } = useWidgetOptions(props.widgetId, () => ({
  packages: [] as TrackedPackage[],
}));

const newNumber = ref('');
const newLabel = ref('');

const addPackage = () => {
  // Carriers print numbers in groups; the spaces are not part of them
  const number = newNumber.value.replace(/\s+/g, '').toUpperCase();
  if (!number) return;
  if (!options.value.packages.some(item => item.number === number)) {
    update({
      packages: [
        { id: `${Date.now()}`, number, label: newLabel.value.trim() },
        ...options.value.packages,
      ],
    });
  }
  newNumber.value = '';
  newLabel.value = '';
};

const removePackage = (id: string) =>
  update({ packages: options.value.packages.filter(item => item.id !== id) });
</script>

<template>
  <WidgetCard title="Packages" :icon="Package" widgetName="packages" displayName="Packages">
    <form class="mb-4 space-y-2" @submit.prevent="addPackage">
      <div class="flex gap-2">
        <input
          v-model="newNumber"
          type="text"
          placeholder="Tracking number"
          maxlength="40"
          class="ui-input flex-1 min-w-0"
        />
        <UiButton
          type="submit"
          variant="primary"
          :disabled="!newNumber.trim()"
          :leading-icon="Plus"
        >
          Add
        </UiButton>
      </div>
      <input
        v-if="newNumber.trim()"
        v-model="newLabel"
        type="text"
        placeholder="What is it? (optional)"
        maxlength="60"
        class="ui-input w-full"
      />
    </form>

    <EmptyState
      v-if="options.packages.length === 0"
      :icon="Package"
      title="No packages"
      description="Add a tracking number to keep its carrier's tracking page one tap away."
    />

    <div v-else class="space-y-1.5">
      <div
        v-for="item in options.packages"
        :key="item.id"
        class="group flex items-center gap-2 rounded-lg border border-border bg-surface px-3 py-2 transition-colors hover:bg-surface-2"
      >
        <a
          :href="trackingUrl(item.number)"
          target="_blank"
          rel="noopener noreferrer"
          class="min-w-0 flex-1"
        >
          <p class="text-sm font-medium text-fg truncate">
            {{ item.label || item.number }}
          </p>
          <p class="text-xs text-fg-muted truncate tabular-nums">
            {{ carrierFor(item.number)?.name ?? 'Unknown carrier' }}
            <template v-if="item.label"> · {{ item.number }}</template>
          </p>
        </a>
        <a
          :href="trackingUrl(item.number)"
          target="_blank"
          rel="noopener noreferrer"
          class="ui-icon-btn shrink-0"
          :aria-label="`Track ${item.label || item.number}`"
        >
          <ExternalLink />
        </a>
        <button
          class="ui-icon-btn shrink-0"
          :aria-label="`Remove ${item.label || item.number}`"
          @click="removePackage(item.id)"
        >
          <Trash2 class="text-fg-muted hover:text-danger" />
        </button>
      </div>
    </div>
  </WidgetCard>
</template>
