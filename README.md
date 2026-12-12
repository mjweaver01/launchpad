# Launchpad

[![Netlify Status](https://api.netlify.com/api/v1/badges/d89362ee-6443-467b-a559-2514ac3dd717/deploy-status)](https://app.netlify.com/projects/mw-launchpad/deploys)

A personal dashboard built with Vue 3 and Netlify Functions. Widgets can be shown, hidden, reordered, resized and duplicated.

## Widgets

- Time: digital, flip or analog clock
- Weather: current conditions, hourly forecast and a map of your location
- News: US top headlines by category
- Calendar: today, tomorrow and the coming week from Google Calendar or a Microsoft (Outlook / Teams) calendar
- Tasks: a to-do list kept in the browser
- AI Search: answers from a web search through the OpenAI API
- Water Reminder: a daily drinking schedule based on your weight
- Next Meeting: the meeting you are in or the next one, with a button to join its Teams or Meet call
- Messages: recent Teams chats, unread ones marked
- Mail: unread count and the latest messages in the Outlook inbox
- Microsoft To Do: open tasks from your default list, which you can add to and tick off
- Status: the status Teams is showing for you

- Markets: prices and the day's change for stocks, funds, indexes and crypto
- Scores: live scores, finals and start times for one league
- Packages: saved tracking numbers, each linking to its carrier's tracking page (no live status)
- Commute: travel time to a saved place right now, with traffic
- GitHub: pull requests waiting for your review, and your own
- Focus Timer: a Pomodoro timer with short and long breaks
- Now Playing: what your Spotify account is playing
- Photo Frame: a slideshow of photos picked from the device
- Verse: a Bible verse for the day

Everything from Next Meeting down starts hidden; switch widgets on under Widgets on the dashboard. Messages, Mail, Microsoft To Do and Status need a Microsoft account.

Markets and Scores read Yahoo Finance and ESPN feeds that need no key but are not official APIs, so they can stop working without notice. Verse picks the day's verse from a fixed list of well-known references and loads its text from bible-api.com (or from Crossway's API for the ESV). GitHub asks for a personal access token, which is kept in the browser. Photo Frame keeps its photos in the browser too.

Full screen mode shows the visible widgets without the header and keeps the screen awake, for a phone or tablet left on a stand. The theme can switch between light, dark and a red-filtered night mode by time of day or by sunrise and sunset.

## Setup

Requires Node 24.22.1 (see `.nvmrc`).

```bash
nvm use
npm install
cp env.example .env
npm run d
```

The app runs at http://localhost:7410.

## Environment variables

Each widget needs its own keys in `.env`. A widget without its keys shows an error; the others keep working.

| Variable | Used by |
| --- | --- |
| `VISUAL_CROSSING_API_KEY` | Weather |
| `NEWS_API_KEY` | News |
| `OPENAI_API_KEY` | AI Search |
| `OPENAI_MODEL` | AI Search. Optional, defaults to `gpt-4o-mini` |
| `VITE_GOOGLE_MAPS_API_KEY` | Weather map and place names. Without it there is no map, and place names come from free geocoders. Also Commute, which needs the Routes API switched on for the key |
| `ESV_API_KEY` | Verse, for the ESV translation only. A free key from [api.esv.org](https://api.esv.org) for personal, non-commercial use; the other translations need no key |
| `VITE_SPOTIFY_CLIENT_ID` | Now Playing. The client ID of an app from the [Spotify developer dashboard](https://developer.spotify.com/dashboard) with the redirect URI `https://<your-site>/auth/spotify/callback`. Spotify does not accept `localhost`: for local use register `http://127.0.0.1:7410/auth/spotify/callback` and open the app at that address |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `VITE_GOOGLE_CLIENT_ID` | Calendar sign-in with Google. The two client ID variables hold the same value |
| `MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`, `VITE_MICROSOFT_CLIENT_ID` | Calendar sign-in with Microsoft (see below). The two client ID variables hold the same value |
| `VITE_MICROSOFT_TENANT_ID` | Optional, defaults to `common`. Set it to the directory (tenant) ID when the app is registered for one organization only |

The Calendar widget shows a sign-in button for each provider that has a client ID. One account is connected at a time.

### Microsoft sign-in

Register an app in the [Microsoft Entra admin center](https://entra.microsoft.com) under App registrations:

1. Add a **Web** redirect URI for each place the app runs: `http://localhost:7410/auth/microsoft/callback` and `https://<your-site>/auth/microsoft/callback`.
2. Under API permissions, add the delegated Microsoft Graph permissions `User.Read`, `Calendars.Read` and `offline_access`.
   The Messages, Mail, Microsoft To Do and Status widgets each ask for one more when first used: `Chat.Read`, `Mail.Read`, `Tasks.ReadWrite` and `Presence.Read`. Add the ones you want here too.
3. Under Certificates & secrets, create a client secret. Its value is `MICROSOFT_CLIENT_SECRET`; the Application (client) ID goes in the other two variables.

A work account can only sign in if its organization allows the app. Registering the app inside the work tenant (single tenant, with `VITE_MICROSOFT_TENANT_ID` set to that tenant's ID) is the most likely to work; an app registered elsewhere usually needs an administrator's approval.

## Scripts

| Command | What it does |
| --- | --- |
| `npm run d` | Start the app and its functions locally on port 7410 |
| `npm run build` | Build for production into `dist/` |
| `npm run typecheck` | Type-check with `vue-tsc` |
| `npm run format` | Format `src/` with Prettier |
