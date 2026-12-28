// Test data: 3 BDMs and 36 made-up outlets, with the awkward cases built in.
// Only the tests use it. The app itself starts on the supplied CSV files.
import { addDays, iso, istInstant, now, setOffsetDays, offsetFor, today } from './clock.ts';
import { createCommitment, JOBS } from './commitments.ts';
import type { Db, Q } from './db.ts';
import { buildChecklist } from './routes/visit.ts';
import { makePlan } from './plans.ts';
import { DEFAULTS, gpsEvidence, metres } from './rules.ts';
import { ownerSummary } from './routes/visit.ts';
import { audit, hashPin, newId, sha256 } from './util.ts';

export const DEMO_DATE = '2026-07-31';
/** Sample stickers use a predictable token so /demo/stickers can print them. */
export const demoToken = (code: string) => `demo-sticker-${code}`;

type O = [name: string, type: 'm' | 's' | 'l', lat: number | null, lng: number | null, feb_to_jul: number[], lastVisit: string | null];
const M = { lat: 9.9195, lng: 78.1193 }, T = { lat: 10.8155, lng: 78.6965 }, C = { lat: 11.0168, lng: 76.9558 };
const at = (c: { lat: number; lng: number }, north: number, east: number): [number, number] => [+(c.lat + north / 111_195).toFixed(6), +(c.lng + east / 109_500).toFixed(6)];

// Billing is in thousands of rupees, February to July 2026.
const OUTLETS: Record<string, O[]> = {
  Madurai: [
    ['Sri Murugan Mobiles', 'm', ...at(M, 0, 0), [390, 380, 390, 400, 380, 210], '2026-06-23'],
    ['Kumaran Cellpoint', 's', ...at(M, 3, 3), [260, 240, 250, 220, 180, 0], '2026-05-22'],
    ['Lakshmi Mobiles', 'm', ...at(M, -4, 2), [150, 160, 150, 170, 160, 120], '2026-07-06'],
    ['Annai Mobile World', 'm', ...at(M, 700, 850), [610, 620, 600, 640, 620, 560], '2026-07-18'],
    ['Vinayaga Cell Care', 's', ...at(M, -2300, -2200), [720, 700, 690, 650, 520, 0], '2026-06-19'],
    ['Velan Telecom', 'l', ...at(M, -1700, -1900), [900, 940, 960, 980, 990, 720], '2026-07-02'],
    ['Meenakshi Telecom', 'm', ...at(M, 900, -650), [180, 190, 200, 190, 185, 95], '2026-06-28'],
    ['Raja Cell World', 's', ...at(M, 1500, 1700), [140, 130, 120, 125, 110, 60], '2026-06-20'],
    ['Pandian Mobiles', 'm', ...at(M, -900, 1100), [310, 300, 320, 330, 350, 410], '2026-07-20'],
    ['Thirumalai Electronics', 'l', ...at(M, 9100, 6200), [820, 800, 840, 860, 870, 880], '2026-07-12'],
    ['Alagar Phones', 's', null, null, [90, 95, 80, 85, 90, 40], '2026-06-11'],
    ['Vaigai Cell Point', 'm', ...at(M, 400, -1500), [120, 110, 90, 40, 0, 0], '2026-05-14'],
  ],
  Trichy: [
    ['Sree Devi Cellpoint', 'm', ...at(T, 0, 0), [540, 520, 530, 500, 420, 0], '2026-06-11'],
    ['Bharath Telecom', 's', ...at(T, 900, 600), [330, 320, 300, 310, 240, 0], '2026-06-09'],
    ['Golden Cell Point', 'm', ...at(T, -700, 1100), [410, 420, 430, 440, 450, 470], '2026-07-16'],
    ['Sakthi Telecom', 'm', ...at(T, 1500, -800), [360, 350, 370, 380, 390, 260], '2026-07-01'],
    ['Jothi Mobiles', 's', ...at(T, -1200, -900), [210, 220, 200, 190, 210, 215], '2026-07-09'],
    ['Royal Cellular', 'l', ...at(T, 2100, 1300), [890, 910, 940, 950, 970, 990], '2026-07-21'],
    ['Cauvery Mobiles', 'm', ...at(T, 600, -1900), [160, 150, 155, 150, 140, 70], '2026-06-26'],
    ['Rockfort Phones', 's', ...at(T, -2400, 400), [120, 130, 110, 120, 125, 130], null],
    ['Srirangam Cell Shop', 'm', ...at(T, 5200, 900), [240, 230, 240, 250, 240, 150], '2026-06-18'],
    ['Thillai Mobiles', 'm', ...at(T, 7600, -3100), [0, 0, 0, 0, 0, 0], null],
    ['Ponni Telecom', 's', ...at(T, 1800, 2600), [95, 90, 100, 85, 90, 88], '2026-07-04'],
    ['Uraiyur Mobiles', 'm', ...at(T, -300, -2500), [280, 270, 260, 280, 250, 190], '2026-06-30'],
  ],
  Coimbatore: [
    ['Mani Mobile Centre', 'm', ...at(C, 0, 0), [430, 440, 420, 400, 310, 0], '2026-06-08'],
    ['Star Mobiles', 's', ...at(C, 1100, -700), [300, 290, 280, 260, 200, 0], '2026-05-08'],
    ['City Mobiles', 'm', ...at(C, -800, 900), [510, 500, 520, 530, 540, 380], '2026-07-03'],
    ['Kovai Cell Hub', 'l', ...at(C, 1900, 1500), [980, 990, 1010, 1040, 1060, 1090], '2026-07-15'],
    ['Peelamedu Phones', 'm', ...at(C, 700, 3300), [220, 210, 230, 240, 235, 140], '2026-06-24'],
    ['Gandhipuram Telecom', 'm', ...at(C, 1300, 400), [380, 370, 390, 400, 410, 460], '2026-07-19'],
    ['Noyyal Mobiles', 's', ...at(C, -2100, -1200), [130, 125, 120, 110, 105, 50], '2026-06-16'],
    ['RS Puram Cell Care', 's', ...at(C, -300, -1700), [260, 255, 250, 245, 260, 255], '2026-07-10'],
    ['Singanallur Mobiles', 'm', ...at(C, -3100, 5200), [170, 160, 175, 180, 170, 165], '2026-07-07'],
    ['Anna Silai Electronics', 'l', ...at(C, 500, 1800), [700, 690, 710, 720, 730, 540], '2026-06-29'],
    ['Old Market Phones', 's', ...at(C, 200, -500), [60, 40, 20, 0, 0, 0], '2026-04-30'],
    ['Ukkadam Cell Point', 'm', ...at(C, -1600, 200), [0, 0, 0, 0, 45, 60], '2026-07-14'],
  ],
};
const BDMS = [['BDM01', 'Arun K', 'Madurai'], ['BDM02', 'Priya S', 'Trichy'], ['BDM03', 'Karthik R', 'Coimbatore']];
const TYPES = { m: 'multi_brand', s: 'single_brand', l: 'large_format' };

