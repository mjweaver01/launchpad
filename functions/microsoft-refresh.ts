import type { Handler } from '@netlify/functions';
import {
  isMicrosoftConfigured,
  requestMicrosoftTokens,
  MicrosoftGrantError,
} from '../server/microsoft';

export const handler: Handler = async event => {
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      body: JSON.stringify({ error: 'Method not allowed' }),
    };
  }

  if (!isMicrosoftConfigured()) {
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: 'Microsoft OAuth credentials not configured',
      }),
    };
  }

  try {
    const { refreshToken } = JSON.parse(event.body || '{}');

    if (!refreshToken) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: 'Refresh token is required' }),
      };
    }

    const tokens = await requestMicrosoftTokens({ refreshToken });

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        access_token: tokens.access_token,
        // Microsoft replaces the refresh token on every use; the caller has to
        // keep the new one.
        refresh_token: tokens.refresh_token,
        expires_in: tokens.expires_in || 3600,
        scope: tokens.scope,
      }),
    };
  } catch (error) {
    console.error('Microsoft token refresh error:', error);
    // A refused grant means the refresh token was revoked or expired, so the
    // user must sign in again. Anything else (network, outage) may be temporary.
    return {
      statusCode: error instanceof MicrosoftGrantError ? 401 : 500,
      body: JSON.stringify({
        error: 'Token refresh failed',
        details: error instanceof Error ? error.message : 'Unknown error',
      }),
    };
  }
};
