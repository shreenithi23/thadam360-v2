import { readFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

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

async function openEmbedded(dir?: string): Promise<Db> {
  const { PGlite } = await import('@electric-sql/pglite');
  if (dir) mkdirSync(dirname(dir), { recursive: true });
  const lite = new PGlite(dir ?? 'memory://', { parsers });
  await lite.exec(schema);
  return {
    query: async (sql, params) => (await lite.query<Row>(sql, params)).rows,
    tx: (fn) => lite.transaction((t) => fn({ query: async (s, p) => (await t.query<Row>(s, p)).rows })) as Promise<any>,
    close: () => lite.close(),
  };
}
