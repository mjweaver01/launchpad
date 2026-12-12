# Launchpad

[![Netlify Status](https://api.netlify.com/api/v1/badges/d89362ee-6443-467b-a559-2514ac3dd717/deploy-status)](https://app.netlify.com/projects/mw-launchpad/deploys)

A personal dashboard built with Vue 3 and Netlify Functions. Widgets can be shown, hidden, reordered, resized and duplicated.

## Widgets

- Time: digital, flip or analog clock
- Weather: current conditions, hourly forecast and a map of your location
- News: US top headlines by category
- Calendar: today, tomorrow and the coming week from Google Calendar
- Tasks: a to-do list kept in the browser
- AI Search: answers from a web search through the OpenAI API
- Water Reminder: a daily drinking schedule based on your weight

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
| `VITE_GOOGLE_MAPS_API_KEY` | Weather map and place names. Without it there is no map, and place names come from free geocoders |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `VITE_GOOGLE_CLIENT_ID` | Calendar sign-in. The two client ID variables hold the same value |

## Scripts

| Command | What it does |
| --- | --- |
| `npm run d` | Start the app and its functions locally on port 7410 |
| `npm run build` | Build for production into `dist/` |
| `npm run typecheck` | Type-check with `vue-tsc` |
| `npm run format` | Format `src/` with Prettier |
