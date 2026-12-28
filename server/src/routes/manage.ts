import { randomBytes } from 'node:crypto';
import { managerDigest } from '../ai.ts';
import { addDays, daysBetween, isDemoClock, iso, istDate, monthName, now, today } from '../clock.ts';
import { JOBS, scheduleReminder } from '../commitments.ts';
import type { Q } from '../db.ts';
import { Limiter, tooMany, type Ctx, type Route } from '../http.ts';
import { normTown } from '../import-csv.ts';
import { bdmForOutlet, shareOutlets } from '../plans.ts';
import { metres } from '../rules.ts';
import { COMMITMENT_SQL, commitmentItem, evidence, scoredOutlets, seesCommitment, settings } from '../store.ts';
import { ApiError, audit, date, failed, hashPin, invalidState, isDate, newId, newToken, notFound, oneOf, page, pinMatches, rule, rupees, sha256, str, validate } from '../util.ts';

const wrongSignIn = () => new ApiError(401, 'invalid_credentials', 'That code or PIN is not right');
const DUMMY = hashPin('0000');

export function authRoutes(route: Route, managerPassword: string) {
  const misses = new Limiter(15 * 60_000);
  const managerHash = hashPin(managerPassword);
  const open = async (q: Q, role: string, bdmId: string | null, hours: number) => {
    const token = 'tok_' + newToken(), expires_at = iso(new Date(now().getTime() + hours * 3_600_000));
    await q.query('INSERT INTO sessions (token_hash, role, bdm_id, expires_at) VALUES ($1,$2,$3,$4)', [sha256(token), role, bdmId, expires_at]);
    return { token, expires_at };
  };
  const guard = (key: string) => { if (misses.count(key) >= 5) throw tooMany(misses.wait(key)); };

  route('POST', '/auth/bdm/login', 'public', async ({ q, body }) => {
    validate(body, { bdm_code: str(1, 20, true), pin: str(4, 6, true, /^\d{4,6}$/, 'must be 4 to 6 digits') });
    const code = body.bdm_code.trim().toUpperCase();
    guard(code);
    const [b] = await q.query('SELECT * FROM bdms WHERE upper(code) = $1 AND active', [code]);
    // An unknown code does the same work as a wrong PIN, so timing gives nothing away.
    if (!pinMatches(body.pin, b?.pin_hash ?? DUMMY) || !b) { misses.add(code); throw wrongSignIn(); }
    misses.clear(code);
    return { ...(await open(q, 'bdm', b.id, 12)), role: 'bdm', bdm: { id: b.id, code: b.code, name: b.name, territory: b.territory } };
  });
  route('POST', '/auth/manager/login', 'public', async ({ q, body, req }) => {
    validate(body, { password: str(1, 200, true) });
    const key = 'manager:' + req.ip;
    guard(key);
    if (!pinMatches(body.password, managerHash)) { misses.add(key); throw wrongSignIn(); }
    misses.clear(key);
    return { ...(await open(q, 'manager', null, 8)), role: 'manager' };
  });
  route('POST', '/auth/logout', 'any', async ({ q, req }) => {
    await q.query('UPDATE sessions SET revoked_at = $2 WHERE token_hash = $1', [sha256(req.headers.authorization!.slice(7)), iso(now())]);
  });
  route('GET', '/me', 'any', async ({ actor }) => (actor.role === 'manager' ? { role: 'manager' } : { role: 'bdm', bdm: actor.bdm }));
}

const NEXT: Record<string, string[]> = { open: ['in_progress', 'completed', 'cancelled'], in_progress: ['open', 'completed', 'cancelled'], completed: [], cancelled: [] };
const flag = (query: any, name: string) => {
  if (query[name] === undefined) return null;
  if (!['true', 'false'].includes(query[name])) failed([{ field: name, rule: 'one_of', message: 'must be true or false' }]);
  return query[name] === 'true';
};

