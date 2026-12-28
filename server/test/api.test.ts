import type { FastifyInstance } from 'fastify';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.ts';
import { iso, now } from '../src/clock.ts';
import { openDb, type Db } from '../src/db.ts';
import { demoToken, seedDemo } from '../src/seed.ts';

let db: Db, app: FastifyInstance;
const who: Record<string, string> = {};
const NOTE = 'Credit limit reached so the owner cannot order. We will raise the credit limit request with accounts by Monday. Owner may order 10 units after the limit is raised. Need to check display stock next visit.';

async function call(as: string | null, method: string, url: string, body?: any, headers: Record<string, string> = {}) {
  const r = await app.inject({ method: method as any, url: '/api/v1' + url, headers: { ...(as && { authorization: `Bearer ${who[as]}` }), ...headers }, ...(body !== undefined && { payload: body }) });
  return { status: r.statusCode, headers: r.headers, body: r.body ? JSON.parse(r.body) : null };
}
const gpsAt = async (id: string, north = 5) => {
  const [o] = await db.query('SELECT lat, lng FROM outlets WHERE id = $1', [id]);
  return { lat: o.lat + north / 111_195, lng: o.lng, accuracy_m: 12, is_mock: false };
};
const checkIn = async (as: string, outlet: string, extra: object = {}) =>
  call(as, 'POST', '/visits', { client_visit_id: randomUUID(), outlet_id: outlet, qr_token: demoToken(outlet.slice(4)), gps: await gpsAt(outlet), device_time: new Date().toISOString(), ...extra });

beforeAll(async () => {
  db = await openDb({ url: process.env.TEST_DATABASE_URL });
  await seedDemo(db);
  app = await buildApp(db, { managerPassword: 'manager-demo', perToken: 10_000, perIp: 10_000 });
  for (const n of [1, 2, 3]) who['b' + n] = (await call(null, 'POST', '/auth/bdm/login', { bdm_code: `bdm0${n}`, pin: '1234' })).body.token;
  who.m = (await call(null, 'POST', '/auth/manager/login', { password: 'manager-demo' })).body.token;
}, 60_000);
afterAll(async () => { await app.close(); await db.close(); });

