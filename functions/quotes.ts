import type { Handler } from '@netlify/functions';
import { json, refuseUnlessOwnGet } from '../server/respond';

/**
 * Prices for stocks, funds, indexes and crypto, from Yahoo Finance's chart
 * endpoint. It needs no key but is not an official API, so it can change or
 * stop without notice.
 */
const MAX_SYMBOLS = 12;
const SYMBOL = /^[A-Z0-9.^=-]{1,15}$/;

interface YahooChart {
  chart?: {
    result?: Array<{
      meta: {
        symbol: string;
        shortName?: string;
        longName?: string;
        currency?: string;
        regularMarketPrice?: number;
        chartPreviousClose?: number;
        previousClose?: number;
      };
      indicators?: { quote?: Array<{ close?: Array<number | null> }> };
    }>;
    error?: { description?: string } | null;
  };
}

const fetchQuote = async (symbol: string) => {
  const response = await fetch(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=30m`,
    // Yahoo turns away requests without a browser-like user agent
    { headers: { 'User-Agent': 'Mozilla/5.0' } }
  );
  const data = (await response.json().catch(() => ({}))) as YahooChart;
  const result = data.chart?.result?.[0];
  if (!response.ok || !result || result.meta.regularMarketPrice === undefined) {
    return { symbol, error: data.chart?.error?.description || 'No data for this symbol' };
  }

  const { meta } = result;
  const price = meta.regularMarketPrice as number;
  const previousClose = meta.chartPreviousClose ?? meta.previousClose;
  return {
    symbol: meta.symbol,
    name: meta.shortName || meta.longName || meta.symbol,
    currency: meta.currency || 'USD',
    price,
    change: previousClose ? price - previousClose : 0,
    changePercent: previousClose ? ((price - previousClose) / previousClose) * 100 : 0,
    previousClose: previousClose ?? null,
    /** Today's prices at half-hour steps, for a sparkline. */
    points: (result.indicators?.quote?.[0]?.close ?? []).filter(
      (value): value is number => typeof value === 'number'
    ),
  };
};

export const handler: Handler = async event => {
  const refusal = refuseUnlessOwnGet(event);
  if (refusal) return refusal;

  const symbols = [
    ...new Set(
      (event.queryStringParameters?.symbols || '')
        .split(',')
        .map(symbol => symbol.trim().toUpperCase())
        .filter(Boolean)
    ),
  ];
  if (symbols.length === 0) return json(400, { error: 'At least one symbol is required' });
  if (symbols.length > MAX_SYMBOLS || symbols.some(symbol => !SYMBOL.test(symbol))) {
    return json(400, { error: `Give up to ${MAX_SYMBOLS} valid symbols` });
  }

  try {
    const quotes = await Promise.all(
      symbols.map(symbol =>
        fetchQuote(symbol).catch(() => ({ symbol, error: 'Could not load this symbol' }))
      )
    );
    return json(200, { quotes });
  } catch (error) {
    console.error('Quotes function error:', error);
    return json(500, { error: 'Failed to fetch quotes' });
  }
};
