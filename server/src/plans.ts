import { iso, now, today } from './clock.ts';
import type { Q, Row } from './db.ts';
import { buildPlan, metres, splitShops, wording } from './rules.ts';
import { ownedBy, scoredOutlets, settings, type ScoredOutlet } from './store.ts';
import { audit, newId, type Actor } from './util.ts';

export const isOpenOn = (o: Row, date: string) =>
  o.status === 'active' || (o.status === 'unavailable_until' && o.unavailable_until !== null && o.unavailable_until <= date);

const lateOne = (o: ScoredOutlet) => o.commitments.find((c) => c.due_date && c.due_date < today()) as any;
export const stopWording = (o: ScoredOutlet) => wording(o.billing, { overdue: lateOne(o), neverVisited: !o.last_visit_at });

export async function insertStop(q: Q, planId: string, o: ScoredOutlet, s: { position: number; origin: string; urgent?: boolean; reason?: string }) {
  const id = newId('stp'), w = stopWording(o), at = iso(now());
  await q.query(
    `INSERT INTO plan_stops (id, plan_id, outlet_id, position, score, score_breakdown, objective, reason, origin, urgent, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)`,
    [id, planId, o.id, s.position, o.score, JSON.stringify(o.breakdown), w.objective, s.reason ?? w.reason, s.origin, s.urgent ?? !!lateOne(o), at]);
  return id;
}

/** Gives every outlet in a city to one of its BDMs. Returns how many open outlets each has. */
export async function shareOutlets(q: Q, territory: string) {
  const bdms = await q.query('SELECT id, name FROM bdms WHERE territory = $1 AND active ORDER BY code', [territory]);
  if (!bdms.length) return [];
  const shops = await q.query('SELECT id, lat, lng, status, assigned_bdm_id FROM outlets WHERE territory = $1 ORDER BY id FOR UPDATE', [territory]);
  const to = splitShops(shops.map((o) => ({ id: o.id, lat: o.lat, lng: o.lng, open: o.status !== 'closed', owner: o.assigned_bdm_id })), bdms.map((b) => b.id));
  for (const o of shops) if (to.get(o.id) !== o.assigned_bdm_id) await q.query('UPDATE outlets SET assigned_bdm_id = $2, updated_at = $3 WHERE id = $1', [o.id, to.get(o.id), iso(now())]);
  return bdms.map((b) => ({ id: b.id, name: b.name, outlets: shops.filter((o) => o.status !== 'closed' && to.get(o.id) === b.id).length }));
}

/** The BDM for a new outlet: whoever has the nearest one, or the fewest when that is not known. */
export async function bdmForOutlet(q: Q, territory: string, at: { lat: number; lng: number } | null): Promise<string | null> {
  const bdms = await q.query(
    `SELECT b.id, count(o.id) AS n FROM bdms b LEFT JOIN outlets o ON o.assigned_bdm_id = b.id AND o.status <> 'closed'
     WHERE b.territory = $1 AND b.active GROUP BY b.id, b.code ORDER BY n, b.code`, [territory]);
  const near = at ? (await q.query('SELECT lat, lng, assigned_bdm_id FROM outlets WHERE territory = $1 AND lat IS NOT NULL AND assigned_bdm_id = ANY($2)', [territory, bdms.map((b) => b.id)]))
    .sort((a, b) => metres(at, a as any) - metres(at, b as any)) : [];
  return near[0]?.assigned_bdm_id ?? bdms[0]?.id ?? null;
}

