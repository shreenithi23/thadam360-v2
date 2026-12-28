import { addDays, istDate, iso, now, today } from '../clock.ts';
import type { Q, Row } from '../db.ts';
import type { Ctx, Route } from '../http.ts';
import { insertStop, isOpenOn, logChange, makePlan, planView, renumber, stopWording } from '../plans.ts';
import { kmText, metres } from '../rules.ts';
import { COMMITMENT_SQL, commitmentItem, outletFor, outletItem, ownedBy, scoredOutlet, scoredOutlets, settings } from '../store.ts';
import { checklist, REMARKS, type Remark } from '../rules.ts';
import { ApiError, date, failed, invalidState, isDate, notFound, num, oneOf, page, rule, rupees, str, validate } from '../util.ts';

const TYPE_NAMES: Record<string, string> = { multi_brand: 'Multi-brand retailer', single_brand: 'Single-brand retailer', large_format: 'Large-format store' };
const reason = () => str(3, 200, true);

export async function lastBarrier(q: Q, outletId: string, beforeVisit?: string) {
  const [last] = await q.query(
    `SELECT id, checkin_at FROM visits WHERE outlet_id = $1 AND status = 'submitted' AND id <> $2 ORDER BY checkin_at DESC LIMIT 1`, [outletId, beforeVisit ?? '-']);
  if (!last) return null;
  const [f] = await q.query(`SELECT text FROM findings WHERE visit_id = $1 AND kind = 'barrier' AND state = 'confirmed' ORDER BY position LIMIT 1`, [last.id]);
  return f ? { text: f.text as string, date: istDate(new Date(last.checkin_at)) } : null;
}

/**
 * The latest remark in the old visit log that needs an answer. Skipped when a visit in this app came later,
 * and when the log has a BDM from another territory, because those visits are flagged for review.
 */
export async function lastRemark(q: Q, outletId: string): Promise<Remark | null> {
  const [r] = await q.query(
    `SELECT l.visited_at, k.kind FROM legacy_visits l JOIN jsonb_each_text($2::jsonb) AS k(kind, said) ON l.notes ILIKE '%' || k.said || '%'
     WHERE l.outlet_id = $1 AND l.visited_at IS NOT NULL AND NOT 'territory_mismatch' = ANY(l.anomaly_flags)
       AND NOT EXISTS (SELECT 1 FROM visits v WHERE v.outlet_id = l.outlet_id AND v.status = 'submitted' AND v.checkin_at > l.visited_at)
     ORDER BY l.visited_at DESC, l.id LIMIT 1`, [outletId, JSON.stringify(REMARKS)]);
  return r ? { kind: r.kind, date: istDate(new Date(r.visited_at)) } : null;
}

