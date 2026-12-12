import type { Handler } from '@netlify/functions';
import { isMicrosoftConfigured, requestMicrosoftTokens } from '../server/microsoft';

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
    const { code } = JSON.parse(event.body || '{}');

    if (!code) {
      return {
        statusCode: 400,
        body: JSON.stringify({ error: 'Authorization code is required' }),
      };
    }

    const tokens = await requestMicrosoftTokens({
      code,
      redirectUri: `${new URL(event.headers.origin || 'http://localhost:7410').origin}/auth/microsoft/callback`,
    });

    const profileResponse = await fetch(
      'https://graph.microsoft.com/v1.0/me?$select=id,displayName,mail,userPrincipalName',
      { headers: { Authorization: `Bearer ${tokens.access_token}` } }
    );
    if (!profileResponse.ok) {
      throw new Error(`Could not read the Microsoft profile (HTTP ${profileResponse.status})`);
    }
    const profile = await profileResponse.json();

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        access_token: tokens.access_token,
        refresh_token: tokens.refresh_token,
        expires_in: tokens.expires_in || 3600,
        scope: tokens.scope,
        userInfo: {
          id: profile.id,
          email: profile.mail || profile.userPrincipalName,
          name: profile.displayName || profile.mail || profile.userPrincipalName,
        },
      }),
    };
  } catch (error) {
    console.error('Microsoft auth error:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: 'Authentication failed',
        details: error instanceof Error ? error.message : 'Unknown error',
      }),
    };
  }
};
