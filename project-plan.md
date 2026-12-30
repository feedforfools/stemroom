# Band stem player — MVP specification

Dec 11, 2026 · @Denis Ronchese

## 1. Overview

Stemroom (working name) is a private web app for one band. Each band member opens a song, makes a personal mix of its stems, adds a generated click and count-in, loops a section, downloads stems or the mix, and leaves time-stamped comments for the band.

This document is the build contract for a team of coding agents. Requirements have IDs (for example `MIX-3`). Use these IDs in commits, PRs and test names. MUST = required for the MVP. SHOULD = do it if time permits, after all MUST items.

### MVP scope

| In the MVP | Not in the MVP |
| --- | --- |
| Song list in setlist order | Score or sheet music display |
| Up to 10 audio tracks per song, decoded and played in sync | Tempo change (varispeed) or pitch change |
| Per-track volume, pan, mute, solo, and a master volume | Effects (EQ, reverb, compression) |
| Click and count-in generated from a tempo-map MIDI file | Audio recording in the browser |
| Loop of a time region | Upload of stems through the web UI (the ingest CLI does it) |
| Download of each track, and of the current mix as WAV | Public access, sign-up, per-member passwords |
| Time-stamped comments: song-wide or per track, with replies and likes | Real-time push (WebSockets); polling is enough |
| Member picker ("who are you?"), admin pages for members and songs | Offline mode (planned, see section 13) |

### Tracks per song

A song has at most 11 audio tracks in fixed slots, plus 2 generated tracks:

| Slot | Default name | Typical content | Channels |
| --- | --- | --- | --- |
| `LV` | Lead vocal | Lead vocal guide | Mono |
| `BV1` | BV 1 | Backing vocal 1 | Mono or stereo |
| `BV2` | BV 2 | Backing vocal 2 | Mono or stereo |
| `KEYS` | Keys | Keyboard part | Stereo |
| `GTR` | Guitar | Guitar part | Mono or stereo |
| `DRUMS` | Drums | Drum part | Stereo |
| `BASS` | Bass | Bass part | Mono |
| `BACKING` | Backing track | Mix of all parts that nobody plays live | Stereo |
| `SPARE1`, `SPARE2` | Any name | Extra parts, usually empty | Any |
| `CUES` | Cues | Spoken cues, made from the MIDI file (ST-8) or a WAV | Mono |
| `CLICK` (generated) | Click | Metronome from the tempo map | Mono |
| `COUNT` (generated) | Count-in | Count before playback starts | Mono |

An empty slot does not show in the mixer.

### Glossary

- **Stem / track**: one audio file of one part, the same length as the song.
- **Tempo map**: tempo and time-signature changes, read from a MIDI file that the admin exports from the DAW together with the stems.
- **Song time**: seconds from the start of the audio files. Song time 0 = bar 1, beat 1, unless the song has an offset (see `songs.tempo_offset_sec`).
- **Bar.beat**: the musical position from the tempo map, for example `17.3`.
- **Mix**: the mixer state of one member for one song.
- **Member**: a band member that the admin creates. Users act as a member after they pick one.
- **Admin**: the band leader. Manages members and songs.

## 2. Users, roles and access

The app has one shared band password, a member picker, and a separate admin password. There are no user accounts. This is an accepted risk: a person who knows the band password can act as any member.

### Access flow

1. The user opens any page. Middleware checks the `gate` cookie. If it is missing or invalid, the app shows `/enter`.
2. The user types the band password. The server compares it with `BAND_PASSWORD_HASH` (argon2id or bcrypt). If it matches, the server sets the `gate` cookie for 90 days.
3. The app shows `/who` with the active members as large buttons (name and color). The user picks one. The server sets the `member` cookie (member id, 90 days).
4. The header always shows the current member and a "Switch" control that opens `/who` again.
5. The admin opens `/admin`, types `ADMIN_PASSWORD`, and gets an `admin` cookie for 30 days. The admin pages also need a valid `gate` cookie.

### Rules

- **AUTH-1 (MUST)**: All pages and API routes, except `/enter` and `/api/auth/enter`, need a valid `gate` cookie. API routes return `401` without it.
- **AUTH-2 (MUST)**: All write actions (mix save, comment, like) need a valid `member` cookie that points to an active member. Otherwise return `403` and redirect the UI to `/who`.
- **AUTH-3 (MUST)**: `/admin/*` pages and `/api/admin/*` routes need a valid `admin` cookie. The ingest CLI uses `Authorization: Bearer <ADMIN_API_TOKEN>` instead.
- **AUTH-4 (MUST)**: Cookies are signed (HMAC with `SESSION_SECRET`), `HttpOnly`, `Secure`, `SameSite=Lax`. Cookies hold only ids and an expiry, never passwords.
- **AUTH-5 (MUST)**: After a wrong password, wait 1 second before the response. This slows down guessing without extra services.
- **AUTH-6 (MUST)**: A member that the admin deactivates cannot write. Old comments of that member stay visible with the member name.
- **AUTH-7 (MUST)**: The app sends `X-Robots-Tag: noindex` and serves a `robots.txt` that disallows all paths.

### Permissions

| Action | No gate | Gate only | Member | Admin |
| --- | --- | --- | --- | --- |
| See `/enter` | Yes | Yes | Yes | Yes |
| See songs, play, mix (not saved) | No | Yes | Yes | Yes |
| Download tracks and mixes | No | Yes | Yes | Yes |
| Save own mix | No | No | Yes | Yes |
| Read comments | No | Yes | Yes | Yes |
| Write, reply, like, resolve | No | No | Yes | Yes |
| Edit or delete a comment | No | No | Own only | Own only, and delete any |
| Manage members and songs | No | No | No | Yes |
| Import songs (CLI token) | No | No | No | Yes |

## 3. Functional requirements

Each requirement is one testable statement. Section 12 lists how to accept each group.

### Song list (SL)

- **SL-1 (MUST)**: `/` shows all songs that are not archived, in setlist order. Each row shows position, title, artist, duration, key (if set), and the number of open comment threads.
- **SL-2 (MUST)**: A click on a row opens `/songs/[slug]`.
- **SL-3 (SHOULD)**: A row shows a dot when the song has comments that the current member has not seen (see `member_song_visits`).
- **SL-4 (MUST)**: Each row shows a status. **Online**: complete and switched on. **Partial**: switched on, with a tempo and at least one stem, but something is still missing; the row lists it. **Offline**: not switched on yet; the row lists what it waits for. **Error**: switched on, but without a tempo or without any stem; the row lists what is missing. Online and partial songs open. The address of another song shows the same message in place of the player. In the mixer, a stem that is not uploaded yet has an empty row and strip at its final place, without controls.
- **SL-5 (MUST)**: On a phone (< 640 px) the list has two groups, each in setlist order: "Ready to play" with the online and partial songs (a partial song shows what it waits for), then "Not ready yet" with the others, smaller and with what they wait for (nothing when no stem is there yet). The download is below the list.

### Loading (LD)

- **LD-1 (MUST)**: The song page loads the song manifest from the API, then downloads and decodes all tracks in parallel (maximum 4 parallel downloads). It shows the progress per track and in total.
- **LD-2 (MUST)**: The waveform of each track shows from its peaks file before the audio is decoded.
- **LD-3 (MUST)**: Before decode, the engine calculates the decoded size (`duration × channels × sampleRate × 4 bytes`) of all tracks. If the total is more than the memory budget (section 4), the UI shows a warning and offers light mode (`LD-5`).
- **LD-4 (MUST)**: When the user leaves a song page, the engine stops playback and drops all references to the decoded buffers of that song.
- **LD-5 (SHOULD)**: Light mode: the engine decodes a track only when it is audible (not muted, and solo rules allow it). Unmute of a track that is not decoded shows a spinner on that track until it plays.
- **LD-6 (MUST)**: The browser stores downloaded track files in Cache Storage, keyed by the object key plus the content hash. The next load of the same file uses the cache and does not download again.

### Mixer (MIX)

- **MIX-1 (MUST)**: Each audio track has: a volume fader (−60 dB to +6 dB, and −∞ at the bottom), a pan knob (−1 = left, +1 = right), a mute button, a solo button, and its name and color.
- **MIX-2 (MUST)**: A track is audible when it is not muted AND (no track is soloed OR this track is soloed). Mute wins over solo.
- **MIX-3 (MUST)**: The click and count tracks have volume, pan and mute. They do not take part in solo: solo of an audio track does not silence the click or the count.
- **MIX-4 (MUST)**: A master fader controls the total output (−60 dB to +6 dB).
- **MIX-5 (MUST)**: A change of volume, pan, mute or solo is audible within 50 ms. The engine ramps gain over about 10 ms, so a change makes no click or pop.
- **MIX-6 (MUST)**: The app saves the mix of the current member for the current song to the server, 1 second after the last change. When the member opens the song again, the app restores that mix.
- **MIX-7 (MUST)**: Default mix, for a member with no saved mix: all tracks at their default gain and pan from the admin. Tracks whose `role` is in the member's `roles` are muted (the bass player hears no bass stem), unless there is no other stem yet. Click on, count-in off (1 bar when it is switched on).
- **MIX-8 (MUST)**: A "Reset mix" button sets the default mix of MIX-7.
- **MIX-9 (MUST)**: Double-click (or long-press on touch) on a fader or knob sets it to its default value.
- **MIX-10 (SHOULD)**: Each track shows a level meter (peak, updated with `requestAnimationFrame`).