export function outletRoutes(route: Route) {
  route('GET', '/outlets', 'any', async ({ q, actor, query }) => {
    const errors: any[] = [];
    const s = query.min_score === undefined ? 0 : Number(query.min_score);
    if (!(s >= 0 && s <= 100)) errors.push({ field: 'min_score', rule: 'range', message: 'must be 0 to 100' });
    if (query.trend && !['dormant', 'declining', 'steady', 'growing', 'new'].includes(query.trend)) errors.push({ field: 'trend', rule: 'one_of', message: 'is not a known trend' });
    if (query.status && !['active', 'closed', 'unavailable_until'].includes(query.status)) errors.push({ field: 'status', rule: 'one_of', message: 'is not a known status' });
    if (errors.length) failed(errors);
    const text = String(query.q ?? '').trim().toLowerCase();
    const all = (await scoredOutlets(q, actor.bdm?.territory ?? null)).filter((o) =>
      (actor.role !== 'bdm' || ownedBy(actor.id)(o)) && o.score >= s && (!query.trend || o.billing.trend === query.trend) && (!query.status || o.status === query.status)
      && (!text || o.name.toLowerCase().includes(text) || o.code.toLowerCase().includes(text)
        || o.also_listed_as.some((x: any) => `${x.code} ${x.name}`.toLowerCase().includes(text))));
    const p = page(query)(all);
    return { ...p, items: p.items.map(outletItem), total: all.length };
  });

  route('GET', '/outlets/:id', 'any', async ({ q, actor, params }) => {
    const o = await scoredOutlet(q, actor, params.id);
    const [bdm] = o.assigned_bdm_id ? await q.query('SELECT id, code, name FROM bdms WHERE id = $1', [o.assigned_bdm_id]) : [];
    const qr = await q.query('SELECT 1 FROM outlet_qr_tokens WHERE outlet_id = $1 AND revoked_at IS NULL', [o.id]);
    return { ...outletItem(o), assigned_bdm: bdm ?? null, qr_issued: qr.length > 0 };
  });

  route('GET', '/outlets/:id/brief', 'any', async ({ q, actor, params }) => {
    const o = await scoredOutlet(q, actor, params.id), b = o.billing;
    const open = await q.query(`${COMMITMENT_SQL} WHERE c.outlet_id = $1 AND c.status IN ('open','in_progress') ORDER BY c.due_date NULLS LAST`, [o.id]);
    const recent = await q.query(
      `SELECT f.kind, f.category, f.text, v.checkin_at FROM findings f JOIN visits v ON v.id = f.visit_id
       WHERE v.outlet_id = $1 AND v.status = 'submitted' AND f.state = 'confirmed' ORDER BY v.checkin_at DESC, f.position LIMIT 5`, [o.id]);
    const [v] = await q.query(
      `SELECT v.id, v.checkin_at AS at, 'app' AS source, n.text AS summary FROM visits v LEFT JOIN visit_notes n ON n.visit_id = v.id WHERE v.outlet_id = $1
       UNION ALL SELECT id, visited_at, 'legacy', notes FROM legacy_visits WHERE outlet_id = $1 AND visited_at IS NOT NULL ORDER BY at DESC LIMIT 1`, [o.id]);
    const talk = checklist({ billing: b, type: o.type, creditDays: o.credit_days, commitments: o.commitments as any, lastBarrier: await lastBarrier(q, o.id), remark: await lastRemark(q, o.id) }, today());
    const w = stopWording(o);
    return {
      outlet: { ...outletItem(o), profile: `${TYPE_NAMES[o.type]} in ${o.town}` },
      objective: w.objective,
      billing: {
        months: b.six.map((m) => ({ ...m, amount_display: rupees(m.amount_paise) })), latest_month: b.latest_month,
        latest_paise: b.latest, latest_display: rupees(b.latest), previous_paise: b.previous, average_paise: b.average, average_display: rupees(b.average),
        change_pct: b.change_pct, trend: b.trend,
      },
      dues: { status: 'unavailable', amount_paise: null },
      score: { total: o.score, breakdown: o.breakdown },
      last_visit: v ?? null, open_commitments: open.map(commitmentItem),
      recent_findings: recent.map((f) => ({ kind: f.kind, category: f.category, text: f.text, visit_date: istDate(new Date(f.checkin_at)) })),
      talking_points: talk.map((t) => ({ text: t.prompt, why: t.why, generated_by: 'template' })),
    };
  });

  route('GET', '/outlets/:id/visits', 'any', async ({ q, actor, params, query }) => {
    await outletFor(q, actor, params.id);
    const rows = await q.query(
      `SELECT v.id, v.checkin_at AS at, 'app' AS source, b.name AS bdm_name, n.text AS summary, v.status, NULL::text[] AS anomaly_flags
         FROM visits v JOIN bdms b ON b.id = v.bdm_id LEFT JOIN visit_notes n ON n.visit_id = v.id WHERE v.outlet_id = $1
       UNION ALL SELECT l.id, l.visited_at, 'legacy', b.name, l.notes, NULL, l.anomaly_flags
         FROM legacy_visits l LEFT JOIN bdms b ON b.id = l.bdm_id WHERE l.outlet_id = $1
       ORDER BY at DESC NULLS LAST`, [params.id]);
    return page(query)(rows);
  });
}

async function planFor(c: Ctx, forEdit = false) {
  const [p] = await c.q.query(`SELECT p.*, b.territory FROM plans p JOIN bdms b ON b.id = p.bdm_id WHERE p.id = $1 ${forEdit ? 'FOR UPDATE OF p' : ''}`, [c.params.id]);
  if (!p || (c.actor.role === 'bdm' && p.bdm_id !== c.actor.id)) throw notFound('Plan');
  if (forEdit && c.version !== null && c.version !== p.version) {
    throw new ApiError(412, 'version_conflict', 'The plan changed since you opened it', undefined, { current: await planView(c.q, p) });
  }
  return p;
}
async function stopFor(c: Ctx, planId: string) {
  const [s] = await c.q.query(`SELECT s.*, o.name, o.lat, o.lng FROM plan_stops s JOIN outlets o ON o.id = s.outlet_id
    WHERE s.id = $1 AND s.plan_id = $2 AND s.state <> 'removed'`, [c.params.stop, planId]);
  if (!s) throw notFound('Stop');
  return s;
}
const live = (q: Q, planId: string) => q.query(`SELECT * FROM plan_stops WHERE plan_id = $1 AND state <> 'removed' ORDER BY position`, [planId]);
async function touched(q: Q, id: string) {
  await renumber(q, id);
  const [p] = await q.query('UPDATE plans SET version = version + 1, updated_at = $2 WHERE id = $1 RETURNING *', [id, iso(now())]);
  return planView(q, p);
}
const brief = (s: Row) => ({ outlet_id: s.outlet_id, name: s.name, position: s.position, state: s.state });