describe('one full visit', () => {
  it('runs from plan to owner confirmation to promises', async () => {
    const plan = (await call('b1', 'POST', '/plans', {})).body;
    expect(plan.plan_date).toBe('2026-07-31');
    const stop = plan.stops.find((s: any) => s.outlet.id === 'out_1001');
    const brief = (await call('b1', 'GET', '/outlets/out_1001/brief')).body;
    expect(brief.billing).toMatchObject({ change_pct: -45, trend: 'declining', latest_display: '₹2.1L' });
    expect(brief.dues).toEqual({ status: 'unavailable', amount_paise: null });

    const cid = randomUUID(), body = { client_visit_id: cid, plan_stop_id: stop.id, outlet_id: 'out_1001', qr_token: 'thadam360://o/' + demoToken('1001'), gps: await gpsAt('out_1001', 11), device_time: new Date().toISOString() };
    const v = await call('b1', 'POST', '/visits', body);
    expect(v.status).toBe(201);
    expect(v.body.evidence).toMatchObject({ qr_result: 'match', gps_result: 'match', gps_distance_m: 11, label: 'corroborated', shares_location_with: 2 });
    expect(v.body.exceptions).toEqual([]);
    expect(await call('b1', 'POST', '/visits', body)).toMatchObject({ status: 200, body: { id: 'vis_' + cid } });
    expect((await checkIn('b1', 'out_1002')).body.error).toMatchObject({ code: 'invalid_state', details: { open_visit_id: 'vis_' + cid } });

    const at = `/visits/vis_${cid}`;
    const list = (await call('b1', 'GET', at + '/checklist')).body.items;
    expect(list.length).toBeGreaterThan(2);
    expect((await call('b1', 'GET', at + '/checklist')).body.items).toEqual(list);
    expect((await call('b1', 'PATCH', `${at}/checklist/${list[0].id}`, { status: 'blocked', note: 'Credit limit reached' })).body).toMatchObject({ status: 'blocked' });
    expect((await call('b1', 'POST', at + '/submit')).status).toBe(422);
    expect((await call('b1', 'POST', at + '/acknowledgment', { channel: 'link' })).status).toBe(422);
    await call('b1', 'PUT', at + '/note', { text: NOTE, source: 'typed', language: 'en' });
    const drafts = (await call('b1', 'POST', at + '/findings/extract')).body;
    expect(drafts.generated_by).toBe('template');
    expect(drafts.findings).toHaveLength(4);

    // With a key, Gemini drafts instead. The database stays free while it answers, and a refusal falls back to the rules.
    const real = globalThis.fetch;
    let during = 0, reply: () => Response;
    vi.stubEnv('GEMINI_API_KEY', 'test-key');
    globalThis.fetch = (async () => { during = (await call('b2', 'PUT', '/visits/none/note', { text: NOTE })).status; return reply(); }) as any;
    try {
      const finding = { kind: 'barrier', category: 'credit', text: 'Credit limit reached', owner: 'retailer', certainty: 'confirmed', source_quote: 'Credit limit reached' };
      reply = () => Response.json({ candidates: [{ content: { parts: [{ text: JSON.stringify({ findings: [finding] }) }] } }] });
      const ai = (await call('b1', 'POST', at + '/findings/extract')).body;
      expect([ai.generated_by, ai.findings.length, ai.findings[0].text, during]).toEqual(['agent', 1, 'Credit limit reached', 404]);
      reply = () => new Response('{}', { status: 429 });
      expect((await call('b1', 'POST', at + '/findings/extract')).body).toMatchObject({ generated_by: 'template', model: null });
    } finally { globalThis.fetch = real; vi.unstubAllEnvs(); }
    drafts.findings = (await call('b1', 'POST', at + '/findings/extract')).body.findings;
    expect(drafts.findings).toHaveLength(4);
    const kept = drafts.findings.map((f: any) => ({ ...f, state: 'confirmed' }));
    expect((await call('b1', 'PUT', at + '/findings', { findings: kept })).body.findings).toHaveLength(4);

    const ack = (await call('b1', 'POST', at + '/acknowledgment', { channel: 'link' })).body;
    const token = ack.url.split('/').pop();
    expect(JSON.stringify(await db.query('SELECT * FROM acknowledgments'))).not.toContain(token);
    const seen = (await call(null, 'GET', '/public/ack/' + token)).body;
    expect(seen.summary.distributor_commitments).toEqual(['Raise the credit limit request with accounts by 3 Aug']);
    expect(JSON.stringify(seen)).not.toMatch(/score|paise|billing|dues/);
    expect((await call('b1', 'POST', at + '/acknowledgment/record', { status: 'acknowledged' })).status).toBe(422);
    expect((await call(null, 'POST', '/public/ack/' + token, { decision: 'dispute' })).status).toBe(400);
    expect((await call(null, 'POST', '/public/ack/' + token, { decision: 'acknowledge', responder_name: 'Ravi' })).body).toEqual({ status: 'acknowledged' });
    expect((await call(null, 'POST', '/public/ack/' + token, { decision: 'acknowledge' })).body.error.code).toBe('link_expired');

    const done = (await call('b1', 'POST', at + '/submit')).body;
    expect(done.status).toBe('submitted');
    expect(done.exceptions).toEqual(['short_visit']);
    expect(done.acknowledgment).toMatchObject({ status: 'acknowledged', responder_name: 'Ravi' });
    // The tentative order stays out; the promise and the action become commitments.
    expect(done.commitments.map((c: any) => [c.description, c.due_date, c.responsible_name])).toEqual([
      ['Raise the credit limit request with accounts', '2026-08-03', 'Arun K'], ['Check display stock next visit', null, 'Arun K']]);
    expect((await call('b1', 'GET', '/plans/' + plan.id)).body.stops.find((s: any) => s.id === stop.id).state).toBe('visited');
    expect((await call('b1', 'PUT', at + '/note', { text: NOTE })).body.error.code).toBe('invalid_state');

    const promise = done.findings.find((f: any) => f.kind === 'distributor_commitment');
    const fixed = (await call('b1', 'POST', at + '/corrections', { target_type: 'finding', target_id: promise.id, field: 'due_date', new_value: '2026-08-05', reason: 'Owner asked for Wednesday' })).body;
    expect(fixed.corrections).toMatchObject([{ field: 'due_date', old_value: '2026-08-03', new_value: '2026-08-05', reason: 'Owner asked for Wednesday' }]);
    expect(fixed.commitments[0].due_date).toBe('2026-08-05');
    expect((await call('b1', 'POST', at + '/corrections', { target_type: 'finding', target_id: promise.id, field: 'state', new_value: 'x', reason: 'nope nope' })).status).toBe(400);
  });
});

