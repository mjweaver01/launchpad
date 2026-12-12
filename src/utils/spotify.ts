import { ref } from 'vue';
import { CacheStorage } from '../stores/storage';

/**
 * Spotify sign-in for the Now Playing widget. Uses the authorization code flow
 * with PKCE, which needs no client secret, so it runs entirely in the browser.
 */
const AUTH_KEY = 'spotify_auth';
const VERIFIER_KEY = 'spotify_pkce_verifier';
const STATE_KEY = 'spotify_oauth_state';
const SCOPES = 'user-read-currently-playing user-read-playback-state';
// The sign-in is kept for a year; the refresh token outlives the one-hour access token
const AUTH_STORAGE_DURATION = 365 * 24 * 60 * 60 * 1000;

interface SpotifyAuth {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
}

export const spotifyClientId: string | undefined = import.meta.env.VITE_SPOTIFY_CLIENT_ID;

const auth = ref<SpotifyAuth | null>(CacheStorage.get<SpotifyAuth>(AUTH_KEY)?.data ?? null);
export const isSpotifySignedIn = () => !!auth.value;

const redirectUri = () => `${window.location.origin}/auth/spotify/callback`;

const save = (value: SpotifyAuth | null) => {
  auth.value = value;
  if (!value) {
    CacheStorage.remove(AUTH_KEY);
    return;
  }
  CacheStorage.set(AUTH_KEY, {
    data: value,
    timestamp: Date.now(),
    expiresAt: Date.now() + AUTH_STORAGE_DURATION,
  });
};

const base64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

const randomString = () => base64Url(crypto.getRandomValues(new Uint8Array(48)));

export const signInToSpotify = async () => {
  if (!spotifyClientId) throw new Error('Spotify client ID not configured');

  const verifier = randomString();
  const state = randomString();
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(STATE_KEY, state);
  const challenge = base64Url(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)))
  );

  const url = new URL('https://accounts.spotify.com/authorize');
  url.searchParams.set('client_id', spotifyClientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('redirect_uri', redirectUri());
  url.searchParams.set('scope', SCOPES);
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge_method', 'S256');
  url.searchParams.set('code_challenge', challenge);
  window.location.href = url.toString();
};

/** Spotify refused the grant: the user has to sign in again. */
class SpotifyGrantError extends Error {}

const requestTokens = async (params: Record<string, string>) => {
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: spotifyClientId ?? '', ...params }),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = data.error_description || data.error || `HTTP ${response.status}`;
    throw data.error === 'invalid_grant' ? new SpotifyGrantError(message) : new Error(message);
  }
  return data as { access_token: string; refresh_token?: string; expires_in: number };
};

/** Finish the sign-in on the callback page. */
export const completeSpotifySignIn = async (code: string, state: string | undefined) => {
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  const expectedState = sessionStorage.getItem(STATE_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  if (!verifier || !expectedState || expectedState !== state) {
    throw new Error('This sign-in was not started from this page. Please try again.');
  }

  const tokens = await requestTokens({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirectUri(),
    code_verifier: verifier,
  });
  save({
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? '',
    expiresAt: Date.now() + tokens.expires_in * 1000,
  });
};

export const signOutOfSpotify = () => save(null);

let refreshInFlight: Promise<void> | null = null;

const refresh = async () => {
  const current = auth.value;
  if (!current?.refreshToken) throw new SpotifyGrantError('No refresh token');
  const tokens = await requestTokens({
    grant_type: 'refresh_token',
    refresh_token: current.refreshToken,
  });
  save({
    accessToken: tokens.access_token,
    // Spotify may or may not send a new refresh token
    refreshToken: tokens.refresh_token ?? current.refreshToken,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  });
};

/**
 * Call the Spotify Web API as the signed-in user. Resolves to null when there
 * is nothing to return (HTTP 204, which is how Spotify says nothing is playing).
 */
export const spotifyFetch = async <T>(path: string): Promise<T | null> => {
  if (!auth.value) throw new Error('Not signed in to Spotify');

  try {
    if (Date.now() > auth.value.expiresAt - 60_000) {
      // One refresh at a time, however many widgets ask
      refreshInFlight ??= refresh().finally(() => {
        refreshInFlight = null;
      });
      await refreshInFlight;
    }
  } catch (err) {
    // Sign out only when Spotify refused the token; a network blip keeps the sign-in
    if (err instanceof SpotifyGrantError) signOutOfSpotify();
    throw err;
  }

  const response = await fetch(`https://api.spotify.com/v1${path}`, {
    headers: { Authorization: `Bearer ${auth.value?.accessToken}` },
  });
  if (response.status === 204) return null;
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error?.message || `Spotify error (HTTP ${response.status})`);
  }
  return response.json();
};
