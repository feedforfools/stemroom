import { describe, expect, it } from 'vitest';
import { missingStems, songStatus } from './index.ts';

describe('SL-4', () => {
  it('a song opens with a tempo and one stem', () => {
    expect(songStatus(false, [], ['BASS'])).toBe('offline');
    expect(songStatus(true, [], ['BASS'])).toBe('online');
    expect(songStatus(true, ['Drums'], ['BASS'])).toBe('partial');
    expect(songStatus(true, ['cue sample 40'], ['BASS', 'CUES'])).toBe('partial');
    expect(songStatus(true, ['Drums', 'tempo.mid'], ['BASS'])).toBe('error');
    expect(songStatus(true, ['tempo in tempo.mid'], ['BASS'])).toBe('error');
    expect(songStatus(true, ['Drums'], [])).toBe('error');
    expect(songStatus(true, ['Drums'], ['CUES'])).toBe('error');
  });

  it('missing stems get the slot that they will have', () => {
    const slots = (missing: string[], present: Parameters<typeof missingStems>[1]) => missingStems(missing, present).map((m) => [m.slot, m.displayName]);
    expect(slots(['Lead vocal', 'Percussion', 'tempo.mid', 'cue sample 40'], ['BASS'])).toEqual([['LV', 'Lead vocal'], ['SPARE1', 'Percussion']]);
    expect(slots(['Strings'], ['SPARE1'])).toEqual([['SPARE2', 'Strings']]);
    expect(slots(['Percussion', 'Strings'], [])).toEqual([['SPARE1', 'Percussion'], ['SPARE2', 'Strings']]);
    expect(missingStems(['Guitar'], [])[0]!.role).toBe('guitar');
  });
});
