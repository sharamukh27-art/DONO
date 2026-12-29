<p align="center">
  <a href="https://sharknocks.netlify.app"><img src="docs/images/hero.jpg" alt="A tall, narrow door in a monumental plaster wall, between the letters D O and N O" width="100%"></a>
</p>

<h1 align="center">DONO</h1>

<p align="center">
  <strong>A door that only opens for two.</strong><br>
  An interactive 3D web experience in which two people, on two devices, must scroll in step to move forward.
</p>

<p align="center">
  <a href="https://sharknocks.netlify.app"><img src="https://img.shields.io/badge/Live_site-sharknocks.netlify.app-96321d?style=for-the-badge" alt="Live site: sharknocks.netlify.app"></a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Next.js-16-1a1410?logo=nextdotjs&logoColor=white" alt="Next.js 16">
  <img src="https://img.shields.io/badge/TypeScript-strict-1a1410?logo=typescript&logoColor=white" alt="TypeScript, strict mode">
  <img src="https://img.shields.io/badge/Three.js-React_Three_Fiber-1a1410?logo=threedotjs&logoColor=white" alt="Three.js with React Three Fiber">
  <img src="https://img.shields.io/badge/Supabase-Postgres_%2B_Realtime-1a1410?logo=supabase&logoColor=white" alt="Supabase Postgres and Realtime">
</p>

<p align="center">
  <a href="#overview">Overview</a> ·
  <a href="#the-experience">Experience</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#engineering-highlights">Engineering</a> ·
  <a href="#getting-started">Getting started</a>
</p>

---

## Overview

Most websites are designed to be scrolled alone. DONO asks what happens when a page needs someone else.

Two people join through a private link, each represented by a point of light. Every door opens only as far as the
slower of the two has scrolled. When both arrive together, the door gives way and the camera travels through it into
the next room. *Dono* (दोनों) is Hindi for "both".

<p align="center">
  <img src="docs/images/walkthrough.webp" alt="The first door opening as two lights move together, and the camera passing through it into a red room" width="100%">
</p>

## The experience

### One door, two people

If one person moves ahead, the door strains and waits. Each device tells its owner what the other is doing.

<p align="center">
  <img src="docs/images/two-phones.png" alt="Two phones in one session. The first reads: Wait for Bo. The second reads: Asha is ahead. Keep up." width="560">
</p>

### Five rooms

<p align="center">
  <img src="docs/images/rooms.png" alt="The five rooms: a shared question, a joined drawing, a waveform, a constellation, and two unsent lines" width="100%">
</p>

| | Room | Activity |
| --- | --- | --- |
| 1 | **Same Answer** | Both answer one question. The answers are revealed simultaneously |
| 2 | **Blind Drawing** | Each person draws half of a creature without seeing the other half |
| 3 | **Echo** | A voice note of up to ten seconds becomes a sculpture the other person can play |
| 4 | **Constellation** | Twelve stars, placed in turns, then named |
| 5 | **Unsent** | Each writes one line. Neither is shown until both are written |

Every door has its own transition, including a wall that folds like paper and a room that rotates until its wall
becomes the floor.

### A keepsake

<img src="docs/images/keepsake.png" alt="A patterned door with a stepped arch, glowing at its edges" width="240" align="right">

Each session ends with a door generated from how the two people moved: one person's rhythm shapes the arch, the
other's sets the pattern, and the glow reflects how closely they stayed together. The same session always produces
the same door.

It becomes public only if both people agree.

There is more to the ending than this. It is better discovered than described.

<br clear="right">

## Architecture

```mermaid
flowchart LR
  A["Device A"] <-->|"scroll and light position,<br>up to 15 per second"| R["Supabase Realtime<br>private channel"]
  R <--> B["Device B"]
  A -->|"ready, answers"| F["Postgres functions<br>validation and row locks"]
  B -->|"ready, answers"| F
  F --> D[("Postgres<br>row level security")]
  A -.->|"voice notes"| S["Private storage<br>signed URLs"]
  S -.-> B
  N["Daily job"] -->|"removes expired sessions"| D
```

Movement is broadcast directly between devices and kept out of the database, apart from one short recording made at
the first door. Decisions, such as whether a door has opened, are made by Postgres.

Solo, two-window and networked sessions all implement one `Backend` interface, so the interface and the 3D scene do
not know which one is running.

| Layer | Technology |
| --- | --- |
| Application | Next.js App Router, React 19, TypeScript |
| 3D and motion | Three.js, React Three Fiber, GSAP |
| Audio | Web Audio API, fully synthesised, no audio files |
| Data | Supabase: Postgres, Realtime, Storage, anonymous auth |
| Validation | Zod on the client, constraints and functions in SQL |
| Hosting | Netlify |

## Engineering highlights

- **Exactly-once progress.** Row locks ensure that simultaneous unlocks advance a session by one step. A test races
  twelve people for the second place in a session, and exactly one gets it.
- **Privacy enforced in the database.** Row level security hides a partner's answer until both have submitted, even
  from a direct query. Invite links carry 244 bits of randomness and only their hash is stored.
- **Sessions that recover.** Refreshing at any point, including during the ending, returns to the same step.
- **Seamless rooms.** Rooms share one geometry and the camera always stops at the same distance from the next wall,
  so the scene restarts without a visible cut.
- **Graceful degradation.** Without WebGL the doors are drawn in 2D. Without a microphone, room three accepts text.
  Resolution drops automatically on slower devices.
- **Accessible by design.** Keyboard control throughout, captions for every knock, and crossfades in place of camera
  movement for people who prefer reduced motion.

## Getting started

Requires Node.js 22 or newer.

```bash
git clone https://github.com/sharamukh27-art/DONO.git
cd DONO
npm install
npm run dev
```

Open http://localhost:3000 and choose **Try it alone**. No backend or keys are needed.

For two devices, Supabase, and deployment, see the **[setup guide](docs/SETUP.md)**.

## Project structure

```text
app/                  Routes, metadata and the cleanup endpoint
components/
  Scene.tsx           3D rooms, doors and transitions
  FlatScene.tsx       2D version for browsers without WebGL
  Experience.tsx      Session flow and door physics
  Rooms.tsx           The five activities
lib/
  backend.ts          Solo, two-window and Supabase sessions
  loop.ts             Motion recording and keepsake generation
  sound.ts            Synthesised audio
supabase/migrations/  Schema, security policies and functions
tests/                Database, unit and browser tests
```

## Testing

```bash
npm test
```

Database tests run the real migrations against a temporary Postgres instance and cover access control, concurrency,
validation, expiry and rate limits. Browser tests play the full journey, alone and with two windows. See the
[setup guide](docs/SETUP.md#browser-tests).

## Status

| Capability | State |
| --- | --- |
| Full journey with a simulated partner | Live |
| Two windows of one browser | Live |
| Two separate devices | Built, awaiting its Supabase project |

---

<p align="center">
  Created by <a href="https://github.com/sharamukh27-art">sharamukh27-art</a> · <a href="https://sharknocks.netlify.app">Open the door</a>
</p>
