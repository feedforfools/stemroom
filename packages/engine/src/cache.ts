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

async function fetchBytes(url: string, onProgress: (loaded: number) => void): Promise<ArrayBuffer> {
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`fetch ${url} failed: ${res.status}`);
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress(loaded);
  }
  const out = new Uint8Array(loaded);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out.buffer;
}

// EN-15, LD-6
export async function loadAudioBytes(
  objectKey: string,
  url: string,
  onProgress: (loaded: number) => void,
  keep: Set<string> = new Set([objectKey]),
): Promise<{ bytes: ArrayBuffer; fromCache: boolean }> {
  if (typeof caches === 'undefined') return { bytes: await fetchBytes(url, onProgress), fromCache: false };
  const cache = await caches.open(CACHE_NAME);
  const key = `/__audio/${objectKey}`;
  const hit = await cache.match(key);
  if (hit) {
    const bytes = await hit.arrayBuffer();
    onProgress(bytes.byteLength);
    const index = readIndex();
    index[objectKey] = { bytes: bytes.byteLength, lastUsed: Date.now() };
    writeIndex(index);
    return { bytes, fromCache: true };
  }
  const bytes = await fetchBytes(url, onProgress);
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
  } catch (err) {
    console.warn('audio cache put failed', err);
  }
  return { bytes, fromCache: false };
}
