import { unzipSync } from 'fflate';
import { describe, expect, it } from 'vitest';
import { zipBlob } from './download.ts';

async function* chunks(...parts: number[][]) {
  for (const p of parts) yield new Uint8Array(p);
}

describe('zipBlob', () => {
  it('DL-5: stores every file whole, in order, with its name', async () => {
    const blob = await zipBlob([
      { name: '01 Lead vocal.wav', chunks: chunks([1, 2], [3]) },
      { name: '02 Café.wav', chunks: chunks([4]) },
    ]);
    const files = unzipSync(new Uint8Array(await blob.arrayBuffer()));
    expect(Object.entries(files).map(([n, b]) => [n, [...b]])).toEqual([
      ['01 Lead vocal.wav', [1, 2, 3]],
      ['02 Café.wav', [4]],
    ]);
  });

  it('rejects when a file fails half way', async () => {
    async function* broken() {
      yield new Uint8Array([1]);
      throw new Error('network');
    }
    await expect(zipBlob([{ name: 'a.wav', chunks: broken() }])).rejects.toThrow('network');
  });
});
