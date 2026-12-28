// Six example visits, so the manager screens have something to show on first open.
// These are the only made-up records on top of the supplied files, and every note says so.
// Madurai (BDM002) is left untouched for walking through a visit from the start.
import type { Db } from './db.ts';
import { addDays, today } from './clock.ts';
import { visitMaker } from './seed.ts';

export async function exampleVisits(db: Db) {
  await db.tx(async (q) => {
    const make = visitMaker(q);
    const stops = async (code: string) => {
      const [bdm] = await q.query('SELECT id, name FROM bdms WHERE code = $1', [code]);
      const rows = bdm ? await q.query(
        `SELECT s.outlet_id FROM plan_stops s JOIN plans p ON p.id = s.plan_id JOIN outlets o ON o.id = s.outlet_id
         WHERE p.bdm_id = $1 AND o.lat IS NOT NULL ORDER BY s.position LIMIT 2`, [bdm.id]) : [];
      return { bdm: bdm as { id: string; name: string }, ids: rows.map((r) => r.outlet_id as string) };
    };
    const one = async (s: Awaited<ReturnType<typeof stops>>, i: number, ...rest: any[]) => {
      if (s.ids[i]) await (make as any)(s.bdm, s.ids[i], ...rest);
    };
    const chennai = await stops('BDM001'), vellore = await stops('BDM005'), thanjavur = await stops('BDM006');
    await one(chennai, 0, 180, 150, { gps: 9, ack: 'acknowledged' }, 'Example visit. Another distributor delivers faster.', [
      { kind: 'barrier', category: 'service', text: 'Another distributor delivers faster' },
      { kind: 'required_action', text: 'Share the next-day delivery schedule', owner: 'bdm', due: addDays(today(), 4) }]);
    await one(chennai, 1, 110, 85, { gps: 14, ack: 'acknowledged' }, 'Example visit. Credit limit reached, so no order.', [
      { kind: 'barrier', category: 'credit', text: 'Credit limit reached' }]);
    await one(vellore, 0, 170, 140, { gps: 7, ack: 'acknowledged' }, 'Example visit. Payment is pending with accounts.', [
      { kind: 'barrier', category: 'credit', text: 'Payment pending with accounts' }]);
    await one(vellore, 1, 100, 78, { gps: 40, acc: 90 }, 'Example visit. Online price is lower than the shop price.', [
      { kind: 'barrier', category: 'pricing', text: 'Online price is lower than the shop price' }]);
    await one(thanjavur, 0, 150, 130, { qr: 'not_scanned', gps: 22, ack: 'declined' }, 'Example visit. Owner wants a better margin.', [
      { kind: 'barrier', category: 'margin', text: 'Owner wants a better margin' }]);
    await one(thanjavur, 1, 60, 58, { qr: 'not_scanned' }, 'Example visit. Owner was busy, spoke to staff only.', []);
  });
}
