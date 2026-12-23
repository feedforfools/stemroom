// Runs after Playwright's webServer is up: ingest the fixture setlist so the songs carry the real R2 object keys.
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { BASE_URL } from './constants.ts';

export default function globalSetup(): void {
  const root = path.resolve(import.meta.dirname, '..');
  const folder = 'fixtures/out/setlist';
  if (!existsSync(path.join(root, folder))) {
    throw new Error(`${folder} is missing: run "pnpm fixtures" first`);
  }
  // One song at a time: a run on the whole folder would replace the real setlist.txt in the shared bucket.
  for (const song of ['Fixture Song', 'Half Done', 'Broken Song']) {
    execSync(`pnpm ingest "${folder}/${song}"`, { cwd: root, stdio: 'inherit', env: { ...process.env, APP_URL: BASE_URL } });
  }
}
