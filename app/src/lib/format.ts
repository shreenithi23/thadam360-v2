// Times come in UTC and are always shown in Asia/Kolkata, whatever the phone is set to.
const IST = 5.5 * 3_600_000, DAY = 86_400_000;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

let offsetDays = 0;
/** The sample data runs on a shifted calendar, so "today" follows the server. */
export const syncClock = (serverTime: string) => { offsetDays = Math.round((Date.parse(serverTime) - Date.now()) / DAY); };
export const today = () => istDate(new Date(Date.now() + offsetDays * DAY).toISOString());
export const istDate = (iso: string) => new Date(Date.parse(iso) + IST).toISOString().slice(0, 10);
export const clock = (iso: string) => new Date(Date.parse(iso) + IST).toISOString().slice(11, 16);
export const addDays = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);
const parts = (d: string) => { const t = new Date(d); return { day: t.getUTCDate(), month: MONTHS[t.getUTCMonth()], week: DAYS[t.getUTCDay()] }; };
export const dayMonth = (d: string) => { const p = parts(d); return `${p.day} ${p.month}`; };
export const shortDay = (d: string) => { const p = parts(d); return `${p.day} ${p.month.slice(0, 3)}`; };
export const longDay = (d: string) => { const p = parts(d); return `${p.week}, ${p.day} ${p.month}`; };
export const monthName = (m: string) => MONTHS[+m.slice(5, 7) - 1];
export const km = (m: number) => (m < 15 ? 'same building' : m < 1000 ? `${m} m` : `${(m / 1000).toFixed(1)} km`);
export const minutes = (s: number | null) => (s === null ? 'Unknown' : s < 60 ? '<1 min' : `${Math.round(s / 60)} min`);
export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;

export const TYPE: Record<string, string> = { multi_brand: 'Multi-brand', single_brand: 'Single-brand', large_format: 'Large format' };
export const KIND: Record<string, string> = { barrier: 'Barrier', distributor_commitment: 'Our promise', retailer_intent: 'Owner may buy', required_action: 'To do' };
export const CATEGORY: Record<string, string> = { stock: 'Stock', credit: 'Credit', margin: 'Margin', competition: 'Competition', pricing: 'Pricing', service: 'Service', other: 'Other' };
export const OWNER: Record<string, string> = { bdm: 'BDM', distributor: 'Distributor', retailer: 'Shop owner', other: 'Someone else' };
export const FACTOR: Record<string, string> = { value: 'Account value', decline: 'Drop in billing', reactivation: 'Stopped buying', commitments: 'Promises due', recency: 'Time since visit' };
export const EXCEPTION: Record<string, string> = {
  no_checkout: 'Never checked out', qr_mismatch: 'Sticker is for a different outlet', outside_territory: 'Outside own territory', clock_skew: 'Phone clock is wrong',
  gps_mock: 'Phone reported a fake location', checkout_far: 'Checked out away from the shop', short_visit: 'Under 2 minutes',
};
export const QR: Record<string, string> = { match: 'Match', mismatch: 'Wrong outlet', revoked: 'Old sticker', unknown_token: 'Not a தடம்360 sticker', not_scanned: 'Not scanned' };
export const LABEL: Record<string, { name: string; tone: 'positive' | 'warning' | 'danger' }> = {
  corroborated: { name: 'Proven', tone: 'positive' }, partial: { name: 'Partly proven', tone: 'warning' }, self_reported: { name: 'Self-reported', tone: 'danger' },
};
export const ACK: Record<string, string> = { pending: 'Waiting for the owner', acknowledged: 'Owner confirmed', disputed: 'Owner disagrees', declined: 'Owner declined', unavailable: 'Owner not there', expired: 'Out of date' };
export function trendTag(o: { trend?: string; average_pct?: number | null }): { label: string; tone: 'danger' | 'warning' | 'positive' | 'neutral' } {
  if (o.trend === 'dormant') return { label: 'Stopped buying', tone: 'danger' };
  if (o.trend === 'declining') return { label: o.average_pct != null && o.average_pct < 0 ? `${-o.average_pct}% below average` : 'Declining', tone: 'warning' };
  if (o.trend === 'growing') return { label: 'Growing', tone: 'positive' };
  return { label: o.trend === 'new' ? 'Never bought' : 'Steady', tone: 'neutral' };
}
export function dueText(c: { due_date: string | null; is_overdue: boolean; status: string }): { text: string; tone: 'danger' | 'brand' | 'neutral' } {
  if (c.status === 'completed' || c.status === 'cancelled') return { text: c.status === 'completed' ? 'Completed' : 'Cancelled', tone: 'neutral' };
  if (!c.due_date) return { text: 'No date set', tone: 'brand' };
  const late = daysBetween(c.due_date, today());
  return late > 0 ? { text: `Due ${shortDay(c.due_date)}, ${plural(late, 'day')} late`, tone: 'danger' } : { text: `Due ${longDay(c.due_date)}`, tone: 'brand' };
}
