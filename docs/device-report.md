# Device report

Manual checks before release (plan section 12). One column per device; write ✅, ❌ (with a note below) or – (not tested).

| Check | iPhone (iOS ≥ 17, Safari) | Android (Chrome) | Mac (Safari) | Laptop (Chrome) |
| --- | --- | --- | --- | --- |
| Device / OS / browser version | | | | |
| Longest song loads and plays (load time, memory warning?) | | | | |
| Click on the beat of the drums, at the start and the end | | | | |
| 2-bar loop over a tempo change: no gap or click | | | | |
| iPhone ringer on silent: audio still plays (EN-10) | | – | – | – |
| Phone call / other app audio pauses; Play continues from the same place | | | – | – |
| Second load works with the network off (except comments) | | | | |
| Fader moves while playing: no clicks or pops | | | | |
| Download a track and the mix; files open | | | | |
| SP-1: `/dev/engine` → "SP-1" button, lag in samples | | | | |

## SP-1 (AAC priming)

Open `/dev/engine` (log in first), press **SP-1**, write the lag here and in `docs/spikes/sp-1-aac-priming.md`. Chromium on macOS: lag 0.

## Notes

-
