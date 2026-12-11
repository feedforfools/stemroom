# Build milestones

The plan in `project-plan.md` describes parallel workstreams (WS0–WS8). We build them one after another instead, so each milestone ends in something you can run and check before the next one starts.

Each milestone ends with: green `pnpm typecheck && pnpm test`, one commit (or a few) on `main`, and a short "How to check" list below.

| # | Milestone | Plan IDs | You check it by |
| --- | --- | --- | --- |
| M1 | Foundation: pnpm monorepo, Next.js skeleton, `packages/shared` zod contracts, Drizzle schema + migration, i18n module, robots/noindex, CI, fixture song generator | WS0, section 6, NFR-15, AUTH-7 | `pnpm install`, `pnpm typecheck`, `pnpm test`, `pnpm fixtures`, `pnpm db:migrate`, `pnpm dev` shows a page |
| M2 | Tempo package: MIDI → TempoMap, time ↔ bar.beat math, `beatsBetween` | WS1, TM-1..3 | Unit tests on the fixture MIDI (tempo change, 3/4 bar, markers) |
| M3a | Audio engine core + `/dev/engine` page: load the fixture, play/pause/seek/loop, mixer, click, count-in | WS2, EN-1..14, EN-17..18, CLK-*, CNT-* | Open `/dev/engine`, play, listen to click vs. drum stem, loop, mute/solo |
| M3b | Mix render to WAV, Cache Storage loader, AAC priming spike (SP-1) | EN-15, EN-16, EN-19, EN-20, LD-6, DL-2, SP-1 | Download a WAV from `/dev/engine`, reload loads from cache, SP-1 report |
| M4 | Backend: cookie auth, `/enter` and `/who` pages, all API routes except comments, R2 signer, import endpoint, API tests (PGlite) | WS4, AUTH-*, API-*, ST-4 | Log in locally, `curl` the API, API tests green |
| M5 | Ingest CLI → R2 → import endpoint | WS3, ST-1..5, NFR-4 | `pnpm ingest fixtures/...` against your real R2 bucket and local app |
| M6a | Setlist + song page: transport, timeline with ruler and markers, waveforms, channel strips, keyboard, mix save/restore, default mix | WS5, SL-*, LD-1..4, MIX-*, TR-*, UI-1..4 | Open the song, play, seek, mix, reload: the mix comes back |
| M6b | Loop UI, download dialogs, phone layout, light theme | LP-*, DL-*, UI-5, section 10 phone layout | Loop a section, download a track and the mix, use it on a phone |
| M7 | Comments: API routes with ETag polling, lanes, side panel | WS6, CM-*, API-2, LP-4 | Two browsers, two members, comment/reply/like/resolve |
| M8 | Admin UI | WS7, AD-* | Members, setlist order, archive, tempo offset |
| M9 | E2E (Playwright), Vercel + Neon + R2 deploy, device checklist | WS8, section 12 | Preview deployment, device report |

## Deviations from the plan

- No `FakeEngine` and no API stubs: they exist so parallel agents can work against fakes. Building in order, the real engine (M3) and real API (M4) arrive before the UI that uses them (M6).
- Generated fixture audio is not committed (`fixtures/out/` is git-ignored); `pnpm fixtures` rebuilds it.
- Passwords are hashed with Node's built-in `crypto.scrypt` instead of argon2id/bcrypt: no native or extra package, and no `$` in the hash (Next's `.env` loader expands `$`). Make a hash with `pnpm --filter @stemroom/web hash-password <password>`.
- The database driver is `pg` (`drizzle-orm/node-postgres`) instead of `@neondatabase/serverless`: one code path for local Postgres and Neon's pooled endpoint from Vercel's Node.js runtime.
- No shadcn/ui, Zustand or TanStack Query so far: native inputs are accessible, the engine owns player state, plain React state and `fetch` cover the rest.
- Next.js 16 calls middleware "proxy": `apps/web/src/proxy.ts`.
- Relative imports in the packages and server code carry the `.ts` extension, so scripts (seed, hash, the ingest CLI) run with plain `node`.

## Local development

1. `createdb stemroom_dev`, then `pnpm db:migrate`.
2. Create `apps/web/.env.local` from `.env.example` (local dev passwords: `band` and `admin`).
3. `pnpm fixtures`, then `pnpm --filter @stemroom/web db:seed` (3 test members + the fixture song).
4. `pnpm dev`, open http://localhost:3000.
