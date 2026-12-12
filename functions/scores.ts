import type { Handler } from '@netlify/functions';
import { json, refuseUnlessOwnGet } from '../server/respond';

/**
 * Today's games for a league, from ESPN's public scoreboard feed. It needs no
 * key but is not a documented API, so it can change or stop without notice.
 */
const LEAGUES: Record<string, string> = {
  nfl: 'football/nfl',
  nba: 'basketball/nba',
  mlb: 'baseball/mlb',
  nhl: 'hockey/nhl',
  wnba: 'basketball/wnba',
  ncaaf: 'football/college-football',
  ncaam: 'basketball/mens-college-basketball',
  mls: 'soccer/usa.1',
  epl: 'soccer/eng.1',
};

interface EspnScoreboard {
  events?: Array<{
    id: string;
    date: string;
    status?: { type?: { state?: string; shortDetail?: string } };
    competitions?: Array<{
      broadcasts?: Array<{ names?: string[] }>;
      competitors?: Array<{
        homeAway?: string;
        score?: string;
        winner?: boolean;
        team?: { abbreviation?: string; shortDisplayName?: string; logo?: string };
      }>;
    }>;
  }>;
}

export const handler: Handler = async event => {
  const refusal = refuseUnlessOwnGet(event);
  if (refusal) return refusal;

  const league = (event.queryStringParameters?.league || '').toLowerCase();
  const path = LEAGUES[league];
  if (!path)
    return json(400, { error: `Unknown league. One of: ${Object.keys(LEAGUES).join(', ')}` });

  try {
    const response = await fetch(
      `https://site.api.espn.com/apis/site/v2/sports/${path}/scoreboard`
    );
    if (!response.ok)
      return json(502, { error: `Scores are unavailable (HTTP ${response.status})` });
    const data = (await response.json()) as EspnScoreboard;

    const games = (data.events ?? []).map(game => {
      const competition = game.competitions?.[0];
      const state = game.status?.type?.state;
      // Away team first, as scores are usually written
      const teams = [...(competition?.competitors ?? [])]
        .sort(a => (a.homeAway === 'away' ? -1 : 1))
        .map(side => ({
          abbreviation: side.team?.abbreviation ?? '',
          name: side.team?.shortDisplayName ?? side.team?.abbreviation ?? '',
          logo: side.team?.logo,
          score: state === 'pre' ? null : (side.score ?? null),
          winner: side.winner === true,
        }));
      return {
        id: game.id,
        start: game.date,
        /** pre: not started, in: under way, post: finished */
        state: state === 'in' || state === 'post' ? state : 'pre',
        /** "Final", "Q3 4:12", "12/14 - 1:00 PM EST"… */
        detail: game.status?.type?.shortDetail ?? '',
        broadcast: competition?.broadcasts?.[0]?.names?.[0],
        teams,
      };
    });

    return json(200, { league, games });
  } catch (error) {
    console.error('Scores function error:', error);
    return json(500, { error: 'Failed to fetch scores' });
  }
};