export async function seedConfig(q: Q, demo: boolean) {
  const plan = DEFAULTS.plan_settings;
  const rows = { ...DEFAULTS, plan_settings: plan, as_of_date: DEMO_DATE, demo: { on: demo, offset_days: demo ? offsetFor(DEMO_DATE) : 0 } };
  for (const [k, v] of Object.entries(rows)) await q.query('INSERT INTO config (key, value) VALUES ($1,$2) ON CONFLICT DO NOTHING', [k, JSON.stringify(v)]);
}

/** Writes finished visits from earlier today. They never start before midnight or end after now. */
export function visitMaker(q: Q) {
  const sinceMidnight = Math.max(6, (now().getTime() - istInstant(today(), '00:00').getTime()) / 60_000);
  const ago = (minutes: number) => new Date(now().getTime() - Math.min(minutes, sinceMidnight * (minutes / 200)) * 60_000);
  return async (b: { id: string; name: string }, outlet: string, start: number, end: number, e: { qr?: string; gps?: number; acc?: number; ack?: string; ex?: string[] },
    note: string, list: { kind: string; category?: string; text: string; owner?: string; due?: string }[]) => {
    const actor = { role: 'bdm' as const, id: b.id };
    const id = `vis_${outlet.replace(/\D/g, '').padStart(8, '0')}-0000-4000-8000-000000000001`;
    const [o] = await q.query('SELECT * FROM outlets WHERE id = $1', [outlet]);
    const [s] = await q.query(`SELECT id FROM plan_stops WHERE outlet_id = $1`, [outlet]);
    const gps = e.gps === undefined ? null : { lat: o.lat + e.gps / 111_195, lng: o.lng, accuracy_m: e.acc ?? 12 };
    const g = gpsEvidence(gps, o as any, DEFAULTS.gps_thresholds), from = ago(start), to = ago(end);
    await q.query(
      `INSERT INTO visits (id, bdm_id, outlet_id, plan_stop_id, status, checkin_at, checkout_at, duration_seconds, qr_result, gps_lat, gps_lng, gps_accuracy_m, gps_result, gps_distance_m, gps_is_mock, exceptions, submitted_at, created_at, updated_at)
       VALUES ($1,$2,$3,$4,'submitted',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$6,$5,$6)`,
      [id, b.id, outlet, s?.id ?? null, iso(from), iso(to), Math.round((+to - +from) / 1000), e.qr ?? 'match', gps?.lat ?? null, gps?.lng ?? null, gps?.accuracy_m ?? null, g.result, g.distance, gps ? false : null, e.ex ?? []]);
    await buildChecklist(q, { id, outlet_id: outlet, territory: o.territory });
    await q.query(`UPDATE checklist_items SET status = 'done' WHERE visit_id = $1`, [id]);
    await q.query(`INSERT INTO visit_notes (id, visit_id, source, language, text, created_at, updated_at) VALUES ($1,$2,'typed','en',$3,$4,$4)`, [newId('not'), id, note, iso(to)]);
    const rows: any[] = [];
    for (const [i, f] of list.entries()) {
      const fid = newId('fnd');
      rows.push({ ...f, due_date: f.due ?? null, state: 'confirmed' });
      await q.query(`INSERT INTO findings (id, visit_id, position, kind, category, text, owner, due_date, certainty, state, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'confirmed','confirmed',$9,$9)`,
        [fid, id, i + 1, f.kind, f.category ?? null, f.text, f.owner ?? null, f.due ?? null, iso(to)]);
      if (f.kind !== 'barrier') await createCommitment(q, actor, { outlet_id: outlet, visit_id: id, finding_id: fid, responsible_type: f.owner ?? null, responsible_name: f.owner === 'bdm' ? b.name : null, description: f.text, due_date: f.due ?? null, at: iso(to) });
    }
    if (e.ack) await q.query(`INSERT INTO acknowledgments (id, visit_id, channel, expires_at, status, summary, responder_name, responded_at, created_at) VALUES ($1,$2,'assisted',$3,$4,$5,'Owner',$3,$3)`, [newId('ack'), id, iso(to), e.ack, JSON.stringify(ownerSummary(rows))]);
    if (s) await q.query(`UPDATE plan_stops SET state = 'visited' WHERE id = $1`, [s.id]);
    await audit(q, actor, 'visit', id, 'status_change', { field: 'status', old: 'checked_out', new: 'submitted' });
  };
}

