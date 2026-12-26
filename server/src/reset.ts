// Rebuilds the sample data. It refuses to touch a database that is not sample data.
import { existsSync, rmSync } from 'node:fs';
import { openDb } from './db.ts';
import { seedDemo } from './seed.ts';

const url = process.env.DATABASE_URL, dir = process.env.DATA_DIR ?? 'data/pg';
if (url || existsSync(dir)) {
  const db = await openDb({ url, dir });
  const [m] = await db.query(`SELECT value FROM config WHERE key = 'demo'`);
  const [{ n }] = await db.query('SELECT count(*) AS n FROM outlets');
  if (!m?.value.on && n > 0) { console.error('This database is not sample data, so nothing was changed.'); process.exit(1); }
  const tables = await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`);
  if (url) await db.query(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
  await db.close();
  if (!url) rmSync(dir, { recursive: true });
}
const db = await openDb({ url, dir });
await seedDemo(db);
await db.close();
console.log('Sample data is back to Friday 31 July 2026.');