async function addable(c: Ctx, planId: string, outletId: string) {
  const o = await scoredOutlet(c.q, c.actor, outletId);
  const stops = await live(c.q, planId);
  if (stops.some((s) => s.outlet_id === o.id)) throw new ApiError(409, 'duplicate', `${o.name} is already in the plan`);
  if (o.status === 'closed') throw rule(`${o.name} is closed`);
  return { o, stops };
}

export function planRoutes(route: Route) {
  const byDate = async (q: Q, bdm: string, day: string) => (await q.query('SELECT * FROM plans WHERE bdm_id = $1 AND plan_date = $2', [bdm, day]))[0];

  route('POST', '/plans', 'bdm', async ({ q, actor, body, status }) => {
    validate(body, { plan_date: date() });
    const day = body.plan_date ?? today();
    const old = await byDate(q, actor.id, day);
    if (old) return planView(q, old);
    if (day < today() || day > addDays(today(), 14)) throw rule('A plan can be made for today or the next 14 days');
    if (await makePlan(q, actor.bdm, day)) status(201);
    return planView(q, await byDate(q, actor.id, day));
  });
  route('GET', '/plans', 'bdm', async ({ q, actor, query }) => {
    if (query.date !== undefined && !isDate(query.date)) failed([{ field: 'date', rule: 'format', message: 'must be a date as YYYY-MM-DD' }]);
    const p = await byDate(q, actor.id, query.date ?? today());
    if (!p) throw notFound('Plan');
    return planView(q, p);
  });
  route('GET', '/plans/:id', 'any', async (c) => planView(c.q, await planFor(c)));

  route('POST', '/plans/:id/stops', 'bdm', async (c) => {
    const { q, actor, body } = c;
    validate(body, { outlet_id: str(1, 60, true), position: num(1, 50), reason: reason() });
    const p = await planFor(c, true), { o, stops } = await addable(c, p.id, body.outlet_id);
    const { stops_max } = (await settings(q)).plan_settings;
    if (stops.filter((s) => s.state !== 'unavailable').length >= stops_max) throw rule(`A plan holds at most ${stops_max} stops`);
    const pos = Math.min(Math.floor(body.position ?? stops.length + 1), stops.length + 1);
    await q.query(`UPDATE plan_stops SET position = position + 1 WHERE plan_id = $1 AND state <> 'removed' AND position >= $2`, [p.id, pos]);
    const id = await insertStop(q, p.id, o, { position: pos, origin: 'added_by_bdm' });
    await logChange(q, actor, p.id, 'add', { stop_id: id, after: { outlet_id: o.id, name: o.name, position: pos }, reason: body.reason });
    c.status(201);
    return touched(q, p.id);
  });

  route('POST', '/plans/:id/stops/:stop/remove', 'bdm', async (c) => {
    validate(c.body, { reason: reason() });
    const p = await planFor(c, true), s = await stopFor(c, p.id);
    const [visit] = await c.q.query('SELECT id FROM visits WHERE plan_stop_id = $1 LIMIT 1', [s.id]);
    if (s.state === 'visited' || visit) throw invalidState('A visited stop can’t be removed', { current_status: s.state });
    await c.q.query(`UPDATE plan_stops SET state = 'removed', updated_at = $2 WHERE id = $1`, [s.id, iso(now())]);
    await logChange(c.q, c.actor, p.id, 'remove', { stop_id: s.id, before: brief(s), reason: c.body.reason });
    return touched(c.q, p.id);
  });

  route('PUT', '/plans/:id/order', 'bdm', async (c) => {
    const { q, body } = c;
    validate(body, { reason: reason() });
    const p = await planFor(c, true), stops = await live(q, p.id);
    const pending = stops.filter((s) => s.state === 'pending'), ids = body.stop_ids;
    if (!Array.isArray(ids) || ids.length !== pending.length || new Set(ids).size !== ids.length || !pending.every((s) => ids.includes(s.id))) {
      failed([{ field: 'stop_ids', rule: 'complete', message: 'must list every pending stop exactly once' }]);
    }
    const slots = pending.map((s) => s.position);
    for (const [i, id] of ids.entries()) await q.query('UPDATE plan_stops SET position = $2, updated_at = $3 WHERE id = $1', [id, slots[i], iso(now())]);
    await logChange(q, c.actor, p.id, 'reorder', { before: pending.map((s) => s.id), after: ids, reason: body.reason });
    return touched(q, p.id);
  });

  route('POST', '/plans/:id/stops/:stop/unavailable', 'bdm', async (c) => {
    const { q, body, actor } = c;
    validate(body, { reason_code: oneOf(['closed', 'owner_away', 'refused', 'other'], true), note: str(1, 200, body.reason_code === 'other'), until: date() });
    const p = await planFor(c, true), s = await stopFor(c, p.id);
    if (s.state !== 'pending') throw invalidState('Only a pending stop can be marked unavailable', { current_status: s.state });
    if (body.until && body.until <= today()) failed([{ field: 'until', rule: 'range', message: 'must be after today' }]);
    const [open] = await q.query(`SELECT id FROM visits WHERE plan_stop_id = $1 LIMIT 1`, [s.id]);
    if (open) throw invalidState('This stop already has a visit', { open_visit_id: open.id });
    await q.query(`UPDATE plan_stops SET state = 'unavailable', updated_at = $2 WHERE id = $1`, [s.id, iso(now())]);
    if (body.until) await q.query(`UPDATE outlets SET status = 'unavailable_until', unavailable_until = $2, updated_at = $3 WHERE id = $1 AND status <> 'closed'`, [s.outlet_id, body.until, iso(now())]);
    const words = { closed: 'Shop closed', owner_away: 'Owner away', refused: 'Owner refused', other: 'Other' }[body.reason_code as 'closed'];
    await logChange(q, actor, p.id, 'mark_unavailable', { stop_id: s.id, before: brief(s), after: { ...brief(s), state: 'unavailable' }, reason: body.note ? `${words}: ${body.note}` : words });
    await touched(q, p.id);
    return { stop: { id: s.id, state: 'unavailable' }, ...(await alternatives(q, actor.bdm, p, s)) };
  });

  route('GET', '/plans/:id/stops/:stop/alternatives', 'bdm', async (c) => {
    const p = await planFor(c), s = await stopFor(c, p.id);
    return alternatives(c.q, c.actor.bdm, p, s);
  });

  route('POST', '/plans/:id/stops/:stop/replace', 'bdm', async (c) => {
    const { q, body } = c;
    validate(body, { outlet_id: str(1, 60, true), reason: reason() });
    const p = await planFor(c, true), s = await stopFor(c, p.id);
    const [visit] = await q.query('SELECT id FROM visits WHERE plan_stop_id = $1 LIMIT 1', [s.id]);
    if (s.state === 'visited' || visit) throw invalidState('A visited stop can’t be replaced', { current_status: s.state });
    const { o, stops } = await addable(c, p.id, body.outlet_id);
    // The new stop takes the place; an unavailable one moves to the end of the list.
    if (s.state === 'pending') await q.query(`UPDATE plan_stops SET state = 'removed', updated_at = $2 WHERE id = $1`, [s.id, iso(now())]);
    else await q.query('UPDATE plan_stops SET position = $2, updated_at = $3 WHERE id = $1', [s.id, stops.length + 1, iso(now())]);
    const id = await insertStop(q, p.id, o, { position: s.position, origin: 'replacement', reason: `Swapped in for ${s.name}` });
    await logChange(q, c.actor, p.id, 'replace', { stop_id: id, before: brief(s), after: { outlet_id: o.id, name: o.name, position: s.position }, reason: body.reason });
    return touched(q, p.id);
  });

  route('GET', '/plans/:id/changes', 'any', async (c) => {
    const p = await planFor(c);
    return { items: await c.q.query('SELECT id, action, stop_id, before, after, reason, actor_id, at FROM plan_changes WHERE plan_id = $1 ORDER BY at, id', [p.id]) };
  });
}

