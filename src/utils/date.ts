/**
 * Today's date (or the given date's) as YYYY-MM-DD in the device's timezone.
 * Not toISOString(), which gives the UTC date and so rolls over hours before
 * or after local midnight.
 */
export const localDateKey = (date: Date = new Date()): string => {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
};

/**
 * Parse a bare YYYY-MM-DD date as midnight in the device's timezone.
 * new Date('2026-12-13') would be midnight UTC, which is the previous
 * evening in the Americas.
 */
export const parseLocalDate = (dateStr: string): Date => {
  const [y, m, d] = dateStr.split('-').map(Number);
  return new Date(y, m - 1, d);
};

/**
 * Start of a calendar event as a Date. Timed events carry a full timestamp;
 * all-day events carry a bare date, which means that day locally.
 */
export const eventStart = (start: { dateTime?: string; date?: string }): Date => {
  if (start.dateTime) return new Date(start.dateTime);
  if (start.date) return parseLocalDate(start.date);
  return new Date(NaN);
};

/**
 * End of a calendar event as a Date. For all-day events the calendar gives the day
 * after the last day, so this is the first moment the event is over.
 */
export const eventEnd = (event: {
  start: { dateTime?: string; date?: string };
  end: { dateTime?: string; date?: string };
}): Date => {
  if (event.end.dateTime) return new Date(event.end.dateTime);
  if (event.end.date) return parseLocalDate(event.end.date);
  // No end given: a timed event ends when it starts, an all-day one a day later
  const start = eventStart(event.start);
  if (event.start.date) start.setDate(start.getDate() + 1);
  return start;
};

/**
 * How long ago a timestamp was, in a few characters: "now", "12m", "3h",
 * then the date ("Dec 3") from a day on.
 */
export const timeAgo = (iso: string, now: number = Date.now()): string => {
  const then = new Date(iso);
  const minutes = Math.floor((now - then.getTime()) / 60_000);
  if (Number.isNaN(minutes)) return '';
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)}h`;
  return then.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
};
