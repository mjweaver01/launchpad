import { eventStart, eventEnd } from '@/utils/date';
import { useNow } from '@/composables/useNow';
import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import type { CalendarData, CalendarEvent, GoogleAuthState, CacheEntry } from './types';
import { CALENDAR_CACHE_DURATION } from './types';
import { CacheStorage } from './storage';

const CALENDAR_CACHE_KEY = 'calendar_data';
const GOOGLE_AUTH_CACHE_KEY = 'google_auth_state';
// The sign-in is kept for a year: the refresh token outlives the one-hour
// access token, and storage drops entries once they expire.
const AUTH_STORAGE_DURATION = 365 * 24 * 60 * 60 * 1000;
// After a failed load, wait this long before trying again on our own
const RETRY_DELAY = 5 * 60 * 1000;

/** Google rejected the refresh token: the user has to sign in again. */
class SignInExpiredError extends Error {
  constructor() {
    super('Calendar sign-in expired. Please connect again.');
  }
}

export const useCalendarStore = defineStore('calendar', () => {
  // State
  const calendarCache = ref<CacheEntry<CalendarData> | null>(null);
  const authState = ref<GoogleAuthState>({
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

  // Initialize from localStorage on store creation
  const initializeFromStorage = () => {
    const storedCalendar = CacheStorage.get<CalendarData>(CALENDAR_CACHE_KEY);
    const storedAuthEntry = CacheStorage.get<GoogleAuthState>(GOOGLE_AUTH_CACHE_KEY);

    if (storedCalendar) {
      calendarCache.value = storedCalendar;
    }

    if (storedAuthEntry) {
      authState.value = storedAuthEntry.data;
    }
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
    console.log('initiateGoogleAuth called');
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    console.log('Client ID from env:', clientId);

    if (!clientId) {
      const errorMsg = 'Google Client ID not configured';
      console.error(errorMsg);
      throw new Error(errorMsg);
    }

    const redirectUri = `${window.location.origin}/auth/google/callback`;
    console.log('Redirect URI:', redirectUri);

    const scope =
      'https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/userinfo.profile https://www.googleapis.com/auth/userinfo.email';

    const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    authUrl.searchParams.set('client_id', clientId);
    authUrl.searchParams.set('redirect_uri', redirectUri);
    authUrl.searchParams.set('response_type', 'code');
    authUrl.searchParams.set('scope', scope);
    authUrl.searchParams.set('access_type', 'offline');
    authUrl.searchParams.set('prompt', 'consent');

    console.log('Auth URL constructed:', authUrl.toString());
    return authUrl.toString();
  };

  const handleAuthCallback = async (code: string) => {
    authLoading.value = true;
    error.value = '';

    try {
      const response = await fetch('/.netlify/functions/google-auth', {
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

      authState.value = {
        accessToken: authData.access_token,
        refreshToken: authData.refresh_token,
        expiresAt: Date.now() + authData.expires_in * 1000,
        userInfo: authData.userInfo,
      };

      // Save auth state to localStorage
      const authEntry: CacheEntry<GoogleAuthState> = {
        data: authState.value,
        timestamp: Date.now(),
        expiresAt: Date.now() + AUTH_STORAGE_DURATION,
      };
      CacheStorage.set(GOOGLE_AUTH_CACHE_KEY, authEntry);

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
      const response = await fetch('/.netlify/functions/google-refresh', {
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

      // Update localStorage
      const updatedAuthEntry: CacheEntry<GoogleAuthState> = {
        data: authState.value,
        timestamp: Date.now(),
        expiresAt: Date.now() + AUTH_STORAGE_DURATION,
      };
      CacheStorage.set(GOOGLE_AUTH_CACHE_KEY, updatedAuthEntry);

      return tokenData;
    } catch (err) {
      // Sign out only when Google rejected the refresh token. A network
      // blip or outage keeps the sign-in so the next refresh can try again.
      if (err instanceof SignInExpiredError) logout();
      throw err;
    }
  };

  const fetchCalendarEvents = async (): Promise<CalendarData> => {
    if (!hasValidAccessToken()) {
      // Try to refresh token if we have one
      if (authState.value.refreshToken) {
        await refreshAccessToken();
      } else {
        throw new Error('Not authenticated');
      }
    }

    const response = await fetch('/.netlify/functions/calendar-events', {
      headers: {
        Authorization: `Bearer ${authState.value.accessToken}`,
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

  const signInWithGoogle = () => {
    try {
      console.log('signInWithGoogle called');
      const authUrl = initiateGoogleAuth();
      console.log('About to redirect to:', authUrl);
      window.location.href = authUrl;
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : 'Failed to initiate authentication';
      console.error('Error in signInWithGoogle:', errorMsg);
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

    CacheStorage.remove(GOOGLE_AUTH_CACHE_KEY);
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
    upcomingEvents,
    todaysEvents,
    tomorrowsEvents,

    // Actions
    loadCalendar,
    signInWithGoogle,
    handleAuthCallback,
    logout,
    refresh,
    clearCache,
    initializeFromStorage,
  };
});
