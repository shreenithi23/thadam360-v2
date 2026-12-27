import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { SarvamAIClient } from 'sarvamai';
import { smartChecklist } from '../ai.ts';
import { fromDevice, iso, istDate, now, shortDate, today } from '../clock.ts';
import type { Q, Row } from '../db.ts';
import { CATEGORIES, extractFindings, KINDS, OWNERS } from '../extract.ts';
import type { Ctx, Route } from '../http.ts';
import { createCommitment, scheduleReminder } from '../commitments.ts';
import { checklist, gpsEvidence } from '../rules.ts';
import { ackItem, currentAck, findingItem, findingsOf, noteItem, scoredOutlets, settings, visitFor, visitItem, visitRecord } from '../store.ts';
import { ApiError, audit, bool, date, failed, invalidState, isDate, newId, newToken, notFound, num, oneOf, page, rule, sha256, str, time, validate, type Actor } from '../util.ts';
import { lastBarrier } from './plan.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const GPS = { lat: num(-90, 90, true), lng: num(-180, 180, true), accuracy_m: num(0, 5000, true), captured_at: time(), is_mock: bool() };
const LANGS = ['ta', 'en', 'mixed'];
const DAY_MS = 86_400_000;

const mine = (c: Ctx) => visitFor(c.q, c.actor, c.params.id, { own: true });
async function editable(c: Ctx) {
  await c.q.query('SELECT 1 FROM visits WHERE id = $1 FOR UPDATE', [c.params.id]);
  const v = await mine(c);
  if (v.status === 'submitted') throw invalidState('This visit is submitted. Use a correction instead.', { current_status: v.status });
  return v;
}
const addException = (list: string[], name: string) => (list.includes(name) ? list : [...list, name]);

export async function buildChecklist(q: Q, v: Row) {
  const o = (await scoredOutlets(q, v.territory)).find((x) => x.id === v.outlet_id)!;
  const barrier = await lastBarrier(q, o.id, v.id);
  const recentRows = await q.query(
    `SELECT n.text FROM visit_notes n JOIN visits vs ON vs.id = n.visit_id
     WHERE vs.outlet_id = $1 AND vs.id <> $2 AND n.text IS NOT NULL
     ORDER BY vs.checkin_at DESC LIMIT 3`,
    [o.id, v.id],
  );
  const fmtRs = (paise: number) => `₹${(paise / 100_000).toFixed(1)}L`;
  const aiItems = await smartChecklist({
    outletName: o.name,
    type: o.type,
    trend: o.billing.trend,
    latestDisplay: fmtRs(o.billing.latest),
    averageDisplay: fmtRs(o.billing.average),
    commitments: (o.commitments as any[]).map((c) => ({ description: c.description, due_date: c.due_date ?? null })),
    lastBarrier: barrier,
    recentNotes: recentRows.map((r) => String(r.text).slice(0, 260)),
  });
  const items = aiItems ?? checklist({ billing: o.billing, type: o.type, commitments: o.commitments as any, lastBarrier: barrier }, today());
  for (const [i, it] of items.entries()) {
    await q.query(
      `INSERT INTO checklist_items (id, visit_id, position, topic, prompt, why, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$7) ON CONFLICT DO NOTHING`,
      [newId('chk'), v.id, i + 1, it.topic, it.prompt, it.why, iso(now())]);
  }
  await q.query(`UPDATE visits SET checklist_generated_by = $2 WHERE id = $1`, [v.id, aiItems ? 'agent' : 'template']);
}

/** What the owner sees. No billing, dues or scores. */
export function ownerSummary(findings: Row[]) {
  const kept = findings.filter((f) => f.state === 'confirmed');
  const line = (f: Row) => f.text + (f.due_date ? ` by ${shortDate(f.due_date)}` : '');
  const of = (k: string) => kept.filter((f) => f.kind === k).map(line);
  return {
    issues: of('barrier'), distributor_commitments: of('distributor_commitment'), retailer_intents: of('retailer_intent'),
    next_steps: of('required_action'), generated_by: 'template',
  };
}

