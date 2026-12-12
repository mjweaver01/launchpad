import { useCalendarStore } from '../stores/calendar';

/** Microsoft Graph refused or failed a request. */
export class GraphError extends Error {
  constructor(
    public status: number,
    message: string
  ) {
    super(message);
  }
}

/**
 * Call Microsoft Graph as the signed-in Microsoft account. `path` is relative
 * to the v1.0 root, for example "/me/presence". Graph accepts calls straight
 * from the browser, so these do not go through a Netlify function.
 */
export const graphFetch = async <T>(path: string, init: RequestInit = {}): Promise<T> => {
  const accessToken = await useCalendarStore().getAccessToken();

  const response = await fetch(`https://graph.microsoft.com/v1.0${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...init.headers,
    },
  });

  if (!response.ok) {
    const body = await response.json().catch(() => null);
    const reason = body?.error?.message || `HTTP ${response.status}`;
    throw new GraphError(
      response.status,
      response.status === 403 ? `Microsoft did not allow this: ${reason}` : reason
    );
  }

  return response.status === 204 ? (undefined as T) : response.json();
};

/** The signed-in user's directory ID, used to tell their own messages from others'. */
export const getMyId = async (): Promise<string> => {
  const calendarStore = useCalendarStore();
  const known = calendarStore.authState.userInfo?.id;
  if (known) return known;
  const me = await graphFetch<{ id: string }>('/me?$select=id');
  if (calendarStore.authState.userInfo) calendarStore.authState.userInfo.id = me.id;
  return me.id;
};

/** Plain text of a Graph message body, which is HTML for anything typed in Teams. */
export const bodyText = (body?: { content?: string; contentType?: string } | null): string => {
  if (!body?.content) return '';
  const text =
    body.contentType === 'html'
      ? (new DOMParser().parseFromString(body.content, 'text/html').body.textContent ?? '')
      : body.content;
  return text.replace(/\s+/g, ' ').trim();
};
