// Runs BEFORE Playwright (see the "e2e" script): a fresh, migrated and seeded stemroom_e2e database.
// DATABASE_URL is set in the process environment; the app's .env.local loaders do not override it.
import { execSync } from 'node:child_process';
import { DB_NAME, DB_URL } from './constants.ts';

const root = new URL('..', import.meta.url).pathname;

function run(cmd: string): void {
  console.log(`> ${cmd}`);
  execSync(cmd, { cwd: root, stdio: 'inherit', env: { ...process.env, DATABASE_URL: DB_URL } });
}

run(`dropdb --if-exists ${DB_NAME}`);
run(`createdb ${DB_NAME}`);
run('pnpm db:migrate');
run('pnpm --filter @stemroom/web db:seed'); // 3 members + a fake-key fixture song, replaced by the ingest in global-setup
