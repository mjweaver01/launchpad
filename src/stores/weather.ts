import { defineStore } from 'pinia';
import { ref } from 'vue';
import type { WeatherData, Coordinates, CacheEntry } from './types';
import { CACHE_DURATION, WEATHER_REFRESH_INTERVAL, WEATHER_RETRY_INTERVAL } from './types';
import { CacheStorage } from './storage';
import { createAutoRefresh } from './autoRefresh';

const WEATHER_CACHE_KEY = 'weather_data';
const COORDINATES_CACHE_KEY = 'coordinates_data';

export const useWeatherStore = defineStore('weather', () => {
  // State
  const weatherCache = ref<CacheEntry<WeatherData> | null>(null);
  const coordinatesCache = ref<CacheEntry<Coordinates> | null>(null);

  const loading = ref(false);
  const error = ref('');

  // Initialize from localStorage on store creation
  const initializeFromStorage = () => {
    const storedWeather = CacheStorage.get<WeatherData>(WEATHER_CACHE_KEY);
    const storedCoordinates = CacheStorage.get<Coordinates>(COORDINATES_CACHE_KEY);

    if (storedWeather) {
      weatherCache.value = storedWeather;
    }

    if (storedCoordinates) {
      coordinatesCache.value = storedCoordinates;
    }
  };

  // Freshness checks. Plain functions, not computeds: a computed would hold
  // on to its first answer, since the clock isn't reactive.

  // Weather is fresh for WEATHER_REFRESH_INTERVAL after it was fetched. It is
  // stored for longer (CACHE_DURATION), so there is still something to show
  // while a refresh is under way or failing.
  const isWeatherFresh = () => {
    if (!weatherCache.value) return false;
    return Date.now() - weatherCache.value.timestamp < WEATHER_REFRESH_INTERVAL;
  };

  const isCoordinatesFresh = () => {
    if (!coordinatesCache.value) return false;
    return Date.now() < coordinatesCache.value.expiresAt;
  };

  // Actions
  const getCurrentLocation = (): Promise<GeolocationPosition> => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('Geolocation is not supported by this browser'));
        return;
      }

      navigator.geolocation.getCurrentPosition(
        resolve,
        error => {
          switch (error.code) {
            case error.PERMISSION_DENIED:
              reject(new Error('Location access denied. Please enable location permissions.'));
              break;
            case error.POSITION_UNAVAILABLE:
              reject(new Error('Location information is unavailable.'));
              break;
            case error.TIMEOUT:
              reject(new Error('Location request timed out.'));
              break;
            default:
              reject(new Error('An unknown error occurred while retrieving location.'));
              break;
          }
        },
        {
          timeout: 10000,
          enableHighAccuracy: true,
        }
      );
    });
  };

  const fetchWeatherData = async (lat: number, lon: number): Promise<WeatherData> => {
    const response = await fetch(`/.netlify/functions/weather?lat=${lat}&lon=${lon}`);

    if (!response.ok) {
      const errorData = await response.json();
      throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
    }

    return response.json();
  };

  const loadCoordinates = async (forceRefresh = false): Promise<Coordinates> => {
    // Initialize from storage if needed
    if (!coordinatesCache.value) {
      initializeFromStorage();
    }

    // Return cached coordinates if valid and not forced refresh
    if (!forceRefresh && isCoordinatesFresh() && coordinatesCache.value) {
      return coordinatesCache.value.data;
    }

    const position = await getCurrentLocation();
    const coordinates: Coordinates = {
      lat: position.coords.latitude,
      lon: position.coords.longitude,
    };

    const coordinatesEntry: CacheEntry<Coordinates> = {
      data: coordinates,
      timestamp: Date.now(),
      expiresAt: Date.now() + CACHE_DURATION,
    };

    coordinatesCache.value = coordinatesEntry;
    CacheStorage.set(COORDINATES_CACHE_KEY, coordinatesEntry);

    return coordinates;
  };

  // One request at a time: callers that overlap share the one in flight.
  let inFlight: Promise<WeatherData> | null = null;

  const loadWeather = (forceRefresh = false): Promise<WeatherData> => {
    if (inFlight) return inFlight;
    inFlight = fetchWeather(forceRefresh).finally(() => {
      inFlight = null;
    });
    return inFlight;
  };

  const fetchWeather = async (forceRefresh: boolean): Promise<WeatherData> => {
    // Initialize from storage if needed
    if (!weatherCache.value && !coordinatesCache.value) {
      initializeFromStorage();
    }

    // Return cached data if valid and not forced refresh
    if (!forceRefresh && isWeatherFresh() && weatherCache.value) {
      return weatherCache.value.data;
    }

    // Check if coordinates are cached and valid
    let coordinates: Coordinates;
    if (!forceRefresh && isCoordinatesFresh() && coordinatesCache.value) {
      coordinates = coordinatesCache.value.data;
    } else {
      loading.value = true;
      error.value = '';

      try {
        const position = await getCurrentLocation();
        coordinates = {
          lat: position.coords.latitude,
          lon: position.coords.longitude,
        };

        // Cache coordinates in both memory and localStorage
        const coordinatesEntry: CacheEntry<Coordinates> = {
          data: coordinates,
          timestamp: Date.now(),
          expiresAt: Date.now() + CACHE_DURATION,
        };

        coordinatesCache.value = coordinatesEntry;
        CacheStorage.set(COORDINATES_CACHE_KEY, coordinatesEntry);
      } catch (err) {
        // A refresh that can't get a new position (GPS timeout indoors, say)
        // carries on with the last known one instead of failing.
        if (coordinatesCache.value) {
          coordinates = coordinatesCache.value.data;
        } else {
          error.value = err instanceof Error ? err.message : 'Failed to get location';
          loading.value = false;
          throw err;
        }
      }
    }

    loading.value = true;
    try {
      const weatherData = await fetchWeatherData(coordinates.lat, coordinates.lon);

      // Cache weather data in both memory and localStorage
      const weatherEntry: CacheEntry<WeatherData> = {
        data: weatherData,
        timestamp: Date.now(),
        expiresAt: Date.now() + CACHE_DURATION,
      };

      weatherCache.value = weatherEntry;
      CacheStorage.set(WEATHER_CACHE_KEY, weatherEntry);

      error.value = '';
      return weatherData;
    } catch (err) {
      error.value = err instanceof Error ? err.message : 'Failed to fetch weather data';
      throw err;
    } finally {
      loading.value = false;
    }
  };

  const refresh = () => {
    return loadWeather(true);
  };

  // Automatic refresh, running while at least one weather widget is on screen
  const autoRefresh = createAutoRefresh({
    name: 'Weather',
    isFresh: isWeatherFresh,
    isLoading: () => loading.value,
    refresh: () => loadWeather(),
    retryInterval: WEATHER_RETRY_INTERVAL,
  });

  const clearCache = () => {
    weatherCache.value = null;
    coordinatesCache.value = null;
    CacheStorage.remove(WEATHER_CACHE_KEY);
    CacheStorage.remove(COORDINATES_CACHE_KEY);
  };

  return {
    // State
    loading,
    error,
    weatherCache,
    coordinatesCache,

    // Freshness
    isWeatherFresh,
    isCoordinatesFresh,

    // Actions
    loadCoordinates,
    loadWeather,
    refresh,
    startAutoRefresh: autoRefresh.start,
    stopAutoRefresh: autoRefresh.stop,
    clearCache,
    initializeFromStorage,
  };
});
