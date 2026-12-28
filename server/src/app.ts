import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import fastifyStatic from '@fastify/static';
import Fastify from 'fastify';
import { iso, now, setOffsetDays } from './clock.ts';
import type { Db } from './db.ts';
import { makeRoute, setupErrors } from './http.ts';
import { ownerPage, stickerSheet } from './owner-page.ts';
import { authRoutes, commitmentRoutes, managerRoutes } from './routes/manage.ts';
import { outletRoutes, planRoutes } from './routes/plan.ts';
import { publicRoutes, visitRoutes } from './routes/visit.ts';
import { settings } from './store.ts';

export async function buildApp(db: Db, opts: { managerPassword: string; perToken?: number; perIp?: number; logger?: boolean; trustProxy?: boolean; webDir?: string }) {
  const [demo] = await db.query(`SELECT value FROM config WHERE key = 'demo'`);
  const isDemo = !!demo?.value.on;
  setOffsetDays(isDemo ? demo.value.offset_days : 0);

  const app = Fastify({
    trustProxy: opts.trustProxy ?? false, bodyLimit: 256 * 1024,
    // Request logs never hold the sign-in header or an owner's private link.
    logger: opts.logger ? { redact: ['req.headers.authorization'], serializers: { req: (r: any) => ({ method: r.method, url: r.url.replace(/(\/a\/|\/public\/ack\/)[^/?]+/, '$1…') }) } } : false,
  });
  await app.register(cors, { origin: true, exposedHeaders: ['Idempotent-Replay', 'Retry-After'], methods: ['GET', 'POST', 'PUT', 'PATCH'] });
  await app.register(multipart, { limits: { fileSize: 5 * 1024 * 1024, files: 1 } });
  // An empty JSON body is fine for routes that take none.
  app.addContentTypeParser('application/json', { parseAs: 'string' }, (_req, body, done) => {
    try { done(null, body ? JSON.parse(body as string) : {}); } catch { done(Object.assign(new Error('bad json'), { statusCode: 400 }), undefined); }
  });
  if (opts.webDir) await app.register(fastifyStatic, { root: opts.webDir });
  setupErrors(app, !!opts.webDir);

  app.get('/health', async () => ({ status: 'ok', time: iso(now()), as_of_date: (await settings(db)).as_of_date, demo: isDemo }));
  app.get('/a/:token', async (_req, reply) => reply.type('text/html').header('Cache-Control', 'no-store').send(ownerPage));
  if (isDemo) app.get('/demo/stickers', async (_req, reply) => reply.type('text/html').send(await stickerSheet(db)));

  const route = makeRoute(app, db, { perToken: opts.perToken ?? 120, perIp: opts.perIp ?? 10 });
  authRoutes(route, opts.managerPassword);
  outletRoutes(route);
  planRoutes(route);
  visitRoutes(route);
  publicRoutes(route);
  commitmentRoutes(route);
  managerRoutes(route);
  return app;
}