export function commitmentRoutes(route: Route) {
  const load = async ({ q, actor, params }: Ctx, lock = false) => {
    if (lock) await q.query('SELECT 1 FROM commitments WHERE id = $1 FOR UPDATE', [params.id]);
    const [c] = await q.query(`${COMMITMENT_SQL} WHERE c.id = $1`, [params.id]);
    if (!c || !seesCommitment(actor, c)) throw notFound('Commitment');
    return c;
  };
  const detail = async (q: Q, c: any) => ({
    ...commitmentItem(c), resolution: c.resolution, resolved_by: c.resolved_by, resolved_at: c.resolved_at, created_at: c.created_at,
    reminders: await q.query('SELECT kind, scheduled_for, sent_at FROM reminders WHERE commitment_id = $1 ORDER BY scheduled_for', [c.id]),
  });

  route('GET', '/commitments', 'any', async ({ q, actor, query }) => {
    if (query.due_before !== undefined && !isDate(query.due_before)) failed([{ field: 'due_before', rule: 'format', message: 'must be a date as YYYY-MM-DD' }]);
    const overdue = flag(query, 'overdue'), escalated = flag(query, 'escalated'), undated = flag(query, 'undated');
    const rows = (await q.query(`${COMMITMENT_SQL} ORDER BY c.due_date NULLS LAST, c.created_at, c.id`)).filter((c) =>
      seesCommitment(actor, c) && (!query.status || String(query.status).split(',').includes(c.status))
      && (overdue === null || c.is_overdue === overdue) && (escalated === null || c.is_escalated === escalated)
      && (undated === null || (c.due_date === null) === undated) && (!query.outlet_id || c.outlet_id === query.outlet_id)
      && (!query.responsible_type || c.responsible_type === query.responsible_type) && (!query.due_before || (c.due_date && c.due_date < query.due_before)));
    const p = page(query)(rows);
    return { ...p, items: p.items.map(commitmentItem) };
  });
  route('GET', '/commitments/:id', 'any', async (c) => detail(c.q, await load(c)));
  route('GET', '/commitments/:id/history', 'any', async (c) => {
    const k = await load(c);
    return { items: await history(c.q, 'commitment', k.id) };
  });

  route('PATCH', '/commitments/:id', 'any', async (ctx) => {
    const { q, body, actor, version } = ctx;
    validate(body, {
      status: oneOf(Object.keys(NEXT)), due_date: date(), responsible_type: oneOf(['bdm', 'distributor', 'retailer', 'other']),
      responsible_name: str(1, 80), resolution: str(5, 500), reason: str(3, 200, true),
    });
    if (version === null) throw new ApiError(400, 'validation_failed', 'If-Match is required', [{ field: 'If-Match', rule: 'required' }]);
    const c = await load(ctx, true);
    if (version !== c.version) throw new ApiError(412, 'version_conflict', 'This promise changed since you opened it', undefined, { current: await detail(q, c) });
    if (!NEXT[c.status].length) throw invalidState(`This promise is already ${c.status}`, { current_status: c.status });
    const set: Record<string, any> = {};
    if (body.status && body.status !== c.status) {
      if (!NEXT[c.status].includes(body.status)) throw invalidState(`A promise can’t go from ${c.status} to ${body.status}`, { current_status: c.status });
      if (['completed', 'cancelled'].includes(body.status)) {
        if (!body.resolution) throw rule('Say what was done before closing this promise', { field: 'resolution' });
        Object.assign(set, { resolution: body.resolution.trim(), resolved_by: actor.id, resolved_at: iso(now()) });
      }
      set.status = body.status;
    }
    for (const f of ['responsible_type', 'responsible_name']) if (body[f] !== undefined && body[f] !== c[f]) set[f] = body[f];
    if (body.due_date !== undefined && body.due_date !== c.due_date) {
      if (body.due_date && body.due_date < today()) failed([{ field: 'due_date', rule: 'range', message: 'must be today or later' }]);
      set.due_date = body.due_date;
      set.is_overdue = false;
      // Giving a first date to an undated promise is not a reschedule.
      if (c.due_date) set.reschedule_count = c.reschedule_count + 1;
      if ((set.reschedule_count ?? 0) >= 2) set.is_escalated = true;
    }
    const names = Object.keys(set);
    if (names.length) {
      await q.query(`UPDATE commitments SET ${names.map((n, i) => `${n} = $${i + 3}`).join(', ')}, version = version + 1, updated_at = $2 WHERE id = $1`, [c.id, iso(now()), ...names.map((n) => set[n])]);
      for (const n of names) if (!['resolved_by', 'resolved_at'].includes(n)) await audit(q, actor, 'commitment', c.id, n === 'status' ? 'status_change' : 'update', { field: n, old: c[n], new: set[n], reason: body.reason });
      if ('due_date' in set) await scheduleReminder(q, c.id, set.due_date);
    }
    return detail(q, await load(ctx));
  });
}

