import { describe, expect, it } from 'vitest';
import { checkAnswer, dueDate, extractFindings, templateFindings } from '../src/extract.ts';
import { billing, buildPlan, checklist, DEFAULTS, evidenceLabel, gpsEvidence, percentile, score, splitShops, type Candidate, type Shop } from '../src/rules.ts';
import { rupees } from '../src/util.ts';

const bills = (...k: number[]) => billing(k.map((v, i) => ({ month: `2026-0${i + 2}`, amount_paise: v * 100_000 })), '2026-07');
const FRI = '2026-07-31';

describe('trend and score', () => {
  it('names each trend', () => {
    expect([bills(0, 0, 0, 0, 0, 50), bills(9, 9, 9, 9, 9, 0), bills(9, 9, 100, 100, 100, 79), bills(9, 9, 100, 100, 100, 111), bills(9, 9, 100, 100, 100, 80)].map((b) => b.trend))
      .toEqual(['new', 'dormant', 'declining', 'growing', 'steady']);
  });
  it('gives a dormant, late, long-unvisited top outlet the full 100', () => {
    const r = score({ billing: bills(9, 9, 9, 9, 9, 0), percentile: 1, lastVisit: '2026-06-01', commitments: [{ id: 'c', description: 'x', due_date: '2026-07-25' }] }, FRI, DEFAULTS.scoring_weights);
    expect(r.total).toBe(100);
  });
  it('scores a promise due soon at 13 and recency by the day', () => {
    const r = score({ billing: bills(9, 9, 9, 9, 9, 9), percentile: 0, lastVisit: '2026-07-16', commitments: [{ id: 'c', description: 'x', due_date: '2026-08-02' }] }, FRI, DEFAULTS.scoring_weights);
    expect(r.breakdown.map((f) => f.points)).toEqual([0, 0, 0, 13, 5]);
  });
  it('ranks within the territory from 0 to 1', () => { expect([percentile(1, [1, 2, 3]), percentile(3, [1, 2, 3])]).toEqual([0, 1]); });
  it('writes rupees the Indian way', () => { expect([rupees(14_000_000), rupees(null)]).toEqual(['₹1.4L', null]); });
});

describe('planning', () => {
  const c = (id: string, score: number, km: number, overdue = false): Candidate => ({ id, name: id, score, overdue, lat: 9.9 + km / 111.195, lng: 78 });
  it('groups near the best outlet, adds far late promises, and explains the rest', () => {
    const p = buildPlan([c('best', 90, 0), c('near', 50, 1), c('far', 80, 8), c('late', 20, 9, true), c('nearer', 45, 0.5)], DEFAULTS.plan_settings);
    expect(p.stops.map((s) => s.id)).toEqual(['best', 'nearer', 'near', 'late']);
    expect(p.stops[3].urgent).toBe(true);
    expect(p.left_out).toMatchObject([{ outlet_id: 'far', why: "8.0 km from today's group" }]);
  });
  it('stops at the target, and at the maximum with late promises', () => {
    const many = Array.from({ length: 12 }, (_, i) => c('n' + i, 90 - i, i / 10));
    expect(buildPlan(many, DEFAULTS.plan_settings).stops).toHaveLength(6);
    expect(buildPlan([...many, ...[1, 2, 3, 4].map((i) => c('late' + i, 10, 20 + i, true))], DEFAULTS.plan_settings).stops).toHaveLength(8);
  });
  it('makes an empty plan when nothing has a location', () => { expect(buildPlan([{ ...c('x', 50, 0), lat: null, lng: null }], DEFAULTS.plan_settings).stops).toEqual([]); });
});