export async function seedDemo(db: Db) {
  setOffsetDays(offsetFor(DEMO_DATE));
  await db.tx(async (q) => {
    await seedConfig(q, true);
    const pin = hashPin('1234');
    for (const [code, name, territory] of BDMS) await q.query('INSERT INTO bdms (id, code, name, territory, pin_hash) VALUES ($1,$2,$3,$4,$5)', [`bdm_${code}`, code, name, territory, pin]);

    let code = 1001;
    const placed: { id: string; lat: number; lng: number }[] = [];
    for (const [i, [territory, list]] of Object.entries(OUTLETS).entries()) for (const [name, type, lat, lng, bills, last] of list) {
      const id = `out_${code}`, status = name === 'Old Market Phones' ? 'closed' : 'active';
      await q.query('INSERT INTO outlets (id, code, name, type, town, territory, lat, lng, assigned_bdm_id, status) VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9)',
        [id, String(code), name, TYPES[type], territory, lat, lng, `bdm_${BDMS[i][0]}`, status]);
      if (lat !== null) placed.push({ id, lat, lng: lng! });
      for (const [m, k] of bills.entries()) await q.query('INSERT INTO billing_monthly VALUES ($1,$2,$3)', [id, `2026-0${m + 2}`, k * 100_000]);
      await q.query('INSERT INTO outlet_qr_tokens (id, outlet_id, token_hash, issued_at) VALUES ($1,$2,$3,$4)', [newId('qrt'), id, sha256(demoToken(String(code))), '2026-05-01T04:00:00Z']);
      if (last) for (const [n, back] of [0, 27, 55].entries()) {
        const d = addDays(last, -back);
        if (d < '2026-04-25') continue;
        await q.query('INSERT INTO legacy_visits (id, outlet_id, bdm_id, visited_at, notes) VALUES ($1,$2,$3,$4,$5)',
          [`leg_${code}_${n}`, id, `bdm_${BDMS[i][0]}`, iso(istInstant(d, `1${n}:${20 + n * 7}`)), ['Discussed stock', 'Collected order', 'Met owner, no order'][(n + code) % 3]]);
      }
      code++;
    }
    for (const o of placed) {
      const n = placed.filter((p) => p.id !== o.id && metres(o, p) <= 15).length;
      if (n) await q.query('UPDATE outlets SET shares_location_with = $2 WHERE id = $1', [o.id, n]);
    }
    await q.query(`INSERT INTO legacy_visits (id, outlet_id, bdm_id, visited_at, notes, anomaly_flags) VALUES
      ('leg_x1','out_1015','bdm_BDM03','2026-05-05T06:10:00Z','Collected order','{territory_mismatch}'), ('leg_x2','out_1029',NULL,NULL,'Discussed stock','{incomplete_record}')`);

    const bdm = (n: number) => ({ role: 'bdm' as const, id: `bdm_BDM0${n}` });
    const annai = await createCommitment(q, bdm(1), { outlet_id: 'out_1004', responsible_type: 'bdm', responsible_name: 'Arun K', description: 'Send the new EMI scheme leaflet and explain it to the owner', due_date: '2026-07-25', at: '2026-07-18T06:00:00Z' });
    await q.query(`UPDATE audit_log SET at = '2026-07-18T06:00:00Z' WHERE entity_id = $1`, [annai]);
    await q.query(`INSERT INTO reminders (id, commitment_id, kind, scheduled_for, sent_at) VALUES ($1,$2,'due_tomorrow',$3,$3)`, [newId('rem'), annai, iso(istInstant('2026-07-24', '09:00'))]);
    await createCommitment(q, bdm(2), { outlet_id: 'out_1016', responsible_type: 'distributor', responsible_name: 'Accounts', description: 'Replace two faulty demo phones', due_date: '2026-08-04' });
    const twice = await createCommitment(q, bdm(3), { outlet_id: 'out_1027', responsible_type: 'bdm', responsible_name: 'Karthik R', description: 'Bring the revised margin sheet', due_date: '2026-08-06' });
    await q.query('UPDATE commitments SET reschedule_count = 2 WHERE id = $1', [twice]);
    await JOBS.overdue(q);

    for (const [c, name, territory] of BDMS) await makePlan(q, { id: `bdm_${c}`, name, territory }, today());

    const make = visitMaker(q), visit = (n: number, ...rest: any[]) => (make as any)({ id: `bdm_BDM0${n}`, name: BDMS[n - 1][1] }, ...rest);
    await visit(1, 'out_1005', 180, 145, { gps: 9, ack: 'acknowledged' }, 'Owner moved to another distributor for faster delivery. Demo units confirmed.', [{ kind: 'barrier', category: 'service', text: 'Another distributor delivers faster' }, { kind: 'required_action', text: 'Share the next-day delivery schedule', owner: 'bdm', due: addDays(today(), 4) }]);
    await visit(1, 'out_1006', 120, 90, { gps: 14, ack: 'acknowledged' }, 'Stock plan agreed for August.', [{ kind: 'required_action', text: 'Confirm the August stock plan by phone', owner: 'bdm' }]);
    await visit(2, 'out_1013', 170, 140, { gps: 7, ack: 'acknowledged' }, 'Credit limit reached so no order this month.', [{ kind: 'barrier', category: 'credit', text: 'Credit limit reached' }]);
    await visit(2, 'out_1014', 100, 78, { gps: 40, acc: 90 }, 'Price is lower online. Owner is unhappy with margin.', [{ kind: 'barrier', category: 'pricing', text: 'Online price is lower than the shop price' }]);
    await visit(3, 'out_1027', 150, 130, { qr: 'not_scanned', gps: 22, ack: 'declined' }, 'Credit payment is pending with accounts.', [{ kind: 'barrier', category: 'credit', text: 'Payment pending with accounts' }]);
    await visit(3, 'out_1032', 60, 58, { qr: 'not_scanned' }, 'Owner was busy, spoke to staff only.', []);
  });
}
