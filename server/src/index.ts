import { networkInterfaces } from 'node:os';
import { buildApp } from './app.ts';
import { JOBS } from './commitments.ts';
import { openDb } from './db.ts';
import { seedConfig, seedDemo } from './seed.ts';

const url = process.env.DATABASE_URL;
const db = await openDb({ url, dir: process.env.DATA_DIR ?? 'data/pg' });
const demo = process.env.DEMO !== 'off';
if (!(await db.query('SELECT 1 FROM config LIMIT 1')).length) {
  if (demo) await seedDemo(db); else await db.tx((q) => seedConfig(q, false));
}
const [mode] = await db.query(`SELECT value FROM config WHERE key = 'demo'`);
const managerPassword = process.env.MANAGER_PASSWORD ?? (mode?.value.on ? 'manager-demo' : '');
if (!managerPassword) throw new Error('Set MANAGER_PASSWORD before running without the sample data.');

const app = await buildApp(db, { managerPassword, logger: true, trustProxy: process.env.TRUST_PROXY === 'true' });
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
console.log(`\nFieldIQ API is running (${url ? 'PostgreSQL server' : 'built-in PostgreSQL'}).\nIn the phone app, use one of: ${lan.join('  ') || `http://localhost:${port}`}`);
if (mode?.value.on) console.log(`Sample stickers to scan: http://localhost:${port}/demo/stickers\n`);

for (const s of ['SIGINT', 'SIGTERM'] as const) process.once(s, async () => { clearInterval(timer); await app.close(); await db.close(); process.exit(0); });