describe('two or more BDMs in one city', () => {
  const shop = (id: string, lat: number | null, lng: number | null, owner: string | null = 'a', open = true): Shop => ({ id, lat, lng, owner, open });
  const line = Array.from({ length: 10 }, (_, i) => shop('s' + i, 10 + i * 0.01, 78));
  const sizes = (m: Map<string, string>, bdms: string[]) => bdms.map((b) => [...m.values()].filter((x) => x === b).length);
  it('gives each BDM one area with the same number of shops', () => {
    const m = splitShops(line, ['a', 'b']);
    expect(sizes(m, ['a', 'b'])).toEqual([5, 5]);
    expect(new Set(line.slice(0, 5).map((s) => m.get(s.id))).size).toBe(1);
    expect(sizes(splitShops(line, ['a', 'b', 'c']), ['a', 'b', 'c']).sort()).toEqual([3, 3, 4]);
    expect(sizes(splitShops(line, ['a']), ['a'])).toEqual([10]);
  });
  it('leaves a BDM the area where they already have most shops', () => {
    const held = line.map((s, i) => ({ ...s, owner: i >= 5 ? 'b' : 'a' }));
    const m = splitShops(held, ['b', 'a']);
    expect(held.every((s) => m.get(s.id) === s.owner)).toBe(true);
  });
  it('keeps shops in one building together and does not count closed shops', () => {
    const wall = [shop('p', 10, 78), shop('q', 10.01, 78), shop('r', 10.01005, 78), shop('t', 10.02, 78)];
    const m = splitShops(wall, ['a', 'b']);
    expect(m.get('q')).toBe(m.get('r'));
    const shut = splitShops([...line.slice(0, 4).map((s) => ({ ...s, open: false })), ...line.slice(4)], ['a', 'b']);
    expect(['a', 'b'].map((b) => line.slice(4).filter((s) => shut.get(s.id) === b).length)).toEqual([3, 3]);
  });
  it('still gives every shop to someone when locations are missing', () => {
    const lost = Array.from({ length: 6 }, (_, i) => shop('n' + i, null, null));
    expect(sizes(splitShops(lost, ['a', 'b']), ['a', 'b'])).toEqual([3, 3]);
    expect(sizes(splitShops([...lost, shop('x', 10, 78)], ['a', 'b', 'c']), ['a', 'b', 'c']).reduce((x, y) => x + y)).toBe(7);
    expect(splitShops([], ['a', 'b']).size).toBe(0);
  });
});
describe('check-in evidence', () => {
  const shop = { lat: 9.9, lng: 78 }, go = (m: number, acc: number) => gpsEvidence({ lat: 9.9 + m / 111_195, lng: 78, accuracy_m: acc }, shop, DEFAULTS.gps_thresholds).result;
  it('applies the thresholds', () => {
    expect([go(74, 50), go(80, 50), go(100, 60), go(140, 60)]).toEqual(['match', 'far', 'weak', 'far']);
    expect(gpsEvidence(null, shop, DEFAULTS.gps_thresholds).result).toBe('no_gps');
    expect(gpsEvidence({ ...shop, accuracy_m: 5 }, { lat: null, lng: null }, DEFAULTS.gps_thresholds).result).toBe('no_outlet_location');
  });
  it('never counts a fake location as proof', () => { expect([evidenceLabel('match', 'match', true), evidenceLabel('not_scanned', 'match', true)]).toEqual(['partial', 'self_reported']); });
  it('labels it', () => { expect([evidenceLabel('match', 'weak'), evidenceLabel('mismatch', 'match'), evidenceLabel('not_scanned', 'far')]).toEqual(['corroborated', 'partial', 'self_reported']); });
});

it('builds at most five checklist items, late promises first', () => {
  const items = checklist({ billing: bills(9, 9, 100, 100, 100, 40), type: 'multi_brand', creditDays: 30, lastBarrier: { text: 'Credit', date: '2026-07-01' },
    commitments: ['2026-07-30', '2026-07-20', '2026-09-01'].map((d, i) => ({ id: 'c' + i, description: 'P' + i, due_date: d })) }, FRI);
  expect(items.map((i) => i.topic)).toEqual(['commitment', 'commitment', 'decline', 'dues', 'order']);
  expect(items[0].prompt).toBe('Follow up: P1');
});
it('turns the last visit remark into a question, without asking the same thing twice', () => {
  const ask = (kind: any, k = [9, 9, 100, 100, 100, 40]) => checklist({ billing: bills(...k), type: 'multi_brand', creditDays: 0, lastBarrier: null, commitments: [], remark: { kind, date: '2026-07-12' } }, FRI);
  expect(ask('margin').map((i) => i.topic)).toEqual(['decline', 'margin', 'display', 'order']);
  expect(ask('display').map((i) => i.prompt)).toEqual(['Go through the drop against the earlier average', 'Check that the display has been put right', 'Take the next order']);
  expect(ask('payment').find((i) => i.topic === 'dues')?.why).toBe('Noted on 12 Jul. The amount owed is not in the data');
  expect(ask('order').at(-1)?.why).toBe('Said on 12 Jul they would order the next week');
  expect(ask('order', [9, 9, 100, 0, 0, 0]).at(-1)?.why).toBe('Said on 12 Jul they would order the next week. No billing since');
});
it('asks about payment only where the shop buys on credit', () => {
  const topics = (creditDays: number | null, b = bills(9, 9, 100, 100, 100, 40)) => checklist({ billing: b, type: 'multi_brand', creditDays, lastBarrier: null, commitments: [] }, FRI).map((i) => i.topic);
  expect(topics(30)).toEqual(['decline', 'display', 'dues', 'order']);
  expect(topics(null)).toContain('dues');
  expect(topics(0)).toEqual(['decline', 'display', 'order']);
  expect(topics(30, bills(0, 0, 0, 0, 0, 0))).toEqual(['display', 'order']);
});

