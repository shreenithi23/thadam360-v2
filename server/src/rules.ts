// Business rules from the plan. Pure functions: no database, no clock, no model.
import { addDays, daysBetween, monthName, shortDate } from './clock.ts';
import { rupees } from './util.ts';

export type Weights = { value: number; decline: number; reactivation: number; commitments: number; recency: number };
export type PlanSettings = { stops_target: number; stops_max: number; cluster_radius_km: number; min_score: number };
export type GpsThresholds = { match_m: number; good_accuracy_m: number; checkout_far_m: number };
export type Trend = 'new' | 'dormant' | 'declining' | 'growing' | 'steady';

export const DEFAULTS = {
  scoring_weights: { value: 25, decline: 25, reactivation: 20, commitments: 20, recency: 10 } as Weights,
  plan_settings: { stops_target: 6, stops_max: 8, cluster_radius_km: 4, min_score: 40 } as PlanSettings,
  gps_thresholds: { match_m: 75, good_accuracy_m: 50, checkout_far_m: 150 } as GpsThresholds,
};

export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2
    + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}
export const kmText = (m: number) => (m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`);

export type Bill = { month: string; amount_paise: number };

/** L is the latest month, A the average of the three months before it. */
export function billing(months: Bill[], latestMonth: string) {
  const byMonth = new Map(months.map((m) => [m.month, m.amount_paise]));
  const back = (n: number) => {
    const [y, m] = latestMonth.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1 - n, 1)).toISOString().slice(0, 7);
  };
  const L = byMonth.get(latestMonth) ?? 0;
  const A = [1, 2, 3].reduce((s, n) => s + (byMonth.get(back(n)) ?? 0), 0) / 3;
  const earlier = months.filter((m) => m.month < latestMonth);
  const trend: Trend = !earlier.some((m) => m.amount_paise > 0) ? 'new'
    : L === 0 ? 'dormant' : L < 0.8 * A ? 'declining' : L > 1.1 * A ? 'growing' : 'steady';
  const previous = byMonth.get(back(1)) ?? null;
  const lastBilled = [...earlier].reverse().find((m) => m.amount_paise > 0)?.month ?? null;
  return {
    latest_month: latestMonth, latest: L, previous, average: Math.round(A), trend, lastBilled,
    // Against the three-month average, the same comparison the trend and the plan use.
    average_pct: A ? Math.round((L / A - 1) * 100) : null,
    change_pct: previous ? Math.round(((L - previous) / previous) * 100) : null,
    six_month: [0, 1, 2, 3, 4, 5].reduce((s, n) => s + (byMonth.get(back(n)) ?? 0), 0),
    six: [5, 4, 3, 2, 1, 0].map((n) => ({ month: back(n), amount_paise: byMonth.get(back(n)) ?? 0 })),
  };
}
export type Billing = ReturnType<typeof billing>;
export type OpenCommitment = { id: string; description: string; due_date: string | null };

export function score(
  o: { billing: Billing; percentile: number; lastVisit: string | null; commitments: OpenCommitment[] },
  today: string, w: Weights,
) {
  const b = o.billing, month = monthName(b.latest_month);
  const drop = b.average > 0 ? Math.min(1, Math.max(0, 1 - b.latest / b.average)) : 0;
  const overdue = o.commitments.filter((c) => c.due_date && c.due_date < today);
  const soon = o.commitments.filter((c) => c.due_date && c.due_date >= today && c.due_date <= addDays(today, 2));
  const days = o.lastVisit ? Math.max(0, daysBetween(o.lastVisit, today)) : null;
  const factors = [
    { factor: 'value', max: w.value, points: w.value * o.percentile,
      why: `${rupees(b.six_month)} over six months, ahead of ${Math.round(o.percentile * 100)}% of the territory` },
    { factor: 'decline', max: w.decline, points: w.decline * drop,
      why: drop > 0 ? `${month} is ${Math.round(drop * 100)}% below the three-month average` : `${month} is not below the three-month average` },
    { factor: 'reactivation', max: w.reactivation, points: b.trend === 'dormant' ? w.reactivation : 0,
      why: b.trend === 'dormant' ? `No billing in ${month}, last billed in ${monthName(b.lastBilled!)}` : 'Still buying, or never bought' },
    { factor: 'commitments', max: w.commitments, points: overdue.length ? w.commitments : soon.length ? (w.commitments * 2) / 3 : 0,
      why: overdue.length ? `Promise overdue since ${shortDate(overdue[0].due_date!)}` : soon.length ? `Promise due ${shortDate(soon[0].due_date!)}` : 'No promise due' },
    { factor: 'recency', max: w.recency, points: days === null ? w.recency : w.recency * Math.min(1, days / 30),
      why: days === null ? 'Never visited' : days === 0 ? 'Visited today' : `Last visit ${days} day${days === 1 ? '' : 's'} ago` },
  ];
  const total = Math.round(factors.reduce((s, f) => s + f.points, 0));
  return { total, breakdown: factors.map((f) => ({ ...f, points: Math.round(f.points) })) };
}

/** Share of the other outlets in the territory that billed less, 0 to 1. */
export const percentile = (value: number, all: number[]) =>
  all.length < 2 ? 1 : all.filter((v) => v < value).length / (all.length - 1);

export type Shop = { id: string; lat: number | null; lng: number | null; open: boolean; owner: string | null };

/**
 * Splits a city's shops between its BDMs: one compact area each, with about the same number of open shops.
 * Shops in one building stay together, and each BDM gets the area where they already have most shops.
 */
export function splitShops(shops: Shop[], bdms: string[]): Map<string, string> {
  type Placed = Shop & { lat: number; lng: number };
  const open = (list: Shop[]) => list.filter((s) => s.open).length;
  const cut = (list: Placed[], parts: number): Placed[][] => {
    if (parts === 1) return [list];
    const range = (v: number[]) => (v.length ? Math.max(...v) - Math.min(...v) : 0);
    const tall = range(list.map((s) => s.lat)) >= range(list.map((s) => s.lng)) * Math.cos(((list[0]?.lat ?? 0) * Math.PI) / 180);
    const line = [...list].sort((a, b) => (tall ? a.lat - b.lat || a.lng - b.lng : a.lng - b.lng || a.lat - b.lat) || a.id.localeCompare(b.id));
    const first = Math.floor(parts / 2), want = (open(line) * first) / parts;
    let i = 0;
    for (let n = 0; i < line.length && n < want; i++) if (line[i].open) n++;
    const even = i;
    while (i > 0 && i < line.length && metres(line[i - 1], line[i]) <= 15) i++;
    if (i === line.length) i = even;
    return [...cut(line.slice(0, i), first), ...cut(line.slice(i), parts - first)];
  };
  const groups: Shop[][] = cut(shops.filter((s): s is Placed => s.lat != null && s.lng != null), bdms.length);
  const held = (g: Shop[], bdm: string) => g.filter((s) => s.owner === bdm).length;
  const pairs = groups.flatMap((g, i) => bdms.map((bdm) => ({ i, bdm, n: held(g, bdm) }))).sort((a, b) => b.n - a.n || a.i - b.i);
  const areaOf = new Map<string, Shop[]>(), taken = new Set<number>();
  for (const p of pairs) if (!areaOf.has(p.bdm) && !taken.has(p.i)) { areaOf.set(p.bdm, groups[p.i]); taken.add(p.i); }
  // A shop with no location goes to whoever has the fewest open shops, and stays put on a tie.
  for (const s of shops.filter((x) => x.lat == null || x.lng == null).sort((a, b) => a.id.localeCompare(b.id))) {
    const [to] = [...bdms].sort((a, b) => open(areaOf.get(a)!) - open(areaOf.get(b)!) || Number(b === s.owner) - Number(a === s.owner));
    areaOf.get(to)!.push(s);
  }
  return new Map([...areaOf].flatMap(([bdm, g]) => g.map((s) => [s.id, bdm] as [string, string])));
}

export type Candidate = { id: string; name: string; lat: number | null; lng: number | null; score: number; overdue: boolean };

export function buildPlan(candidates: Candidate[], s: PlanSettings) {
  const ranked = [...candidates].sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const shortlist = ranked.slice(0, 12);
  const anchor = shortlist.find((c) => c.lat != null);
  const picked: (Candidate & { urgent: boolean })[] = [];
  const has = (id: string) => picked.some((p) => p.id === id);
  const far = (c: Candidate) => (anchor && c.lat != null ? metres(anchor as any, c as any) : Infinity);
  const near = (c: Candidate) => far(c) <= s.cluster_radius_km * 1000;

  if (anchor) {
    for (const c of shortlist) if (picked.length < s.stops_target && near(c)) picked.push({ ...c, urgent: c.overdue });
    const fill = ranked.filter((c) => !has(c.id) && near(c) && c.score >= s.min_score).sort((a, b) => far(a) - far(b));
    for (const c of fill) if (picked.length < s.stops_target) picked.push({ ...c, urgent: c.overdue });
  }
  for (const c of ranked) if (c.overdue && !has(c.id) && picked.length < s.stops_max) picked.push({ ...c, urgent: true });

  // Nearest neighbour from the anchor; stops with no location go last.
  const order: typeof picked = [];
  const rest = [...picked];
  let here: any = anchor;
  while (rest.length) {
    rest.sort((a, b) => (a.lat == null ? Infinity : metres(here, a as any)) - (b.lat == null ? Infinity : metres(here, b as any)));
    const next = rest.shift()!;
    order.push(next);
    if (next.lat != null) here = next;
  }
  const left_out = shortlist.filter((c) => !has(c.id)).map((c) => ({
    outlet_id: c.id, name: c.name, score: c.score,
    why: c.lat == null ? 'No known location' : near(c) ? 'The plan is full' : `${kmText(far(c))} from today's group`,
  }));
  return { stops: order, left_out };
}

