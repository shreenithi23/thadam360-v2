import { createHash } from 'node:crypto';
import { readFileSync, mkdirSync, realpathSync, rmSync } from 'node:fs';
import { connect, createServer, type Server } from 'node:net';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';

export type Row = Record<string, any>;
export interface Q { query(sql: string, params?: any[]): Promise<Row[]> }
export interface Db extends Q {
  tx<T>(fn: (q: Q) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

const schema = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8');
const stamp = (v: string) => new Date(v).toISOString().replace(/\.\d{3}Z$/, 'Z');
// Postgres type ids: 20 bigint, 1700 numeric, 1082 date, 1184 timestamptz.
const parsers = { 20: Number, 1700: Number, 1082: (v: string) => v, 1184: stamp };

/** DATABASE_URL picks a PostgreSQL server. Without it, PGlite runs the same PostgreSQL in-process. */
export async function openDb(opts: { url?: string; dir?: string } = {}): Promise<Db> {
  const db = opts.url ? await openServer(opts.url) : await openEmbedded(opts.dir);
  return db;
}

async function openServer(url: string): Promise<Db> {
  const { default: pg } = await import('pg');
  const types = { getTypeParser: (id: number, fmt?: any) => (parsers as any)[id] ?? pg.types.getTypeParser(id, fmt) };
  const pool = new pg.Pool({ connectionString: url, max: 10, types: types as any });
  await pool.query(schema);
  return {
    query: async (sql, params) => (await pool.query(sql, params)).rows,
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query('BEGIN');
        const out = await fn({ query: async (s, p) => (await c.query(s, p)).rows });
        await c.query('COMMIT');
        return out;
      } catch (e) {
        await c.query('ROLLBACK').catch(() => {});
        throw e;
      } finally { c.release(); }
    },
    close: () => pool.end(),
  };
}

export class DbInUse extends Error {
  constructor() {
    super('The app is already running and using this database, so nothing was changed.\nStop it first (press Ctrl+C in its terminal), then run this again.');
  }
}

/** For the commands: a plain message instead of a stack trace. */
export function stopIfInUse(e: unknown): never {
  if (!(e instanceof DbInUse)) throw e;
  console.error(`\n${e.message}`);
  process.exit(1);
}

/**
 * Two processes writing to one PGlite folder corrupt it, and PGlite does not check.
 * The lock is a local socket, not a file with a process id: the system drops it if the
 * process crashes, so a leftover can always be told apart from a running app.
 */
async function lockDir(dir: string): Promise<Server> {
  mkdirSync(dirname(dir), { recursive: true });
  const id = createHash('sha256').update(join(realpathSync(dirname(dir)), basename(dir))).digest('hex').slice(0, 16);
  const path = process.platform === 'win32' ? `\\\\.\\pipe\\thadam360-${id}` : join(tmpdir(), `thadam360-${id}.sock`);
  const listen = () => new Promise<Server>((resolve, reject) => {
    const s = createServer((c) => c.destroy());
    s.once('error', reject);
    s.listen(path, () => { s.unref(); resolve(s); });
  });
  const inUse = (e: any) => { if (e.code === 'EADDRINUSE') throw new DbInUse(); throw e; };
  try { return await listen(); } catch (e: any) {
    if (e.code !== 'EADDRINUSE') throw e;
    const answered = await new Promise<boolean>((resolve) => {
      const c = connect(path, () => { c.destroy(); resolve(true); });
      c.once('error', () => resolve(false));
    });
    if (answered || process.platform === 'win32') throw new DbInUse();
    rmSync(path, { force: true }); // Left behind by a crash.
    return listen().catch(inUse);
  }
}

async function openEmbedded(dir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  const lock = dir ? await lockDir(dir) : undefined;
  const lite = new PGlite(dir ?? 'memory://', { parsers });
  try { await lite.exec(schema); } catch (e) { lock?.close(); throw e; }
  return {
    query: async (sql, params) => (await lite.query<Row>(sql, params)).rows,
    tx: (fn) => lite.transaction((t) => fn({ query: async (s, p) => (await t.query<Row>(s, p)).rows })) as Promise<any>,
    close: async () => { await lite.close(); lock?.close(); },
  };
}
