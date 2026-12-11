# SP-1: AAC priming

Purpose: measure whether each target browser removes the AAC encoder delay (priming) at decode time, so the generated click lines up with the audio (project-plan section 7, "Risk: AAC encoder delay").
The result decides whether the engine needs a per-browser offset or the FLAC fallback.

## How to run

Open `/dev/engine` in the browser, click "Measure AAC offset (SP-1)" and copy the output into the table. Positive lag = the m4a audio is late versus the source.

## Results

| Browser | OS | Decoded frames | Lag (samples) | Lag (ms) |
| --- | --- | --- | --- | --- |
| Chromium 156 (Claude desktop app browser) | macOS 14 | 1323000 (= 30.000 s) | 0 | 0.000 |

## Decision

Chromium removes the priming (0 samples). Still pending: Safari macOS, Safari iOS, Firefox. On a phone, open the dev server through your LAN IP (for example `http://192.168.x.x:3000/dev/engine`).
