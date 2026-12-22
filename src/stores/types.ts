// Common types used across stores

export interface CacheEntry<T> {
  data: T;
  timestamp: number;
  expiresAt: number;
}

// Weather types
export interface HourlyForecast {
  time: string; // ISO datetime string
  temperature: number;
  description: string;
  icon: string;
  humidity: number;
  windSpeed: number;
  precipitationProbability: number; // percentage
}

export interface WeatherData {
  location: string;
  temperature: number;
  description: string;
  icon: string;
  humidity: number;
  windSpeed: number;
  feelsLike: number;
  hourlyForecast?: HourlyForecast[]; // next 24 hours
}

export interface Coordinates {
  lat: number;
  lon: number;
}

// Location types
export interface LocationData {
  city: string;
  state: string;
  country: string;
  formattedAddress: string;
  coordinates: Coordinates;
}

// News types
export interface NewsArticle {
  title: string;
  description: string;
  url: string;
  urlToImage: string;
  publishedAt: string;
  source: {
    name: string;
  };
  author: string;
}

export interface NewsResponse {
  articles: NewsArticle[];
  totalResults: number;
}

// Todo types
export interface TodoItem {
  id: string;
  title: string;
  completed: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface TodoData {
  items: TodoItem[];
}

// Search types
export interface SearchResult {
  id: string;
  query: string;
  answer: string;
  sources: SearchSource[];
  timestamp: number;
}

export interface SearchSource {
  title: string;
  url: string;
  snippet: string;
}

export interface SearchHistory {
  results: SearchResult[];
}

// Calendar types
export interface CalendarEvent {
  id: string;
  summary: string;
  description?: string;
  start: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
  end: {
    dateTime?: string;
    date?: string;
    timeZone?: string;
  };
  location?: string;
  htmlLink: string;
  /** Link that joins the event's Teams or Meet call, when it has one. */
  joinUrl?: string;
  created: string;
  updated: string;
  creator?: {
    email: string;
    displayName?: string;
  };
  attendees?: Array<{
    email: string;
    displayName?: string;
    responseStatus: string;
  }>;
  colorId?: string;
  status: string;
}

export interface CalendarData {
  events: CalendarEvent[];
  nextSyncToken?: string;
}

export type CalendarProvider = 'google' | 'microsoft';

export interface CalendarAuthState {
  /** Which account type is signed in. Sign-ins saved before Microsoft was added have none and are Google. */
  provider?: CalendarProvider;
  accessToken: string | null;
  refreshToken: string | null;
  expiresAt: number | null;
  /** Microsoft only: the Graph permissions the user has allowed so far. */
  scopes?: string[];
  userInfo: {
    /** Microsoft only: the user's directory ID. */
    id?: string;
    email: string;
    name: string;
    picture?: string;
  } | null;
}

// Cache duration in milliseconds (1 hour)
export const CACHE_DURATION = 60 * 60 * 1000;
// Weather is fetched again once it is this old (15 minutes). Each fetch costs
// one record of the weather API's daily allowance.
export const WEATHER_REFRESH_INTERVAL = 15 * 60 * 1000;
// After a failed weather fetch, wait this long before trying again (5 minutes)
export const WEATHER_RETRY_INTERVAL = 5 * 60 * 1000;
// After a failed news fetch, wait this long before trying again (15 minutes).
// Longer than weather's: the news API's daily allowance is much smaller.
export const NEWS_RETRY_INTERVAL = 15 * 60 * 1000;
// Todo cache duration - 1 year
export const TODO_CACHE_DURATION = 365 * 24 * 60 * 60 * 1000;
// Search cache duration - shorter since search results can become outdated quickly (30 minutes)
export const SEARCH_CACHE_DURATION = 30 * 60 * 1000;
// Calendar cache duration - shorter since events can change frequently (15 minutes)
export const CALENDAR_CACHE_DURATION = 15 * 60 * 1000;

// Water reminder types
export interface WaterReminder {
  id: string;
  time: string; // HH:MM format
  amount: number; // in ounces
  completed: boolean;
  completedAt?: number; // timestamp when completed
}

export interface WaterReminderSettings {
  weight: number; // in pounds
  dailyGoal: number; // in ounces
  reminderInterval: number; // in hours
  startTime: string; // HH:MM format
  endTime: string; // HH:MM format
}

export interface WaterReminderData {
  settings: WaterReminderSettings;
  reminders: WaterReminder[];
  lastResetDate: string; // YYYY-MM-DD format
}

// Water reminder cache duration - same as todo since it's user-specific data (1 year)
export const WATER_REMINDER_CACHE_DURATION = 365 * 24 * 60 * 60 * 1000;
