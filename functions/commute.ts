import type { Handler } from '@netlify/functions';
import { json, refuseUnlessOwnGet } from '../server/respond';

/**
 * Travel time between two places with current traffic, from the Google Routes
 * API. Uses the Maps key, which needs the Routes API switched on in its
 * Google Cloud project.
 */
const MODES = new Set(['DRIVE', 'TRANSIT', 'BICYCLE', 'WALK']);
const MAX_ADDRESS_LENGTH = 200;

/** "1234s" → 1234 */
const seconds = (duration?: string) => (duration ? parseInt(duration, 10) : null);

/** A place given as "lat,lon" or as an address. */
const waypoint = (place: string) => {
  const match = place.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  return match
    ? { location: { latLng: { latitude: Number(match[1]), longitude: Number(match[2]) } } }
    : { address: place };
};

export const handler: Handler = async event => {
  const refusal = refuseUnlessOwnGet(event);
  if (refusal) return refusal;

  const apiKey = process.env.VITE_GOOGLE_MAPS_API_KEY;
  if (!apiKey) return json(500, { error: 'Google Maps API key not configured' });

  const { origin = '', destination = '', mode = 'DRIVE' } = event.queryStringParameters || {};
  if (!origin.trim() || !destination.trim()) {
    return json(400, { error: 'Origin and destination are required' });
  }
  if (origin.length > MAX_ADDRESS_LENGTH || destination.length > MAX_ADDRESS_LENGTH) {
    return json(400, { error: 'Address too long' });
  }
  if (!MODES.has(mode)) return json(400, { error: 'Unknown travel mode' });

  try {
    const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'routes.duration,routes.staticDuration,routes.distanceMeters,routes.description',
      },
      body: JSON.stringify({
        origin: waypoint(origin),
        destination: waypoint(destination),
        travelMode: mode,
        // Traffic only applies to driving, and the API rejects the field otherwise
        ...(mode === 'DRIVE' ? { routingPreference: 'TRAFFIC_AWARE' } : {}),
      }),
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      console.error('Routes API error:', response.status, data?.error?.message);
      return json(502, {
        error:
          response.status === 403
            ? 'The Google Maps key may not use the Routes API. Switch that API on for the key in Google Cloud.'
            : data?.error?.message || `Google Routes error (HTTP ${response.status})`,
      });
    }

    const route = data.routes?.[0];
    if (!route) return json(404, { error: 'No route found between these places' });

    return json(200, {
      /** Seconds, with current traffic when driving. */
      duration: seconds(route.duration),
      /** Seconds without traffic. */
      typicalDuration: seconds(route.staticDuration),
      distanceMeters: route.distanceMeters ?? null,
      /** The main road, for example "I-90 W". */
      via: route.description || '',
    });
  } catch (error) {
    console.error('Commute function error:', error);
    return json(500, { error: 'Failed to fetch travel time' });
  }
};
