<script setup lang="ts">
import { ref } from 'vue';
import { TrendingUp, RefreshCw, Settings, Plus, X } from 'lucide-vue-next';
import { useWidgetOptions } from '@/composables/useWidgetOptions';
import { usePolledData } from '@/composables/usePolledData';
import WidgetCard from './WidgetCard.vue';
import WidgetSettingsPanel from './WidgetSettingsPanel.vue';
import IconButton from '../ui/IconButton.vue';
import UiButton from '../ui/UiButton.vue';
import EmptyState from '../ui/EmptyState.vue';
import ErrorState from '../ui/ErrorState.vue';
import Spinner from '../ui/Spinner.vue';

/** Prices and the day's change for a list of stocks, funds, indexes and crypto. */
const props = withDefaults(defineProps<{ widgetId?: string }>(), { widgetId: 'markets' });

const MAX_SYMBOLS = 12;

interface Quote {
  symbol: string;
  error?: string;
  name?: string;
  currency?: string;
  price?: number;
  change?: number;
  changePercent?: number;
  points?: number[];
}

const { options, update } = useWidgetOptions(props.widgetId, () => ({
  symbols: ['SPY', 'QQQ', 'BTC-USD'],
}));

const { data, loading, error, refresh } = usePolledData<Quote[]>({
  key: () => (options.value.symbols.length ? `quotes_${options.value.symbols.join(',')}` : null),
  ttl: 5 * 60 * 1000,
  load: async () => {
    const response = await fetch(
      `/.netlify/functions/quotes?symbols=${encodeURIComponent(options.value.symbols.join(','))}`
    );
    const body = await response.json();
    if (!response.ok) throw new Error(body.error || `HTTP error! status: ${response.status}`);
    return body.quotes;
  },
});

const showSettings = ref(false);
const newSymbol = ref('');

const addSymbol = () => {
  const symbol = newSymbol.value.trim().toUpperCase();
  newSymbol.value = '';
  if (!symbol || options.value.symbols.includes(symbol)) return;
  if (options.value.symbols.length >= MAX_SYMBOLS) return;
  update({ symbols: [...options.value.symbols, symbol] });
};

const removeSymbol = (symbol: string) =>
  update({ symbols: options.value.symbols.filter(s => s !== symbol) });

const formatPrice = (quote: Quote) => {
  const price = quote.price ?? 0;
  const digits = price < 1 ? 4 : 2;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: quote.currency || 'USD',
      minimumFractionDigits: digits,
      maximumFractionDigits: digits,
    }).format(price);
  } catch {
    // Not a currency code Intl knows (some indexes and exchanges)
    return price.toFixed(digits);
  }
};

const formatChange = (quote: Quote) => {
  const percent = quote.changePercent ?? 0;
  return `${percent >= 0 ? '+' : ''}${percent.toFixed(2)}%`;
};

const SPARK = { width: 64, height: 24 };

/** The day's prices as an SVG polyline, scaled to fill the box. */
const sparkline = (points: number[] = []) => {
  if (points.length < 2) return '';
  const min = Math.min(...points);
  const range = Math.max(...points) - min || 1;
  return points
    .map((value, index) => {
      const x = (index / (points.length - 1)) * SPARK.width;
      const y = SPARK.height - 1 - ((value - min) / range) * (SPARK.height - 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
};
</script>

<template>
  <WidgetCard title="Markets" :icon="TrendingUp" widgetName="markets" displayName="Markets">
    <template #actions>
      <IconButton
        :icon="RefreshCw"
        :spin="loading"
        :disabled="loading"
        label="Refresh prices"
        @click="refresh"
      />
      <IconButton :icon="Settings" label="Settings" @click="showSettings = !showSettings" />
    </template>

    <WidgetSettingsPanel :open="showSettings" @close="showSettings = false">
      <div>
        <label class="ui-label">Symbols</label>
        <div v-if="options.symbols.length" class="flex flex-wrap gap-1.5 mb-2">
          <span
            v-for="symbol in options.symbols"
            :key="symbol"
            class="inline-flex items-center gap-1 rounded-md border border-border bg-surface pl-2 pr-1 py-0.5 text-xs font-medium text-fg"
          >
            {{ symbol }}
            <button
              class="rounded p-0.5 text-fg-muted hover:text-danger"
              :aria-label="`Remove ${symbol}`"
              @click="removeSymbol(symbol)"
            >
              <X class="h-3 w-3" />
            </button>
          </span>
        </div>
        <form class="flex gap-2" @submit.prevent="addSymbol">
          <input
            v-model="newSymbol"
            type="text"
            placeholder="AAPL"
            maxlength="15"
            class="ui-input flex-1 uppercase"
            :disabled="options.symbols.length >= MAX_SYMBOLS"
          />
          <UiButton type="submit" :disabled="!newSymbol.trim()" :leading-icon="Plus">Add</UiButton>
        </form>
        <p class="text-xs text-fg-subtle mt-2">
          Stocks and funds by ticker (AAPL), crypto as BTC-USD, indexes as ^GSPC. Up to
          {{ MAX_SYMBOLS }}.
        </p>
      </div>
    </WidgetSettingsPanel>

    <EmptyState
      v-if="options.symbols.length === 0"
      :icon="TrendingUp"
      title="No symbols"
      description="Add a stock, fund or crypto symbol in settings."
    />

    <div v-else-if="loading && !data" class="text-center py-8">
      <Spinner :size="28" />
    </div>

    <!-- A failed refresh keeps showing the prices we already have -->
    <ErrorState v-else-if="error && !data" :message="error" @retry="refresh" />

    <div v-else-if="data" class="divide-y divide-border">
      <div v-for="quote in data" :key="quote.symbol" class="flex items-center gap-3 py-2.5">
        <div class="min-w-0 flex-1">
          <p class="text-sm font-semibold text-fg">{{ quote.symbol }}</p>
          <p class="text-xs text-fg-muted truncate">{{ quote.error ?? quote.name }}</p>
        </div>
        <template v-if="!quote.error">
          <svg
            v-if="(quote.points?.length ?? 0) > 1"
            :viewBox="`0 0 ${SPARK.width} ${SPARK.height}`"
            :width="SPARK.width"
            :height="SPARK.height"
            class="shrink-0"
            :class="(quote.change ?? 0) >= 0 ? 'text-success' : 'text-danger'"
            aria-hidden="true"
          >
            <polyline
              :points="sparkline(quote.points)"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linejoin="round"
              stroke-linecap="round"
            />
          </svg>
          <div class="text-right shrink-0 tabular-nums">
            <p class="text-sm font-medium text-fg">{{ formatPrice(quote) }}</p>
            <p class="text-xs" :class="(quote.change ?? 0) >= 0 ? 'text-success' : 'text-danger'">
              {{ formatChange(quote) }}
            </p>
          </div>
        </template>
      </div>
    </div>
  </WidgetCard>
</template>
