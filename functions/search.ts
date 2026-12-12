import { Handler } from '@netlify/functions';
import { isCrossSiteRequest } from '../server/guard';
import { search } from '../server/search';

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

  if (event.httpMethod === 'GET' || !event.body) {
    return {
      statusCode: 400,
      body: JSON.stringify({ error: 'Bad request' }),
    };
  }

  try {
    const body = JSON.parse(event.body);
    const { query, localDate } = body;
    // Only accept a plain YYYY-MM-DD date; it goes into the model prompt
    const safeLocalDate =
      typeof localDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(localDate)
        ? localDate
        : undefined;

    if (!query) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Query is required' }),
      };
    }

    // Each search is a paid model call; keep the prompt a sane size
    if (typeof query !== 'string' || query.length > 500) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ error: 'Query is too long' }),
      };
    }

    const result = await search(query, safeLocalDate);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify(result),
    };
  } catch (error) {
    console.error('Error:', error);

    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ error: 'An error occurred while processing the search request' }),
    };
  }
};

export { handler };