describe('findings from a note', () => {
  const NOTE = 'Credit limit reached so the owner cannot order. We will raise the credit limit request with accounts by Monday. Owner may order 10 units after the limit is raised. Need to check display stock next visit.';
  it('reads the example in the plan', () => {
    expect(templateFindings(NOTE, FRI).map(({ kind, category, text, owner, due_date, certainty }) => [kind, category, text, owner, due_date, certainty])).toEqual([
      ['barrier', 'credit', 'Credit limit reached so the owner cannot order', null, null, 'confirmed'],
      ['distributor_commitment', null, 'Raise the credit limit request with accounts', 'bdm', '2026-08-03', 'confirmed'],
      ['retailer_intent', null, 'May order 10 units after the limit is raised', 'retailer', null, 'tentative'],
      ['required_action', null, 'Check display stock next visit', 'bdm', null, 'confirmed'],
    ]);
  });
  it('sets a date only when the note states one', () => {
    const d = (s: string) => dueDate(s, FRI)?.date ?? null;
    expect([d('by Friday'), d('tomorrow'), d('by 5 August'), d('on Aug 5th'), d('in 3 days'), d('by 2 January')]).toEqual(['2026-08-07', '2026-08-01', '2026-08-05', '2026-08-05', '2026-08-03', '2027-01-02']);
    expect([d('next week'), d('soon'), d('he may order 10 units'), d('on 31 February')]).toEqual([null, null, null, null]);
  });
  it('reads Tamil dates, in Tamil or English letters', () => {
    const d = (s: string) => dueDate(s, FRI)?.date ?? null;
    expect([d('நாளை அனுப்புறேன்'), d('நாளை மறுநாள் வரேன்'), d('திங்கட்கிழமைக்குள் தரேன்'), d('வெள்ளிக்கிழமை ஆர்டர்'), d('5 நாளைக்குள் ரெடி'), d('naalaiku anupuren'), d('5 days la ready')])
      .toEqual(['2026-08-01', '2026-08-02', '2026-08-03', '2026-08-07', '2026-08-05', '2026-08-01', '2026-08-05']);
    expect([d('அடுத்த வாரம்'), d('2 நாள் கழிச்சு பார்க்கலாம்'), d('வெள்ளி நிற போன்')]).toEqual([null, null, null]);
  });
  const finding = (over: object) => ({ findings: [{ kind: 'distributor_commitment' as const, category: null, text: 'Raise the limit', owner: 'bdm' as const, certainty: 'confirmed' as const, source_quote: 'by Monday', ...over }] });
  it('works out dates itself and rejects invented quotes or numbers', () => {
    expect(checkAnswer(finding({}), NOTE, FRI)[0].due_date).toBe('2026-08-03');
    expect(() => checkAnswer(finding({ text: 'Order 25 units' }), NOTE, FRI)).toThrow('number');
    expect(() => checkAnswer(finding({ source_quote: 'by Tuesday' }), NOTE, FRI)).toThrow('quote');
  });
  it('falls back to the template when the model fails or invents', async () => {
    for (const ask of [async () => { throw new Error('timeout'); }, async () => finding({ text: 'Order 25 units' }), async () => ({ nonsense: 1 }) as any]) {
      const r = await extractFindings(NOTE, FRI, { ask });
      expect([r.generated_by, r.drafts.length]).toEqual(['template', 4]);
    }
    expect((await extractFindings(NOTE, FRI, { ask: async () => finding({}) })).generated_by).toBe('agent');
  });
});
