import type { Handler } from '@netlify/functions';
import { json, refuseUnlessOwnGet } from '../server/respond';

/**
 * The text of a Bible passage in the English Standard Version, from Crossway's
 * ESV API (api.esv.org). The ESV is copyrighted, so unlike the public-domain
 * translations it needs an API key, which stays on the server.
 */
// "John 3:16", "1 Corinthians 13:4-7", "Psalm 23:1-3"
const REFERENCE = /^[1-3]? ?[A-Za-z]+(?: [A-Za-z]+)* \d{1,3}:\d{1,3}(?:-\d{1,3})?$/;

export const handler: Handler = async event => {
  const refusal = refuseUnlessOwnGet(event);
  if (refusal) return refusal;

  const apiKey = process.env.ESV_API_KEY;
  if (!apiKey) return json(500, { error: 'ESV API key not configured' });

  const reference = (event.queryStringParameters?.q || '').trim();
  if (!REFERENCE.test(reference)) return json(400, { error: 'Give a reference like "John 3:16"' });

  try {
    const query = new URLSearchParams({
      q: reference,
      'include-passage-references': 'false',
      'include-verse-numbers': 'false',
      'include-first-verse-numbers': 'false',
      'include-footnotes': 'false',
      'include-headings': 'false',
      'include-short-copyright': 'false',
    });
    const response = await fetch(`https://api.esv.org/v3/passage/text/?${query}`, {
      headers: { Authorization: `Token ${apiKey}` },
    });
    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      console.error('ESV API error:', response.status, data?.detail);
      return json(502, {
        error:
          response.status === 401 || response.status === 403
            ? 'The ESV API key was rejected'
            : data?.detail || `ESV API error (HTTP ${response.status})`,
      });
    }

    const text = (data.passages?.[0] ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return json(404, { error: 'No text found for this reference' });

    return json(200, { reference: data.canonical || reference, text });
  } catch (error) {
    console.error('ESV function error:', error);
    return json(500, { error: 'Failed to fetch the verse' });
  }
};
