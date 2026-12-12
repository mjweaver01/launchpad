import type { HandlerEvent, HandlerResponse } from '@netlify/functions';
import { isCrossSiteRequest } from './guard';

export const json = (statusCode: number, body: unknown): HandlerResponse => ({
  statusCode,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

/**
 * The refusal for a request a read-only function should not serve (another
 * site's page, or not a GET), or null when it may go ahead.
 */
export const refuseUnlessOwnGet = (event: HandlerEvent): HandlerResponse | null => {
  if (isCrossSiteRequest(event)) return json(403, { error: 'Forbidden' });
  if (event.httpMethod !== 'GET') return json(405, { error: 'Method not allowed' });
  return null;
};