export async function makePlan(q: Q, bdm: Row, date: string) {
  const s = await settings(q);
  // After a city is split, today's plan of the BDM who had an outlet before may still hold it. It is not planned twice.
  const theirs = new Set((await q.query(
    `SELECT s.outlet_id FROM plan_stops s JOIN plans p ON p.id = s.plan_id WHERE p.plan_date = $1 AND p.bdm_id <> $2 AND s.state IN ('pending','visited')`, [date, bdm.id])).map((r) => r.outlet_id));
  const outlets = (await scoredOutlets(q, bdm.territory, s)).filter((o) => ownedBy(bdm.id)(o) && !theirs.has(o.id) && isOpenOn(o, date));
  const plan = buildPlan(outlets.map((o) => ({ id: o.id, name: o.name, lat: o.lat, lng: o.lng, score: o.score, overdue: !!lateOne(o) })), s.plan_settings);
  const id = newId('pln'), at = iso(now());
  const made = await q.query(
    `INSERT INTO plans (id, bdm_id, plan_date, generated_by, left_out, created_at, updated_at) VALUES ($1,$2,$3,'template',$4,$5,$5)
     ON CONFLICT (bdm_id, plan_date) DO NOTHING RETURNING id`, [id, bdm.id, date, JSON.stringify(plan.left_out), at]);
  if (!made.length) return null; // A second request made it first.
  const byId = new Map(outlets.map((o) => [o.id, o]));
  for (const [i, stop] of plan.stops.entries()) {
    await insertStop(q, id, byId.get(stop.id)!, { position: i + 1, origin: 'suggested', urgent: stop.urgent });
  }
  return id;
}

export async function planView(q: Q, p: Row) {
  const stops = await q.query(
    `SELECT s.*, o.name, o.code, o.type, o.lat, o.lng, o.shares_location_with,
       v.id AS visit_id, v.status AS visit_status, v.checkin_at AS visit_checkin_at
     FROM plan_stops s JOIN outlets o ON o.id = s.outlet_id
     LEFT JOIN LATERAL (SELECT * FROM visits v WHERE v.plan_stop_id = s.id ORDER BY v.checkin_at DESC LIMIT 1) v ON true
     WHERE s.plan_id = $1 AND s.state <> 'removed' ORDER BY s.position, s.created_at`, [p.id]);
  const [bdm] = await q.query('SELECT territory FROM bdms WHERE id = $1', [p.bdm_id]);
  const live = new Map((await scoredOutlets(q, bdm.territory)).map((o) => [o.id, o]));
  let last: Row | null = null, route = 0;
  const items = stops.map((s) => {
    const here = s.lat != null && s.state !== 'unavailable';
    const gap = here && last ? Math.round(metres(last as any, s as any)) : null;
    if (here) { last = s; route += gap ?? 0; }
    const o = live.get(s.outlet_id);
    return {
      id: s.id, position: s.position, state: s.state, origin: s.origin,
      outlet: { id: s.outlet_id, name: s.name, code: s.code, type: s.type, lat: s.lat, lng: s.lng, shares_location_with: s.shares_location_with,
        trend: o?.billing.trend, change_pct: o?.billing.change_pct, average_pct: o?.billing.average_pct, last_visit_at: o?.last_visit_at ?? null },
      score: s.score, score_breakdown: s.score_breakdown, objective: s.objective, reason: s.reason,
      distance_from_previous_m: gap, urgent: s.urgent,
      visit: s.visit_id ? { id: s.visit_id, status: s.visit_status, checkin_at: s.visit_checkin_at } : null,
    };
  });
  return {
    id: p.id, bdm_id: p.bdm_id, plan_date: p.plan_date, status: p.status, generated_by: p.generated_by, model: p.model,
    prompt_version: p.prompt_version, route_m: route, stops: items, left_out: p.left_out, version: p.version,
  };
}

export async function logChange(q: Q, a: Actor, planId: string, action: string, c: { stop_id?: string | null; before?: any; after?: any; reason: string }) {
  await q.query('INSERT INTO plan_changes (id, plan_id, stop_id, action, before, after, reason, actor_id, at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)',
    [newId('pch'), planId, c.stop_id ?? null, action, JSON.stringify(c.before ?? null), JSON.stringify(c.after ?? null), c.reason, a.id, iso(now())]);
  await audit(q, a, 'plan', planId, 'override', { field: action, old: c.before ?? null, new: c.after ?? null, reason: c.reason });
}

/** Closes gaps so positions stay 1, 2, 3 ... */
export async function renumber(q: Q, planId: string) {
  await q.query(
    `UPDATE plan_stops s SET position = n.pos FROM (
       SELECT id, row_number() OVER (ORDER BY position, created_at) AS pos FROM plan_stops WHERE plan_id = $1 AND state <> 'removed') n
     WHERE n.id = s.id`, [planId]);
}
