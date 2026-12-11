// Runs after Playwright's webServer is up: ingest the fixture song so it carries the real R2 object keys.
import { execSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { BASE_URL } from './constants.ts';

export default function globalSetup(): void {
  const root = path.resolve(import.meta.dirname, '..');
  const folder = 'fixtures/out/fixture-song';
  if (!existsSync(path.join(root, folder, 'song.yaml'))) {
    throw new Error(`${folder} is missing: run "pnpm fixtures" first`);
  }
  execSync(`pnpm ingest ${folder}`, { cwd: root, stdio: 'inherit', env: { ...process.env, APP_URL: BASE_URL } });
}