### Transport (TR)

- **TR-1 (MUST)**: Play, pause, and stop (stop = pause and go to the start, or to the loop start when the loop is on).
- **TR-2 (MUST)**: A click on the timeline ruler or on a waveform moves the playhead to that time (seek). Seek works during playback and during pause.
- **TR-3 (MUST)**: The position shows as `mm:ss.s` and as `bar.beat`. The tempo (BPM; with 3 decimals when it is not a whole number) and time signature at the playhead show next to it.
- **TR-4 (MUST)**: Keyboard shortcuts on desktop: `Space` play/pause, `Enter` stop, `L` loop on/off, `C` click on/off, `←`/`→` previous/next bar, `Home` start. Shortcuts are off while a text field has focus. `Space` is play/pause also when a button or another control has focus (`Enter` presses that button); only an open dialog or menu keeps its own keys.
- **TR-5 (MUST)**: If the song has sections (ST-9, for example "Verse 1"), they show on the ruler. A click on a marker moves the playhead to it.
- **TR-6 (MUST)**: All tracks start at the same audio-clock time with the same offset. Drift between tracks is 0 samples.

### Click (CLK)

- **CLK-1 (MUST)**: The engine makes the click track from the tempo map when the song loads. It renders the click into one mono buffer with the full song length. The click then plays, seeks and loops exactly like an audio track.
- **CLK-2 (MUST)**: The click sounds on each beat of the time signature (each quarter in 4/4, each eighth in 6/8). Beat 1 of each bar uses the accent sound.
- **CLK-3 (MUST)**: The click sounds are synthesized (short sine or noise bursts with fast decay; accent higher in pitch and louder). No sample files are needed.
- **CLK-4 (MUST)**: The click follows tempo changes and time-signature changes from the tempo map, sample-accurately.
- **CLK-5 (SHOULD)**: An option per member: click only on beat 1 of each bar, or on all beats.

### Count-in (CNT)

- **CNT-1 (MUST)**: When the count-in is on, each start of playback (play, play after seek, play of a loop) first plays a count of 1 or 2 bars (member setting). The song audio starts exactly after the count.
- **CNT-2 (MUST)**: When the count-in is on, play from a position inside a bar starts at the beginning of that bar. The count uses the tempo and time signature of that bar.
- **CNT-3 (MUST)**: The count sounds come from the `COUNT` track. Default sound: spoken numbers "1", "2", "3"… from small audio files in `/public/count/` (one file per number, 1 to 12). If a number file is missing, the count uses the click accent sound.
- **CNT-4 (MUST)**: During a loop, the count plays only before the first pass, not between passes.
- **CNT-5 (MUST)**: The count works also when playback starts before the song's first bar (for example at song time 0 with a pickup). In that case it counts at the tempo of bar 1.

### Loop (LP)

- **LP-1 (MUST)**: The user sets a loop region with a drag on the timeline ruler. The region snaps to bar lines. Hold `Shift` (or turn off "Snap" on touch) to set it freely.
- **LP-2 (MUST)**: The user can move the loop start and loop end handles, and type the bars (for example "17 to 25").
- **LP-3 (MUST)**: The "Loop" button turns looping on and off. With the loop on, playback that reaches the loop end continues at the loop start with no gap (0 samples) on all tracks, the click included.
- **LP-4 (MUST)**: A comment with a time range has a "Loop this" action that sets the loop region to that range and turns the loop on.
- **LP-5 (SHOULD)**: A marker has a "Loop section" action: from this marker to the next marker.

### Downloads (DL)

- **DL-1 (MUST)**: Each track has a download action. It downloads the stored file (`.m4a`) with the name `<Song title> - <Track name>.m4a`.
- **DL-2 (MUST)**: "Download my mix" renders the current mix offline (`OfflineAudioContext`) and saves it as a WAV file, 16-bit, 44.1 kHz, stereo. The render uses volume, pan, mute, solo and master exactly as the user hears them.
- **DL-3 (MUST)**: The mix dialog has two options: "Include click" (default: the current click state) and "Range": whole song or loop region only. The count-in is never in a downloaded mix.
- **DL-4 (MUST)**: The mix file name is `<Song title> - <Member short name> mix.wav`. The dialog shows render progress and can be cancelled.
- **DL-5 (SHOULD)**: "All stems" makes a ZIP in the browser (with `fflate`) of all track files, as M4A, WAV or FLAC.
- **DL-6 (MUST)**: The song page has one "Download" menu: my mix (DL-2), all stems (DL-5) and each stem, with a choice of M4A, WAV or FLAC for the stems. R2 holds the source as FLAC, which loses nothing. For a WAV, the browser converts the FLAC and checks the hash of the samples (tag `PCM_SHA256`), so the audio is exactly that of the source; the download fails if it is not. Both are for downloads only: playback always uses the compressed file.
- **DL-7 (MUST)**: The setlist has a "Stems" menu: all online songs, or one, as M4A, WAV or FLAC. It makes one ZIP per song, one after the other, because a whole WAV setlist does not fit in browser memory.
- **DL-8 (SHOULD)**: A song can have one lyrics PDF, `lyrics.pdf` in its folder. The setlist has a "Lyrics" menu: the PDF of each song that has one, offline songs too, or all in one ZIP. Only the originals get lyrics, not the covers. The song page has a "Lyrics" button, disabled while the song has none. Missing lyrics never change the status of a song (SL-4). The file name is `<Song title> - Lyrics.pdf`.

### Comments (CM)

- **CM-1 (MUST)**: A comment thread is either song-wide (global) or attached to one track (including `CLICK`). Global threads show on a lane under the ruler. Track threads show on the lane of their track.
- **CM-2 (MUST)**: The first comment of a thread has a time range: `start_sec` and `end_sec`, with `end_sec ≥ start_sec`. When they are equal, it is a point comment. The UI shows the range also as `bar.beat`.
- **CM-3 (MUST)**: To create a thread: the user selects a range on a lane (or uses the current playhead for a point), then types text. The default range is the current loop region if the loop is on.
- **CM-4 (MUST)**: Replies are a flat list under the first comment. Replies have no time range.
- **CM-5 (MUST)**: Any member can like any comment once. A second press removes the like. The UI shows the count and the names of members who liked it.
- **CM-6 (MUST)**: The author can edit the text of own comments (the UI shows "edited"). The author can delete own comments. The admin can delete any comment. A deleted first comment that has replies shows "\[deleted\]" and keeps the thread.
- **CM-7 (MUST)**: Any member can mark a thread as resolved, and open it again. Resolved threads are hidden on the lanes by default and show with a filter.
- **CM-8 (MUST)**: A click on a thread marker moves the playhead to `start_sec` and opens the thread in the side panel.
- **CM-9 (MUST)**: The side panel lists threads sorted by `start_sec`, with filters: all, global, per track, open, resolved, mine.
- **CM-10 (MUST)**: The page fetches new comments every 30 seconds while the tab is visible, and when the tab gets focus. New data does not move the playhead or stop playback.
- **CM-11 (MUST)**: Comment text is plain text with line breaks, maximum 4,000 characters. Links in the text show as clickable links. No HTML.
- **CM-12 (SHOULD)**: When the admin replaces a track or the tempo map and the duration changes, threads with `end_sec` after the new end show a warning badge.

### Admin (AD)

- **AD-1 (MUST)**: Members: create, edit, deactivate. Fields: name, short name (max 12 characters), color, instrument roles (multi-select from `vocals` (lead), `bv1`, `bv2`, `keys`, `guitar`, `drums`, `bass`). A track that nobody plays has the role `none`.
- **AD-2 (MUST)**: Songs: edit title, artist, key, notes; change setlist order with drag and drop; archive and unarchive.
- **AD-3 (MUST)**: Tracks of a song: edit display name, role, color, default gain, default pan, and order in the mixer. Show the file size, channels and duration.
- **AD-4 (MUST)**: Tempo map: show tempos, time signatures, markers and `tempo_offset_sec`. The admin can change the offset in milliseconds and hear the result at once with the click.
- **AD-5 (MUST)**: New songs and new track versions come only from the ingest CLI (section 7). The admin UI shows the import date and the content hash of each file.
- **AD-6 (SHOULD)**: The admin can see the saved mix of any member (read only), to help with problems.

## 4. Non-functional requirements

The compressed set needs about 1 to 2 GB of storage; the FLAC files need more. One typical song needs about 450 MB of browser memory when decoded. Memory, not CPU, sets the limits on phones.

### Size assumptions

- 20 to 25 songs. Average length 3:00 to 3:30. Some songs up to 6:00.
- Up to 12 members. Up to 50 songs in the database over time.
- Typical song: 8 tracks in use (4 mono, 4 stereo), plus click and count.

### Storage and download (calculated)

