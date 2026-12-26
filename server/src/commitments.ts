import { addDays, daysBetween, iso, istInstant, now, today } from './clock.ts';
import type { Q, Row } from './db.ts';
import { audit, newId, type Actor } from './util.ts';

const SYSTEM: Actor = { role: 'system', id: 'jobs' };

/** The reminder goes out at 09:00 IST the day before. Moving the date moves the unsent reminder. */
export async function scheduleReminder(q: Q, commitmentId: string, due: string | null) {
  await q.query(`DELETE FROM reminders WHERE commitment_id = $1 AND kind = 'due_tomorrow' AND sent_at IS NULL`, [commitmentId]);
  if (!due || due <= today()) return;
  await q.query('INSERT INTO reminders (id, commitment_id, kind, scheduled_for) VALUES ($1,$2,$3,$4)',
    [newId('rem'), commitmentId, 'due_tomorrow', iso(istInstant(addDays(due, -1), '09:00'))]);
}

export async function createCommitment(q: Q, a: Actor, c: {
  outlet_id: string; visit_id?: string | null; finding_id?: string | null; responsible_type: string | null;
  responsible_name: string | null; description: string; due_date: string | null; at?: string;
}) {
  const id = newId('cmt'), at = c.at ?? iso(now());
  await q.query(
    `INSERT INTO commitments (id, outlet_id, visit_id, finding_id, responsible_type, responsible_name, description, due_date, created_at, updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$9)`,
    [id, c.outlet_id, c.visit_id ?? null, c.finding_id ?? null, c.responsible_type, c.responsible_name, c.description, c.due_date, at]);
  await scheduleReminder(q, id, c.due_date);
  await audit(q, a, 'commitment', id, 'create', { new: c.description });
  return id;
}

const nudge = (q: Q, id: string, kind: string) =>
  q.query('INSERT INTO reminders (id, commitment_id, kind, scheduled_for, sent_at) VALUES ($1,$2,$3,$4,$4)', [newId('rem'), id, kind, iso(now())]);

export const JOBS: Record<string, (q: Q) => Promise<any>> = {
  async reminders(q) {
    // Logged only: push messages are future scope in the plan.
    const sent = await q.query(
      `UPDATE reminders r SET sent_at = $1 FROM commitments c
       WHERE c.id = r.commitment_id AND r.sent_at IS NULL AND r.scheduled_for <= $1 AND c.status IN ('open','in_progress')
       RETURNING r.id, r.commitment_id`, [iso(now())]);
    return { reminders_logged: sent.length, commitment_ids: sent.map((r) => r.commitment_id) };
  },
  async overdue(q) {
    const t = today(), overdue: string[] = [], escalated: string[] = [];
    const rows = await q.query(`SELECT * FROM commitments WHERE status IN ('open','in_progress') FOR UPDATE`);
    for (const c of rows) {
      const late = c.due_date !== null && c.due_date < t;
      const esc = (late && daysBetween(c.due_date, t) >= 3) || c.reschedule_count >= 2;
      if (late && !c.is_overdue) overdue.push(c.id);
      if (esc && !c.is_escalated) escalated.push(c.id);
      if ((late && !c.is_overdue) || (esc && !c.is_escalated)) {
        await q.query('UPDATE commitments SET is_overdue = $2, is_escalated = $3, updated_at = $4, version = version + 1 WHERE id = $1',
          [c.id, late, esc || c.is_escalated, iso(now())]);
      }
    }
    for (const id of overdue) { await audit(q, SYSTEM, 'commitment', id, 'status_change', { field: 'is_overdue', old: false, new: true }); await nudge(q, id, 'overdue'); }
    for (const id of escalated) { await audit(q, SYSTEM, 'commitment', id, 'status_change', { field: 'is_escalated', old: false, new: true }); await nudge(q, id, 'escalated'); }
    return { overdue, escalated };
  },
  async auto_close(q) {
    const cutoff = iso(new Date(now().getTime() - 4 * 3_600_000));
    const closed: Row[] = await q.query(
      `UPDATE visits SET status = 'auto_closed', duration_seconds = NULL, exceptions = array_append(exceptions, 'no_checkout'), updated_at = $2
       WHERE status = 'checked_in' AND checkin_at <= $1 RETURNING id`, [cutoff, iso(now())]);
    for (const v of closed) await audit(q, SYSTEM, 'visit', v.id, 'status_change', { field: 'status', old: 'checked_in', new: 'auto_closed' });
    return { closed: closed.map((v) => v.id) };
  },
  async expire_acks(q) {
    const rows = await q.query(`UPDATE acknowledgments SET status = 'expired' WHERE status = 'pending' AND expires_at < $1 RETURNING id`, [iso(now())]);
    return { expired: rows.map((r) => r.id) };
  },
};
