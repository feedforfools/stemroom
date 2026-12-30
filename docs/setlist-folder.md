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
    lyrics.pdf        optional: the text of the song
    midi/
      tempo.mid       tempo and cues
    wav/
      lv.wav
      bass.wav
    cues/             optional: recorded cues of this song
      choir-cues.wav
    aac/              made for you, do not edit
    practice/         made for you: the mixes for the phone player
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
online: false                # true = the band can open it, also while stems are missing
stems: [lv, bv1, keys, guitar, drums, bass, bt]
artist: Someone              # the rest is optional
key: F#m
transposeSemitones: -2
```

`stems` is what the song needs when it is finished.

| | `online: false` | `online: true` |
| --- | --- | --- |
| All files there | Offline | **Online** |
| A stem or a cue sample missing | Offline, "Waiting for: Bass" | **Partial**, "Waiting for: Bass" |
| No tempo, or no stem at all | Offline, "Waiting for: tempo.mid" | **Error**, "Missing: tempo.mid" |

Online and partial songs open. A partial song plays the stems that are there and shows a place for the others. When you add a stem, run the command again. The phone player needs at least two stems; before that, a phone opens the mixer.

## Stems

One WAV per stem, with these names:

| File | In the player |
| --- | --- |
| `drums.wav` | Drums |
| `bass.wav` | Bass |
| `guitar.wav` | Guitar |
| `keys.wav` | Keys |
| `lv.wav` | Lead vocal |
| `bv1.wav`, `bv2.wav` | BV 1, BV 2 |
| `bt.wav` | Backing track |

The `stems` list takes the names of either column; the files always have the short names. You can add two names of your own per song (for example Percussion). All WAVs start at the same point as the MIDI.

You do not make compressed files: the command makes AAC (256 kbps stereo, 128 kbps mono) from the WAVs, to play, and FLAC without any loss, to download. The app gives the FLAC as it is or turns it back into a WAV. Your WAVs stay on your computer only.

## Lyrics

One PDF per song, `lyrics.pdf`, in the song folder next to `song.yaml`. Only the originals need one. The band downloads it from the setlist, also while the song is offline, and from the song page. A song without it is not partial: it is not in the Lyrics menu, and the button on its page is disabled. The summary after the import shows `lyrics: yes` or `lyrics: none`. To take the lyrics away, delete the file and run the command again.

## MIDI

One file per song, `tempo.mid`: the cue track, exported from the DAW together with the tempo and the time signatures. It must start at the same point as the WAVs. Put only cue notes in it.

In Logic: select the cue region, then **File > Export > Selection as MIDI File**.

The summary after the import shows the number of tempo events and the bar where each section starts, so you can check them. A file without a tempo is reported as missing "tempo in tempo.mid".

### Sections

The cues make the sections in the player. A cue comes before its part, so the part starts on the **first bar line after the cue**, or after the count that follows it:

| Bar 7 | Bar 8 | The chorus starts at |
| --- | --- | --- |
| | CHORUS | Bar 9 |
| CHORUS | ONE TWO THREE FOUR | Bar 9 |
| CHORUS | | Bar 8 |

- If the first part cue is not INTRO, the song starts with a section INTRO from bar 1.
- A section ends where the next one starts. END ends the last part; what comes after it is a section with the name END.
- Notes 47 to 59 name a section. Counts and instrument cues (BASS, DRUMS) never do.
- A note up to a 16th before a bar line counts as on it.
- If the file has no part cues, its markers become the sections.

## Cue samples

The mapping is the file name: `48 VERSE.m4a` plays on MIDI note 48. The numbers come from the Logic instrument `Cues.exs`, where C3 is 60:

| Notes | Cues |
| --- | --- |
| 29–36 (F0–C1) | ONE, ONE 6_8, TWO, TWO 6_8, THREE, THREE 6_8, FOUR, FOUR 6_8 |
| 47–56 (B1–G#2) | INTRO, VERSE, VERSE 2, PRE CHORUS, BREAK, CHORUS, BRIDGE, SOLO, OUTRO, END |
| 60–65 (C3–F3) | BASS, DRUMS, GUITAR, KEYS, BAND, FULL BAND |

To add a cue, put a file with a free number in `_cues/` (WAV, AIFF, MP3 or M4A): 57 to 59 for a part, 66 or higher for anything else. The text after the number is the section name. The samples are shared by all songs. The command mixes them into one "Cues" track, with its own volume and mute. Velocity and note length do not matter. A note with no sample shows as "cue sample 40" in the missing list.

After you change a sample, run the command again.

### Recorded cues of one song

For a cue that does not come from the MIDI file, such as the notes for a choir that starts a cappella, make a folder `cues/` in the song folder and put the audio file in it, with any name (WAV, AIFF, MP3 or M4A). It starts at the same point as the WAVs in `wav/`, so for a cue later in the song, export it from bar 1. The command mixes it into the "Cues" track, together with the MIDI cues. More than one file is fine.

A `wav/cues.wav` replaces the whole "Cues" track, so the files in `cues/` do not play then.

## Click

You do not supply a click. The player makes it from the MIDI file: a higher, louder sound on beat 1 of each bar and a lower one on the other beats (each eighth in 6/8). It follows every tempo and time signature change.
