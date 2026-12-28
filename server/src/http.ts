// Conventions shared by every route: sign-in, roles, rate limits, idempotency,
// If-Match, one transaction per write, and one error format.
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { randomBytes } from 'node:crypto';
import { iso, now } from './clock.ts';
import type { Db, Q } from './db.ts';
import { ApiError, sha256, type Actor } from './util.ts';

export type Ctx = {
  q: Q; actor: Actor; body: any; params: any; query: any; req: FastifyRequest; reply: FastifyReply;
  status(code: number): void; version: number | null; prepared?: any;
};
type Role = 'bdm' | 'manager' | 'any' | 'public';
// `prepare` runs before the transaction opens, for slow calls to other services that must not hold the database.
type Opts = { secret?: boolean; strictLimit?: boolean; bodyLimit?: number; prepare?: (c: Ctx) => Promise<any> };
export type Route = (method: 'GET' | 'POST' | 'PUT' | 'PATCH', path: string, role: Role, fn: (c: Ctx) => Promise<any>, opts?: Opts) => void;

export class Limiter {
  private hits = new Map<string, number[]>();
  constructor(private windowMs: number) {
    setInterval(() => { for (const [k, v] of this.hits) if (v.at(-1)! < Date.now() - windowMs) this.hits.delete(k); }, windowMs).unref();
  }
  count(key: string) { return (this.hits.get(key) ?? []).filter((t) => t > Date.now() - this.windowMs).length; }
  add(key: string) { this.hits.set(key, [...(this.hits.get(key) ?? []).filter((t) => t > Date.now() - this.windowMs), Date.now()]); }
  clear(key: string) { this.hits.delete(key); }
  wait(key: string) { return Math.max(1, Math.ceil(((this.hits.get(key)?.[0] ?? 0) + this.windowMs - Date.now()) / 1000)); }
}
export const tooMany = (seconds: number) => new ApiError(429, 'rate_limited', `Too many requests. Try again in ${seconds} seconds.`, { retry_after: seconds });

const CONFLICTS: Record<string, () => ApiError> = {
  one_open_visit: () => new ApiError(409, 'invalid_state', 'Another visit is already open'),
  one_outlet_per_plan: () => new ApiError(409, 'duplicate', 'That outlet is already in the plan'),
};

export function setupErrors(app: FastifyInstance, web = false) {
  app.decorateRequest('rid', '');
  app.addHook('onRequest', async (req) => { (req as any).rid = 'req_' + randomBytes(4).toString('hex'); });
  app.setNotFoundHandler((req, reply) => web && req.method === 'GET' && !req.url.startsWith('/api/') && req.headers.accept?.includes('text/html')
    ? (reply as any).sendFile('index.html') // A screen of the web app, opened by its address.
    : reply.status(404).send({ error: { code: 'not_found', message: 'No such route', request_id: (req as any).rid } }));
  app.setErrorHandler((err: any, req, reply) => {
    let e = err as ApiError;
    if (!(err instanceof ApiError)) {
      if (err.code === '23505' && CONFLICTS[err.constraint]) e = CONFLICTS[err.constraint]();
      else if (err.statusCode === 413 || err.code === 'FST_REQ_FILE_TOO_LARGE') e = new ApiError(413, 'payload_too_large', 'The upload is over 5 MB');
      else if (err.statusCode && err.statusCode < 500) e = new ApiError(400, 'validation_failed', 'The request could not be read');
      else { req.log.error({ err, request_id: (req as any).rid }, 'internal'); e = new ApiError(500, 'internal', 'Something went wrong on the server'); }
    }
    if (e.status === 429 && e.details?.retry_after) reply.header('Retry-After', e.details.retry_after);
    reply.status(e.status).send({ error: { code: e.code, message: e.message, ...(e.details !== undefined && { details: e.details }), request_id: (req as any).rid }, ...e.extra });
  });
}

