# Setlist folder

Keep one folder on your computer. After every change, run:

```bash
pnpm ingest "<setlist folder>"
```

It uploads only what changed. You can also give it one song folder.

```
My Setlist/
  _cues/
    36 Verse.wav
    37 Chorus.wav
  01 Dream Big/
    song.yaml
    midi/
      tempo.mid
      cues.mid
    wav/
      Lead vocal.wav
      Bass.wav
    aac/              made for you, do not edit
  02 Next Song/
    song.yaml
```

R2 has the same folders, one per song at the root, without the number (`dream-big/`).

## Song folder name

`01 Dream Big`: the number is the place in the setlist, the rest is the title. Change the number to reorder. The order in the folder replaces an order made in the admin pages at the next run. A new *title* makes a new song, without the old comments and mixes; to change only the displayed title, use `title:` in `song.yaml`. A folder you delete stays in the app until you archive the song in the admin.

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

The mapping is the file name: `36 Verse.wav` plays on MIDI note 36. Use the number, not the note name: 60 is C3 in some programs and C4 in others. The samples are shared by all songs. The command mixes them into one "Cues" track, with its own volume and mute. Velocity and note length do not matter. A note with no sample shows as "cue sample 40" in the missing list.

After you change a sample, run the command again.
