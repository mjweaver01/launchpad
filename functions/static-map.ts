import { Handler } from '@netlify/functions';
import { isCrossSiteRequest } from '../server/guard';

// Hide points of interest for a cleaner look, in both themes
const BASE_STYLES = ['feature:poi|visibility:off'];

// Neutral dark styling matched to the app's dark surface colors
const DARK_STYLES = [
  'element:geometry|color:0x1d1e24',
  'element:labels.text.fill|color:0x8b8e99',
  'element:labels.text.stroke|color:0x1d1e24',
  'feature:administrative|element:geometry.stroke|color:0x3a3c46',
  'feature:landscape.natural|element:geometry|color:0x202229',
  'feature:road|element:geometry|color:0x34363f',
  'feature:road|element:geometry.stroke|color:0x1d1e24',
  'feature:road|element:labels.text.fill|color:0x9a9da8',
  'feature:road.highway|element:geometry|color:0x474a56',
  'feature:road.highway|element:geometry.stroke|color:0x2a2c34',
  'feature:transit|element:geometry|color:0x2a2c34',
  'feature:water|element:geometry|color:0x0f1118',
  'feature:water|element:labels.text.fill|color:0x5d6170',
];

const handler: Handler = async (event, context) => {
  const headers = {
    'Content-Type': 'application/json',
  };

  // Only this app's own pages may call this function
  if (isCrossSiteRequest(event)) {
    return {
      statusCode: 403,
      headers,
      body: JSON.stringify({ error: 'Forbidden' }),
    };
  }

  // Handle preflight requests
  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 200,
      headers,
      body: '',
    };
  }

  if (event.httpMethod !== 'GET') {
    return {
      statusCode: 405,
      headers,
      body: JSON.stringify({ error: 'Method not allowed' }),
    };
  }

  try {
    const {
      lat,
      lon,
      zoom = '12',
      size = '400x150',
      theme = 'light',
    } = event.queryStringParameters || {};

    if (!lat || !lon) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Latitude and longitude are required' }),
      };
    }

    const latitude = parseFloat(lat);
    const longitude = parseFloat(lon);

    if (isNaN(latitude) || isNaN(longitude)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Invalid latitude or longitude' }),
      };
    }

    // Get Google Maps API key from environment
    const GOOGLE_MAPS_API_KEY = process.env.VITE_GOOGLE_MAPS_API_KEY;

    if (!GOOGLE_MAPS_API_KEY || GOOGLE_MAPS_API_KEY === 'YOUR_GOOGLE_MAPS_API_KEY') {
      return {
        statusCode: 500,
        headers,
        body: JSON.stringify({ error: 'Google Maps API key not configured' }),
      };
    }

    // Build the Google Maps Static API URL
    const baseUrl = 'https://maps.googleapis.com/maps/api/staticmap';
    const params = new URLSearchParams({
      center: `${latitude},${longitude}`,
      zoom: zoom,
      size: size,
      maptype: 'roadmap',
      markers: `color:red|${latitude},${longitude}`,
      key: GOOGLE_MAPS_API_KEY,
    });
    const styles = theme === 'dark' ? [...BASE_STYLES, ...DARK_STYLES] : BASE_STYLES;
    for (const style of styles) params.append('style', style);

    const mapUrl = `${baseUrl}?${params.toString()}`;

    // Fetch the image from Google Maps
    const response = await fetch(mapUrl);

    if (!response.ok) {
      return {
        statusCode: response.status,
        headers,
        body: JSON.stringify({ error: `Google Maps API error: ${response.statusText}` }),
      };
    }

    // Get the image as a buffer
    const imageBuffer = await response.arrayBuffer();
    const base64Image = Buffer.from(imageBuffer).toString('base64');
    const contentType = response.headers.get('content-type') || 'image/png';

    return {
      statusCode: 200,
      headers: {
        ...headers,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        image: `data:${contentType};base64,${base64Image}`,
        contentType: contentType,
      }),
    };
  } catch (error) {
    console.error('Static map function error:', error);

    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({
        error: error instanceof Error ? error.message : 'An error occurred while fetching map data',
      }),
    };
  }
};

export { handler };