export function wording(b: Billing, o: { overdue?: OpenCommitment; neverVisited: boolean }) {
  const month = monthName(b.latest_month);
  const drop = b.average > 0 ? Math.round((1 - b.latest / b.average) * 100) : 0;
  const objective = o.overdue ? `Close the late promise: ${o.overdue.description}`
    : b.trend === 'dormant' ? 'Ask what changed and who supplies them now'
    : b.trend === 'declining' ? `Find out why ${month} fell ${drop}% and agree an action`
    : b.trend === 'growing' ? 'Ask what is working and whether stock is enough'
    : b.trend === 'new' ? 'Introduce the range and agree a first order' : 'Take the next order and check display stock';
  const reason = o.overdue ? `Promise overdue since ${shortDate(o.overdue.due_date!)}`
    : b.trend === 'dormant' ? (b.previous ? `Stopped buying in ${month}` : `No billing since ${monthName(b.lastBilled!)}`)
    : b.trend === 'declining' ? `${month} is ${drop}% below its average`
    : o.neverVisited ? 'Never visited' : b.trend === 'growing' ? `Growing: ${rupees(b.latest)} in ${month}` : `Steady at ${rupees(b.latest)}`;
  return { objective, reason };
}

export function gpsEvidence(
  gps: { lat: number; lng: number; accuracy_m: number } | null, outlet: { lat: number | null; lng: number | null }, t: GpsThresholds,
): { result: 'match' | 'weak' | 'far' | 'no_gps' | 'no_outlet_location'; distance: number | null } {
  if (!gps) return { result: 'no_gps', distance: null };
  if (outlet.lat == null || outlet.lng == null) return { result: 'no_outlet_location', distance: null };
  const d = metres(gps, outlet as any);
  const good = gps.accuracy_m <= t.good_accuracy_m;
  const result = good && d <= t.match_m ? 'match' : !good && d <= t.match_m + gps.accuracy_m ? 'weak' : 'far';
  return { result, distance: Math.round(d) };
}