async function alternatives(q: Q, bdm: Row, plan: Row, stop: Row) {
  const { min_score } = (await settings(q)).plan_settings;
  if (stop.lat == null) return { alternatives: [], tradeoff: `${stop.name} has no known location, so nearby outlets can’t be found.` };
  const inPlan = new Set((await live(q, plan.id)).map((s) => s.outlet_id));
  const fit = (await scoredOutlets(q, bdm.territory))
    .filter((o) => ownedBy(bdm.id)(o) && !inPlan.has(o.id) && isOpenOn(o, plan.plan_date) && o.lat != null && o.score >= min_score)
    .map((o) => ({ o, d: Math.round(metres(stop as any, o as any)) })).sort((a, b) => a.d - b.d || b.o.score - a.o.score);
  const near = fit.filter((x) => x.d <= 3000).slice(0, 3);
  return {
    alternatives: near.map(({ o, d }) => ({ outlet: { id: o.id, name: o.name }, score: o.score, distance_m: d, why: `${stopWording(o).reason}, ${d < 15 ? 'same building' : kmText(d) + ' away'}` })),
    tradeoff: near.length ? null : fit.length
      ? `No outlet within 3 km scores ${min_score} or more. Nearest that does: ${fit[0].o.name}, ${kmText(fit[0].d)}, score ${fit[0].o.score}.`
      : `No other outlet of yours in ${bdm.territory} scores ${min_score} or more.`,
  };
}