async function checkOut(c: Ctx, v: Row, gps: any, device: string | null) {
  const at = now(), t = (await settings(c.q)).gps_thresholds;
  const seconds = Math.max(0, Math.round((at.getTime() - Date.parse(v.checkin_at)) / 1000));
  let ex: string[] = v.exceptions;
  if (gps) {
    const [o] = await c.q.query('SELECT lat, lng FROM outlets WHERE id = $1', [v.outlet_id]);
    const d = gpsEvidence(gps, o as any, t).distance;
    if (d !== null && d > t.checkout_far_m) ex = addException(ex, 'checkout_far');
    if (gps.is_mock) ex = addException(ex, 'gps_mock');
  }
  if (seconds < 120) ex = addException(ex, 'short_visit');
  await c.q.query(
    `UPDATE visits SET status = 'checked_out', checkout_at = $2, device_checkout_at = $3, duration_seconds = $4, exceptions = $5, updated_at = $2 WHERE id = $1`,
    [v.id, iso(at), device, seconds, ex]);
  await audit(c.q, c.actor, 'visit', v.id, 'status_change', { field: 'status', old: v.status, new: 'checked_out' });
}

export function visitRoutes(route: Route) {
  route('POST', '/visits', 'bdm', async (c) => {
    const { q, body, actor } = c;
    validate(body, {
      client_visit_id: str(36, 36, true, UUID, 'must be a UUID'), plan_stop_id: str(1, 60), outlet_id: str(1, 60), qr_token: str(1, 200), device_time: time(),
    });
    if (body.gps != null) validate(body.gps, GPS, 'gps.');
    if (!body.qr_token && !body.outlet_id) failed([{ field: 'outlet_id', rule: 'required', message: 'or qr_token is required' }]);
    const id = `vis_${body.client_visit_id.toLowerCase()}`;
    const [again] = await q.query('SELECT bdm_id FROM visits WHERE id = $1', [id]);
    if (again) {
      if (again.bdm_id !== actor.id) throw notFound('Visit');
      return visitItem(await visitFor(q, actor, id));
    }

    // The printed sticker holds fieldiq://o/<token>; accept either form.
    const token = body.qr_token ? String(body.qr_token).trim().replace(/^fieldiq:\/\/o\//, '') : null;
    let qr = 'not_scanned', outletId: string | null = body.outlet_id ?? null;
    if (token) {
      const [t] = await q.query('SELECT * FROM outlet_qr_tokens WHERE token_hash = $1', [sha256(token)]);
      if (t?.revoked_at) throw rule('This sticker was replaced. Scan the new one or check in by outlet.', { qr_result: 'revoked' });
      if (!t) {
        if (!outletId) throw notFound('Outlet for this sticker');
        qr = 'unknown_token';
      } else {
        qr = outletId && outletId !== t.outlet_id ? 'mismatch' : 'match';
        outletId = t.outlet_id;
      }
    }
    const [o] = await q.query('SELECT * FROM outlets WHERE id = $1', [outletId]);
    if (!o) throw notFound('Outlet');
    const [open] = await q.query(`SELECT v.id, o.name FROM visits v JOIN outlets o ON o.id = v.outlet_id WHERE v.bdm_id = $1 AND v.status = 'checked_in'`, [actor.id]);
    if (open) throw invalidState(`Your visit at ${open.name} is still open`, { current_status: 'checked_in', open_visit_id: open.id });

    let stop: Row | undefined;
    if (body.plan_stop_id) {
      [stop] = await q.query('SELECT s.* FROM plan_stops s JOIN plans p ON p.id = s.plan_id WHERE s.id = $1 AND p.bdm_id = $2', [body.plan_stop_id, actor.id]);
      if (!stop) throw notFound('Plan stop');
    }
    if (!stop || stop.outlet_id !== o.id) {
      [stop] = await q.query(
        `SELECT s.* FROM plan_stops s JOIN plans p ON p.id = s.plan_id WHERE p.bdm_id = $1 AND p.plan_date = $2 AND s.outlet_id = $3 AND s.state IN ('pending','unavailable')`,
        [actor.id, today(), o.id]);
    }

    const g = body.gps ?? null, ev = gpsEvidence(g, o as any, (await settings(q)).gps_thresholds);
    const at = now(), device = body.device_time ? fromDevice(body.device_time) : null, ex: string[] = [];
    if (qr === 'mismatch') ex.push('qr_mismatch');
    if (o.territory !== actor.bdm.territory) ex.push('outside_territory');
    if (device && Math.abs(device.getTime() - at.getTime()) > 600_000) ex.push('clock_skew');
    if (g?.is_mock) ex.push('gps_mock');
    await q.query(
      `INSERT INTO visits (id, bdm_id, outlet_id, plan_stop_id, status, checkin_at, device_checkin_at, qr_result, gps_lat, gps_lng, gps_accuracy_m,
         gps_result, gps_distance_m, gps_is_mock, exceptions, created_at, updated_at)
       VALUES ($1,$2,$3,$4,'checked_in',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$5,$5)`,
      [id, actor.id, o.id, stop?.id ?? null, iso(at), device && iso(device), qr, g?.lat ?? null, g?.lng ?? null, g?.accuracy_m ?? null, ev.result, ev.distance, g ? g.is_mock ?? null : null, ex]);
    await audit(q, actor, 'visit', id, 'create', { new: { qr_result: qr, gps_result: ev.result } });
    c.status(201);
    return visitItem(await visitFor(q, actor, id));
  });

  route('GET', '/visits', 'any', async ({ q, actor, query }) => {
    if (query.date !== undefined && !isDate(query.date)) failed([{ field: 'date', rule: 'format', message: 'must be a date as YYYY-MM-DD' }]);
    const bdm = actor.role === 'bdm' ? null : query.bdm_id ?? null;
    const rows = await q.query(
      `SELECT v.*, o.name AS outlet_name, o.code AS outlet_code, o.shares_location_with, b.name AS bdm_name, b.code AS bdm_code
       FROM visits v JOIN outlets o ON o.id = v.outlet_id JOIN bdms b ON b.id = v.bdm_id
       WHERE ($1::text IS NULL OR v.bdm_id = $1 OR o.territory = $2) AND ($3::text IS NULL OR v.bdm_id = $3)
         AND ($4::text IS NULL OR v.status = $4) AND ($5::text IS NULL OR v.outlet_id = $5)
         AND ($6::date IS NULL OR (v.checkin_at AT TIME ZONE 'Asia/Kolkata')::date = $6::date)
       ORDER BY v.checkin_at DESC, v.id`,
      [actor.role === 'bdm' ? actor.id : null, actor.bdm?.territory ?? null, bdm, query.status ?? null, query.outlet_id ?? null, query.date ?? null]);
    const p = page(query)(rows);
    return { ...p, items: p.items.map(visitItem) };
  });
  route('GET', '/visits/:id', 'any', async ({ q, actor, params }) => visitRecord(q, await visitFor(q, actor, params.id)));

  // The first call writes the checklist, so this read runs in a transaction.
  route('GET', '/visits/:id/checklist', 'bdm', async (c) => {
    await c.q.query('SELECT 1 FROM visits WHERE id = $1 FOR UPDATE', [c.params.id]);
    const v = await mine(c);
    if (!v.checklist_generated_by) await buildChecklist(c.q, v);
    const items = await c.q.query('SELECT id, position, topic, prompt, why, status, note FROM checklist_items WHERE visit_id = $1 ORDER BY position', [v.id]);
    return { items, generated_by: v.checklist_generated_by ?? 'template', model: null, prompt_version: null };
  }, { secret: true });

  route('PATCH', '/visits/:id/checklist/:item', 'bdm', async (c) => {
    validate(c.body, { status: oneOf(['pending', 'done', 'not_today', 'blocked']), note: str(0, 280) });
    if (c.body.status === undefined && c.body.note === undefined) failed([{ field: 'status', rule: 'required', message: 'or note is required' }]);
    const v = await editable(c);
    const [i] = await c.q.query(
      `UPDATE checklist_items SET status = COALESCE($3, status), note = CASE WHEN $4 THEN $5 ELSE note END, updated_at = $6
       WHERE id = $1 AND visit_id = $2 RETURNING id, position, topic, prompt, why, status, note`,
      [c.params.item, v.id, c.body.status ?? null, c.body.note !== undefined, c.body.note || null, iso(now())]);
    if (!i) throw notFound('Checklist item');
    return i;
  });

  const noteOf = async (q: Q, id: string) => (await q.query('SELECT * FROM visit_notes WHERE visit_id = $1', [id]))[0];
  const saveNote = async (q: Q, visitId: string, n: { source: string; language: string; status: string; text?: string; transcript_raw?: string | null }) => (await q.query(
    `INSERT INTO visit_notes (id, visit_id, source, language, transcription_status, transcript_raw, text, created_at, updated_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$8)
     ON CONFLICT (visit_id) DO UPDATE SET source = $3, language = $4, transcription_status = $5,
       transcript_raw = COALESCE($6, visit_notes.transcript_raw), text = COALESCE($7, visit_notes.text), updated_at = $8 RETURNING *`,
    [newId('not'), visitId, n.source, n.language, n.status, n.transcript_raw ?? null, n.text ?? null, iso(now())]))[0];

  route('POST', '/visits/:id/audio', 'bdm', async (c) => {
    const v = await editable(c);
    const extByMime: Record<string, string> = {
      'audio/webm': '.webm',
      'audio/mp4': '.m4a',
      'audio/m4a': '.m4a',
      'audio/x-m4a': '.m4a',
      'audio/aac': '.aac',
      'audio/wav': '.wav',
      'audio/x-wav': '.wav',
    };
    let audioBuf: Buffer, ext: string, language: string;
    if (c.req.isMultipart()) {
      const file = await c.req.file();
      if (!file || file.fieldname !== 'audio') failed([{ field: 'audio', rule: 'required', message: 'is required as multipart/form-data' }]);
      ext = extByMime[file!.mimetype];
      if (!ext) failed([{ field: 'audio', rule: 'one_of', message: 'must be audio/webm, audio/mp4, audio/m4a or audio/wav' }]);
      audioBuf = await file!.toBuffer(); // Throws at 5 MB.
      language = (file!.fields.language as any)?.value ?? 'mixed';
    } else {
      const b64 = typeof c.body?.audio_base64 === 'string' ? c.body.audio_base64 : '';
      const mime = typeof c.body?.mime_type === 'string' ? c.body.mime_type : '';
      if (!b64) failed([{ field: 'audio_base64', rule: 'required', message: 'is required' }]);
      ext = extByMime[mime];
      if (!ext) failed([{ field: 'mime_type', rule: 'one_of', message: 'must be audio/webm, audio/mp4, audio/m4a or audio/wav' }]);
      audioBuf = Buffer.from(b64, 'base64');
      if (audioBuf.length > 5 * 1024 * 1024) throw new ApiError(413, 'payload_too_large', 'The upload is over 5 MB');
      language = typeof c.body?.language === 'string' ? c.body.language : 'mixed';
    }
    if (!LANGS.includes(language)) failed([{ field: 'language', rule: 'one_of', message: 'must be ta, en or mixed' }]);

    const apiKey = process.env.SARVAM_API_KEY;
    if (!apiKey) {
      const n = await saveNote(c.q, v.id, { source: 'voice', language, status: 'failed' });
      c.status(202);
      return { note_id: n.id, transcription_status: n.transcription_status, message: 'Speech-to-text is not connected. Type the note instead.' };
    }

    const tmpPath = path.join(os.tmpdir(), `fieldiq-audio-${newId('aud')}${ext}`);
    try {
      await fs.promises.writeFile(tmpPath, audioBuf);
      const client = new SarvamAIClient({ apiSubscriptionKey: apiKey });
      const langCode = language === 'ta' ? 'ta-IN' : language === 'en' ? 'en-IN' : 'unknown';
      const r = await client.speechToText.transcribe({
        file: fs.createReadStream(tmpPath),
        model: 'saaras:v4',
        mode: language === 'mixed' ? 'codemix' : 'transcribe',
        language_code: langCode,
      });
      const transcript = (r?.transcript ?? '').trim();
      if (!transcript) {
        const n = await saveNote(c.q, v.id, { source: 'voice', language, status: 'failed' });
        c.status(202);
        return { note_id: n.id, transcription_status: n.transcription_status, message: 'No speech was detected. Try again or type the note.' };
      }
      const n = await saveNote(c.q, v.id, { source: 'voice', language, status: 'done', transcript_raw: transcript, text: transcript });
      return { note_id: n.id, transcription_status: n.transcription_status, transcript_raw: n.transcript_raw, text: n.text };
    } catch (e: any) {
      c.req.log.warn({ err: e?.message ?? String(e) }, 'Sarvam transcription failed');
      const n = await saveNote(c.q, v.id, { source: 'voice', language, status: 'failed' });
      c.status(202);
      return { note_id: n.id, transcription_status: n.transcription_status, message: 'Could not transcribe the audio. Type the note instead.' };
    } finally {
      fs.promises.unlink(tmpPath).catch(() => {});
    }
  }, { bodyLimit: 7 * 1024 * 1024 });
  route('GET', '/visits/:id/note', 'bdm', async (c) => {
    const v = await mine(c), n = await noteOf(c.q, v.id);
    return n ? noteItem(n) : { id: null, source: null, language: null, transcription_status: 'none', transcript_raw: null, text: null, updated_at: null };
  });
  route('PUT', '/visits/:id/note', 'bdm', async (c) => {
    validate(c.body, { text: str(10, 4000, true), source: oneOf(['typed', 'voice']), language: oneOf(LANGS) });
    const v = await editable(c), old = await noteOf(c.q, v.id);
    return noteItem(await saveNote(c.q, v.id, {
      source: c.body.source ?? 'typed', language: c.body.language ?? 'mixed', status: old?.transcription_status ?? 'none', text: c.body.text.trim(),
    }));
  });

  route('POST', '/visits/:id/findings/extract', 'bdm', async (c) => {
    const v = await editable(c), n = await noteOf(c.q, v.id);
    if (!n?.text) throw rule('Write a note first');
    const r = await extractFindings(n.text, istDate(new Date(v.checkin_at)), { log: (m) => c.req.log.warn(m) });
    await c.q.query(`DELETE FROM findings WHERE visit_id = $1 AND state = 'draft'`, [v.id]);
    const [{ base }] = await c.q.query('SELECT COALESCE(max(position), 0) AS base FROM findings WHERE visit_id = $1', [v.id]);
    // A sentence the BDM already ruled on is not drafted again.
    const ruled = new Set((await findingsOf(c.q, v.id)).map((f) => `${f.kind}:${f.source_quote}`));
    const drafts: string[] = [];
    for (const [i, d] of r.drafts.filter((x) => !ruled.has(`${x.kind}:${x.source_quote}`)).entries()) {
      const id = newId('fnd');
      drafts.push(id);
      await c.q.query(
        `INSERT INTO findings (id, visit_id, position, kind, category, text, owner, due_date, certainty, state, source_quote, generated_by, model, prompt_version, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'draft',$10,$11,$12,$13,$14,$14)`,
        [id, v.id, base + i + 1, d.kind, d.category, d.text, d.owner, d.due_date, d.certainty, d.source_quote, r.generated_by, r.model, r.prompt_version, iso(now())]);
    }
    return { findings: (await findingsOf(c.q, v.id)).filter((f) => drafts.includes(f.id)).map(findingItem), generated_by: r.generated_by, model: r.model, prompt_version: r.prompt_version };
  });

  route('PUT', '/visits/:id/findings', 'bdm', async (c) => {
    const { q, body } = c, list = body?.findings;
    if (!Array.isArray(list) || list.length > 30) failed([{ field: 'findings', rule: 'type', message: 'must be a list of up to 30 findings' }]);
    const v = await editable(c);
    const old = new Map((await findingsOf(q, v.id)).map((f) => [f.id, f]));
    const before = JSON.stringify(ownerSummary([...old.values()]));
    const keep: string[] = [];
    for (const [i, f] of list.entries()) {
      const at = `findings[${i}].`;
      validate(f, {
        kind: oneOf(KINDS, true), state: oneOf(['confirmed', 'rejected'], true), text: str(3, 300, true), category: oneOf(CATEGORIES, f?.kind === 'barrier' && f?.state === 'confirmed'),
        owner: oneOf(OWNERS), due_date: date(), certainty: oneOf(['confirmed', 'tentative']),
      }, at);
      if (f.id && !old.has(f.id)) throw notFound('Finding');
      if (keep.includes(f.id)) failed([{ field: at + 'id', rule: 'unique', message: 'is listed twice' }]);
      const id = f.id ?? newId('fnd');
      keep.push(id);
      const vals = [id, v.id, i + 1, f.kind, f.kind === 'barrier' ? f.category ?? null : null, f.text.trim(), f.owner ?? null, f.due_date ?? null, f.certainty ?? 'confirmed', f.state, iso(now())];
      await q.query(
        `INSERT INTO findings (id, visit_id, position, kind, category, text, owner, due_date, certainty, state, created_at, updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$11)
         ON CONFLICT (id) DO UPDATE SET position = $3, kind = $4, category = $5, text = $6, owner = $7, due_date = $8, certainty = $9, state = $10, updated_at = $11`, vals);
    }
    await q.query('DELETE FROM findings WHERE visit_id = $1 AND NOT (id = ANY($2))', [v.id, keep]);
    const saved = await findingsOf(q, v.id);
    // An answer covers what the owner saw. If that changed, it no longer counts.
    if (JSON.stringify(ownerSummary(saved)) !== before) {
      await q.query(`UPDATE acknowledgments SET status = 'expired' WHERE visit_id = $1 AND status <> 'expired'`, [v.id]);
    }
    return { findings: saved.map(findingItem) };
  });

  route('POST', '/visits/:id/acknowledgment', 'bdm', async (c) => {
    validate(c.body, { channel: oneOf(['link', 'assisted'], true) });
    const v = await mine(c), findings = await findingsOf(c.q, v.id);
    if (!findings.some((f) => f.state === 'confirmed')) throw rule('Keep at least one finding before asking the owner');
    await c.q.query(`UPDATE acknowledgments SET status = 'expired' WHERE visit_id = $1 AND status = 'pending'`, [v.id]);
    const link = c.body.channel === 'link', token = link ? newToken() : null, at = now();
    const [k] = await c.q.query(
      `INSERT INTO acknowledgments (id, visit_id, channel, token_hash, expires_at, status, summary, created_at) VALUES ($1,$2,$3,$4,$5,'pending',$6,$7) RETURNING *`,
      [newId('ack'), v.id, c.body.channel, token && sha256(token), iso(new Date(at.getTime() + DAY_MS)), JSON.stringify(ownerSummary(findings)), at.toISOString()]);
    const base = process.env.PUBLIC_URL ?? `${c.req.protocol}://${c.req.host}`;
    c.status(201);
    return { ...ackItem(k), url: token ? `${base}/a/${token}` : null };
  }, { secret: true });

  route('POST', '/visits/:id/acknowledgment/record', 'bdm', async (c) => {
    const { body } = c;
    validate(body, { status: oneOf(['acknowledged', 'disputed', 'declined', 'unavailable'], true), responder_name: str(1, 80), comment: str(1, 500, body.status === 'disputed') });
    const v = await mine(c), k = await currentAck(c.q, v.id);
    if (!k) throw invalidState('Start an acknowledgment first', { current_status: 'none' });
    if (k.status !== 'pending') throw invalidState('This acknowledgment already has an answer', { current_status: k.status });
    if (k.channel === 'link' && ['acknowledged', 'disputed'].includes(body.status)) throw rule('Only the owner can answer a link. Start an assisted one to confirm on this phone.');
    const [saved] = await c.q.query(
      `UPDATE acknowledgments SET status = $2, responder_name = $3, comment = $4, responded_at = $5 WHERE id = $1 RETURNING *`,
      [k.id, body.status, body.responder_name ?? null, body.comment ?? null, iso(now())]);
    await audit(c.q, c.actor, 'acknowledgment', k.id, 'status_change', { field: 'status', old: 'pending', new: body.status });
    return ackItem(saved);
  });

  const checkoutBody = (body: any) => {
    validate(body, { device_time: time() });
    if (body.gps != null) validate(body.gps, GPS, 'gps.');
    return body.device_time ? iso(fromDevice(body.device_time)) : null;
  };
  route('POST', '/visits/:id/checkout', 'bdm', async (c) => {
    const device = checkoutBody(c.body), v = await editable(c);
    if (v.status !== 'checked_in') throw invalidState('This visit is not checked in', { current_status: v.status });
    await checkOut(c, v, c.body.gps ?? null, device);
    return visitItem(await visitFor(c.q, c.actor, v.id));
  });

  route('POST', '/visits/:id/submit', 'bdm', async (c) => {
    const { q, actor } = c, v = await editable(c);
    const findings = (await findingsOf(q, v.id)).filter((f) => f.state === 'confirmed'), n = await noteOf(q, v.id);
    if (!findings.length && !((n?.text ?? '').length >= 10)) throw rule('Add a note of 10 or more characters, or keep one finding');
    if (v.status === 'checked_in') await checkOut(c, v, null, null);
    const at = iso(now());
    await q.query(`UPDATE visits SET status = 'submitted', submitted_at = $2, updated_at = $2 WHERE id = $1`, [v.id, at]);
    await q.query(`DELETE FROM findings WHERE visit_id = $1 AND state = 'draft'`, [v.id]);
    for (const f of findings) {
      if (f.kind === 'barrier' || (f.kind === 'retailer_intent' && f.certainty !== 'confirmed')) continue;
      const type = f.owner ?? (f.kind === 'retailer_intent' ? 'retailer' : null);
      await createCommitment(q, actor, {
        outlet_id: v.outlet_id, visit_id: v.id, finding_id: f.id, responsible_type: type,
        responsible_name: type === 'bdm' ? actor.bdm.name : null, description: f.text, due_date: f.due_date,
      });
    }
    if (v.plan_stop_id) await q.query(`UPDATE plan_stops SET state = 'visited', updated_at = $2 WHERE id = $1`, [v.plan_stop_id, at]);
    await audit(q, actor, 'visit', v.id, 'status_change', { field: 'status', old: v.status, new: 'submitted' });
    return visitRecord(q, await visitFor(q, actor, v.id));
  });

  route('POST', '/visits/:id/corrections', 'bdm', async (c) => {
    const { q, body, actor } = c;
    const FIELDS: Record<string, Record<string, any>> = {
      note: { text: str(10, 4000, true) },
      finding: { text: str(3, 300, true), category: oneOf(CATEGORIES, true), due_date: date(), certainty: oneOf(['confirmed', 'tentative'], true) },
      checklist_item: { status: oneOf(['pending', 'done', 'not_today', 'blocked'], true), note: str(0, 280) },
    };
    validate(body, { target_type: oneOf(Object.keys(FIELDS), true), target_id: str(1, 60, true), reason: str(3, 200, true) });
    const rules = FIELDS[body.target_type];
    validate(body, { field: oneOf(Object.keys(rules), true) });
    validate({ new_value: body.new_value }, { new_value: rules[body.field] });
    const v = await mine(c);
    if (v.status !== 'submitted') throw invalidState('Only a submitted visit takes corrections', { current_status: v.status });
    const table = { note: 'visit_notes', finding: 'findings', checklist_item: 'checklist_items' }[body.target_type as 'note'];
    const [row] = await q.query(`SELECT * FROM ${table} WHERE id = $1 AND visit_id = $2 FOR UPDATE`, [body.target_id, v.id]);
    if (!row) throw notFound('Item to correct');
    if (body.field === 'category' && row.kind !== 'barrier') throw rule('Only a barrier has a category');
    const value = body.new_value ?? null;
    // Table and field come from the fixed list above, never from the request text.
    await q.query(`UPDATE ${table} SET ${body.field} = $2, updated_at = $3 WHERE id = $1`, [row.id, value, iso(now())]);
    await audit(q, actor, body.target_type, row.id, 'correct', { field: body.field, old: row[body.field], new: value, reason: body.reason });
    if (body.target_type === 'finding' && ['text', 'due_date'].includes(body.field)) await correctCommitment(q, actor, row.id, body.field, value, body.reason);
    return visitRecord(q, await visitFor(q, actor, v.id));
  });
}

/** A corrected finding carries over to the promise it became, if that is still open. */
async function correctCommitment(q: Q, actor: Actor, findingId: string, field: string, value: string | null, reason: string) {
  const [k] = await q.query(`SELECT * FROM commitments WHERE finding_id = $1 AND status IN ('open','in_progress') FOR UPDATE`, [findingId]);
  if (!k) return;
  const col = field === 'text' ? 'description' : 'due_date';
  await q.query(`UPDATE commitments SET ${col} = $2, is_overdue = CASE WHEN $4 THEN false ELSE is_overdue END, version = version + 1, updated_at = $3 WHERE id = $1`,
    [k.id, value, iso(now()), col === 'due_date' && (value === null || value >= today())]);
  if (col === 'due_date') await scheduleReminder(q, k.id, value);
  await audit(q, actor, 'commitment', k.id, 'correct', { field: col, old: k[col], new: value, reason });
}

export function publicRoutes(route: Route) {
  const load = async (q: Q, token: string, lock = false) => {
    const [k] = await q.query(
      `SELECT k.*, o.name AS outlet_name, b.name AS bdm_name, v.checkin_at FROM acknowledgments k JOIN visits v ON v.id = k.visit_id
       JOIN outlets o ON o.id = v.outlet_id JOIN bdms b ON b.id = v.bdm_id WHERE k.token_hash = $1 ${lock ? 'FOR UPDATE OF k' : ''}`, [sha256(String(token))]);
    if (!k) throw notFound('Link');
    if (k.status === 'expired' || (k.status === 'pending' && k.expires_at < iso(now()))) throw new ApiError(410, 'link_expired', 'This link has expired. Ask for a new one.');
    return k;
  };
  route('GET', '/public/ack/:token', 'public', async ({ q, params }) => {
    const k = await load(q, params.token), { generated_by, ...summary } = k.summary;
    return { outlet_name: k.outlet_name, bdm_name: k.bdm_name, visit_date: istDate(new Date(k.checkin_at)), summary, status: k.status, expires_at: k.expires_at };
  });
  route('POST', '/public/ack/:token', 'public', async ({ q, params, body, req, actor }) => {
    validate(body, { decision: oneOf(['acknowledge', 'dispute'], true), responder_name: str(1, 80), comment: str(1, 500, body.decision === 'dispute') });
    const k = await load(q, params.token, true);
    if (k.status !== 'pending') throw new ApiError(410, 'link_expired', 'This link was already answered.');
    const status = body.decision === 'acknowledge' ? 'acknowledged' : 'disputed';
    await q.query(
      `UPDATE acknowledgments SET status = $2, responder_name = $3, comment = $4, responded_at = $5, responder_ip_hash = $6, user_agent = $7 WHERE id = $1`,
      [k.id, status, body.responder_name ?? null, body.comment ?? null, iso(now()), sha256(req.ip), String(req.headers['user-agent'] ?? '').slice(0, 300)]);
    await audit(q, actor, 'acknowledgment', k.id, 'status_change', { field: 'status', old: 'pending', new: status });
    return { status };
  });
}

