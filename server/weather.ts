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

export const getWeather = async (lat: number, lon: number): Promise<WeatherData> => {
  const API_KEY = process.env.VISUAL_CROSSING_API_KEY;

  if (!API_KEY) {
    throw new Error('Visual Crossing API key not found');
  }

  try {
    // Visual Crossing API uses lat,lon format
    const location = `${lat},${lon}`;
    const response = await fetch(
      `https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline/${location}?unitGroup=metric&include=current,hours&key=${API_KEY}&contentType=json`
    );

    if (!response.ok) {
      throw new Error(`Weather API Error: ${response.status}`);
    }

    const data = await response.json();

    // Visual Crossing API response structure
    const currentConditions = data.currentConditions;

    // Process hourly forecast for next 24 hours.
    // Pick hours by their absolute timestamp (datetimeEpoch), never by the
    // server's clock: the API's days and hours are in the location's local
    // time, while this function runs in UTC, so indexing by the server's hour
    // returned temperatures several hours off from the labels.
    const hourlyForecast: HourlyForecast[] = [];
    const HOUR_MS = 60 * 60 * 1000;
    const nowMs = Date.now();
    for (const day of (data.days || []).slice(0, 3)) {
      for (const hour of day.hours || []) {
        const startMs = hour.datetimeEpoch * 1000;
        // Skip hours that have fully passed; keep the one in progress
        if (startMs + HOUR_MS <= nowMs) continue;
        if (hourlyForecast.length >= 24) break;

        hourlyForecast.push({
          time: new Date(startMs).toISOString(),
          temperature: Math.round(hour.temp),
          description: hour.conditions,
          icon: hour.icon,
          humidity: hour.humidity,
          windSpeed: hour.windspeed,
          precipitationProbability: hour.precipprob || 0,
        });
      }
    }

    return {
      location: data.resolvedAddress,
      temperature: Math.round(currentConditions.temp),
      description: currentConditions.conditions,
      icon: currentConditions.icon,
      humidity: currentConditions.humidity,
      windSpeed: currentConditions.windspeed,
      feelsLike: Math.round(currentConditions.feelslike),
      hourlyForecast,
    };
  } catch (error) {
    console.error('Weather API Error:', error);
    throw error;
  }
};