| Item | Rule | Typical song (3:15) | Full set (25 songs) |
| --- | --- | --- | --- |
| Stored audio, AAC | Stereo 256 kbps ≈ 1.92 MB/min; mono 128 kbps ≈ 0.96 MB/min | ≈ 37 MB | ≈ 940 MB |
| Worst case, 10 stereo tracks | 10 × 1.92 MB/min | ≈ 62 MB | ≈ 1.6 GB |
| First load of one song | Download of all its tracks | 37 to 62 MB | Not applicable |

The Cloudflare R2 free tier (10 GB) holds the full set many times. The source files are also in R2, for downloads (DL-6), as FLAC: about 37% of the size of the WAV (measured on 3 songs at 48 kHz / 24-bit). 26 songs of 4 minutes with 8 stereo stems need about 14 GB as WAV and 5 GB as FLAC.

### Memory budget (calculated)

Decoded audio is 32-bit float. At 44.1 kHz: mono ≈ 10.6 MB per minute, stereo ≈ 21.2 MB per minute.

| Case | Decoded size |
| --- | --- |
| Typical song 3:15, 4 mono + 4 stereo, + click | ≈ 450 MB |
| Long song 6:00, 4 mono + 4 stereo, + click | ≈ 830 MB |
| Worst case 6:00, 10 stereo, + click | ≈ 1.34 GB |

- **NFR-1 (MUST)**: Create one `AudioContext` with `sampleRate: 44100` and `latencyHint: "playback"`. Stems are 44.1 kHz, so decode does not resample and does not use extra memory. If the browser refuses the sample rate, fall back to the default rate.
- **NFR-2 (MUST)**: Memory budget for decoded audio: 1.5 GB on desktop, 600 MB on phones and tablets. Over the budget, `LD-3` and `LD-5` apply. The 600 MB value is an estimate; the team adjusts it after tests on real devices.
- **NFR-3 (MUST)**: Decode at most 2 files at the same time on phones and tablets, 4 on desktop. This limits memory peaks during load. The 4 parallel downloads (LD-1) do not wait for a decode slot.
- **NFR-4 (MUST)**: The ingest CLI stores mono sources as mono files. A mono file uses half the memory of a stereo file.

### Response times

| ID | Action | Target |
| --- | --- | --- |
| NFR-5 | Volume, pan, mute, solo change audible | ≤ 50 ms |
| NFR-6 | Play (no count-in) until audio starts | ≤ 150 ms |
| NFR-7 | Seek during playback until audio continues | ≤ 150 ms |
| NFR-8 | Gap at the loop point | 0 samples |
| NFR-9 | Offset between tracks | 0 samples |
| NFR-10 | Song page usable (waveforms and comments visible) | ≤ 2 s on 4G, before audio decode ends |
| NFR-11 | Second load of a song (files in Cache Storage) until play is possible | ≤ 5 s on a 2023 mid-range phone |
| NFR-12 | UI frame rate during playback | 60 fps on desktop, no long tasks > 50 ms during playback |

### Browsers

| Browser | Platforms | Level |
| --- | --- | --- |
| Chrome, Edge (last 2 versions) | Windows, macOS, Android | MUST |
| Safari 17 and later | macOS, iOS, iPadOS | MUST |
| Firefox (last 2 versions) | Windows, macOS | SHOULD |

### Cost, privacy and language

- **NFR-13 (MUST)**: Running cost target: €0 per month (Vercel Hobby, Neon free plan, R2 free tier). The app is for private, non-commercial use by one band.
- **NFR-14 (MUST)**: The app stores only member names, colors, roles, mixes and comments. No email addresses, no analytics, no third-party trackers.
- **NFR-15 (MUST)**: UI text is English. All UI strings live in one module (`src/i18n/en.ts`), so an Italian version is easy later.
- **NFR-16 (MUST)**: All controls work with a keyboard and have accessible names. Touch targets are at least 44 × 44 px.

## 5. Architecture and tech stack

The app is one Next.js project on Vercel, with Postgres on Neon and audio files in a private Cloudflare R2 bucket. The browser downloads audio directly from R2 with short-lived presigned URLs. Vercel never streams audio. All audio processing runs in the browser.

&#91;embedded content: system architecture · browser, Vercel, Neon, R2, ingest CLI\]

The browser asks Vercel for JSON (songs, mixes, comments, presigned URLs), then fetches the audio files from R2 itself. The ingest CLI on the admin's computer is the only writer to R2.

### Stack

| Area | Choice | Reason |
| --- | --- | --- |
| Language | TypeScript, `strict: true` | One language for web, engine and CLI |
| Web framework | Next.js, current stable, App Router | The admin's usual stack; API routes and middleware in one project |
| Hosting | Vercel Hobby | Free; private non-commercial use |
| Database | Neon Postgres, free plan | Free plan: 1 GB storage per project, compute scales to zero after 5 minutes and wakes on the next query. Supabase free projects pause after 1 week of inactivity, which does not fit a band that rehearses every few weeks |
| ORM and migrations | Drizzle ORM, `drizzle-kit` | Typed SQL, plain migration files |
| DB driver | `@neondatabase/serverless` | Works in Vercel functions |
| Object storage | Cloudflare R2, private bucket | 10 GB free, no egress fees |
| R2 client | `@aws-sdk/client-s3`, `@aws-sdk/s3-request-presigner` | R2 has an S3-compatible API |
| Session | Signed cookies with `jose` (HS256) | No auth provider needed |
| UI | React, Tailwind CSS, shadcn/ui (Radix) | Accessible primitives (sliders, dialogs, menus) |
| Client state | Zustand (player and mixer), TanStack Query (server data, polling) | Player state changes often; server data needs cache and refetch |
| Audio | Native Web Audio API, no audio framework | Full control of timing and memory |
| MIDI parse | `@tonejs/midi` | Reads tempo, time-signature and marker events |
| ZIP | `fflate` | Small, works in the browser |
| Validation | `zod` | One schema for API input, manifest and mix state |
| Tests | Vitest (unit), Playwright (end-to-end) | Standard |
| Package manager | pnpm workspaces | Clear package borders for parallel agents |

### Repository layout

```
stemroom/
  apps/web/                Next.js app
    src/app/               routes: /enter, /who, /, /songs/[slug], /admin/*, /api/*
    src/server/            db (Drizzle schema, queries), auth, r2 (signer)
    src/features/player/   song page UI: transport, timeline, mixer
    src/features/comments/ comment lanes, side panel, API hooks
    src/features/admin/    admin pages
    src/i18n/en.ts         all UI strings
  packages/engine/         audio engine, browser only, no React
  packages/tempo/          tempo map types, MIDI to tempo map, time <-> bar.beat math
  packages/shared/         zod schemas: API, manifest, mix state; enums (slots, roles)
  tools/ingest/            CLI: transcode, peaks, tempo map, upload, register
  fixtures/                short synthetic test songs (stems + tempo MIDI)
  e2e/                     Playwright tests
```

Dependency rule: `apps/web` may import all packages. `packages/engine` imports only `packages/tempo` and `packages/shared`. `packages/tempo` imports only `packages/shared`. `tools/ingest` imports `packages/tempo` and `packages/shared`. No package imports `apps/web`.

### Environment variables

| Name | Used by | Content |
| --- | --- | --- |
| `DATABASE_URL` | web | Neon pooled connection string |
| `R2_ACCOUNT_ID` | web, ingest | Cloudflare account id |
| `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` | web (read only key), ingest (read and write key) | R2 API token |
| `R2_BUCKET` | web, ingest | Bucket name, for example `stemroom` |
| `BAND_PASSWORD_HASH` | web | argon2id or bcrypt hash of the band password |
| `ADMIN_PASSWORD_HASH` | web | Hash of the admin password |
| `ADMIN_API_TOKEN` | web, ingest | Random 32-byte token for the CLI |
| `SESSION_SECRET` | web | Random 32-byte key for cookie signatures |
| `APP_URL` | ingest | Base URL of the deployed app |

Use two R2 API tokens: the web app gets a read-only token, the ingest CLI gets a read-and-write token.

## 6. Data model

Seven tables hold all server data. Audio, peaks and MIDI files live in R2; the database keeps their object keys. Write the schema in Drizzle (`apps/web/src/server/db/schema.ts`); the SQL below is the contract.

