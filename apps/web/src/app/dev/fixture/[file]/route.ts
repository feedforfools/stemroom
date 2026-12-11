import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const runtime = 'nodejs';

// Development only: serves the generated fixture song (cwd is apps/web).
export async function GET(_req: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (process.env.NODE_ENV === 'production' || !/^[A-Z0-9]+\.m4a$|^(DRUMS|LV)\.wav$|^tempo\.mid$/.test(file)) {
    return new Response('Not found', { status: 404 });
  }
  try {
    const bytes = await readFile(path.join(process.cwd(), '../../fixtures/out/fixture-song', file));
    return new Response(new Uint8Array(bytes), {
      headers: { 'Content-Type': file.endsWith('.m4a') ? 'audio/mp4' : file.endsWith('.wav') ? 'audio/wav' : 'audio/midi' },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
