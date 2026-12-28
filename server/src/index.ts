import { existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app.ts';
import { JOBS } from './commitments.ts';
import { openDb, stopIfInUse } from './db.ts';
import { exampleVisits } from './examples.ts';
import { importCsv } from './import-csv.ts';
import { seedConfig } from './seed.ts';

const url = process.env.DATABASE_URL;
const db = await openDb({ url, dir: process.env.DATA_DIR ?? 'data/pg' }).catch(stopIfInUse);
const demo = process.env.DEMO !== 'off';
if (!(await db.query('SELECT 1 FROM config LIMIT 1')).length) {
  if (demo) { console.log('First start: loading the supplied files', await importCsv(db)); await exampleVisits(db); } else await db.tx((q) => seedConfig(q, false));
}
const [mode] = await db.query(`SELECT value FROM config WHERE key = 'demo'`);
const managerPassword = process.env.MANAGER_PASSWORD ?? (mode?.value.on ? 'manager-demo' : '');
if (!managerPassword) throw new Error('Set MANAGER_PASSWORD before running without the sample data.');

// The web app that `npm start` in the top folder builds. Without it this is only the API.
const web = process.env.WEB_DIR ?? fileURLToPath(new URL('../../.web/', import.meta.url));
const webDir = existsSync(web + '/index.html') ? web : undefined;
const app = await buildApp(db, { managerPassword, webDir, logger: true, trustProxy: process.env.TRUST_PROXY === 'true' });
const runJobs = async () => {
  for (const [name, job] of Object.entries(JOBS)) await db.tx(job).catch((err) => app.log.error({ err }, `job ${name} failed`));
};
await runJobs();
const timer = setInterval(runJobs, 15 * 60_000);

const port = Number(process.env.PORT ?? 4000);
await app.listen({ port, host: '0.0.0.0' });
const mem = process.memoryUsage();
const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`;
app.log.info({ rss: mb(mem.rss), heapUsed: mb(mem.heapUsed), external: mb(mem.external), mode: url ? 'pg' : 'pglite' }, 'memory after startup');
const lan = Object.values(networkInterfaces()).flat().filter((n) => n?.family === 'IPv4' && !n.internal).map((n) => `http://${n!.address}:${port}`);
if (webDir) console.log(`\nOpen the app: http://localhost:${port}`);
console.log(`\nThadam360 server is running (${url ? 'PostgreSQL server' : 'built-in PostgreSQL'}).\nIn the phone app, use one of: ${lan.join('  ') || `http://localhost:${port}`}`);
if (mode?.value.on) console.log(`Sample stickers to scan: http://localhost:${port}/demo/stickers\n`);

for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, async () => { clearInterval(timer); await app.close(); await db.close(); process.exit(0); });