```sql
-- Enums
CREATE TYPE track_slot AS ENUM ('LV','BV1','BV2','KEYS','GTR','DRUMS','BASS','BACKING','SPARE1','SPARE2');
CREATE TYPE instrument_role AS ENUM ('vocals','bv1','bv2','keys','guitar','drums','bass','none');

CREATE TABLE members (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name        text NOT NULL,
  short_name  varchar(12) NOT NULL,
  color       varchar(7) NOT NULL,            -- '#RRGGBB'
  roles       instrument_role[] NOT NULL DEFAULT '{}',
  is_active   boolean NOT NULL DEFAULT true,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE songs (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug              text NOT NULL UNIQUE,      -- 'dream-big'
  title             text NOT NULL,
  artist            text,
  music_key         text,                      -- 'F#m'
  notes             text,
  setlist_position  integer NOT NULL,
  duration_sec      double precision NOT NULL, -- length of the audio files
  tempo_map         jsonb NOT NULL,            -- TempoMap, see section 7
  tempo_midi_key    text,                      -- R2 key of the source MIDI; NULL = not uploaded yet
  lyrics_key        text,                          -- R2 key of the lyrics PDF (DL-8)
  is_online         boolean NOT NULL DEFAULT true, -- 'online' in song.yaml (SL-4)
  missing           text[] NOT NULL DEFAULT '{}',  -- stems and files that are expected but not there
  tempo_offset_sec  double precision NOT NULL DEFAULT 0, -- song time of MIDI tick 0
  revision          integer NOT NULL DEFAULT 1, -- +1 on each import of this song
  is_archived       boolean NOT NULL DEFAULT false,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tracks (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  song_id          uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  slot             track_slot NOT NULL,
  display_name     text NOT NULL,
  role             instrument_role NOT NULL,
  color            varchar(7) NOT NULL,
  position         smallint NOT NULL,          -- order in the mixer
  default_gain_db  real NOT NULL DEFAULT 0,
  default_pan      real NOT NULL DEFAULT 0,    -- -1..+1
  object_key       text NOT NULL,              -- R2 key of the .m4a
  peaks_key        text NOT NULL,              -- R2 key of the peaks file
  content_hash     char(64) NOT NULL,          -- sha256 of the .m4a
  bytes            integer NOT NULL,
  channels         smallint NOT NULL CHECK (channels IN (1,2)),
  sample_rate      integer NOT NULL,           -- 44100
  duration_sec     double precision NOT NULL,
  imported_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (song_id, slot)
);

CREATE TABLE mixes (
  member_id   uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  song_id     uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  state       jsonb NOT NULL,                  -- MixState, see below
  updated_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (member_id, song_id)
);

CREATE TABLE comments (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  song_id      uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  parent_id    uuid REFERENCES comments(id) ON DELETE CASCADE, -- NULL = first comment of a thread
  track_slot   text,                           -- NULL = global; a track_slot value, or 'CLICK'
  author_id    uuid NOT NULL REFERENCES members(id),
  body         text NOT NULL CHECK (char_length(body) <= 4000),
  start_sec    double precision,               -- first comment only
  end_sec      double precision,               -- first comment only
  resolved_at  timestamptz,                    -- first comment only
  resolved_by  uuid REFERENCES members(id),
  edited_at    timestamptz,
  deleted_at   timestamptz,                    -- soft delete
  created_at   timestamptz NOT NULL DEFAULT now(),
  CHECK ((parent_id IS NULL AND start_sec IS NOT NULL AND end_sec >= start_sec)
      OR (parent_id IS NOT NULL AND start_sec IS NULL AND end_sec IS NULL AND track_slot IS NULL))
);
CREATE INDEX comments_song_idx ON comments (song_id, created_at);
CREATE INDEX comments_parent_idx ON comments (parent_id);

CREATE TABLE comment_likes (
  comment_id  uuid NOT NULL REFERENCES comments(id) ON DELETE CASCADE,
  member_id   uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (comment_id, member_id)
);

CREATE TABLE member_song_visits (               -- for SL-3 (SHOULD)
  member_id     uuid NOT NULL REFERENCES members(id) ON DELETE CASCADE,
  song_id       uuid NOT NULL REFERENCES songs(id) ON DELETE CASCADE,
  last_seen_at  timestamptz NOT NULL,
  PRIMARY KEY (member_id, song_id)
);
```

### Rules

- Comments attach to a track **slot**, not to a track row. When the admin replaces the bass stem, bass comments stay on the bass lane.
- `track_slot` of a reply is always `NULL`; the reply belongs to the thread of its `parent_id`. A reply to a reply is not allowed: `parent_id` must point to a first comment.
- A soft-deleted comment keeps its row. The API returns `body: null` and `deleted: true` for it.
- The app never deletes songs or members with SQL `DELETE`. It archives songs and deactivates members.

### MixState (JSON in `mixes.state`)

```ts
// packages/shared/src/mix.ts
export const MixStateV1 = z.object({
  v: z.literal(1),
  masterGainDb: z.number().min(-60).max(6),
  tracks: z.record(TrackSlot, z.object({     // key = slot, so a new track version keeps the mix
    gainDb: z.number().min(-60).max(6).nullable(), // null = -infinity
    pan: z.number().min(-1).max(1),
    mute: z.boolean(),
    solo: z.boolean(),
  })),
  click: z.object({ gainDb: z.number(), pan: z.number(), mute: z.boolean(), accentsOnly: z.boolean() }),
  count: z.object({ enabled: z.boolean(), bars: z.union([z.literal(1), z.literal(2)]), gainDb: z.number(), pan: z.number(), mute: z.boolean() }),
});
```

The loop region is not saved. It lives only in the page session.

## 7. Storage and ingest pipeline

The admin keeps one setlist folder on the computer and runs `pnpm ingest <setlist folder>` after each change. The CLI makes the AAC files, peaks and cues, uploads what changed to R2, and registers each song through the admin API. See `docs/setlist-folder.md` for the user guide.

### R2 bucket

- **ST-1 (MUST)**: The bucket is private. Public access and the `r2.dev` domain stay off.
- **ST-2 (MUST)**: Each root folder is one song. It mirrors the local song folder; the folder name is the slug. Next to the songs are copies of `setlist.txt` and of the cue samples; the app does not read them:

```
setlist.txt
_cues/48 VERSE.m4a
dream-big/song.yaml
dream-big/lyrics.pdf
dream-big/midi/tempo.mid
dream-big/aac/lv.m4a
dream-big/flac/lv.flac
dream-big/peaks/lv.peaks
```

- **ST-3 (MUST)**: Names are fixed, so a new version replaces the old file. Each object has its SHA-256 as metadata (`sha256`), and `Cache-Control: no-cache`. `Content-Type`: `audio/mp4`, `audio/flac`, `application/octet-stream` (peaks), `audio/midi`, `application/pdf` (lyrics), `application/yaml`, `text/plain` (`setlist.txt`).
- **ST-4 (MUST)**: The web app makes presigned `GET` URLs that expire after 6 hours. R2 presigned URLs work only on the S3 API domain `<ACCOUNT_ID>.r2.cloudflarestorage.com`, not on custom domains. The longest allowed expiry is 7 days.
- **ST-5 (MUST)**: Bucket CORS rule (the browser calls `fetch()` on the presigned URLs):

```json
[{
  "AllowedOrigins": ["https://<app-domain>", "http://localhost:3000", "http://localhost:3100"],
  "AllowedMethods": ["GET", "HEAD"],
  "AllowedHeaders": ["Range"],
  "ExposeHeaders": ["Content-Length", "Content-Type", "ETag"],
  "MaxAgeSeconds": 86400
}]
```

- **ST-6 (MUST)**: Downloads (DL-1) do not need a `Content-Disposition` header from R2. The browser already holds the file (Cache Storage), makes a `Blob` URL, and sets the file name with `<a download="…">`.

### Setlist folder

```
My Setlist/
  setlist.txt                song folder names in order, one per line; # starts a comment
  _cues/                     48 VERSE.m4a, 52 CHORUS.m4a, …
  Dream Big/
    song.yaml
    midi/                    tempo.mid: one MIDI file with tempo and cues
    wav/                     lv.wav, keys.wav, bass.wav, …
    cues/                    optional: recorded cues, from the start of the song
    aac/                     made by the CLI
```

- **ST-7 (MUST)**: `setlist.txt` gives the order: one song folder name per line. A folder that is not in it goes last, with a warning; a line without a folder stops the import. The folder name gives the title and the slug. `song.yaml` lists the stems that the song needs, and `online: true` switches it on. A WAV has the name of its stem. Standard names (`drums`, `bass`, `guitar`, `keys`, `lv`, `bv1`, `bv2`, `bt`) have fixed slots, and the player shows their long name (section 1); two other names are possible (`SPARE1`, `SPARE2`). A WAV that is not in the list stops the import of that song. A stem that is not there yet is reported as missing (SL-4).
- **ST-8 (SHOULD)**: The one MIDI file of a song holds the tempo, the time signatures and one note per cue. A file without a tempo event is reported as missing (SL-4). The CLI plays the sample whose file name starts with that MIDI note number and writes one mono "Cues" stem, on the tempo map of the same file. The audio files in the song's own `cues/` folder are mixed into it from the start of the song. A `wav/Cues.wav` is used in its place when it is there.
- **ST-9 (MUST)**: Part cues (notes 47–59) make the markers of the tempo map, named after the sample file. A part starts on the first bar line after its cue and the count (notes 29–36) that follows it. If the first part cue is not INTRO, a section INTRO starts at bar 1. If there are no part cues, the marker events of the file are used.

Export rule for the admin: export all stems and MIDI from the same DAW start point. Then song time 0 = MIDI tick 0 and `tempo_offset_sec` stays 0.

### CLI steps

For each song folder (one bad song does not stop the others):