describe('sign-in and access', () => {
  it('needs a token, the right role and the right territory', async () => {
    expect((await call(null, 'GET', '/me')).body.error.code).toBe('unauthenticated');
    expect((await call('b1', 'GET', '/dashboard/today')).body.error.code).toBe('forbidden');
    expect((await call('m', 'POST', '/plans', {})).body.error.code).toBe('forbidden');
    expect((await call('b1', 'GET', '/outlets/out_1013')).status).toBe(404);
    const other = (await call('m', 'GET', '/commitments?responsible_type=distributor')).body.items[0];
    expect((await call('b1', 'GET', '/commitments/' + other.id)).status).toBe(404);
    expect((await call('b1', 'GET', '/outlets?limit=100')).body.items.every((o: any) => o.territory === 'Madurai')).toBe(true);
    const mine = (await call('b1', 'POST', '/plans', {})).body;
    expect((await call('b2', 'GET', '/plans/' + mine.id)).status).toBe(404);
  });
  it('gives the same message for a wrong code or PIN, then locks the code', async () => {
    const tries = [];
    for (let i = 0; i < 6; i++) tries.push(await call(null, 'POST', '/auth/bdm/login', { bdm_code: 'BDM99', pin: '0000' }));
    const wrong = await call(null, 'POST', '/auth/bdm/login', { bdm_code: 'BDM02', pin: '9999' });
    expect(wrong.body.error.message).toBe(tries[0].body.error.message);
    expect(tries.map((t) => t.status)).toEqual([401, 401, 401, 401, 401, 429]);
    expect(Number(tries[5].headers['retry-after'])).toBeGreaterThan(0);
  });
  it('ends a session at once on sign out', async () => {
    who.x = (await call(null, 'POST', '/auth/bdm/login', { bdm_code: 'BDM01', pin: '1234' })).body.token;
    expect((await call('x', 'POST', '/auth/logout')).status).toBe(204);
    expect((await call('x', 'GET', '/me')).status).toBe(401);
  });
  it('limits requests per token', async () => {
    const small = await buildApp(db, { managerPassword: 'x', perToken: 3, perIp: 2 });
    const hit = async (url: string) => (await small.inject({ url: '/api/v1' + url, headers: { authorization: `Bearer ${who.b1}` } })).statusCode;
    expect([await hit('/me'), await hit('/me'), await hit('/me'), await hit('/me')]).toEqual([200, 200, 200, 429]);
    expect([await hit('/public/ack/a'), await hit('/public/ack/a'), await hit('/public/ack/a')]).toEqual([404, 404, 429]);
    await small.close();
  });
});

