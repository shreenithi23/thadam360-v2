// Shared reads: settings, scored outlets, access checks and response shapes.
import { istDate, today } from './clock.ts';
import type { Q, Row } from './db.ts';
import { billing, DEFAULTS, evidenceLabel, percentile, score, type GpsThresholds, type PlanSettings, type Weights } from './rules.ts';
import { notFound, type Actor } from './util.ts';

export type Settings = { scoring_weights: Weights; plan_settings: PlanSettings; gps_thresholds: GpsThresholds; as_of_date: string };
export async function settings(q: Q): Promise<Settings> {
  const rows = await q.query('SELECT key, value FROM config');
  return { ...DEFAULTS, as_of_date: today(), ...Object.fromEntries(rows.map((r) => [r.key, r.value])) } as Settings;
}

export type ScoredOutlet = Row & { billing: ReturnType<typeof billing>; score: number; breakdown: any[]; last_visit_at: string | null; commitments: Row[] };

/** Outlets with their score. The percentile needs the whole territory, so scoring always loads it. */
export async function scoredOutlets(q: Q, territory: string | null, s?: Settings): Promise<ScoredOutlet[]> {
  s ??= await settings(q);
  const where = territory ? 'WHERE o.territory = $1' : '';
  const p = territory ? [territory] : [];
  const outlets = await q.query(
    `SELECT o.*, GREATEST(
        (SELECT max(v.checkin_at) FROM visits v WHERE v.outlet_id = o.id),
        (SELECT max(l.visited_at) FROM legacy_visits l WHERE l.outlet_id = o.id)) AS last_visit_at
     FROM outlets o ${where} ORDER BY o.name`, p);
  const bills = await q.query(`SELECT b.* FROM billing_monthly b JOIN outlets o ON o.id = b.outlet_id ${where} ORDER BY b.month`, p);
  const open = await q.query(
    `SELECT c.* FROM commitments c JOIN outlets o ON o.id = c.outlet_id
     WHERE c.status IN ('open','in_progress') ${territory ? 'AND o.territory = $1' : ''} ORDER BY c.due_date NULLS LAST`, p);
  const group = (rows: Row[]) => {
    const m = new Map<string, Row[]>();
    for (const r of rows) m.set(r.outlet_id, [...(m.get(r.outlet_id) ?? []), r]);
    return m;
  };
  const billsBy = group(bills), openBy = group(open), latest = s.as_of_date.slice(0, 7);
  const withBills = outlets.map((o) => ({ ...o, billing: billing((billsBy.get(o.id) ?? []) as any, latest), commitments: openBy.get(o.id) ?? [] })) as any[];
  const totals = new Map<string, number[]>();
  for (const o of withBills) totals.set(o.territory, [...(totals.get(o.territory) ?? []), o.billing.six_month]);
  return withBills.map((o) => {
    const r = score({
      billing: o.billing, percentile: percentile(o.billing.six_month, totals.get(o.territory)!),
      lastVisit: o.last_visit_at ? istDate(new Date(o.last_visit_at)) : null, commitments: o.commitments,
    }, today(), s!.scoring_weights);
    return { ...o, score: r.total, breakdown: r.breakdown };
  }).sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

export async function outletFor(q: Q, a: Actor, id: string) {
  const [o] = await q.query('SELECT * FROM outlets WHERE id = $1', [id]);
  if (!o || (a.role === 'bdm' && o.territory !== a.bdm.territory)) throw notFound('Outlet');
  return o;
}
export async function scoredOutlet(q: Q, a: Actor, id: string) {
  const o = await outletFor(q, a, id);
  return (await scoredOutlets(q, o.territory)).find((x) => x.id === id)!;
}
/** The BDM's own outlets. One that nobody owns is shown to every BDM in its city, so it is never lost. */
export const ownedBy = (bdmId: string) => (o: Row) => o.assigned_bdm_id === null || o.assigned_bdm_id === bdmId;
export const outletItem = (o: ScoredOutlet) => ({
  id: o.id, code: o.code, name: o.name, type: o.type, town: o.town, territory: o.territory, lat: o.lat, lng: o.lng, status: o.status,
  unavailable_until: o.unavailable_until, score: o.score, trend: o.billing.trend, change_pct: o.billing.change_pct, average_pct: o.billing.average_pct, credit_days: o.credit_days,
  latest_month_paise: o.billing.latest, last_visit_at: o.last_visit_at, shares_location_with: o.shares_location_with,
  also_listed_as: o.also_listed_as, overruled_status: o.overruled_status,
});

export async function visitFor(q: Q, a: Actor, id: string, opts: { own?: boolean } = {}) {
  const [v] = await q.query(
    `SELECT v.*, o.name AS outlet_name, o.code AS outlet_code, o.territory, o.shares_location_with, o.type AS outlet_type,
            b.name AS bdm_name, b.code AS bdm_code
     FROM visits v JOIN outlets o ON o.id = v.outlet_id JOIN bdms b ON b.id = v.bdm_id WHERE v.id = $1`, [id]);
  if (!v) throw notFound('Visit');
  if (a.role === 'bdm' && v.bdm_id !== a.id && (opts.own || v.territory !== a.bdm.territory)) throw notFound('Visit');
  return v;
}

export const evidence = (v: Row) => ({
  qr_result: v.qr_result, gps_result: v.gps_result, gps_distance_m: v.gps_distance_m, gps_accuracy_m: v.gps_accuracy_m,
  gps_is_mock: v.gps_is_mock, shares_location_with: v.shares_location_with, label: evidenceLabel(v.qr_result, v.gps_result, !!v.gps_is_mock),
});
export const visitItem = (v: Row) => ({
  id: v.id, status: v.status, outlet: { id: v.outlet_id, name: v.outlet_name, code: v.outlet_code },
  bdm: { id: v.bdm_id, code: v.bdm_code, name: v.bdm_name }, plan_stop_id: v.plan_stop_id,
  checkin_at: v.checkin_at, checkout_at: v.checkout_at, duration_seconds: v.duration_seconds, submitted_at: v.submitted_at,
  evidence: evidence(v), exceptions: v.exceptions,
});

export const findingItem = (f: Row) => ({
  id: f.id, kind: f.kind, category: f.category, text: f.text, owner: f.owner, due_date: f.due_date, certainty: f.certainty,
  state: f.state, source_quote: f.source_quote, generated_by: f.generated_by,
});
export const findingsOf = (q: Q, visitId: string) => q.query('SELECT * FROM findings WHERE visit_id = $1 ORDER BY position, id', [visitId]);
export const ackItem = (k: Row) => ({
  id: k.id, channel: k.channel, status: k.status, expires_at: k.expires_at, responder_name: k.responder_name, comment: k.comment,
  responded_at: k.responded_at, summary: k.summary,
  verification: k.channel === 'assisted' ? 'assisted, not independently verified' : 'answered on a private link',
});
export const currentAck = async (q: Q, visitId: string) =>
  (await q.query('SELECT * FROM acknowledgments WHERE visit_id = $1 ORDER BY created_at DESC, id LIMIT 1', [visitId]))[0] ?? null;

export const COMMITMENT_SQL = `SELECT c.*, o.name AS outlet_name, o.territory, o.assigned_bdm_id, v.bdm_id AS visit_bdm_id
  FROM commitments c JOIN outlets o ON o.id = c.outlet_id LEFT JOIN visits v ON v.id = c.visit_id`;
export const commitmentItem = (c: Row) => ({
  id: c.id, outlet: { id: c.outlet_id, name: c.outlet_name }, visit_id: c.visit_id, description: c.description,
  responsible_type: c.responsible_type, responsible_name: c.responsible_name, due_date: c.due_date, status: c.status,
  is_overdue: c.is_overdue, is_escalated: c.is_escalated, reschedule_count: c.reschedule_count,
  needs_due_date: c.due_date === null && ['open', 'in_progress'].includes(c.status), version: c.version,
});
/** A promise is seen by the BDM who has the outlet now and by the one who made it. */
export const seesCommitment = (a: Actor, c: Row) => a.role !== 'bdm' || (c.territory === a.bdm.territory && ownedBy(a.id)(c)) || c.visit_bdm_id === a.id;

export async function visitRecord(q: Q, v: Row) {
  const items = await q.query('SELECT id, position, topic, prompt, why, status, note FROM checklist_items WHERE visit_id = $1 ORDER BY position', [v.id]);
  const [note] = await q.query('SELECT * FROM visit_notes WHERE visit_id = $1', [v.id]);
  const findings = await findingsOf(q, v.id);
  const ack = await currentAck(q, v.id);
  const commitments = await q.query(`${COMMITMENT_SQL} WHERE c.visit_id = $1 ORDER BY c.due_date NULLS LAST, c.id`, [v.id]);
  const corrections = await q.query(
    `SELECT at, entity_type AS target_type, entity_id AS target_id, field, old_value, new_value, reason, actor_id FROM audit_log
     WHERE action = 'correct' AND entity_type IN ('note','finding','checklist_item') AND entity_id = ANY($1) ORDER BY seq`,
    [[...items.map((i) => i.id), ...findings.map((f) => f.id), note?.id ?? '-']]);
  return {
    ...visitItem(v), checklist: items, note: note ? noteItem(note) : null, findings: findings.map(findingItem),
    acknowledgment: ack && ackItem(ack), commitments: commitments.map(commitmentItem),
    corrections: corrections.map((c) => ({ ...c, old_value: JSON.parse(c.old_value), new_value: JSON.parse(c.new_value) })),
  };
}
export const noteItem = (n: Row) => ({
  id: n.id, source: n.source, language: n.language, transcription_status: n.transcription_status,
  transcript_raw: n.transcript_raw, text: n.text, updated_at: n.updated_at,
});