1. Validate `song.yaml` and the file names. Check that `ffmpeg` and `ffprobe` are on the `PATH`.
2. Probe each WAV. The longest one gives the song length; print a warning for a stem that is more than 50 ms shorter.
3. Parse the MIDI file into a `TempoMap` (below), get the sections from the cues and render the cues.
4. Transcode each WAV: detect stereo files with two equal channels (−90 dB) and make them mono, pad with silence to the song length, 44.1 kHz, AAC-LC at 256 kbps stereo or 128 kbps mono. Skip a file in `aac/` that was made from the same WAV. Make a FLAC of each WAV as it is (DL-6; 16 or 24 bits, a 32-bit float file becomes 24-bit) and stop if its samples differ from the source.
5. Compute peaks from the encoded file: 100 min/max pairs per second, `Int8Array`.
6. Upload the files whose SHA-256 is not the one in R2.
7. Call `POST /api/admin/import` with the manifest (section 8). The server updates the song in one transaction. The folder decides position, title, artist, key and track names; colors, levels, pans and notes from the admin stay.

Options: `--dry-run` (no upload), `--keep-temp`.

### TempoMap

```ts
// packages/tempo/src/types.ts
export type TempoMap = {
  v: 1;
  ppq: number;                                   // MIDI pulses per quarter note
  tempos: { tick: number; bpm: number }[];       // sorted, first at tick 0
  timeSignatures: { tick: number; num: number; den: number }[]; // sorted, first at tick 0
  markers: { tick: number; name: string }[];     // may be empty
  endTick: number;                               // tick at the end of the audio
};
```

- **TM-1 (MUST)**: `@tonejs/midi` reads the tempo events, time-signature events and PPQ of the file. Marker events (MIDI meta type `0x06`): check whether `@tonejs/midi` exposes them. If it does not, read them with its parser dependency `midi-file`.
- **TM-2 (MUST)**: If the file has no tempo event at tick 0, use 120 BPM. If it has no time signature at tick 0, use 4/4.
- **TM-3 (MUST)**: `packages/tempo` gives pure functions: `secondsAt(map, tick)`, `tickAt(map, sec)`, `barBeatAt(map, sec)` → `{ bar, beat, beatFraction }`, `barStartSec(map, bar)`, `beatsBetween(map, fromSec, toSec)` → list of `{ sec, bar, beat, isDownbeat }`. All functions take `tempo_offset_sec` into account through one wrapper. Bars count from 1.

### Risk: AAC encoder delay

An AAC encoder adds silence at the start of a file (priming). All stems use the same encoder and settings, so stems stay aligned with each other. But the generated click can be early or late against the audio if a browser does not remove the priming at decode time. Spike `SP-1` (section 11) measures this in each target browser before the engine work ends. If browsers differ, the engine applies a per-browser offset. If the problem cannot be solved, the fallback is FLAC files (no priming, about 5–6 times larger than AAC).

## 8. HTTP API contract

All endpoints are Next.js route handlers under `/api`. They take and return JSON, and validate input with the zod schemas in `packages/shared`. The "Auth" column uses the levels of section 2: G = gate cookie, M = member cookie, A = admin cookie, T = admin bearer token.

### Endpoints

| Method and path | Auth | Request | Response |
| --- | --- | --- | --- |
| `POST /api/auth/enter` | none | `{ password }` | `204`, sets `gate`; `401` after 1 s delay |
| `GET /api/members` | G | – | `Member[]` (active only) |
| `POST /api/auth/member` | G | `{ memberId }` | `204`, sets `member` |
| `POST /api/auth/admin` | G | `{ password }` | `204`, sets `admin` |
| `POST /api/auth/logout` | none | – | `204`, clears all cookies |
| `GET /api/songs` | G | – | `SongListItem[]` in setlist order |
| `GET /api/songs/:slug` | G | – | `SongManifest` (with presigned URLs) |
| `POST /api/songs/:slug/urls` | G | – | `{ tracks: { slot, audioUrl, peaksUrl }[], expiresAt }` |
| `GET /api/songs/:slug/mix` | M | – | `MixState`, or `404` when none is saved |
| `PUT /api/songs/:slug/mix` | M | `MixState` | `204` |
| `POST /api/songs/:slug/visit` | M | – | `204` (updates `member_song_visits`) |
| `GET /api/songs/:slug/comments` | G | `If-None-Match` header | `{ threads: Thread[] }` with `ETag`; `304` when unchanged |
| `POST /api/songs/:slug/comments` | M | `{ trackSlot: string \| null, startSec, endSec, body }` | `Thread` |
| `POST /api/comments/:id/replies` | M | `{ body }` | `Comment` (`:id` must be a first comment) |
| `PATCH /api/comments/:id` | M, author | `{ body }` | `Comment` |
| `DELETE /api/comments/:id` | M author, or A | – | `204` (soft delete) |
| `PUT /api/comments/:id/like` | M | – | `204` |
| `DELETE /api/comments/:id/like` | M | – | `204` |
| `PUT /api/comments/:id/resolved` | M | – | `204` (first comment only) |
| `DELETE /api/comments/:id/resolved` | M | – | `204` (opens the thread again) |
| `GET /api/admin/members` | A | – | `Member[]` (all, inactive too) |
| `POST /api/admin/members` | A | `MemberInput` | `Member` |
| `PATCH /api/admin/members/:id` | A | `Partial<MemberInput & { isActive }>` | `Member` |
| `PATCH /api/admin/songs/:id` | A | `{ title?, artist?, key?, notes?, isArchived?, tempoOffsetSec? }` | `Song` |
| `PUT /api/admin/setlist` | A | `{ songIds: string[] }` (new order) | `204` |
| `PATCH /api/admin/tracks/:id` | A | `{ displayName?, role?, color?, position?, defaultGainDb?, defaultPan? }` | `Track` |
| `GET /api/admin/songs/:id/mixes` | A | – | `{ memberId, state, updatedAt }[]` (AD-6) |
| `POST /api/admin/import` | T | `ImportManifest` | `{ songId, slug, revision }` |

### Main types

```ts
// packages/shared/src/api.ts (zod schemas; types shown for reading)
type SongManifest = {
  id: string; slug: string; title: string; artist: string | null; key: string | null;
  notes: string | null; durationSec: number; revision: number;
  tempoMap: TempoMap; tempoOffsetSec: number;
  tracks: {
    id: string; slot: TrackSlot; displayName: string; role: InstrumentRole; color: string;
    position: number; defaultGainDb: number; defaultPan: number;
    channels: 1 | 2; sampleRate: number; durationSec: number; bytes: number;
    contentHash: string; objectKey: string;   // objectKey = Cache Storage key (LD-6)
    audioUrl: string; peaksUrl: string;       // presigned, expire at urlsExpireAt
  }[];
  urlsExpireAt: string;                       // ISO time
};

type Thread = {
  id: string;                                 // = id of the first comment
  trackSlot: TrackSlot | 'CLICK' | null;      // null = global
  startSec: number; endSec: number;
  resolvedAt: string | null; resolvedBy: string | null;
  comments: Comment[];                        // first comment, then replies by createdAt
};

type Comment = {
  id: string; authorId: string;
  body: string | null; deleted: boolean;
  createdAt: string; editedAt: string | null;
  likedBy: string[];                          // member ids
};

type ImportManifest = {
  slug: string; title: string; artist?: string; key?: string; setlistPosition?: number;
  durationSec: number;
  tempoMap: TempoMap; tempoMidiKey?: string; online: boolean; missing: string[];
  tracks: { slot: TrackSlot; displayName: string; role: InstrumentRole;
            objectKey: string; peaksKey: string; contentHash: string;
            bytes: number; channels: 1 | 2; sampleRate: number; durationSec: number }[];
};
```

### Rules

- **API-1 (MUST)**: Errors use one shape: `{ "error": { "code": "validation" | "unauthorized" | "forbidden" | "not_found" | "conflict", "message": string } }`, with status 400, 401, 403, 404 or 409.
- **API-2 (MUST)**: The comment list `ETag` is a hash of the newest change time of the song's comments and likes (`max` over `created_at`, `edited_at`, `deleted_at`, `resolved_at`, plus the number of likes). An unchanged list returns `304`.
- **API-3 (MUST)**: The client asks for new presigned URLs (`POST /api/songs/:slug/urls`) when `urlsExpireAt` is less than 10 minutes away and a file still needs a download.
- **API-4 (MUST)**: Import is idempotent: the same manifest twice gives the same database state, with `revision` + 1.
- **API-5 (MUST)**: Route handlers that use the database run on the Node.js runtime. Middleware checks only cookie signatures and does not call the database.

## 9. Audio engine

The engine decodes every track into an `AudioBuffer`, renders the click into one more buffer, and plays all buffers from one start time on one `AudioContext`. Seek, loop and sync then come from the Web Audio API itself, sample-accurately. The engine is a plain TypeScript class in `packages/engine`, with no React.

### Signal graph

For each channel (each audio track, `CLICK`, `COUNT`):

```
AudioBufferSourceNode (new one on each start)
  -> GainNode "fader"   (gainDb from the mixer)
  -> GainNode "gate"    (0 or 1 from mute and solo, MIX-2)
  -> StereoPannerNode   (pan)
  -> AnalyserNode       (meter, SHOULD)
  -> GainNode "master" -> AudioContext.destination
```

