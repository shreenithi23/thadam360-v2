import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { iso, now } from './clock.ts';
import type { Q } from './db.ts';

export const newId = (prefix: string) => `${prefix}_${randomUUID().replaceAll('-', '').slice(0, 20)}`;
export const newToken = () => randomBytes(32).toString('base64url');
export const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

export function hashPin(pin: string) {
  const salt = randomBytes(16).toString('hex');
  return `${salt}:${scryptSync(pin, salt, 32).toString('hex')}`;
}
export function pinMatches(pin: string, stored: string) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(scryptSync(pin, salt, 32), Buffer.from(hash, 'hex'));
}

export function rupees(paise: number | null) {
  if (paise == null) return null;
  const r = paise / 100;
  if (r >= 1e7) return `₹${(r / 1e7).toFixed(1)}Cr`;
  if (r >= 1e5) return `₹${(r / 1e5).toFixed(1)}L`;
  if (r >= 1e3) return `₹${(r / 1e3).toFixed(1)}K`;
  return `₹${Math.round(r)}`;
}

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: any, public extra?: any) { super(message); }
}
export const notFound = (what = 'Record') => new ApiError(404, 'not_found', `${what} not found`);
export const invalidState = (message: string, details?: any) => new ApiError(409, 'invalid_state', message, details);
export const rule = (message: string, details?: any) => new ApiError(422, 'rule_violation', message, details);

type Check = (v: any) => { rule: string; message: string; [k: string]: any } | null;
export type Field = { required?: boolean; check: Check };

export const str = (min: number, max: number, required = false, pattern?: RegExp, hint?: string): Field => ({
  required,
  check: (v) => typeof v !== 'string' ? { rule: 'type', message: 'must be text' }
    : v.trim().length < min || v.length > max ? { rule: 'length', message: `must be ${min} to ${max} characters`, min, max }
    : pattern && !pattern.test(v) ? { rule: 'format', message: hint ?? 'has the wrong format' } : null,
});
export const oneOf = (values: readonly string[], required = false): Field => ({
  required, check: (v) => values.includes(v) ? null : { rule: 'one_of', message: `must be one of ${values.join(', ')}`, values },
});
export const num = (min: number, max: number, required = false): Field => ({
  required, check: (v) => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? null
    : { rule: 'range', message: `must be a number from ${min} to ${max}`, min, max },
});
export const bool = (): Field => ({ check: (v) => typeof v === 'boolean' ? null : { rule: 'type', message: 'must be true or false' } });
export const isDate = (v: any) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
  && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().slice(0, 10) === v;
export const date = (required = false): Field => ({
  required, check: (v) => isDate(v) ? null : { rule: 'format', message: 'must be a date as YYYY-MM-DD' },
});
export const time = (): Field => ({
  check: (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) && !Number.isNaN(Date.parse(v)) ? null
    : { rule: 'format', message: 'must be an ISO 8601 time' },
});

/** Checks an object against its fields. null counts as "not given". */
export function validate(input: any, fields: Record<string, Field>, prefix = ''): any {
  if (input == null || typeof input !== 'object' || Array.isArray(input)) {
    throw new ApiError(400, 'validation_failed', `${prefix || 'body'} must be a JSON object`, [{ field: prefix || 'body', rule: 'type' }]);
  }
  const errors: any[] = [];
  for (const [name, f] of Object.entries(fields)) {
    const v = input[name];
    if (v === undefined || v === null) {
      if (f.required) errors.push({ field: prefix + name, rule: 'required', message: 'is required' });
      continue;
    }
    const e = f.check(v);
    if (e) errors.push({ field: prefix + name, ...e });
  }
  if (errors.length) failed(errors);
  return input;
}
export function failed(errors: any[]): never {
  throw new ApiError(400, 'validation_failed', `${errors[0].field} ${errors[0].message}`, errors.map(({ message, ...e }) => e));
}

export type Actor = { role: 'bdm' | 'manager' | 'retailer' | 'system'; id: string; bdm?: any };

export async function audit(q: Q, a: Actor, entity_type: string, entity_id: string, action: string,
  change: { field?: string; old?: any; new?: any; reason?: string } = {}) {
  await q.query(
    `INSERT INTO audit_log (id, entity_type, entity_id, action, field, old_value, new_value, actor_type, actor_id, reason, at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [newId('aud'), entity_type, entity_id, action, change.field ?? null,
      change.old === undefined ? null : JSON.stringify(change.old), change.new === undefined ? null : JSON.stringify(change.new),
      a.role, a.id, change.reason ?? null, iso(now())]);
}

export function page(query: any) {
  const limit = query.limit === undefined ? 25 : Number(query.limit);
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) failed([{ field: 'limit', rule: 'range', message: 'must be 1 to 100', min: 1, max: 100 }]);
  let offset = 0;
  if (query.cursor) {
    offset = Number(Buffer.from(String(query.cursor).replace(/^c_/, ''), 'base64url').toString());
    if (!Number.isInteger(offset) || offset < 0) failed([{ field: 'cursor', rule: 'format', message: 'is not a valid cursor' }]);
  }
  return <T>(all: T[]) => ({
    items: all.slice(offset, offset + limit),
    next_cursor: all.length > offset + limit ? 'c_' + Buffer.from(String(offset + limit)).toString('base64url') : null,
  });
}
