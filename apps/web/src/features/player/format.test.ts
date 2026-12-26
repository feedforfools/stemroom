import { describe, expect, it } from 'vitest';
import { downloadName, formatBpm } from './format.ts';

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

it('formatBpm: 3 decimals only when the tempo is not whole', () => {
  expect([120, 60e6 / 612245, 92.5, 85.374, 60e6 / 702576].map(formatBpm)).toEqual(['120', '98', '92.500', '85.374', '85.400']);
});