- **EN-1 (MUST)**: Fader, gate and pan nodes live as long as the song is loaded. Only the source nodes are new on each start (a source node can start only once).
- **EN-2 (MUST)**: Gain and pan changes use `setTargetAtTime(value, now, 0.01)`, never a direct `.value =` during playback.
- **EN-3 (MUST)**: A mono buffer goes into the `StereoPannerNode` and comes out as stereo with the pan applied.

### Playback

- **EN-4 (MUST)**: Start: `t0 = ctx.currentTime + 0.05`. If the count-in is on, the count source starts at `t0` and the song sources start at `t0 + countDuration`. Every song source (audio tracks and click) calls `start(tSong, offsetSec)` with the same `tSong` and the same `offsetSec`.
- **EN-5 (MUST)**: Position: `offsetSec + (ctx.currentTime - tSong)`, folded into the loop region when the loop is on, minus `ctx.outputLatency` (when the browser gives it) for display. The UI reads `getPosition()` in `requestAnimationFrame`. The engine does not push the position through React state.
- **EN-6 (MUST)**: Seek during playback: stop all sources, then start new ones at the new offset (EN-4, without count-in). Seek during pause only stores the new offset.
- **EN-7 (MUST)**: Loop: each song source gets `loop = true`, `loopStart` and `loopEnd`. A change of the region during playback updates these values on the running sources. If the playhead is then outside the new region, the engine seeks to the region start.
- **EN-8 (MUST)**: Loop off during playback: set `loop = false` on the running sources. Playback continues to the song end.
- **EN-9 (MUST)**: Song end (no loop): the engine goes to `paused` at `durationSec` and emits `ended`.
- **EN-10 (MUST)**: The first `play()` call runs inside the user's click or tap. It calls `ctx.resume()`. On Safari it also sets `navigator.audioSession.type = "playback"` when that API exists. Without it, iOS treats the page as ambient audio and the ringer switch mutes Web Audio. A WebKit engineer states that pages can set this type since iOS 17 ([WebKit bug 237322](https://bugs.webkit.org/show_bug.cgi?id=237322)).
- **EN-11 (MUST)**: When the context goes to `suspended` or `interrupted` (phone call, other app), the engine goes to `paused` and keeps the position.

### Click and count rendering

- **EN-12 (MUST)**: The click buffer is mono, 44.1 kHz, with the full song length. The engine writes the click sounds straight into a `Float32Array` at `round(beatSec × 44100)` for each beat from `beatsBetween(0, durationSec)`. Normal beat: 1,000 Hz sine, 25 ms, exponential decay, peak 0.5. Accent (downbeat): 1,600 Hz, peak 0.8. No `OfflineAudioContext` is needed for this.
- **EN-13 (MUST)**: A change of `accentsOnly` or of `tempoOffsetSec` renders the click buffer again. During playback the engine then restarts the click source at the current position.
- **EN-14 (MUST)**: The count buffer is rendered for each start: `bars × beatsPerBar` beats at the tempo and time signature of the start bar (CNT-2, CNT-5). Each beat uses the voice sample for its number (`/public/count/<n>.m4a`, decoded once and kept), or the accent click if the sample is missing.

### Loading and memory

- **EN-15 (MUST)**: The loader reads a file from Cache Storage (`caches.open("stemroom-audio-v1")`, key `/__audio/<objectKey>`). On a miss, it fetches the presigned URL, stores the response in the cache, then decodes. The engine calls `navigator.storage.persist()` once.
- **EN-16 (MUST)**: When the cache holds more than 1.5 GB, the loader deletes the least recently used song files (it keeps an index with last-use times in `localStorage`).
- **EN-17 (MUST)**: The loader limits parallel decodes (NFR-3) and drops the compressed `ArrayBuffer` right after each decode.
- **EN-18 (MUST)**: `estimateDecodedBytes(tracks)` returns the sum of `durationSec × channels × sampleRate × 4` plus the click buffer. The UI uses it for LD-3.

### Mix render (DL-2)

- **EN-19 (MUST)**: `renderMix()` builds the same graph (without analysers) in an `OfflineAudioContext(2, frames, 44100)` with the current mix, renders the range, then encodes 16-bit PCM WAV in a Web Worker. Samples above ±1.0 are clipped.
- **EN-20 (SHOULD)**: Progress: call `offlineCtx.suspend(t)` every 10 seconds of song time, report the progress, then `resume()`. Where `suspend` is not available, the UI shows an indeterminate progress bar. Cancel ignores the render result.
- **EN-21 (MUST)**: With `inPieces` (the mixer and the phone player), a song is ready when the 5 seconds from the playhead on are there. The engine cuts the `.m4a` files into pieces of 10 seconds while they download, decodes the pieces from the playhead on first, and writes them into buffers of the full length that may already play. It does not wait for the cache or the count voices. Decoders differ in how many samples they leave out at the start of a piece (iOS), so the engine measures this first with a tiny built-in click, and lines the pieces up with it. More than 4 files download in rounds: the first 512 KB of each file, then 2 MB of each in turn, 4 at a time. A playhead that reaches a missing piece waits for it (`isWaiting()`), and goes on without a count-in. `renderMix()` waits until all the audio is there. Firefox takes the samples of a buffer when it starts to play, so there a track that still loads plays copies of up to 30 seconds, and each one follows the one before without a gap. A file that cannot be cut, or a context that does not run at 44.1 kHz takes the usual way: the whole file first.

### TypeScript contract

```ts
// packages/engine/src/index.ts
export type ChannelId = TrackSlot | 'CLICK' | 'COUNT';
export type EngineState = 'idle' | 'loading' | 'ready' | 'counting' | 'playing' | 'paused' | 'error';

export type LoadInput = {
  durationSec: number;
  tempoMap: TempoMap;
  tempoOffsetSec: number;
  tracks: { slot: TrackSlot; objectKey: string; url: string; channels: 1 | 2; durationSec: number; bytes: number }[];
  lightMode?: boolean;
};

export type ChannelParams = { gainDb: number | null; pan: number; mute: boolean; solo: boolean };

export interface Engine {
  load(input: LoadInput): Promise<void>;
  unload(): void;
  play(): Promise<void>;
  pause(): void;
  stop(): void;
  seek(sec: number): void;
  getPosition(): number;                        // song seconds
  getState(): EngineState;
  setLoop(region: { startSec: number; endSec: number } | null): void;
  setLoopEnabled(on: boolean): void;
  setChannel(id: ChannelId, p: Partial<ChannelParams>): void;
  setMaster(gainDb: number): void;
  setClickOptions(p: { accentsOnly?: boolean; tempoOffsetSec?: number }): void;
  setCountIn(p: { enabled?: boolean; bars?: 1 | 2 }): void;
  applyMix(state: MixStateV1): void;
  getLevels(): Partial<Record<ChannelId, number>>; // peak 0..1 since the last call
  renderMix(o: { includeClick: boolean; range?: { startSec: number; endSec: number };
                 signal?: AbortSignal; onProgress?: (f: number) => void }): Promise<Blob>;
  on(e: 'state' | 'loadprogress' | 'trackready' | 'ended' | 'error', cb: (payload: unknown) => void): () => void;
}

export function createEngine(opts?: { sampleRate?: number; maxParallelDecodes?: number }): Engine;
export function estimateDecodedBytes(input: Pick<LoadInput, 'tracks' | 'durationSec'>): number;
```

The engine has unit tests for all pure parts (solo logic, position math, click sample placement, count buffer length) and an in-browser test page at `/dev/engine` (development builds only) for manual checks.

## 10. UI screens and layout

The song page is the product; all other screens are simple forms and lists. Design for a laptop first and a phone second: the phone layout keeps all MUST features but shows the mixer and the comments as sheets.

### Screens

| Route | Purpose | Main elements |
| --- | --- | --- |
| `/enter` | Band password | One password field, one button |
| `/who` | Pick a member | Member buttons (color, name), "Admin" link |
| `/` | Setlist | Song rows (SL-1, SL-3) |
| `/songs/[slug]` | Study a song | Transport, timeline, track rows, comment panel |
| `/admin` | Admin login and menu | Links to members and songs |
| `/admin/members` | Members (AD-1) | Table with inline edit, "Add member" |
| `/admin/songs` | Songs (AD-2) | Drag-and-drop setlist, archive toggle |
| `/admin/songs/[id]` | One song (AD-3, AD-4, AD-6) | Metadata form, track table, tempo map view, offset field with "Test with click" |

### Song page, desktop (≥ 1024 px)

