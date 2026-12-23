# Setlist folder

Keep one folder on your computer. After every change, run:

```bash
pnpm ingest "<setlist folder>"
```

It uploads only what changed. You can also give it one song folder.

```
My Setlist/
  setlist.txt         the song order
  _cues/
    48 VERSE.m4a
    52 CHORUS.m4a
  Dream Big/
    song.yaml
    midi/
      tempo.mid
      cues.mid
    wav/
      Lead vocal.wav
      Bass.wav
    aac/              made for you, do not edit
  Next Song/
    song.yaml
```

R2 has the same folders, one per song at the root (`dream-big/`), and copies of `setlist.txt` and `_cues/`.

## setlist.txt

One song folder name per line, in the order you want. Lines that start with `#` are for your own notes.

```
# Covers
Next Song

# Originals
Dream Big
```

To reorder, move the lines and run the command on the setlist folder. This replaces an order made in the admin pages. A song folder that is not in the file goes last, with a warning. A line with no matching folder stops the run before anything changes.

## Song folder name

The folder name is the title. A new folder name makes a new song, without the old comments and mixes; to change only the displayed title, use `title:` in `song.yaml`. A folder you delete stays in the app until you archive the song in the admin.

## song.yaml

```yaml
online: false                # true = the band can open it
stems: [Lead vocal, BV 1, Keys, Guitar, Drums, Bass, Backing track]
artist: Someone              # the rest is optional
key: F#m
transposeSemitones: -2
```

`stems` is what the song needs when it is finished.

| | `online: false` | `online: true` |
| --- | --- | --- |
| All files there | Offline | **Online** |
| Something missing | Offline, "Waiting for: Bass" | **Error**, "Missing: Bass" |

Only online songs open.

## Stems

One WAV per stem, with the name from the list. That is also the track name in the player. Standard names: Lead vocal, BV 1, BV 2, Keys, Guitar, Drums, Bass, Backing track, Cues. You can add two names of your own per song (for example Percussion). All WAVs start at the same point as the MIDI.

You do not make compressed files: the command makes AAC (256 kbps stereo, 128 kbps mono) from the WAVs.

## MIDI

- `tempo.mid` (needed): tempo changes, time signatures, and **markers** for the parts (Intro, Verse, Chorus). They become the sections in the player.
- `cues.mid` (optional): one note per cue, on any track.

## Cue samples

The mapping is the file name: `48 VERSE.m4a` plays on MIDI note 48. The numbers come from the Logic instrument `Cues.exs`, where C3 is 60:

| Notes | Cues |
| --- | --- |
| 29–36 (F0–C1) | ONE, ONE 6_8, TWO, TWO 6_8, THREE, THREE 6_8, FOUR, FOUR 6_8 |
| 47–56 (B1–G#2) | INTRO, VERSE, VERSE 2, PRE CHORUS, BREAK, CHORUS, BRIDGE, SOLO, OUTRO, END |
| 60–65 (C3–F3) | BASS, DRUMS, GUITAR, KEYS, BAND, FULL BAND |

To add a cue, put a file with a free number in `_cues/` (WAV, AIFF, MP3 or M4A). The samples are shared by all songs. The command mixes them into one "Cues" track, with its own volume and mute. Velocity and note length do not matter. A note with no sample shows as "cue sample 40" in the missing list.

After you change a sample, run the command again.

## Click

You do not supply a click. The player makes it from `tempo.mid`: a higher, louder sound on beat 1 of each bar and a lower one on the other beats (each eighth in 6/8). It follows every tempo and time signature change.
