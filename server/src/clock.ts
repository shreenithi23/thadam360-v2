// The server clock is the record. In demo mode it is shifted by whole days, so
// the business date starts at the last day of the sample data.
const DAY = 86_400_000;
const IST = 5.5 * 3_600_000;
let offsetDays = 0;

export const setOffsetDays = (d: number) => { offsetDays = d; };
export const isDemoClock = () => offsetDays !== 0;
export const now = () => new Date(Date.now() + offsetDays * DAY);
/** A phone sends its own real time; move it onto the same shifted calendar. */
export const fromDevice = (iso: string) => new Date(Date.parse(iso) + offsetDays * DAY);

export const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, 'Z');
export const istDate = (d: Date) => new Date(d.getTime() + IST).toISOString().slice(0, 10);
export const today = () => istDate(now());
export const addDays = (date: string, n: number) => new Date(Date.parse(date + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);
/** A wall-clock time in Asia/Kolkata as a UTC instant. */
export const istInstant = (date: string, hhmm: string) => new Date(`${date}T${hhmm}:00+05:30`);
export const offsetFor = (demoDate: string) => daysBetween(istDate(new Date()), demoDate);
export const shortDate = (date: string) =>
  new Date(date + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
export const monthName = (month: string) =>
  new Date(month + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', timeZone: 'UTC' });