```
+--------------------------------------------------------------------------------------+
| < Setlist   DREAM BIG · F#m                                [Denis v] [Download mix]  |
+--------------------------------------------------------------------------------------+
| [|<] [ > ] [ [] ]  [Loop] [Click] [Count 1|2]   01:23.4  bar 17.3   96 BPM 4/4  Master |
+---------------------+----------------------------------------------------+-----------+
|                     | Intro    | Verse 1          | Chorus            |  ruler     | Comments  |
|                     |=====[ loop region ]=======                         | (markers)  | [All v]   |
|  Global             |   o          o---o                                 |            |           |
+---------------------+----------------------------------------------------+ Thread    |
| LV   [M][S] ---|--- | ~~~~~~~~~~~~~~~ waveform ~~~~~~~~~~~~ o            | card      |
|      pan  meter  dl |                                                    |           |
| BV 1 [M][S] ---|--- | ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~         | Thread    |
| ...                 |                          | playhead                | card      |
| Click [M] ---|---   | |  |  |  |  |  |  |  |  |  |  |  |  |  |          |           |
| Count [M] ---|---   |                                                    | [+ New]   |
+---------------------+----------------------------------------------------+-----------+
```

- The left column holds the channel strip of each row: name with color, mute, solo, fader, pan, meter, download.
- The center column is the timeline: ruler with bar numbers and markers, the loop region, the global comment lane, then one waveform lane per track. Comment markers sit on their lane: a dot for a point, a bar for a range.
- The right column is the comment panel (CM-9). It collapses to an icon.
- The playhead is one vertical line over all lanes, drawn on its own canvas layer and moved in `requestAnimationFrame`.

### Song page, phone: practice player (PH)

- **PH-1 (MUST)**: A phone (from the user agent; not a tablet) opens a practice player in place of the mixer. Two waveforms, the band and one part, move sideways under a fixed playhead in the centre; a drag moves through the song. Above them: the name of the current section and the bars until the next one. Below them: a map of the song (a tap goes to a section), previous and next section, repeat this section, play, and a new comment at the playhead. A comment shows on the tape for a moment when the playhead passes it. `?mixer=1` opens the full mixer, which then has a "Practice view" button to come back. A song without phone mixes opens the mixer too. The screen stays on while the song plays.
- **PH-2 (MUST)**: The ingest makes `<slug>/practice/no-<stem>.m4a` for each stem except the backing track and the cues: all the other stems without the cues, at the levels of the exports, with a limiter at −1 dBFS. They do not use the gains and pans of the admin or of a member. The player loads this mix, the stem and the cues in the audio engine, so they stay in sync.
- **PH-3 (MUST)**: One slider goes from only the band, over the whole song (the default), to only the part. The part is the member's own; a tap on its name picks another one, and the song goes on from the same place.
- **PH-4 (MUST)**: Click and cues each have a button and are off by default. The cues button shows only when the song has cues. A third button opens a sheet with their volumes (−30 to +6 dB). A change turns that guide on. The volumes stay on the phone, for all songs, and do not touch the member's mix.
- **PH-5 (MUST)**: A partial song (SL-4) opens here when it has at least two stems. The band label gives the number of stems so far, and the list of parts shows the missing ones without a way to pick them. For the missing parts the ingest makes one mix of all the stems so far (`practice/full.m4a`). A member whose part is missing hears that mix, with a message in place of the slider.

### Full mixer on a narrow screen (< 768 px)

- Top: title and member. Under it, a sticky transport bar with play, stop, loop, click, count and position.
- Body: the timeline with compact rows (name, M, S, waveform). A tap on a track name opens a bottom sheet with the fader, pan and download for that track.
- A "Mixer" button opens a full-screen sheet with all channel strips side by side (horizontal scroll).
- A "Comments" button opens the comment panel as a bottom sheet.
- Comment creation: long-press on a lane sets a point; drag sets a range.

### UI rules

- **UI-1 (MUST)**: The timeline fits the whole song to the width by default. Zoom (`Ctrl` + wheel, pinch, or +/− buttons) from 1× to 16× is a SHOULD.
- **UI-2 (MUST)**: Waveforms draw on `<canvas>` from the peaks file, scaled for `devicePixelRatio`. A muted or inaudible track draws its waveform at 35% opacity.
- **UI-3 (MUST)**: Track colors come from the admin settings. Member colors mark comment authors.
- **UI-4 (MUST)**: The page shows a clear state for loading, decode errors, expired links (it refreshes them, API-3), and offline ("No network: comments are not up to date").
- **UI-5 (MUST)**: Dark theme by default (rehearsal rooms are dark), light theme as an option.

## 11. Agent workstreams

One agent builds the foundation and freezes the contracts first. Then seven workstreams run in parallel, each in its own directories, against those contracts and fakes. One integration agent joins the parts, runs the device tests and deploys.

&#91;embedded content: agent workstreams · 3 phases, 10 streams\]

Arrows inside Phase 1 show the main dependencies: WS2 and WS3 need the tempo package, WS7 needs the backend, WS6 needs the player timeline (and the backend auth helpers).

### Workstreams

| WS | Name | Owns (directories) | Needs | Delivers | Requirements |
| --- | --- | --- | --- | --- | --- |
| WS0 | Foundation and contracts | repo root, `packages/shared`, `apps/web/src/server/db`, `fixtures/`, CI | – | Monorepo, Next.js skeleton, Drizzle schema and migrations, all zod schemas and types of sections 6–9, `FakeEngine`, API stubs that return fixture data, fixture song generator, CI (typecheck, lint, unit tests) | NFR-13, NFR-15, section 6 |
| SP-1 | Spike: AAC priming | `spikes/aac-priming/` | WS0 fixtures | A test page and a report: onset offset of an AAC-encoded click in each target browser, and the correction rule | Section 7 risk |
| WS1 | Tempo package | `packages/tempo` | WS0 | MIDI to `TempoMap`, time and bar.beat math, `beatsBetween` | TM-1 to TM-3 |
| WS2 | Audio engine | `packages/engine`, `apps/web/src/app/dev/engine` | WS0, WS1 (stub until ready), SP-1 result | `createEngine()` that passes the contract tests, cache loader, click and count rendering, mix render and WAV encoder | EN-1 to EN-21, LD-4 to LD-6, NFR-1 to NFR-3 |
| WS3 | Ingest CLI | `tools/ingest` | WS0, WS1 | `pnpm ingest` with all steps and options of section 7 | ST-1 to ST-5, NFR-4 |
| WS4 | Backend API and auth | `apps/web/src/app/api`, `apps/web/src/server` (not `db/schema`), `apps/web/src/middleware.ts` | WS0 | All endpoints of section 8, cookie auth, R2 signer, import transaction | AUTH-1 to AUTH-7, API-1 to API-5, ST-4, ST-6 |
| WS5 | Song page and player UI | `apps/web/src/features/player`, `apps/web/src/app/songs` | WS0 (`FakeEngine`), WS4 stubs | Transport, timeline, waveforms, channel strips, loop UI, download dialogs, mix save and restore, phone layout | SL-1 to SL-3, LD-1 to LD-3, MIX-*, TR-*, CLK-5, CNT-1 to CNT-5 UI, LP-*, DL-*, UI-\* |
| WS6 | Comments | `apps/web/src/features/comments`, comment route handlers in `apps/web/src/app/api/comments` and `.../songs/[slug]/comments` | WS0, WS4 auth helpers, WS5 lane overlay slot | Comment lanes, thread markers, side panel, create, reply, like, edit, delete, resolve, polling with ETag | CM-1 to CM-12, LP-4 |
| WS7 | Entry and admin UI | `apps/web/src/app/(auth)`, `apps/web/src/app/admin`, `apps/web/src/features/admin` | WS0, WS4 | `/enter`, `/who`, all admin pages | AD-1 to AD-6 |
| WS8 | Integration, QA, deploy | `e2e/`, `docs/`, Vercel and R2 setup | All | Real engine in the UI, Playwright tests, device test report, deploy, runbook | Section 12 |

### Order

1. **Phase 0 (1 agent, WS0)**. Ends when the contracts are merged and CI is green. SP-1 starts as soon as the fixtures exist.
2. **Phase 1 (7 workstreams in parallel: WS1 to WS7)**. WS1 is small: its agent finishes first and then helps WS2 with click and count tests.
3. **Phase 2 (WS8, then fixes by the owners)**. WS8 replaces `FakeEngine` with the real engine, runs the full test plan, and opens issues tagged with the owning WS.

### Rules for all agents

- **AG-1**: Work only in the directories that your WS owns. A change in another WS's directory needs a PR that the owner reviews.
- **AG-2**: The contracts in `packages/shared` and the `Engine` interface are frozen after Phase 0. A change needs a PR labelled `contract-change` that names every affected WS. WS8 approves it.
- **AG-3**: One branch per WS, small PRs (≤ 400 changed lines where possible). Each PR title starts with the WS and lists the requirement IDs it closes, for example `WS5: loop handles (LP-1, LP-2)`.
- **AG-4**: A PR merges only with green CI: typecheck, lint, unit tests, and the Playwright smoke test once WS8 adds it.
- **AG-5**: Each requirement has at least one test whose name contains its ID, or a manual check in `docs/manual-checks.md` when an automated test is not possible (audio quality, device behavior).
- **AG-6**: Do not add dependencies that section 5 does not list without a note in the PR that says why.
- **AG-7**: Use the fixture song for all development. Real band audio stays out of the repository.

### Contracts WS0 must provide