describe('retries and conflicts', () => {
  it('replays a repeated key and refuses a changed body', async () => {
    const h = { 'idempotency-key': 'key-' + randomUUID() }, plan = (await call('b2', 'POST', '/plans', {})).body;
    const body = { outlet_id: 'out_1017', reason: 'Owner called' };
    const a = await call('b2', 'POST', `/plans/${plan.id}/stops`, body, h), b = await call('b2', 'POST', `/plans/${plan.id}/stops`, body, h);
    expect([a.status, b.status, b.headers['idempotent-replay']]).toEqual([201, 201, 'true']);
    expect(b.body).toEqual(a.body);
    expect((await call('b2', 'POST', `/plans/${plan.id}/stops`, { ...body, reason: 'Something else' }, h)).body.error.code).toBe('idempotency_conflict');
    expect((await call('b2', 'POST', `/plans/${plan.id}/stops`, body)).body.error.code).toBe('duplicate');
  });
  it('sends the current record when the version is stale', async () => {
    const plan = (await call('b2', 'POST', '/plans', {})).body;
    const r = await call('b2', 'POST', `/plans/${plan.id}/stops`, { outlet_id: 'out_1018', reason: 'Nearby' }, { 'if-match': String(plan.version - 1) });
    expect([r.status, r.body.error.code, r.body.current.version]).toEqual([412, 'version_conflict', plan.version]);
  });
  it('lets only one of two check-ins through', async () => {
    const r = await Promise.all([checkIn('b3', 'out_1025'), checkIn('b3', 'out_1026')]);
    expect(r.map((x) => x.status).sort()).toEqual([201, 409]);
    const id = r.find((x) => x.status === 201)!.body.id;
    expect((await call('b3', 'POST', `/visits/${id}/checkout`, { gps: { ...(await gpsAt('out_1025', 900)) } })).body.exceptions).toContain('checkout_far');
    expect((await call('b3', 'POST', `/visits/${id}/checkout`, {})).status).toBe(409);
  });
});

describe('changing the plan', () => {
  it('swaps, reorders, removes and keeps the reasons', async () => {
    const plan = (await call('b3', 'POST', '/plans', {})).body, at = `/plans/${plan.id}`;
    const pending = plan.stops.filter((s: any) => s.state === 'pending' && !s.visit);
    const [a, b] = pending.slice(-2);
    const gone = (await call('b3', 'POST', `${at}/stops/${a.id}/unavailable`, { reason_code: 'owner_away', until: '2026-08-02' })).body;
    expect(gone.stop.state).toBe('unavailable');
    if (gone.alternatives.length) {
      const swapped = (await call('b3', 'POST', `${at}/stops/${a.id}/replace`, { outlet_id: gone.alternatives[0].outlet.id, reason: 'Owner away' })).body;
      expect(swapped.stops.find((s: any) => s.origin === 'replacement').position).toBe(a.position);
    } else expect(gone.tradeoff).toMatch(/No (other )?outlet/);
    expect((await call('b3', 'POST', `${at}/stops/${b.id}/unavailable`, { reason_code: 'other' })).status).toBe(400);
    const after = (await call('b3', 'POST', `${at}/stops/${b.id}/remove`, { reason: 'Not needed' })).body;
    expect(after.stops.map((s: any) => s.position)).toEqual(after.stops.map((_: any, i: number) => i + 1));
    const ids = after.stops.filter((s: any) => s.state === 'pending').map((s: any) => s.id).reverse();
    expect((await call('b3', 'PUT', at + '/order', { stop_ids: ids.slice(1), reason: 'Shorter route' })).status).toBe(ids.length ? 400 : 200);
    expect((await call('b3', 'PUT', at + '/order', { stop_ids: ids, reason: 'Shorter route' })).body.stops.filter((s: any) => s.state === 'pending').map((s: any) => s.id)).toEqual(ids);
    const changes = (await call('m', 'GET', at + '/changes')).body.items.map((c: any) => c.action);
    expect(changes).toEqual(expect.arrayContaining(['mark_unavailable', 'remove', 'reorder']));
  });
});

