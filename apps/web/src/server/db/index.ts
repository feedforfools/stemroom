import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

export type Db = NodePgDatabase<typeof schema>;

let db: Db | undefined;

export function getDb(): Db {
  db ??= drizzle(new Pool({ connectionString: process.env.DATABASE_URL }), { schema });
  return db;
}

export function setDbForTests(testDb: Db): void {
  db = testDb;
}
