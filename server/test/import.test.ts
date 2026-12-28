import { cpSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { offsetFor } from '../src/clock.ts';
import { openDb, type Db } from '../src/db.ts';
import { exampleVisits } from '../src/examples.ts';
import { importCsv, readFiles, SUPPLIED_DIR } from '../src/import-csv.ts';
import { lastRemark } from '../src/routes/plan.ts';

let db: Db, app: FastifyInstance, stats: any;
beforeAll(async () => {
  db = await openDb();
  stats = await importCsv(db);
  await exampleVisits(db);
}, 60_000);
afterAll(async () => { await app?.close(); await db.close(); });

describe('the supplied files', () => {
  it('loads every row of all four', () => {
    expect(stats).toMatchObject({ bdms: 12, outlets: 797, outletsMerged: 23, billing: 2142, visits: 5904 });
  });
  it('counts a shop that is listed twice once, with all its billing and visits', async () => {
    const [o] = await db.query(`SELECT also_listed_as FROM outlets WHERE id = 'out_OA0169'`);
    expect(o.also_listed_as).toEqual([{ code: 'OA0812', name: 'Meenakshi Traders - Branch' }]);
    expect(await db.query(`SELECT 1 FROM outlets WHERE id = 'out_OA0812'`)).toHaveLength(0);
    const [{ amount_paise }] = await db.query(`SELECT amount_paise FROM billing_monthly WHERE outlet_id = 'out_OA0169' AND month = '2026-07'`);
    expect(amount_paise).toBe(4_512_000 * 100);
    const [{ n }] = await db.query(`SELECT count(*) AS n FROM legacy_visits WHERE outlet_id = 'out_OA0169'`);
    expect(n).toBe(25);
  });
  it('reads every way the file writes credit terms', async () => {
    const rows = await db.query('SELECT credit_days, count(*) > 0 AS some FROM outlets GROUP BY 1 ORDER BY 1 NULLS LAST');
    expect(rows.map((r) => r.credit_days)).toEqual([0, 15, 30, 45, null]);
  });
  it('holds no phone numbers', () => {
    const { bdms, outlets } = readFiles(SUPPLIED_DIR);
    for (const r of [...bdms, ...outlets]) for (const [k, v] of Object.entries(r)) if (!/itude/.test(k)) expect(v).not.toMatch(/\d{10}/);
  });
  it('adds the two rows together when both billed', async () => {
    const [{ amount_paise }] = await db.query(`SELECT amount_paise FROM billing_monthly WHERE outlet_id = 'out_OA0492' AND month = '2026-07'`);
    expect(amount_paise).toBe((868_000 + 903_000) * 100);
  });
  it('does not merge shops that only share a name and town', async () => {
    const same = await db.query(`SELECT name, town FROM outlets WHERE name NOT LIKE 'Outlet %' GROUP BY lower(name), name, town HAVING count(*) > 1`);
    expect(same.length).toBeGreaterThan(0);
  });
  it('keeps an Inactive shop open only while it is billing', async () => {
    const rows = await db.query(
      `SELECT o.status, o.overruled_status, COALESCE(b.amount_paise, 0) > 0 AS billing, count(*) AS n FROM outlets o
       LEFT JOIN billing_monthly b ON b.outlet_id = o.id AND b.month = '2026-07' WHERE o.status = 'closed' OR o.overruled_status IS NOT NULL GROUP BY 1, 2, 3 ORDER BY 1`);
    expect(rows).toEqual([{ status: 'active', overruled_status: 'Inactive', billing: true, n: 24 }, { status: 'closed', overruled_status: null, billing: false, n: 47 }]);
  });
  it('keeps the outlet master and the visit log apart, whatever the files are called', () => {
    const dir = mkdtempSync(join(tmpdir(), 'csv-'));
    try {
      cpSync(SUPPLIED_DIR, dir, { recursive: true });
      renameSync(join(dir, 'visit-log.csv'), join(dir, 'a.csv'));
      const f = readFiles(dir);
      expect([f.outlets.length, f.visits.length]).toEqual([820, 5904]);
      rmSync(join(dir, 'outlets.csv'));
      expect(() => readFiles(dir)).toThrow(/No outlets file/);
    } finally { rmSync(dir, { recursive: true }); }
  });
  it('finds the last remark that needs an answer, unless the app has a later visit', async () => {
    expect(await lastRemark(db, 'out_OA0482')).toEqual({ kind: 'display', date: '2026-07-02' });
    const visited = await db.query(
      `SELECT DISTINCT v.outlet_id FROM visits v JOIN legacy_visits l ON l.outlet_id = v.outlet_id
       WHERE v.status = 'submitted' AND l.notes ILIKE ANY(ARRAY['%collection pending%','%will order next week%','%asked for better margin%','%display not as per norms%'])`);
    expect(visited.length).toBeGreaterThan(0);
    for (const v of visited) expect(await lastRemark(db, v.outlet_id)).toBeNull();
  });
  it('gives every BDM a plan', async () => {
    const [{ n }] = await db.query('SELECT count(DISTINCT p.bdm_id) AS n FROM plans p JOIN plan_stops s ON s.plan_id = p.id');
    expect(n).toBe(12);
  });
  it('still shows the manager the example visits after their day has passed', async () => {
    await db.query(`UPDATE config SET value = jsonb_set(value, '{offset_days}', $1::text::jsonb) WHERE key = 'demo'`, [String(offsetFor('2026-08-03'))]);
    app = await buildApp(db, { managerPassword: 'x-manager' });
    const token = (await app.inject({ method: 'POST', url: '/api/v1/auth/manager/login', payload: { password: 'x-manager' } })).json().token;
    const get = async (u: string) => (await app.inject({ url: '/api/v1' + u, headers: { authorization: `Bearer ${token}` } })).json();
    const today = await get('/dashboard/today'), proof = await get('/dashboard/evidence');
    expect([today.date, proof.date]).toEqual(['2026-07-31', '2026-07-31']);
    expect(proof.items).toHaveLength(6);
    for (const v of proof.items) expect(v.outlet).toMatchObject({ territory: expect.any(String), lat: expect.any(Number), lng: expect.any(Number) });
    expect((await get('/dashboard/evidence?date=2026-08-03')).items).toHaveLength(0);
  });
});