const history = async (q: Q, type: string, id: string) =>
  (await q.query('SELECT at, actor_type, actor_id, action, field, old_value, new_value, reason FROM audit_log WHERE entity_type = $1 AND entity_id = $2 ORDER BY seq', [type, id]))
    .map((r) => ({ ...r, old_value: r.old_value && JSON.parse(r.old_value), new_value: r.new_value && JSON.parse(r.new_value) }));

export function managerRoutes(route: Route) {
  const day = (query: any, name = 'date') => {
    if (query[name] !== undefined && !isDate(query[name])) failed([{ field: name, rule: 'format', message: 'must be a date as YYYY-MM-DD' }]);
    return (query[name] ?? null) as string | null;
  };
  const IST = `(v.checkin_at AT TIME ZONE 'Asia/Kolkata')::date`;

  /** The day asked for, else today. The sample data's day passes, so there the last day with visits stands in. */
  const dayOr = async (q: Q, asked: string | null) => {
    if (asked || !isDemoClock()) return asked ?? today();
    const [r] = await q.query(`SELECT max(${IST}) AS d FROM visits v WHERE ${IST} <= $1::date`, [today()]);
    return (r?.d as string | null) ?? today();
  };

  route('GET', '/dashboard/today', 'manager', async ({ q, query }) => {
    const d = await dayOr(q, day(query));
    const bdms = await q.query('SELECT id, code, name, territory FROM bdms WHERE active ORDER BY code');
    const visits = await q.query(`SELECT v.id, v.bdm_id, v.status FROM visits v WHERE ${IST} = $1::date ORDER BY v.checkin_at`, [d]);
    const stops = await q.query(`SELECT p.bdm_id, count(*) AS n FROM plan_stops s JOIN plans p ON p.id = s.plan_id WHERE p.plan_date = $1 AND s.state IN ('pending','visited') GROUP BY 1`, [d]);
    return {
      date: d, items: bdms.map((bdm) => {
        const own = visits.filter((v) => v.bdm_id === bdm.id), n = (s: string) => own.filter((v) => v.status === s).length;
        return { bdm, planned: stops.find((s) => s.bdm_id === bdm.id)?.n ?? 0, checked_in: n('checked_in') + n('checked_out'), submitted: n('submitted'), auto_closed: n('auto_closed'), visit_ids: own.map((v) => v.id) };
      }),
    };
  });

  route('GET', '/dashboard/evidence', 'manager', async ({ q, query }) => {
    const d = await dayOr(q, day(query));
    if (query.label && !['corroborated', 'partial', 'self_reported'].includes(query.label)) failed([{ field: 'label', rule: 'one_of', message: 'is not a known label' }]);
    const rows = await q.query(
      `SELECT v.*, o.name AS outlet_name, o.lat AS outlet_lat, o.lng AS outlet_lng, o.territory AS outlet_territory, o.shares_location_with, b.name AS bdm_name, b.code AS bdm_code,
         (SELECT count(*) FROM findings f WHERE f.visit_id = v.id AND f.state = 'confirmed') AS findings_count, k.status AS ack_status, k.channel AS ack_channel
       FROM visits v JOIN outlets o ON o.id = v.outlet_id JOIN bdms b ON b.id = v.bdm_id
       LEFT JOIN LATERAL (SELECT status, channel FROM acknowledgments k WHERE k.visit_id = v.id ORDER BY created_at DESC LIMIT 1) k ON true
       WHERE ${IST} = $1::date AND ($2::text IS NULL OR v.bdm_id = $2) ORDER BY v.checkin_at DESC`, [d, query.bdm_id ?? null]);
    return {
      date: d,
      items: rows.map((v) => ({
        visit_id: v.id, status: v.status, outlet: { id: v.outlet_id, name: v.outlet_name, territory: v.outlet_territory, lat: v.outlet_lat, lng: v.outlet_lng },
        bdm: { id: v.bdm_id, code: v.bdm_code, name: v.bdm_name }, ...evidence(v),
        checkin_at: v.checkin_at, checkout_at: v.checkout_at, duration_seconds: v.duration_seconds, findings_count: v.findings_count,
        acknowledgment_status: v.ack_status, acknowledgment_channel: v.ack_channel, exceptions: v.exceptions,
      })).filter((v) => !query.label || v.label === query.label),
    };
  });

  route('GET', '/dashboard/neglected', 'manager', async ({ q, query }) => {
    const min = Number(query.min_score ?? 60), days = Number(query.days ?? 30);
    if (!(min >= 0 && min <= 100) || !(days >= 1 && days <= 365)) failed([{ field: 'min_score', rule: 'range', message: 'must be 0 to 100, and days 1 to 365' }]);
    const cutoff = addDays(today(), -days);
    const all = (await scoredOutlets(q, null)).filter((o) => o.status !== 'closed' && o.score >= min && (!o.last_visit_at || istDate(new Date(o.last_visit_at)) < cutoff));
    return { items: all.map((o) => ({ id: o.id, name: o.name, territory: o.territory, score: o.score, trend: o.billing.trend, last_visit_at: o.last_visit_at,
      days_since_visit: o.last_visit_at ? daysBetween(istDate(new Date(o.last_visit_at)), today()) : null })) };
  });

  route('GET', '/dashboard/barriers', 'manager', async ({ q, query }) => {
    const rows = await q.query(
      `SELECT f.category, f.text, v.id AS visit_id, o.id, o.name FROM findings f JOIN visits v ON v.id = f.visit_id JOIN outlets o ON o.id = v.outlet_id
       WHERE f.kind = 'barrier' AND f.state = 'confirmed' AND v.status = 'submitted' AND ($1::date IS NULL OR ${IST} >= $1::date) AND ($2::date IS NULL OR ${IST} <= $2::date)
       ORDER BY v.checkin_at DESC`, [day(query, 'from'), day(query, 'to')]);
    const by = new Map<string, any>();
    for (const r of rows) {
      const g = by.get(r.category) ?? { category: r.category, count: 0, outlets: [], visit_ids: [] };
      g.count++; g.visit_ids.push(r.visit_id);
      if (!g.outlets.some((o: any) => o.id === r.id)) g.outlets.push({ id: r.id, name: r.name, latest_text: r.text });
      by.set(r.category, g);
    }
    return { items: [...by.values()].sort((a, b) => b.count - a.count) };
  });

  route('GET', '/dashboard/commitments', 'manager', async ({ q }) => {
    const open = (await q.query(`${COMMITMENT_SQL} WHERE c.status IN ('open','in_progress') ORDER BY c.due_date NULLS LAST`)).map(commitmentItem);
    return { overdue: open.filter((c) => c.is_overdue), escalated: open.filter((c) => c.is_escalated), rescheduled_twice: open.filter((c) => c.reschedule_count >= 2), undated: open.filter((c) => c.needs_due_date) };
  });

  route('GET', '/dashboard/anomalies', 'manager', async ({ q, query }) => {
    const items: any[] = [];
    const add = (type: string, text: string, ids: object) => items.push({ type, label: 'for review', text, ...ids });
    const latest = (await settings(q)).as_of_date.slice(0, 7);
    const master = await q.query(
      `SELECT o.id, o.code, o.name, o.town, o.also_listed_as, o.overruled_status, COALESCE(b.amount_paise, 0) AS latest
       FROM outlets o LEFT JOIN billing_monthly b ON b.outlet_id = o.id AND b.month = $1
       WHERE o.overruled_status IS NOT NULL OR o.also_listed_as <> '[]'::jsonb ORDER BY latest DESC, o.code`, [latest]);
    for (const o of master) {
      if (o.overruled_status) add('status_conflict', `${o.name} (${o.code}, ${o.town}) is marked ${o.overruled_status} but billed ${rupees(o.latest)} in ${monthName(latest)}. Kept in the plan.`, { outlet_ids: [o.id] });
      if (o.also_listed_as.length) add('merged_outlet', `${o.name} (${o.town}): ${[o, ...o.also_listed_as].map((x: any) => x.code).join(' and ')} have the same name, owner and onboarding date. Counted as one shop.`, { outlet_ids: [o.id] });
    }
    const old = await q.query(
      `SELECT l.*, o.name AS outlet_name, o.code AS outlet_code, o.territory AS outlet_territory, b.territory AS bdm_territory, b.code AS bdm_code
       FROM legacy_visits l LEFT JOIN outlets o ON o.id = l.outlet_id LEFT JOIN bdms b ON b.id = l.bdm_id ORDER BY l.visited_at DESC NULLS LAST, l.id`);
    for (const l of old) {
      const missing = [!l.outlet_id && 'outlet', !l.bdm_id && 'BDM', !l.visited_at && 'time'].filter(Boolean);
      if (missing.length) add('incomplete_record', `${l.outlet_name ?? 'Unknown outlet'}: no ${missing.join(' or ')} recorded`, { legacy_visit_ids: [l.id], outlet_ids: l.outlet_id ? [l.outlet_id] : [] });
      else if (l.bdm_territory !== l.outlet_territory) add('territory_mismatch', `${l.bdm_code} (${l.bdm_territory}) visited ${l.outlet_name} in ${l.outlet_territory} on ${istDate(new Date(l.visited_at))}`, { legacy_visit_ids: [l.id], outlet_ids: [l.outlet_id] });
    }
    const placed = await q.query('SELECT id, name, lat, lng FROM outlets WHERE lat IS NOT NULL AND shares_location_with > 0 ORDER BY code');
    const seen = new Set<string>();
    for (const o of placed) {
      if (seen.has(o.id)) continue;
      const group = placed.filter((p) => metres(o as any, p as any) <= 15);
      group.forEach((g) => seen.add(g.id));
      add('shared_location', `${group.length} outlets within 15 m: ${group.map((g) => g.name).join(', ')}`, { outlet_ids: group.map((g) => g.id) });
    }
    return { items: items.filter((i) => !query.type || i.type === query.type) };
  });

  route('GET', '/audit', 'manager', async ({ q, query }) => {
    if (!query.entity_type || !query.entity_id) failed([{ field: 'entity_id', rule: 'required', message: 'and entity_type are required' }]);
    return { items: await history(q, query.entity_type, query.entity_id) };
  });

  /** The spelling already in use, so "mdu" and "madurai" join Madurai instead of starting a new city. */
  const townName = async (q: Q, raw: string) => {
    const [known] = await q.query('SELECT territory FROM (SELECT territory FROM outlets UNION SELECT territory FROM bdms) t WHERE lower(territory) IN (lower($1), lower($2)) LIMIT 1', [raw.trim(), normTown(raw)]);
    return (known?.territory as string) ?? raw.trim();
  };

  route('GET', '/admin/bdms', 'manager', async ({ q }) => {
    const items = await q.query(`SELECT b.id, b.code, b.name, b.territory, b.active, b.created_at,
      (SELECT count(*) FROM outlets o WHERE o.assigned_bdm_id = b.id AND o.status <> 'closed') AS outlets FROM bdms b ORDER BY b.code`);
    return { items };
  });

  route('POST', '/admin/bdms', 'manager', async (c) => {
    const { q, body, actor } = c;
    validate(body, {
      code: str(2, 20, true, /^[A-Za-z0-9_-]+$/, 'letters, numbers, - or _ only'),
      name: str(2, 120, true),
      territory: str(2, 80, true),
      pin: str(4, 6, true, /^\d{4,6}$/, 'must be 4 to 6 digits'),
    });
    const code = body.code.trim().toUpperCase();
    const [exists] = await q.query('SELECT 1 FROM bdms WHERE code = $1', [code]);
    if (exists) throw new ApiError(409, 'duplicate', `BDM code ${code} already exists`);
    const id = newId('bdm'), at = iso(now());
    const name = body.name.trim(), territory = await townName(q, body.territory);
    const [bdm] = await q.query(
      'INSERT INTO bdms (id, code, name, territory, pin_hash, active, created_at) VALUES ($1,$2,$3,$4,$5,true,$6) RETURNING id, code, name, territory, active, created_at',
      [id, code, name, territory, hashPin(body.pin), at],
    );
    const share = await shareOutlets(q, territory);
    await audit(q, actor, 'bdm', id, 'create', { new: { code, name, territory, share } });
    c.status(201);
    return { bdm, share };
  }, { secret: true });

  route('POST', '/admin/outlets', 'manager', async (c) => {
    const { q, body, actor } = c;
    validate(body, {
      code: str(2, 30, true, /^[A-Za-z0-9_-]+$/, 'letters, numbers, - or _ only'),
      name: str(2, 140, true),
      type: oneOf(['multi_brand', 'single_brand', 'large_format'], true),
      town: str(2, 80, true),
      territory: str(2, 80, true),
      assigned_bdm_id: str(1, 60),
    });
    const lat = body.lat == null || body.lat === '' ? null : Number(body.lat);
    const lng = body.lng == null || body.lng === '' ? null : Number(body.lng);
    if ((lat === null) !== (lng === null)) failed([{ field: 'lat', rule: 'pair', message: 'Provide both latitude and longitude, or leave both empty' }]);
    if (lat !== null && (!Number.isFinite(lat) || lat < -90 || lat > 90)) failed([{ field: 'lat', rule: 'range', message: 'must be between -90 and 90' }]);
    if (lng !== null && (!Number.isFinite(lng) || lng < -180 || lng > 180)) failed([{ field: 'lng', rule: 'range', message: 'must be between -180 and 180' }]);

    const code = body.code.trim().toUpperCase();
    const [exists] = await q.query('SELECT 1 FROM outlets WHERE code = $1', [code]);
    if (exists) throw new ApiError(409, 'duplicate', `Outlet code ${code} already exists`);

    const territory = await townName(q, body.territory);
    let assignedId = body.assigned_bdm_id?.trim() || null;
    if (assignedId) {
      const [b] = await q.query('SELECT territory FROM bdms WHERE id = $1', [assignedId]);
      if (!b) throw notFound('BDM');
      if (b.territory !== territory) failed([{ field: 'assigned_bdm_id', rule: 'territory', message: `covers ${b.territory}, not ${territory}` }]);
    } else assignedId = await bdmForOutlet(q, territory, lat !== null && lng !== null ? { lat, lng } : null);

    let shares = 0;
    if (lat !== null && lng !== null) {
      const peers = await q.query('SELECT id, lat, lng FROM outlets WHERE lat IS NOT NULL AND lng IS NOT NULL');
      shares = peers.filter((p) => metres({ lat, lng }, p as any) <= 15).length;
    }

    const id = newId('out'), at = iso(now());
    const name = body.name.trim(), town = body.town.trim();
    const [outlet] = await q.query(
      `INSERT INTO outlets (id, code, name, type, town, territory, lat, lng, shares_location_with, assigned_bdm_id, status, created_at, updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'active',$11,$11)
       RETURNING id, code, name, type, town, territory, lat, lng, shares_location_with, assigned_bdm_id, status, created_at`,
      [id, code, name, body.type, town, territory, lat, lng, shares, assignedId, at],
    );

    // Issue the initial counter sticker token right away
    const token = randomBytes(18).toString('base64url');
    const qrtId = newId('qrt');
    await q.query('INSERT INTO outlet_qr_tokens (id, outlet_id, token_hash, issued_at) VALUES ($1,$2,$3,$4)', [qrtId, id, sha256(token), at]);
    await audit(q, actor, 'outlet', id, 'create', { new: { code, name, type: body.type, town, territory, qr_token: qrtId } });
    c.status(201);
    return { outlet, token, qr_payload: `thadam360://o/${token}`, issued_at: at };
  }, { secret: true });

  route('GET', '/dashboard/digest', 'manager', async ({ q, query }) => {
    const d = await dayOr(q, isDate(query.date) ? query.date : null);
    const bdms = await q.query('SELECT id, name, territory FROM bdms WHERE active ORDER BY code');
    const visits = await q.query(`SELECT v.id, v.bdm_id, v.status, v.qr_result, v.gps_result, v.gps_is_mock, v.exceptions, v.duration_seconds FROM visits v WHERE ${IST} = $1::date`, [d]);
    const plans = await q.query(`SELECT p.bdm_id, count(s.id) AS planned FROM plans p JOIN plan_stops s ON s.plan_id = p.id AND s.state <> 'removed' WHERE p.plan_date = $1::date GROUP BY p.bdm_id`, [d]);
    const planMap = new Map(plans.map((p) => [p.bdm_id, Number(p.planned)]));
    const territories = [...new Set(bdms.map((b) => b.territory as string))].map((territory) => {
      const team = bdms.filter((b) => b.territory === territory).map((b) => b.id);
      return {
        territory,
        planned: team.reduce((n, id) => n + (planMap.get(id) ?? 0), 0),
        submitted: visits.filter((v) => team.includes(v.bdm_id) && v.status === 'submitted').length,
      };
    });
    const planned = territories.reduce((s, t) => s + t.planned, 0);
    const submitted = territories.reduce((s, t) => s + t.submitted, 0);
    const proven = visits.filter((v) => evidence(v).label === 'corroborated').length;

    const open = (await q.query(`${COMMITMENT_SQL} WHERE c.status IN ('open','in_progress')`)).map(commitmentItem);
    const overduePromises = open.filter((c) => c.is_overdue).length;
    const escalatedPromises = open.filter((c) => c.is_escalated).length;

    const cutoff = addDays(d, -30);
    const neglectedOutlets = (await scoredOutlets(q, null)).filter((o) => o.status !== 'closed' && o.score >= 60 && (!o.last_visit_at || istDate(new Date(o.last_visit_at)) < cutoff)).length;

    const barriers = (await q.query(
      `SELECT f.category, count(*) AS count FROM findings f JOIN visits v ON v.id = f.visit_id
       WHERE f.kind = 'barrier' AND f.state = 'confirmed' AND v.status = 'submitted' GROUP BY f.category ORDER BY count DESC LIMIT 5`,
    )).map((b) => ({ category: String(b.category), count: Number(b.count) }));

    const noteRows = await q.query(
      `SELECT n.text FROM visit_notes n JOIN visits v ON v.id = n.visit_id
       WHERE n.text IS NOT NULL ORDER BY v.checkin_at DESC LIMIT 8`,
    );

    const ai = await managerDigest({
      date: d, planned, submitted, proven, totalVisits: visits.length,
      overduePromises, escalatedPromises, neglectedOutlets, barriers, territories,
      recentNotes: noteRows.map((r) => String(r.text).slice(0, 220)),
    });
    if (ai) return ai;

    // Deterministic fallback when GEMINI_API_KEY is not set
    const headlines: string[] = [];
    const totalB = barriers.reduce((s, b) => s + b.count, 0);
    if (barriers[0] && totalB > 0) headlines.push(`${barriers[0].category} drives ${Math.round((barriers[0].count / totalB) * 100)}% of reported ordering barriers.`);
    const lagging = [...territories].filter((t) => t.planned > 0).sort((a, b) => a.submitted / a.planned - b.submitted / b.planned)[0];
    if (lagging) headlines.push(`${lagging.territory} is at ${Math.round((lagging.submitted / lagging.planned) * 100)}% route completion (${lagging.submitted}/${lagging.planned}).`);
    if (escalatedPromises > 0 || neglectedOutlets > 0) headlines.push(`${escalatedPromises} escalated promise${escalatedPromises === 1 ? '' : 's'} and ${neglectedOutlets} neglected outlet${neglectedOutlets === 1 ? '' : 's'} need attention.`);
    if (!headlines.length) headlines.push(`${submitted} of ${planned} planned visits submitted today with ${proven} corroborated.`);

    const actions: string[] = [];
    if (escalatedPromises > 0) actions.push('Review escalated promises and confirm new owners or due dates.');
    if (neglectedOutlets > 0) actions.push('Prioritize high-score neglected outlets in tomorrow’s route plan.');
    if (barriers[0]) actions.push(`Check distributor supply & follow-ups around ${barriers[0].category} issues.`);
    return { headlines, actions, generated_by: 'template', model: null };
  });

  route('POST', '/admin/outlets/:id/qr', 'manager', async ({ q, params, actor }) => {
    const [o] = await q.query('SELECT id FROM outlets WHERE id = $1 FOR UPDATE', [params.id]);
    if (!o) throw notFound('Outlet');
    const token = randomBytes(18).toString('base64url'), at = iso(now());
    const old = await q.query('UPDATE outlet_qr_tokens SET revoked_at = $2 WHERE outlet_id = $1 AND revoked_at IS NULL RETURNING id', [o.id, at]);
    const id = newId('qrt');
    await q.query('INSERT INTO outlet_qr_tokens (id, outlet_id, token_hash, issued_at) VALUES ($1,$2,$3,$4)', [id, o.id, sha256(token), at]);
    await audit(q, actor, 'outlet', o.id, 'update', { field: 'qr_token', old: old[0]?.id ?? null, new: id });
    return { token, qr_payload: `thadam360://o/${token}`, issued_at: at };
  }, { secret: true });

  route('GET', '/admin/config', 'manager', async ({ q }) => Object.fromEntries((await q.query('SELECT key, value FROM config ORDER BY key')).map((r) => [r.key, r.value])));
  route('PUT', '/admin/config/:key', 'manager', async ({ q, params, body, actor }) => {
    validate(body, { reason: str(3, 200, true) });
    const [old] = await q.query('SELECT value FROM config WHERE key = $1 FOR UPDATE', [params.key]);
    if (!old || params.key === 'demo') throw notFound('Setting');
    const v = body.value, bad = (message: string) => failed([{ field: 'value', rule: 'config', message }]);
    if (params.key === 'as_of_date') { if (!isDate(v)) bad('must be a date as YYYY-MM-DD'); } else {
      const names = Object.keys(old.value);
      if (!v || typeof v !== 'object' || Object.keys(v).sort().join() !== names.sort().join()) bad(`must have exactly ${names.join(', ')}`);
      if (names.some((n) => typeof v[n] !== 'number' || !Number.isFinite(v[n]) || v[n] < 0)) bad('must hold numbers of 0 or more');
      if (params.key === 'scoring_weights' && names.reduce((s, n) => s + v[n], 0) !== 100) bad('weights must sum to 100');
      if (params.key === 'plan_settings' && (v.stops_target < 1 || v.stops_max < v.stops_target || v.stops_max > 50 || v.min_score > 100)) bad('needs stops_max at or above stops_target, and min_score up to 100');
    }
    await q.query('UPDATE config SET value = $2, updated_at = $3 WHERE key = $1', [params.key, JSON.stringify(v), iso(now())]);
    await audit(q, actor, 'config', params.key, 'update', { field: 'value', old: old.value, new: v, reason: body.reason });
    return { key: params.key, value: v };
  });

  route('POST', '/admin/jobs/:job/run', 'manager', async ({ q, params }) => {
    if (!Object.hasOwn(JOBS, params.job)) throw notFound('Job');
    return { job: params.job, result: await JOBS[params.job](q) };
  });
}
