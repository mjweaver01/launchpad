/** Shared pieces of the Microsoft sign-in used by the microsoft-* functions. */

const CLIENT_ID = process.env.MICROSOFT_CLIENT_ID;
const CLIENT_SECRET = process.env.MICROSOFT_CLIENT_SECRET;
// "common" accepts any work, school or personal account. An app registered for
// one organization only has to use that organization's tenant ID instead.
const TENANT = process.env.VITE_MICROSOFT_TENANT_ID || 'common';

export const isMicrosoftConfigured = () => !!(CLIENT_ID && CLIENT_SECRET);

export interface MicrosoftTokens {
  access_token: string;
  refresh_token?: string;
  expires_in: number;
  /** Space-separated permissions the token carries. */
  scope?: string;
}

/** Microsoft refused the grant: the code or refresh token is no longer usable. */
export class MicrosoftGrantError extends Error {}

/**
 * Trade an authorization code or a refresh token for an access token.
 * No scope is sent: the token then covers everything the user has allowed,
 * which grows as widgets ask for more.
 */
export const requestMicrosoftTokens = async (
  grant: { code: string; redirectUri: string } | { refreshToken: string }
): Promise<MicrosoftTokens> => {
  const body = new URLSearchParams({
    client_id: CLIENT_ID || '',
    client_secret: CLIENT_SECRET || '',
  });
  if ('code' in grant) {
    body.set('grant_type', 'authorization_code');
    body.set('code', grant.code);
    body.set('redirect_uri', grant.redirectUri);
  } else {
    body.set('grant_type', 'refresh_token');
    body.set('refresh_token', grant.refreshToken);
  }

  const response = await fetch(`https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const message = data.error_description || data.error || `HTTP ${response.status}`;
    if (data.error === 'invalid_grant' || data.error === 'interaction_required') {
      throw new MicrosoftGrantError(message);
    }
    throw new Error(message);
  }
  return data as MicrosoftTokens;
};
