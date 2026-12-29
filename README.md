# DONO

A door that only opens for two. Two people, two phones, one private link.

## Run it

You need Node 22 or newer.

```bash
npm install
npm run dev
```

Open http://localhost:3000. With no setup, two modes work:

- **Try it alone**: the full journey with Mira, a simulated partner.
- **Bring someone**: a room shared by two windows of the same browser. Keep both windows visible.

## Connect two real phones (Supabase)

1. Create a project at supabase.com.
2. In **SQL Editor**, run `supabase/migrations/0001_dono.sql`, then `0002_realtime_storage.sql`.
3. Turn on **Authentication > Sign In / Providers > Anonymous sign-ins**.
4. In **Realtime > Settings**, turn off public access, so only private channels work.
5. Copy `.env.example` to `.env.local` and fill in the project URL and anon key.
6. Restart `npm run dev`. "Bring someone" now makes links that work on any device.

Phones only allow the microphone on https, so test voice notes on a deployed copy.

## Deploy

Import the folder into Vercel and add the four variables from `.env.example`. `CRON_SECRET` can be any
long random string. `vercel.json` runs `/api/cleanup` daily to delete rooms older than a week, with their voice notes.

`SUPABASE_SERVICE_ROLE_KEY` can read everything. Never give it a `NEXT_PUBLIC_` name.

## Add filmed doors (optional)

Put clips in `raw/` as `door-1.mp4` to `door-6.mp4`, and portrait versions as `door-1.mobile.mp4`. Then run
`npm run frames` (needs ffmpeg). Scrolling plays the first 40% of a clip and the walk plays the rest.
Any door without a clip keeps its 3D version.

Room colours, outside to inside: stone `#a79d8e`, oxide red, deep teal, marigold, night indigo, bone.

## Test

```bash
npm test                                  # database rules on a real Postgres, recording, keepsake
npm run build && npm start                # then, in another terminal:
CHROME="/path/to/chrome" npm run details  # voice, blocked mic, reduced motion, refresh
CHROME="/path/to/chrome" npm run journey  # whole journey, alone and with two windows
```

On a Mac, Chrome is at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`.

## Where things are

| Path | What it does |
| --- | --- |
| `components/Scene.tsx` | The 3D rooms, doors and transitions |
| `components/Experience.tsx` | Follows the session, door physics, lobby |
| `components/Rooms.tsx` | The five activities |
| `components/Finale.tsx`, `Together.tsx` | After the last room (spoilers) |
| `lib/backend.ts` | Solo, two-window and Supabase sessions behind one interface |
| `lib/loop.ts` | Recording, replay, and the drawing's numbers |
| `supabase/migrations` | Tables, security rules and server functions |

## Choices that differ from the brief

- No Lenis or ScrollTrigger. The page never scrolls; wheel, touch and keys drive one value, which keeps the door
  reversible and avoids the address bar resizing the scene on phones. GSAP runs the walks.
- `sessions.step` (0 to 13) replaces `current_room`, so a refresh returns to the exact moment.
- A keepsake stores the numbers that draw it, not an image.
