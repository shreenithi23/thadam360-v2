import { cpSync, mkdtempSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.ts';
import { offsetFor, setOffsetDays } from '../src/clock.ts';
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
  it('splits a city when a second and a third BDM join it', async () => {
    const as = (token: string) => async (method: string, u: string, payload?: any) => {
      const r = await app.inject({ method: method as any, url: '/api/v1' + u, headers: { authorization: `Bearer ${token}` }, ...(payload && { payload }) });
      return { status: r.statusCode, body: r.json() };
    };
    const signIn = async (code: string, pin: string) => as((await app.inject({ method: 'POST', url: '/api/v1/auth/bdm/login', payload: { bdm_code: code, pin } })).json().token);
    const boss = as((await app.inject({ method: 'POST', url: '/api/v1/auth/manager/login', payload: { password: 'x-manager' } })).json().token);
    await db.query(`UPDATE config SET value = jsonb_set(value, '{offset_days}', $1::text::jsonb) WHERE key = 'demo'`, [String(offsetFor('2026-07-31'))]);
    setOffsetDays(offsetFor('2026-07-31'));
    const prakash = await signIn('BDM002', '1234');
    const names = async (who: typeof prakash) => (await who('GET', '/outlets?limit=100')).body.items.map((o: any) => o.id) as string[];
    const all = await names(prakash);
    const [{ id: promise }] = await db.query(`INSERT INTO commitments (id, outlet_id, description, responsible_type, status, created_at, updated_at) VALUES ('com_split', $1, 'Send a demo unit', 'bdm', 'open', now(), now()) RETURNING id`, [all[0]]);

    const made = await boss('POST', '/admin/bdms', { code: 'BDM013', name: 'Second M', territory: 'mdu', pin: '4321' });
    expect([made.status, made.body.bdm.territory, made.body.share.length]).toEqual([201, 'Madurai', 2]);
    expect(Math.abs(made.body.share[0].outlets - made.body.share[1].outlets)).toBeLessThanOrEqual(2);
    const second = await signIn('BDM013', '4321');
    const a = await names(prakash), b = await names(second);
    expect(a.filter((id) => b.includes(id))).toEqual([]);
    expect([...a, ...b].sort()).toEqual([...all].sort());
    const seen = await Promise.all([prakash, second].map(async (who) => (await who('GET', `/commitments/${promise}`)).status));
    expect(seen).toEqual(a.includes(all[0]) ? [200, 404] : [404, 200]);

    // Prakash's plan for today was made before the split, so nothing in it may be planned again.
    const stops = async (who: typeof prakash) => (await who('POST', '/plans', { plan_date: '2026-07-31' })).body.stops.map((s: any) => s.outlet.id) as string[];
    const p1 = await stops(prakash), p2 = await stops(second);
    expect(p1.length).toBeGreaterThan(0);
    expect(p2.length).toBeGreaterThan(0);
    expect(p2.filter((id) => p1.includes(id) || !b.includes(id))).toEqual([]);

    const third = await boss('POST', '/admin/bdms', { code: 'BDM014', name: 'Third M', territory: 'Madurai', pin: '4321' });
    const n = third.body.share.map((x: any) => x.outlets);
    expect([n.length, Math.max(...n) - Math.min(...n) <= 3]).toEqual([3, true]);
    expect((await boss('POST', '/admin/outlets', { code: 'NEW1', name: 'New shop', type: 'multi_brand', town: 'Madurai', territory: 'madurai', assigned_bdm_id: 'bdm_BDM001' })).status).toBe(400);
    const near = (await db.query(`SELECT lat, lng, assigned_bdm_id FROM outlets WHERE territory = 'Madurai' AND lat IS NOT NULL LIMIT 1`))[0];
    const shop = await boss('POST', '/admin/outlets', { code: 'NEW1', name: 'New shop', type: 'multi_brand', town: 'Madurai', territory: 'madurai', lat: near.lat, lng: near.lng });
    expect([shop.body.outlet.territory, shop.body.outlet.assigned_bdm_id]).toEqual(['Madurai', near.assigned_bdm_id]);
  });
});
