import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchBytes } from './cache.ts';
import { limiter } from './engine.ts';

const MB = 1024 * 1024;
const file = (n: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + (i >> 12)) & 255);

/** A server with one file; returns the ranges that were asked for. */
function serve(data: Uint8Array<ArrayBuffer>, ranges = true) {
  const asked: (string | undefined)[] = [];
  vi.stubGlobal('fetch', async (_: string, init?: { headers: { Range: string } }) => {
    const range = init?.headers.Range;
    asked.push(range);
    if (!range || !ranges) return new Response(data);
    const [from, to] = range.slice(6).split('-').map(Number) as [number, number];
    if (from >= data.length) return new Response('', { status: 416 });
    return new Response(data.slice(from, to + 1), { status: 206 });
  });
  return asked;
}
const load = async (inTurn = true) => new Uint8Array(await fetchBytes('https://x.test/a.m4a', () => {}, inTurn ? limiter(2) : undefined));

describe('fetchBytes in rounds (EN-21)', () => {
  afterEach(() => vi.unstubAllGlobals());
  it.each([1000, MB / 2, 2.5 * MB, 5 * MB + 7])('puts a file of %d bytes together', async (n) => {
    serve(file(n));
    expect(Buffer.compare(await load(), file(n))).toBe(0);
  });
  it('starts small and goes on in rounds', async () => {
    const asked = serve(file(3 * MB));
    await load();
    expect(asked).toEqual([`bytes=0-${MB / 2 - 1}`, `bytes=${MB / 2}-${2.5 * MB - 1}`, `bytes=${2.5 * MB}-${4.5 * MB - 1}`]);
  });
  it('takes the whole file from a server without ranges, and without turns', async () => {
    expect(serve(file(3 * MB), false).length).toBe(0);
    expect(Buffer.compare(await load(), file(3 * MB))).toBe(0);
    const asked = serve(file(3 * MB));
    expect(Buffer.compare(await load(false), file(3 * MB))).toBe(0);
    expect(asked).toEqual([undefined]);
  });
});