/** A location the phone reports as fake proves nothing, however close it is. */
export function evidenceLabel(qr: string, gps: string, fakeGps = false) {
  const q = qr === 'match', g = !fakeGps && (gps === 'match' || gps === 'weak');
  return q && g ? 'corroborated' : q || g ? 'partial' : 'self_reported';
}

/** Remarks in the old visit log that leave something to settle on the next visit. */
export const REMARKS = { payment: 'collection pending', order: 'will order next week', margin: 'asked for better margin', display: 'display not as per norms' } as const;
export type Remark = { kind: keyof typeof REMARKS; date: string };

export function checklist(o: {
  billing: Billing; type: string; creditDays: number | null; commitments: OpenCommitment[]; lastBarrier: { text: string; date: string } | null; remark?: Remark | null;
}, today: string) {
  const b = o.billing, month = monthName(b.latest_month);
  const due = o.commitments.filter((c) => c.due_date && c.due_date <= addDays(today, 2)).sort((x, y) => x.due_date!.localeCompare(y.due_date!));
  const items: { topic: string; prompt: string; why: string }[] = due.map((c) => ({
    topic: 'commitment', prompt: `Follow up: ${c.description}`,
    why: c.due_date! < today ? `Due ${shortDate(c.due_date!)}, ${daysBetween(c.due_date!, today)} days late` : `Due ${shortDate(c.due_date!)}`,
  }));
  if (b.trend === 'dormant') items.push({ topic: 'reactivation', prompt: 'Ask what changed and who supplies them now', why: b.previous ? `No billing in ${month} after ${rupees(b.previous)} the month before` : `No billing since ${monthName(b.lastBilled!)}` });
  if (b.trend === 'declining') items.push({ topic: 'decline', prompt: 'Go through the drop against the earlier average', why: `${month} ${rupees(b.latest)} against ${rupees(b.average)}` });
  if (b.trend === 'growing') items.push({ topic: 'growth', prompt: 'Ask what is working and whether stock is enough', why: `${month} ${rupees(b.latest)} against ${rupees(b.average)}` });
  const said = o.remark?.kind, on = o.remark && shortDate(o.remark.date);
  if (said === 'margin') items.push({ topic: 'margin', prompt: 'Answer their request for a better margin', why: `Asked for on ${on}` });
  if (said === 'display') items.push({ topic: 'display', prompt: 'Check that the display has been put right', why: `Not as per norms on ${on}` });
  if (o.lastBarrier) items.push({ topic: 'barrier', prompt: `Check progress on: ${o.lastBarrier.text}`, why: `Raised on ${shortDate(o.lastBarrier.date)}` });
  if (o.type === 'multi_brand' && said !== 'display') items.push({ topic: 'display', prompt: 'Check display and demo units', why: 'Multi-brand counters compete for display space' });
  if (o.type === 'single_brand') items.push({ topic: 'stock', prompt: 'Review the stock mix', why: 'Single-brand counter' });
  if (o.type === 'large_format') items.push({ topic: 'stock', prompt: "Agree next month's stock plan", why: 'Large-format store' });
  // Collecting dues and the next order close every visit, so a long list never pushes them out.
  const close: typeof items = [];
  if (said === 'payment') close.push({ topic: 'dues', prompt: 'Collect the payment that was pending', why: `Noted on ${on}. The amount owed is not in the data` });
  else if (o.creditDays !== 0 && (b.latest > 0 || b.lastBilled)) close.push({ topic: 'dues', prompt: 'Ask about pending payment',
    why: o.creditDays ? `Buys on ${o.creditDays} days' credit. The amount owed is not in the data` : 'Credit terms are not recorded' });
  const billedSince = o.remark && b.six.some((m) => m.month >= o.remark!.date.slice(0, 7) && m.amount_paise > 0);
  close.push(said === 'order'
    ? { topic: 'order', prompt: 'Ask about the order they planned', why: `Said on ${on} they would order the next week${billedSince ? '' : '. No billing since'}` }
    : b.trend === 'dormant'
    ? { topic: 'order', prompt: 'Agree one step to restart orders', why: `Last billed in ${monthName(b.lastBilled!)}` }
    : { topic: 'order', prompt: 'Take the next order', why: b.latest ? `Last month billed ${rupees(b.latest)}` : 'No billing yet' });
  return [...items.slice(0, 5 - close.length), ...close];
}
