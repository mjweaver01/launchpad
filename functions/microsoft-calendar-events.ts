import type { Handler } from '@netlify/functions';

interface GraphDateTime {
  dateTime: string;
  timeZone: string;
}

interface GraphEvent {
  id: string;
  subject?: string;
  bodyPreview?: string;
  start: GraphDateTime;
  end: GraphDateTime;
  isAllDay?: boolean;
  isCancelled?: boolean;
  location?: { displayName?: string };
  webLink?: string;
  createdDateTime?: string;
  lastModifiedDateTime?: string;
  organizer?: { emailAddress?: { address?: string; name?: string } };
  onlineMeeting?: { joinUrl?: string } | null;
}

/**
 * Graph gives "2026-12-14T15:00:00.0000000" in UTC with no offset. Returned
 * here in the shape Google Calendar uses: a full timestamp for a timed event,
 * a bare date for an all-day one.
 */
const toEventTime = (value: GraphDateTime, isAllDay?: boolean) =>
  isAllDay
    ? { date: value.dateTime.slice(0, 10) }
    : { dateTime: `${value.dateTime.replace(/\.\d+$/, '')}Z`, timeZone: 'UTC' };

export const handler: Handler = async event => {
  if (event.httpMethod !== 'GET') {
    return {
      statusCode: 405,
      body: JSON.stringify({ error: 'Method not allowed' }),
    };
  }

  const authHeader = event.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return {
      statusCode: 401,
      body: JSON.stringify({ error: 'Authorization header required' }),
    };
  }

  try {
    // Events for the next week
    const start = new Date();
    const end = new Date();
    end.setDate(end.getDate() + 7);

    const url = new URL('https://graph.microsoft.com/v1.0/me/calendarView');
    url.searchParams.set('startDateTime', start.toISOString());
    url.searchParams.set('endDateTime', end.toISOString());
    url.searchParams.set('$orderby', 'start/dateTime');
    url.searchParams.set('$top', '50');
    url.searchParams.set(
      '$select',
      'id,subject,bodyPreview,start,end,isAllDay,isCancelled,location,webLink,createdDateTime,lastModifiedDateTime,organizer,onlineMeeting'
    );

    const response = await fetch(url, {
      headers: {
        Authorization: authHeader,
        Prefer: 'outlook.timezone="UTC"',
      },
    });

    if (!response.ok) {
      const details = await response.text();
      console.error('Microsoft calendar error:', response.status, details);
      return {
        statusCode: response.status === 401 || response.status === 403 ? response.status : 500,
        body: JSON.stringify({ error: 'Failed to fetch calendar events', details }),
      };
    }

    const data = (await response.json()) as { value?: GraphEvent[] };
    const events = (data.value || []).filter(item => !item.isCancelled);

    return {
      statusCode: 200,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        events: events.map(item => ({
          id: item.id,
          summary: item.subject || 'No Title',
          description: item.bodyPreview,
          start: toEventTime(item.start, item.isAllDay),
          end: toEventTime(item.end, item.isAllDay),
          location: item.location?.displayName || undefined,
          htmlLink: item.webLink,
          joinUrl: item.onlineMeeting?.joinUrl || undefined,
          created: item.createdDateTime,
          updated: item.lastModifiedDateTime,
          creator: item.organizer?.emailAddress?.address
            ? {
                email: item.organizer.emailAddress.address,
                displayName: item.organizer.emailAddress.name,
              }
            : undefined,
          status: 'confirmed',
        })),
      }),
    };
  } catch (error) {
    console.error('Microsoft calendar events error:', error);
    return {
      statusCode: 500,
      body: JSON.stringify({
        error: 'Failed to fetch calendar events',
        details: error instanceof Error ? error.message : 'Unknown error',
      }),
    };
  }
};
