import { eventStart, eventEnd } from '@/utils/date';
import { useNow } from '@/composables/useNow';
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type {
  CalendarData,
  CalendarEvent,
  CalendarAuthState,
  CalendarProvider,
  CacheEntry,
} from './types';
import { CALENDAR_CACHE_DURATION } from './types';
import { CacheStorage } from './storage';

const CALENDAR_CACHE_KEY = 'calendar_data';
// Holds the sign-in for either provider; the key predates Microsoft sign-in.
const AUTH_CACHE_KEY = 'google_auth_state';
const MICROSOFT_OAUTH_STATE_KEY = 'microsoft_oauth_state';
const MICROSOFT_BASE_SCOPES = ['offline_access', 'User.Read', 'Calendars.Read'];

/** "https://graph.microsoft.com/Mail.Read" and "Mail.Read" are the same permission. */
const scopeKey = (scope: string) =>
  scope.replace(/^https:\/\/graph\.microsoft\.com\//i, '').toLowerCase();

const parseScopes = (scope: unknown): string[] | undefined =>
  typeof scope === 'string' && scope.trim() ? scope.trim().split(/\s+/) : undefined;

const PROVIDER_LABELS: Record<CalendarProvider, string> = {
  google: 'Google',
  microsoft: 'Microsoft',
};

const CLIENT_IDS: Record<CalendarProvider, string | undefined> = {
  google: import.meta.env.VITE_GOOGLE_CLIENT_ID,
  microsoft: import.meta.env.VITE_MICROSOFT_CLIENT_ID,
};

const EVENTS_FUNCTIONS: Record<CalendarProvider, string> = {
  google: 'calendar-events',
  microsoft: 'microsoft-calendar-events',
};
// The sign-in is kept for a year: the refresh token outlives the one-hour
// access token, and storage drops entries once they expire.
const AUTH_STORAGE_DURATION = 365 * 24 * 60 * 60 * 1000;
// After a failed load, wait this long before trying again on our own
const RETRY_DELAY = 5 * 60 * 1000;

/** The provider rejected the refresh token: the user has to sign in again. */
class SignInExpiredError extends Error {
  constructor() {
    super('Calendar sign-in expired. Please connect again.');
  }
}

export const useCalendarStore = defineStore('calendar', () => {
  // State
  const calendarCache = ref<CacheEntry<CalendarData> | null>(null);
  const authState = ref<CalendarAuthState>({
    accessToken: null,
    refreshToken: null,
    expiresAt: null,
    userInfo: null,
  });

  const loading = ref(false);
  const error = ref('');
  const authLoading = ref(false);
  const clock = useNow();
  let lastLoadAttempt = 0;
  let refreshInFlight: Promise<unknown> | null = null;

  // Initialize from localStorage on store creation
  const initializeFromStorage = () => {
    const storedCalendar = CacheStorage.get<CalendarData>(CALENDAR_CACHE_KEY);
    const storedAuthEntry = CacheStorage.get<CalendarAuthState>(AUTH_CACHE_KEY);

    if (storedCalendar) {
      calendarCache.value = storedCalendar;
    }

    if (storedAuthEntry) {
      authState.value = storedAuthEntry.data;
    }
  };

  const saveAuthState = () => {
    const authEntry: CacheEntry<CalendarAuthState> = {
      data: authState.value,
      timestamp: Date.now(),
      expiresAt: Date.now() + AUTH_STORAGE_DURATION,
    };
    CacheStorage.set(AUTH_CACHE_KEY, authEntry);
  };

  // Computed
  const isCalendarCacheValid = computed(() => {
    if (!calendarCache.value) return false;
    return Date.now() < calendarCache.value.expiresAt;
  });

  /** The access token is present and not expired. */
  const hasValidAccessToken = () =>
    !!(
      authState.value.accessToken &&
      authState.value.expiresAt &&
      Date.now() < authState.value.expiresAt - 60_000
    );

  const isAuthenticated = computed(() => {
    void clock.value;
    return hasValidAccessToken();
  });

  /** Signed in: a usable access token, or a refresh token to get a new one. */
  const isSignedIn = computed(() => !!authState.value.refreshToken || isAuthenticated.value);

  const provider = computed<CalendarProvider>(() => authState.value.provider ?? 'google');
  const providerLabel = computed(() => PROVIDER_LABELS[provider.value]);

  /** Whether the signed-in Microsoft account has allowed all of these Graph permissions. */
  const hasScopes = (scopes: string[]) => {
    if (provider.value !== 'microsoft' || !isSignedIn.value) return false;
    const granted = new Set((authState.value.scopes ?? []).map(scopeKey));
    return scopes.every(scope => granted.has(scopeKey(scope)));
  };

  /** Providers with a client ID configured, so their sign-in can work. */
  const availableProviders = (Object.keys(CLIENT_IDS) as CalendarProvider[])
    .filter(id => !!CLIENT_IDS[id])
    .map(id => ({ id, label: PROVIDER_LABELS[id] }));

  /** Whether an event overlaps the local day starting at `startOfDay`. */
  const isOnDay = (event: CalendarEvent, startOfDay: Date) => {
    const endOfDay = new Date(startOfDay);
    endOfDay.setDate(endOfDay.getDate() + 1);
    return eventStart(event.start) < endOfDay && eventEnd(event) > startOfDay;
  };

  const upcomingEvents = computed(() => {
    if (!calendarCache.value?.data.events) return [];

    const now = new Date(clock.value);
    const nextWeek = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

    return calendarCache.value.data.events
      .filter(event => {
        const eventDate = eventStart(event.start);
        // An all-day event starts at midnight, so today's would already be
        // "past"; count it from the start of today instead.
        const from = event.start.dateTime ? now : startOfToday;
        return eventDate >= from && eventDate <= nextWeek;
      })
      .sort((a, b) => {
        const dateA = eventStart(a.start);
        const dateB = eventStart(b.start);
        return dateA.getTime() - dateB.getTime();
      })
      .slice(0, 5); // Show next 5 events
  });

  const todaysEvents = computed(() => {
    if (!calendarCache.value?.data.events) return [];

    const today = new Date(clock.value);
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate());

    // Overlap, not just "starts today", so multi-day events show on every day
    return calendarCache.value.data.events
      .filter(event => isOnDay(event, startOfDay))
      .sort((a, b) => {
        const dateA = eventStart(a.start);
        const dateB = eventStart(b.start);
        return dateA.getTime() - dateB.getTime();
      });
  });

  const tomorrowsEvents = computed(() => {
    if (!calendarCache.value?.data.events) return [];

    const today = new Date(clock.value);
    const startOfDay = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1);

    return calendarCache.value.data.events
      .filter(event => isOnDay(event, startOfDay))
      .sort((a, b) => {
        const dateA = eventStart(a.start);
        const dateB = eventStart(b.start);
        return dateA.getTime() - dateB.getTime();
      });
  });

  // Actions
  const initiateGoogleAuth = (): string => {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;

    if (!clientId) {
      const errorMsg = 'Google Client ID not configured';
      console.error(errorMsg);
      throw new Error(errorMsg);
    }

    const redirectUri = `${window.location.origin}/auth/google/callback`;

    const scope =
      'https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email';

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', scope);
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent');

    return authUrl.toString();
  };

  const initiateMicrosoftAuth = (extraScopes: string[] = []): string => {
    const clientId = import.meta.env.VITE_MICROSOFT_CLIENT_ID;

    if (!clientId) {
      const errorMsg = 'Microsoft Client ID not configured';
      console.error(errorMsg);
      throw new Error(errorMsg);
    }

    // Checked when Microsoft sends the browser back, so a sign-in that this
    // page did not start is refused.
    const state = crypto.randomUUID();
    sessionStorage.setItem(MICROSOFT_OAUTH_STATE_KEY, state);

    const tenant = import.meta.env.VITE_MICROSOFT_TENANT_ID || 'common';
    const authUrl = new URL(`https://login.microsoftonline.com/${tenant}/oauth2/v2.0/authorize`);
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', `${window.location.origin}/auth/microsoft/callback`);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('response_mode', 'query');
    // Ask again for what was already allowed, or the new sign-in would lose it
    const alreadyGranted =
      provider.value === 'microsoft' && isSignedIn.value ? (authState.value.scopes ?? []) : [];
    const scopes = new Map<string, string>();
    for (const scope of [...MICROSOFT_BASE_SCOPES, ...alreadyGranted, ...extraScopes]) {
      if (!scopes.has(scopeKey(scope))) scopes.set(scopeKey(scope), scope);
    }
    authUrl.searchParams.set('scope', [...scopes.values()].join(' '));
    authUrl.searchParams.set('state', state);
    if (alreadyGranted.length && authState.value.userInfo?.email) {
      // Adding a permission to the account already in use
      authUrl.searchParams.set('login_hint', authState.value.userInfo.email);
    } else {
      // Offer the account list: the browser may be signed in to a personal
      // account when the work one is wanted.
      authUrl.searchParams.set('prompt', 'select_account');
    }

    return authUrl.toString();
  };

  /** True when `state` is the one the last Microsoft sign-in was started with. Usable once. */
  const consumeMicrosoftAuthState = (state: string | undefined): boolean => {
    const expected = sessionStorage.getItem(MICROSOFT_OAUTH_STATE_KEY);
    sessionStorage.removeItem(MICROSOFT_OAUTH_STATE_KEY);
    return !!expected && expected === state;
  };

  const handleAuthCallback = async (code: string, authProvider: CalendarProvider = 'google') => {
    authLoading.value = true;
    error.value = '';

    try {
      const response = await fetch(`/.netlify/functions/${authProvider}-auth`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ code }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || 'Authentication failed');
      }

      const authData = await response.json();

      // Events cached from another account must not show under this one
      clearCache();
      lastLoadAttempt = 0;

      authState.value = {
        provider: authProvider,
        accessToken: authData.access_token,
        refreshToken: authData.refresh_token,
        expiresAt: Date.now() + authData.expires_in * 1000,
        scopes: parseScopes(authData.scope),
        userInfo: authData.userInfo,
      };

      saveAuthState();

      return authData;
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Authentication failed';
      throw err;
    } finally {
      authLoading.value = false;
    }
  };

  const refreshAccessToken = async () => {
    if (!authState.value.refreshToken) {
      throw new Error('No refresh token available');
    }

    try {
      const response = await fetch(`/.netlify/functions/${provider.value}-refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          refreshToken: authState.value.refreshToken,
        }),
      });

      if (response.status === 401) {
        throw new SignInExpiredError();
      }
      if (!response.ok) {
        throw new Error('Failed to refresh token');
      }

      const tokenData = await response.json();

      authState.value.accessToken = tokenData.access_token;
      authState.value.expiresAt = Date.now() + tokenData.expires_in * 1000;
      // Microsoft sends a new refresh token each time and retires the old one
      if (tokenData.refresh_token) authState.value.refreshToken = tokenData.refresh_token;
      const scopes = parseScopes(tokenData.scope);
      if (scopes) authState.value.scopes = scopes;

      saveAuthState();

      return tokenData;
    } catch (err) {
      // Sign out only when the provider rejected the refresh token. A network
      // blip or outage keeps the sign-in so the next refresh can try again.
      if (err instanceof SignInExpiredError) logout();
      throw err;
    }
  };

  /** A usable access token, refreshed first when the current one has expired. */
  const getAccessToken = async (): Promise<string> => {
    if (!hasValidAccessToken()) {
      if (!authState.value.refreshToken) throw new Error('Not authenticated');
      // One refresh at a time: several widgets ask at once, and Microsoft
      // retires a refresh token once it has been used.
      refreshInFlight ??= refreshAccessToken().finally(() => {
        refreshInFlight = null;
      });
      await refreshInFlight;
    }
    return authState.value.accessToken as string;
  };

  const fetchCalendarEvents = async (): Promise<CalendarData> => {
    const accessToken = await getAccessToken();

    const response = await fetch(`/.netlify/functions/${EVENTS_FUNCTIONS[provider.value]}`, {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
    }

    return response.json();
  };

  const loadCalendar = async (forceRefresh = false) => {
    // Initialize from storage if needed
    if (!calendarCache.value && !authState.value.accessToken) {
      initializeFromStorage();
    }

    // Nothing to load until the user connects a calendar
    if (!isSignedIn.value) return null;

    // Return cached data if valid and not forced refresh.
    // Date.now(), not the computed: that only re-evaluates when the cache changes.
    if (!forceRefresh && calendarCache.value && Date.now() < calendarCache.value.expiresAt) {
      return calendarCache.value.data;
    }

    // Automatic reloads back off after a failure; a forced one always goes
    if (!forceRefresh && Date.now() - lastLoadAttempt < RETRY_DELAY) {
      return calendarCache.value?.data ?? null;
    }
    lastLoadAttempt = Date.now();

    loading.value = true;
    error.value = '';

    try {
      const calendarData = await fetchCalendarEvents();

      // Cache calendar data in both memory and localStorage
      const calendarEntry: CacheEntry<CalendarData> = {
        data: calendarData,
        timestamp: Date.now(),
        expiresAt: Date.now() + CALENDAR_CACHE_DURATION,
      };

      calendarCache.value = calendarEntry;
      CacheStorage.set(CALENDAR_CACHE_KEY, calendarEntry);

      error.value = '';
      return calendarData;
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to fetch calendar data';
      throw err;
    } finally {
      loading.value = false;
    }
  };

  /** `extraScopes`: more Microsoft Graph permissions to ask for, on top of those already allowed. */
  const signIn = (authProvider: CalendarProvider, extraScopes: string[] = []) => {
    try {
      const authUrl =
        authProvider === 'microsoft' ? initiateMicrosoftAuth(extraScopes) : initiateGoogleAuth();
      window.location.href = authUrl;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to initiate authentication';
      console.error('Error starting sign-in:', errorMsg);
      error.value = errorMsg;
    }
  };

  const logout = () => {
    authState.value = {
      accessToken: null,
      refreshToken: null,
      expiresAt: null,
      userInfo: null,
    };
    calendarCache.value = null;

    CacheStorage.remove(AUTH_CACHE_KEY);
    CacheStorage.remove(CALENDAR_CACHE_KEY);
  };

  const refresh = () => {
    return loadCalendar(true);
  };

  const clearCache = () => {
    calendarCache.value = null;
    CacheStorage.remove(CALENDAR_CACHE_KEY);
  };

  return {
    // State
    loading,
    error,
    authLoading,
    authState,
    calendarCache,

    // Computed
    isCalendarCacheValid,
    isAuthenticated,
    isSignedIn,
    provider,
    providerLabel,
    availableProviders,
    upcomingEvents,
    todaysEvents,
    tomorrowsEvents,

    // Actions
    loadCalendar,
    signIn,
    hasScopes,
    getAccessToken,
    handleAuthCallback,
    consumeMicrosoftAuthState,
    logout,
    refresh,
    clearCache,
    initializeFromStorage,
  };
});
