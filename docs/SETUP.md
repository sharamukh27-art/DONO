# Setup and deployment

[Back to the README](../README.md)

## Requirements

Node.js 22 or newer.

## Run locally

```bash
git clone https://github.com/sharamukh27-art/DONO.git
cd DONO
npm install
npm run dev
```

Open http://localhost:3000. Without a backend, two modes are available:

| Mode | What it does |
| --- | --- |
| **Try it alone** | The full journey with Mira, a clearly labelled simulated partner |
| **Bring someone** | A shared session between two windows of the same browser. Keep both visible |

## Connect two devices with Supabase

1. Create a Supabase project.
2. In the SQL Editor, run `supabase/migrations/0001_dono.sql`, then `0002_realtime_storage.sql`.
3. Enable anonymous sign-ins under Authentication.
4. Turn off public access under Realtime settings, so only private channels are accepted.
5. Copy `.env.example` to `.env.local` and fill it in.

| Variable | Where it is used | Secret |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Browser and server | No |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Browser and server | No |
| `SUPABASE_SERVICE_ROLE_KEY` | Cleanup route only | **Yes** |
| `CRON_SECRET` | Cleanup route only | **Yes** |

Browsers only allow microphone access over HTTPS or on localhost.

## Deploy to Netlify

Import the repository. `netlify.toml` supplies the build settings. Add the variables above under environment
variables, then trigger a new deploy, because public variables are read at build time.
`netlify/functions/cleanup.mjs` calls the cleanup route daily to remove expired sessions and voice notes.

Vercel also works, and `vercel.json` provides the equivalent schedule.

## Add filmed doors (optional)

Place clips in `raw/` as `door-1.mp4` to `door-6.mp4`, with optional portrait versions named `door-1.mobile.mp4`,
then run `npm run frames` (requires ffmpeg). Any door without a clip keeps its 3D version.

## Browser tests

```bash
npm run build && npm start
# in a second terminal
CHROME="/path/to/chrome" npm run details
CHROME="/path/to/chrome" npm run journey
```

On macOS, Chrome is at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.