export function makeRoute(app: FastifyInstance, db: Db, limits: { perToken: number; perIp: number }): Route {
  const tokens = new Limiter(60_000), ips = new Limiter(60_000);

  async function signIn(req: FastifyRequest, role: Role): Promise<Actor> {
    const raw = /^Bearer (\S+)$/.exec(req.headers.authorization ?? '')?.[1];
    const deny = () => new ApiError(401, 'unauthenticated', 'Sign in to continue');
    if (!raw) throw deny();
    const hash = sha256(raw);
    if (tokens.count(hash) >= limits.perToken) throw tooMany(tokens.wait(hash));
    tokens.add(hash);
    const [s] = await db.query('SELECT * FROM sessions WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > $2', [hash, iso(now())]);
    if (!s) throw deny();
    if (role !== 'any' && s.role !== role) throw new ApiError(403, 'forbidden', `This needs a ${role} sign-in`);
    if (s.role === 'manager') return { role: 'manager', id: 'manager' };
    const [bdm] = await db.query('SELECT id, code, name, territory FROM bdms WHERE id = $1 AND active', [s.bdm_id]);
    if (!bdm) throw deny();
    return { role: 'bdm', id: bdm.id, bdm };
  }

  return (method, path, role, fn, opts = {}) => {
    app.route({
      method, url: '/api/v1' + path,
      ...(opts.bodyLimit !== undefined && { bodyLimit: opts.bodyLimit }),
      handler: async (req, reply) => {
        const params = req.params as any;
        let actor: Actor;
        if (role === 'public') {
          const key = `${path.startsWith('/auth') ? 'login' : 'ack'}:${req.ip}`;
          if (ips.count(key) >= limits.perIp) throw tooMany(ips.wait(key));
          ips.add(key);
          actor = { role: 'retailer', id: params.token ? 'ack:' + sha256(params.token).slice(0, 24) : 'public' };
        } else actor = await signIn(req, role);

        const im = req.headers['if-match'];
        const version = im === undefined ? null : Number(String(im).replace(/"/g, ''));
        if (version !== null && !Number.isInteger(version)) throw new ApiError(400, 'validation_failed', 'If-Match must be a version number');
        let status = 200;
        let prepared: any;
        const ctx = (q: Q): Ctx => ({ q, actor, body: req.body ?? {}, params, query: req.query, req, reply, version, prepared, status: (s) => { status = s; } });
        const send = (out: any) => (out === undefined ? reply.status(204).send() : reply.status(status).send(out));

        if (method === 'GET' && !opts.secret) return send(await fn(ctx(db)));

        const key = req.headers['idempotency-key'] as string | undefined;
        if (key !== undefined && (key.length < 8 || key.length > 64)) throw new ApiError(400, 'validation_failed', 'Idempotency-Key must be 8 to 64 characters');
        if (opts.prepare) prepared = await opts.prepare(ctx(db));
        // Answers that carry a one-time secret are never stored, so a repeat runs again.
        if (!key || opts.secret || actor.id === 'public') return send(await db.tx((q) => fn(ctx(q))));

        const route = `${method} ${path}`, hash = sha256(JSON.stringify([req.url, version, req.isMultipart?.() ? null : req.body ?? null]));
        const result = await db.tx(async (q) => {
          await q.query('DELETE FROM idempotency_keys WHERE created_at < $1', [iso(new Date(now().getTime() - 72 * 3_600_000))]);
          // The insert waits for a twin still in flight, so the pair cannot both run.
          const fresh = await q.query(
            `INSERT INTO idempotency_keys (key, actor_id, route, request_hash, created_at) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING RETURNING key`,
            [key, actor.id, route, hash, iso(now())]);
          if (!fresh.length) {
            const [old] = await q.query('SELECT * FROM idempotency_keys WHERE key = $1 AND actor_id = $2 AND route = $3', [key, actor.id, route]);
            if (old.request_hash !== hash) throw new ApiError(409, 'idempotency_conflict', 'That Idempotency-Key was used with a different request');
            reply.header('Idempotent-Replay', 'true');
            status = old.response_status;
            return old.response_body === null ? undefined : JSON.parse(old.response_body);
          }
          const out = await fn(ctx(q));
          await q.query('UPDATE idempotency_keys SET response_status = $4, response_body = $5 WHERE key = $1 AND actor_id = $2 AND route = $3',
            [key, actor.id, route, out === undefined ? 204 : status, out === undefined ? null : JSON.stringify(out)]);
          return out;
        });
        return send(result);
      },
    });
  };
}
