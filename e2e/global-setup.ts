// Runs after Playwright's webServer is up: ingest the fixture setlist so the songs carry the real R2 object keys.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { BASE_URL } from './constants.ts';

export default function globalSetup(): void {
  const root = path.resolve(import.meta.dirname, '..');
  const folder = 'fixtures/out/setlist';
  if (!existsSync(path.join(root, folder))) {
    throw new Error(`${folder} is missing: run "pnpm fixtures" first`);
  }
  // The token of the app under test: tools/ingest/.env may hold the one of the live app.
  const local = path.join(root, 'apps/web/.env.local');
  const { ADMIN_API_TOKEN } = { ...(existsSync(local) && parseEnv(readFileSync(local, 'utf8'))), ...process.env };
  // One song at a time: a run on the whole folder would replace the real setlist.txt in the shared bucket.
  for (const song of ['Fixture Song', 'Half Done', 'Partial Song', 'Broken Song']) {
    execSync(`pnpm ingest "${folder}/${song}"`, { cwd: root, stdio: 'inherit', env: { ...process.env, APP_URL: BASE_URL, ...(ADMIN_API_TOKEN && { ADMIN_API_TOKEN }) } });
  }
}