- `packages/shared`: `TrackSlot`, `InstrumentRole`, `MixStateV1`, `SongManifest`, `Thread`, `Comment`, `ImportManifest`, `Member`, `SongListItem`, error shape.
- `packages/tempo`: the `TempoMap` type and function signatures (bodies may throw `not implemented`).
- `packages/engine`: the `Engine` interface and a `FakeEngine` that keeps state and moves the position with a timer, with no audio.
- `apps/web`: a `<TimelineLane>` component with an `overlay` slot (WS6 draws comment markers in it) and a `timeToX` / `xToTime` helper from the timeline zoom state.
- `fixtures/`: a script that makes a 30-second test song: 4 stems (sine tones on different notes, one mono), a tempo MIDI with a tempo change (100 to 120 BPM at bar 5), one bar of 3/4, two markers, and an `.m4a` version made with the ingest encoder settings.

## 12. Testing and acceptance

Audio correctness is tested by rendering, not by listening: the engine renders the fixture song offline, and tests measure samples. People listen only for the device checks at the end.

### Test levels

| Level | Tool | Scope | Runs |
| --- | --- | --- | --- |
| Unit | Vitest | `packages/tempo`, pure parts of `packages/engine`, zod schemas, WAV encoder, solo logic | Every PR |
| API | Vitest + PGlite (Postgres in-process) | Route handlers with a real schema; R2 calls mocked | Every PR |
| Audio render | Vitest browser mode or Playwright (Chromium, WebKit) | `renderMix()` on the fixture song; sample checks below | Every PR touching `packages/engine` |
| End-to-end | Playwright (Chromium, WebKit, mobile viewport) | User flows below, against a preview deployment with the fixture song | Every PR after WS8 sets it up |
| Device | People, checklist in `docs/device-report.md` | Real phones and laptops of the band | Before release |

### Audio render checks (automated)

- **T-AUD-1** (TR-6, NFR-9): Render with only `LV` audible. Cross-correlate with the decoded `LV` source. The best lag is 0 samples.
- **T-AUD-2** (LP-3, NFR-8): Render a loop region for 3 passes. The output equals the region repeated 3 times, sample for sample (within float rounding).
- **T-AUD-3** (CLK-2, CLK-4): Render the click only. Each onset is at the sample that `beatsBetween()` gives, ±1 sample, through the tempo change and the 3/4 bar. Downbeats are louder.
- **T-AUD-4** (MIX-2): For each row of the solo truth table (no solo; one solo; solo + mute on the same track), the render of each track is silent or not silent as expected.
- **T-AUD-5** (EN-3, MIX-1): Pan −1 on a mono track gives a silent right channel; gain −∞ gives silence; +6 dB gives about 2× amplitude.
- **T-AUD-6** (CNT-1, CNT-2): Count buffer for a 4/4 bar at 120 BPM, 1 bar, is 2.0 s long with 4 onsets. Play from the middle of bar 9 starts the song at the start of bar 9.
- **T-AUD-7** (DL-2): The WAV file has a valid header, 2 channels, 44.1 kHz, 16-bit, and the expected number of frames.

### End-to-end flows (automated)

1. Wrong band password shows an error; the right one opens `/who`.
2. Pick a member; the setlist shows the fixture song; open it; waveforms show before audio is ready.
3. Play, pause, seek, stop; the position display changes as expected (read through a `window.__stemroom` debug hook in test builds).
4. Mute, solo, fader change; reload the page; the mix comes back (MIX-6).
5. A member with the `bass` role sees the bass track muted on the first visit (MIX-7).
6. Drag a loop region; it snaps to bars; turn the loop on.
7. Create a global range comment and a track comment; reply; like; a second member (second browser context) sees them within 30 s; resolve hides the marker.
8. Edit and delete own comment; the delete button is not there on another member's comment.
9. Download one track and the mix; the file names match DL-1 and DL-4.
10. Admin: add a member, reorder the setlist, archive a song, change the tempo offset.
11. Without cookies, every `/api` route except `/api/auth/enter` returns 401.

### Device checks (manual, before release)

Run on at least: one iPhone (iOS 17 or later), one Android phone, one Mac with Safari, one Windows or Mac laptop with Chrome. Record the results in `docs/device-report.md`.

- [ ] The longest song in the set loads and plays; note load time and the memory warning, if any.
- [ ] Click sits on the beat of the drum stem by ear, at the start and at the end of the song.
- [ ] Loop of 2 bars over a tempo change has no audible gap or click.
- [ ] With the iPhone ringer switch on silent, the audio plays (EN-10).
- [ ] A phone call or another app's audio pauses playback; play again continues from the same place.
- [ ] Second load of a song works with the network off (files from Cache Storage), except comments.
- [ ] Fader moves during playback make no clicks or pops.

### MVP release criteria

- [ ] All MUST requirements are done, each with a test or a manual check (AG-5).
- [ ] SP-1 is closed, and its correction is in the engine.
- [ ] The real set (20–25 songs) is imported with the CLI.
- [ ] At least 3 band members used the app on their own devices for one week, and no open bug blocks playback, mixing or comments.

## 13. Risks, open questions and backlog

The two largest risks are phone memory on long songs and click alignment after AAC decode. Both have a test (NFR-2 device check, SP-1) before release.

### Risks

| Risk | Effect | Mitigation | Owner |
| --- | --- | --- | --- |
| iOS stops the tab on memory use; WebKit engineers reproduced a tab kill above 1.5 GB during parallel decodes | Long songs crash on iPhones | Mono files (NFR-4), decode limit (NFR-3), budget warning and light mode (LD-3, LD-5), test with the longest song | WS2, WS8 |
| AAC priming handled differently per browser | Click early or late against the stems | SP-1 measures it; per-browser offset; FLAC fallback | SP-1, WS2 |
| Browser deletes Cache Storage (quota, or long periods without visits) | Slower loads, no offline playback | Automatic download again on a miss; `navigator.storage.persist()` | WS2 |
| Band password shared outside the band | Anyone can read and post as a member | Change `BAND_PASSWORD_HASH` and `SESSION_SECRET` to log everyone out; per-member PIN is in the backlog | Admin |
| R2 presigned URLs work only on the S3 API domain | No custom domain for audio; CORS must be right | ST-4 and ST-5 | WS4, WS8 |
| Neon compute sleeps after 5 minutes | First request after a pause is slower (a few hundred ms, Neon's own figure) | Accept; the UI shows loading states | – |
| Vercel Hobby is for non-commercial use | Not allowed if the app becomes a paid product | Move to Vercel Pro before any public or paid use | Admin |

### Open questions for the admin

- [ ] UI language: English only, or Italian too?
- [ ] Count-in voice: record your own "1" to "12" samples, or use clicks only?
- [ ] Longest song in the set: is 6:00 the right upper limit for the budget calculations?
- [ ] 6/8 and other compound meters: click on each eighth (current spec) or on each dotted quarter?
- [ ] Should members see each other's mixes ("use Marco's mix")? Not in the MVP now.
- [ ] Do comments need a notification (email, Telegram) when someone replies?

### Backlog after the MVP (priority order)

1. Offline mode: "Download the whole set" button and a PWA install, for rehearsal rooms without network.
2. Tempo change without pitch change: one time-stretcher on the master bus (for example Signalsmith Stretch, WASM in an AudioWorklet), after the mix, before the click. The click is then rendered at the new tempo.
3. Per-member PIN, `@mentions` in comments, and reply notifications.
4. Stem upload through the admin UI (presigned PUT to R2, encode in the browser or in a background job).
5. Streaming engine for very long songs (decode in chunks with WebCodecs, play through an AudioWorklet ring buffer), behind the same `Engine` interface.
6. Rehearsal mode: play the setlist in order with a pause between songs.
7. MP3 or AAC export of the mix.
8. Sheet music per part, synced to the timeline.

### Sources

- [Cloudflare R2 pricing](https://developers.cloudflare.com/r2/pricing/) (free tier: 10 GB storage, free egress)
- [Cloudflare R2 presigned URLs](https://developers.cloudflare.com/r2/api/s3/presigned-urls/) (S3 API domain only, 7-day maximum expiry)
- [Neon Free plan limits](https://neon.com/faqs/free-plan-limits-and-quotas) (1 GB storage, scale to zero after 5 minutes)
- [Neon vs Supabase free plans](https://neon.com/guides/neon-vs-supabase-free-plan) (wake-up time; a vendor comparison)
- [Supabase pricing](https://supabase.com/pricing) (free projects pause after 1 week of inactivity)
- [@tonejs/midi](https://github.com/Tonejs/Midi) (tempo and time-signature events, PPQ)
- [WebKit bug 237322](https://bugs.webkit.org/show_bug.cgi?id=237322) and [WebKit bug 251532](https://bugs.webkit.org/show_bug.cgi?id=251532) (`navigator.audioSession.type = "playback"` and the ringer switch)
- [WebKit bug 227636](https://bugs.webkit.org/show_bug.cgi?id=227636) (iOS tab kill during parallel `decodeAudioData`)
- [WebKit bug 238546](https://bugs.webkit.org/show_bug.cgi?id=238546) (inconsistent Opus support in Safari; reason for AAC)
- [Signalsmith Stretch for Web Audio](https://www.npmjs.com/package/signalsmith-stretch) (backlog item 2)
