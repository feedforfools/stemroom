import { describe, expect, it } from 'vitest';
import { downloadName } from './format.ts';

describe('downloadName', () => {
  it('DL-1: <Song title> - <Track name>', () => {
    expect(`${downloadName('Dream Big', 'Lead Vocal')}.m4a`).toBe('Dream Big - Lead Vocal.m4a');
  });
  it('DL-4: <Song title> - <Member short name> mix', () => {
    expect(`${downloadName('Dream Big', 'Denis mix')}.wav`).toBe('Dream Big - Denis mix.wav');
  });
  it('DL-1: replaces / \\ : * ? " < > | and control characters, then trims', () => {
    expect(downloadName(' AC/DC: Live? ', 'Bass\u0007"1"')).toBe('AC-DC- Live- - Bass--1-');
    expect(downloadName('a\\b*c<d>e|f')).toBe('a-b-c-d-e-f');
  });
});