describe('check-in edge cases', () => {
  const close = async (id: string) => { await call('b2', 'PUT', `/visits/${id}/note`, { text: 'Spoke to the owner.' }); await call('b2', 'POST', `/visits/${id}/submit`); };
  it('trusts the sticker over the chosen outlet, and flags fakes and other territories', async () => {
    const v = (await checkIn('b2', 'out_1019', { qr_token: demoToken('1024'), gps: { ...(await gpsAt('out_1024')), is_mock: true }, device_time: '2020-01-01T00:00:00Z' })).body;
    expect(v.outlet.id).toBe('out_1024');
    expect(v.evidence.qr_result).toBe('mismatch');
    expect(v.exceptions).toEqual(['qr_mismatch', 'clock_skew', 'gps_mock']);
    await close(v.id);
    const far = (await checkIn('b2', 'out_1010', { qr_token: undefined, gps: undefined })).body;
    expect([far.exceptions, far.evidence.label]).toEqual([['outside_territory'], 'self_reported']);
    await close(far.id);
  });
  it('refuses a replaced sticker', async () => {
    const fresh = (await call('m', 'POST', '/admin/outlets/out_1023/qr')).body;
    expect((await checkIn('b2', 'out_1023')).body.error.code).toBe('rule_violation');
    const v = (await checkIn('b2', 'out_1023', { qr_token: fresh.qr_payload })).body;
    expect(v.evidence.qr_result).toBe('match');
    await close(v.id);
  });
  it('closes a visit left open for four hours, and still lets it be submitted', async () => {
    const v = (await checkIn('b2', 'out_1016')).body;
    await db.query('UPDATE visits SET checkin_at = $2 WHERE id = $1', [v.id, iso(new Date(now().getTime() - 5 * 3_600_000))]);
    expect((await call('m', 'POST', '/admin/jobs/auto_close/run')).body.result.closed).toContain(v.id);
    await call('b2', 'PUT', `/visits/${v.id}/note`, { text: 'Forgot to check out.' });
    expect((await call('b2', 'POST', `/visits/${v.id}/submit`)).body).toMatchObject({ status: 'submitted', duration_seconds: null, exceptions: ['no_checkout'] });
  });
  it('drops an owner answer when the findings change', async () => {
    const v = (await checkIn('b2', 'out_1019')).body, at = `/visits/${v.id}`;
    const f = { kind: 'barrier', category: 'stock', text: 'Out of stock', state: 'confirmed' };
    const [one] = (await call('b2', 'PUT', at + '/findings', { findings: [f] })).body.findings;
    await call('b2', 'POST', at + '/acknowledgment', { channel: 'assisted' });
    expect((await call('b2', 'POST', at + '/acknowledgment/record', { status: 'acknowledged' })).body.verification).toMatch(/not independently/);
    await call('b2', 'PUT', at + '/findings', { findings: [one] });
    expect((await call('b2', 'GET', at)).body.acknowledgment.status).toBe('acknowledged');
    await call('b2', 'PUT', at + '/findings', { findings: [{ ...one, text: 'Out of chargers' }] });
    expect((await call('b2', 'GET', at)).body.acknowledgment.status).toBe('expired');
    expect((await call('b2', 'PUT', at + '/findings', { findings: [{ ...f, category: null }] })).body.error.details[0].field).toBe('findings[0].category');
    await close(v.id);
  });
  it('says speech-to-text is not connected', async () => {
    const v = (await checkIn('b2', 'out_1021')).body, b = 'xx';
    const payload = `--${b}\r\nContent-Disposition: form-data; name="audio"; filename="a.webm"\r\nContent-Type: audio/webm\r\n\r\nabc\r\n--${b}--\r\n`;
    expect(await call('b2', 'POST', `/visits/${v.id}/audio`, payload, { 'content-type': `multipart/form-data; boundary=${b}` })).toMatchObject({ status: 202, body: { transcription_status: 'failed' } });
    await close(v.id);
  });
});

