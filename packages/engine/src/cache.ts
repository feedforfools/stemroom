import { mark } from './marks.ts';

const CACHE_NAME = 'stemroom-audio-v1';
const INDEX_KEY = 'stemroom-audio-index-v1';
export const CACHE_LIMIT_BYTES = 1.5 * 1024 ** 3; // EN-16

type Index = Record<string, { bytes: number; lastUsed: number }>;

// EN-16: oldest-first eviction until the total fits; keys in `keep` are never evicted.
export function lruEvictions(index: Index, limitBytes: number, keep: Set<string>): string[] {
  let total = Object.values(index).reduce((s, e) => s + e.bytes, 0);
  if (total <= limitBytes) return [];
  const out: string[] = [];
  const candidates = Object.entries(index)
    .filter(([k]) => !keep.has(k))
    .sort((a, b) => a[1].lastUsed - b[1].lastUsed);
  for (const [k, e] of candidates) {
    if (total <= limitBytes) break;
    out.push(k);
    total -= e.bytes;
  }
  return out;
}

function readIndex(): Index {
  try {
    return JSON.parse(localStorage.getItem(INDEX_KEY) ?? '{}') as Index;
  } catch {
    return {};
  }
}
function writeIndex(index: Index) {
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(index));
  } catch {
    // storage unavailable: the cache still works, only eviction bookkeeping is lost
  }
}

// `data` holds the first `loaded` bytes; the rest is still zero.
type OnProgress = (loaded: number, data: Uint8Array<ArrayBuffer>) => void;

// Runs a job when it is its turn; see `limiter`.
export type InTurn = <T>(job: () => Promise<T>) => Promise<T>;
const FIRST = 512 * 1024; // more than the first 10 s, with the index of the file
const ROUND = 2 * 1024 * 1024;

// With `inTurn` the file comes in parts, one per turn, so that many files start at once and grow together.
export async function fetchBytes(url: string, onProgress: OnProgress, inTurn?: InTurn): Promise<ArrayBuffer> {
  const name = new URL(url).pathname.split('/').pop();
  let data = new Uint8Array(0);
  let loaded = 0;
  const grow = (to: number) => {
    if (to <= data.length) return;
    const bigger = new Uint8Array(to);
    bigger.set(data.subarray(0, loaded));
    data = bigger;
  };
  const read = async (bytes?: number): Promise<number> => {
    const res = await fetch(url, bytes ? { headers: { Range: `bytes=${loaded}-${loaded + bytes - 1}` } } : undefined);
    if (bytes && res.status === 416) return res.status; // the file ended exactly there
    if (!res.ok || !res.body) throw new Error(`fetch ${url} failed: ${res.status}`);
    if (res.status === 200) loaded = 0; // the whole file, asked for or not
    if (loaded === 0) mark(`${name} answers, ${res.headers.get('content-length')} bytes`);
    grow(loaded + (Number(res.headers.get('content-length')) || 1 << 20));
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return res.status;
      if (loaded + value.length > data.length) grow(Math.max(data.length * 2, loaded + value.length));
      data.set(value, loaded);
      loaded += value.length;
      onProgress(loaded, data);
    }
  };
  if (!inTurn) await read();
  else {
    for (let size = FIRST; ; size = ROUND) {
      const end = loaded + size;
      if ((await inTurn(() => read(size))) !== 206 || loaded < end) break;
    }
  }
  mark(`${name} all here`);
  return loaded === data.length ? data.buffer : data.slice(0, loaded).buffer;
}

// EN-15, LD-6
export async function loadAudioBytes(
  objectKey: string,
  url: string,
  onProgress: OnProgress,
  keep: Set<string> = new Set([objectKey]),
  inTurn?: InTurn,
): Promise<{ bytes: ArrayBuffer; fromCache: boolean }> {
  if (typeof caches === 'undefined') return { bytes: await fetchBytes(url, onProgress, inTurn), fromCache: false };
  const cache = await caches.open(CACHE_NAME);
  const key = `/__audio/${objectKey}`;
  const hit = await cache.match(key);
  mark(`cache ${hit ? 'has' : 'misses'} ${objectKey.split('/').pop()?.slice(0, 16)}`);
  if (hit) {
    const bytes = await hit.arrayBuffer();
    mark('read from the cache');
    onProgress(bytes.byteLength, new Uint8Array(bytes));
    const index = readIndex();
    index[objectKey] = { bytes: bytes.byteLength, lastUsed: Date.now() };
    writeIndex(index);
    return { bytes, fromCache: true };
  }
  const bytes = await fetchBytes(url, onProgress, inTurn);
  try {
    await cache.put(
      key,
      new Response(bytes.slice(0), {
        headers: { 'Content-Type': 'audio/mp4', 'Content-Length': String(bytes.byteLength) },
      }),
    );
    const index = readIndex();
    index[objectKey] = { bytes: bytes.byteLength, lastUsed: Date.now() };
    for (const k of lruEvictions(index, CACHE_LIMIT_BYTES, keep)) {
      await cache.delete(`/__audio/${k}`);
      delete index[k];
    }
    writeIndex(index);
    mark('saved to the cache');
  } catch (err) {
    mark(`cache failed: ${String(err)}`);
    console.warn('audio cache put failed', err);
  }
  return { bytes, fromCache: false };
}