describe('promises', () => {
  it('escalates, needs a version and a resolution, and closes for good', async () => {
    const c = (await call('b1', 'GET', '/commitments?overdue=true')).body.items[0];
    expect(c).toMatchObject({ is_overdue: true, is_escalated: true, outlet: { name: 'Annai Mobile World' } });
    const url = '/commitments/' + c.id, patch = (b: object, v = c.version) => call('b1', 'PATCH', url, { reason: 'Update', ...b }, { 'if-match': String(v) });
    expect((await call('b1', 'PATCH', url, { reason: 'Update' })).status).toBe(400);
    expect((await patch({ status: 'completed' })).body.error.code).toBe('rule_violation');
    expect((await patch({ due_date: '2026-07-01' })).status).toBe(400);
    const moved = (await patch({ due_date: '2026-08-05' })).body;
    expect(moved).toMatchObject({ is_overdue: false, reschedule_count: 1, version: c.version + 1 });
    expect(moved.reminders.at(-1)).toMatchObject({ kind: 'due_tomorrow', scheduled_for: '2026-08-04T03:30:00Z', sent_at: null });
    expect((await patch({ status: 'cancelled', resolution: 'Not needed' })).status).toBe(412);
    expect((await patch({ status: 'completed', resolution: 'Handed over and explained' }, moved.version)).body.status).toBe('completed');
    expect((await patch({ status: 'open' }, moved.version + 1)).body.error.code).toBe('invalid_state');
    const h = (await call('b1', 'GET', url + '/history')).body.items;
    expect(h[0].action).toBe('create');
    expect(h.map((x: any) => x.field)).toEqual(expect.arrayContaining(['is_overdue', 'is_escalated', 'due_date', 'resolution']));
  });
});

describe('manager', () => {
  it('answers every dashboard with the records behind it', async () => {
    const t = (await call('m', 'GET', '/dashboard/today')).body.items;
    expect(t).toHaveLength(3);
    expect(t[0].visit_ids.length).toBe(t[0].checked_in + t[0].submitted + t[0].auto_closed);
    expect((await call('m', 'GET', '/dashboard/evidence?label=self_reported')).body.items.length).toBeGreaterThan(0);
    const n = (await call('m', 'GET', '/dashboard/neglected')).body.items;
    expect(n.every((o: any) => o.score >= 60 && o.days_since_visit > 30)).toBe(true);
    expect(n.map((o: any) => o.name)).not.toContain('Old Market Phones');
    expect((await call('m', 'GET', '/dashboard/barriers')).body.items[0]).toMatchObject({ category: 'credit' });
    expect((await call('m', 'GET', '/dashboard/commitments')).body.rescheduled_twice).toHaveLength(1);
    const types = (await call('m', 'GET', '/dashboard/anomalies')).body.items;
    expect(new Set(types.map((x: any) => x.type))).toEqual(new Set(['territory_mismatch', 'shared_location', 'incomplete_record']));
    expect(types.every((x: any) => x.label === 'for review')).toBe(true);
  });
  it('checks and audits settings', async () => {
    const w = (await call('m', 'GET', '/admin/config')).body.scoring_weights;
    expect((await call('m', 'PUT', '/admin/config/scoring_weights', { value: { ...w, value: 30 }, reason: 'Try more' })).status).toBe(400);
    expect((await call('m', 'PUT', '/admin/config/scoring_weights', { value: { ...w, value: 30, decline: 20 }, reason: 'Value first' })).status).toBe(200);
    expect((await call('m', 'GET', '/audit?entity_type=config&entity_id=scoring_weights')).body.items[0].reason).toBe('Value first');
  });
  it('pages through a list once each', async () => {
    const seen: string[] = [];
    let cursor = '';
    do { const p = (await call('m', 'GET', `/outlets?limit=10${cursor}`)).body; seen.push(...p.items.map((o: any) => o.id)); cursor = p.next_cursor ? '&cursor=' + p.next_cursor : ''; } while (cursor);
    expect([seen.length, new Set(seen).size]).toEqual([36, 36]);
    expect((await call('m', 'GET', '/outlets?limit=500')).status).toBe(400);
  });
});
