// Imports the 4 supplied CSV files (BDMs, Outlets, Billing, Visits) into the database.
// Cleans common data quality issues (casing, town aliases, mixed date formats, blank names, etc.)
// Used by the first server start, `npm run reset`, and `npm run import -- <folder-with-csvs>`.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { iso, istInstant, offsetFor, setOffsetDays } from './clock.ts';
import type { Db } from './db.ts';
import { makePlan, shareOutlets } from './plans.ts';
import { DEFAULTS, metres } from './rules.ts';
import { demoToken } from './seed.ts';
import { hashPin, newId, sha256 } from './util.ts';

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { cur += '"'; i++; }
      else inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      out.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseCsv(text: string): Record<string, string>[] {
  const lines = text.replace(/^\uFEFF/, '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (!lines.length) return [];
  const headers = parseCsvLine(lines[0]);
  return lines.slice(1).map((line) => {
    const cols = parseCsvLine(line);
    const row: Record<string, string> = {};
    headers.forEach((h, i) => { row[h] = (cols[i] ?? '').trim(); });
    return row;
  });
}

const TOWN_ALIASES: Record<string, string> = {
  madras: 'Chennai', chennai: 'Chennai',
  mdu: 'Madurai', madurai: 'Madurai',
  cbe: 'Coimbatore', coimbatore: 'Coimbatore',
  tiruchirappalli: 'Trichy', trichy: 'Trichy',
  tiruppur: 'Tirupur', tirupur: 'Tirupur',
  tanjore: 'Thanjavur', thanjavur: 'Thanjavur',
  nellai: 'Tirunelveli', tirunelveli: 'Tirunelveli',
  dindigul: 'Dindigul',
  erode: 'Erode',
  salem: 'Salem',
  karur: 'Karur',
  vellore: 'Vellore',
};

export function normTown(raw: string): string {
  const key = raw.trim().toLowerCase();
  return TOWN_ALIASES[key] ?? (raw.trim() ? raw.trim()[0].toUpperCase() + raw.trim().slice(1).toLowerCase() : 'Unknown');
}

function normType(raw: string): 'multi_brand' | 'single_brand' | 'large_format' {
  const k = raw.trim().toLowerCase();
  if (k.includes('specialist')) return 'single_brand';
  if (k.includes('premium') || k.includes('multi-yard') || k.includes('large')) return 'large_format';
  return 'multi_brand';
}

function normStatus(raw: string): 'active' | 'closed' {
  const k = raw.trim().toLowerCase();
  if (k === 'inactive' || k === 'closed') return 'closed';
  return 'active';
}

/** Two rows are one shop only when all of this agrees. A shared name, or a shared wall, is not enough. */
const sameShop = (r: Record<string, string>) => {
  const plain = (s = '') => s.trim().replace(/\s+/g, ' ').toLowerCase();
  const name = plain(r['Outlet Name']).replace(/\s*-\s*branch$/, ''), owner = plain(r['Owner Name']);
  if (!name || !owner || !r['Onboarded']) return null;
  return JSON.stringify([name, normTown(r['Town'] ?? ''), owner, r['Onboarded'], r['Latitude'], r['Longitude']]);
};

const MONTHS: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6,
  jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

function parseDate(raw: string): string | null {
  const s = raw.trim();
  if (!s) return null;
  let m: RegExpMatchArray | null;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return s;
  if ((m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/))) {
    return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  if ((m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{2,4})$/))) {
    const mon = MONTHS[m[2].toLowerCase()];
    if (!mon) return null;
    const yr = m[3].length === 2 ? `20${m[3]}` : m[3];
    return `${yr}-${String(mon).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

/** The four files as supplied. The same path works from src/ and from the built dist/. */
export const SUPPLIED_DIR = fileURLToPath(new URL('../seed/', import.meta.url));
export const SUPPLIED_AS_OF = '2026-07-31';

// Each file is recognised by columns no other file has. "Outlet Code" and "Outlet Name"
// are in both the outlet master and the visit log, so they can't tell those two apart.
const SIGNATURES = {
  bdms: ['BDM Code', 'Name', 'Territory'],
  outlets: ['Outlet Code', 'Town', 'Status'],
  billing: ['Outlet Code', 'Month', 'Value'],
  visits: ['Visit ID', 'BDM Code', 'Visit Date'],
};
type Kind = keyof typeof SIGNATURES;
type Files = Record<Kind, Record<string, string>[]>;

/** Reads the folder, or throws if any of the four files is missing, empty or there twice. */
export function readFiles(dir: string): Files {
  if (!existsSync(dir)) throw new Error(`Folder not found: ${dir}`);
  const found: Partial<Files> = {};
  for (const name of readdirSync(dir).filter((f) => f.toLowerCase().endsWith('.csv')).sort()) {
    const rows = parseCsv(readFileSync(join(dir, name), 'utf8'));
    if (!rows.length) continue;
    const kinds = (Object.keys(SIGNATURES) as Kind[]).filter((k) => SIGNATURES[k].every((c) => c in rows[0]));
    if (kinds.length > 1) throw new Error(`${name} could be ${kinds.join(' or ')}`);
    if (!kinds.length) continue;
    if (found[kinds[0]]) throw new Error(`${name} is a second ${kinds[0]} file`);
    found[kinds[0]] = rows;
  }
  const missing = (Object.keys(SIGNATURES) as Kind[]).filter((k) => !found[k]);
  if (missing.length) throw new Error(`No ${missing.join(', ')} file in ${dir}`);
  return found as Files;
}

/** "30", "30 days", "COD" or blank. Blank stays unknown, because it is not the same as no credit. */
const creditDays = (raw = '') => (/^cod$/i.test(raw.trim()) ? 0 : /^\d+/.test(raw.trim()) ? parseInt(raw, 10) : null);

/** Loads the four files into an empty database, all or nothing. */
export async function importCsv(db: Db, dir = SUPPLIED_DIR, asOfDate = SUPPLIED_AS_OF) {
  const { bdms: bdmRows, outlets: outletRows, billing: billingRows, visits: visitRows } = readFiles(dir);
  setOffsetDays(offsetFor(asOfDate));

  const stats = {
    bdms: 0,
    outlets: 0,
    outletsMissingName: 0,
    outletsMissingGps: 0,
    outletsMerged: 0,
    outletsClosed: 0,
    statusOverruled: 0,
    billing: 0,
    visits: 0,
    visitsFlagged: 0,
  };

  await db.tx(async (q) => {
    // Keep demo mode on so sample stickers & "Pretend I'm there" continue to work cleanly.
    const configRows = {
      ...DEFAULTS,
      plan_settings: DEFAULTS.plan_settings,
      as_of_date: asOfDate,
      demo: { on: true, offset_days: offsetFor(asOfDate) },
    };
    for (const [k, v] of Object.entries(configRows)) {
      await q.query('INSERT INTO config (key, value) VALUES ($1,$2) ON CONFLICT (key) DO UPDATE SET value = $2', [k, JSON.stringify(v)]);
    }

    // 1. BDMs
    const pin = hashPin('1234');
    const bdmByTerritory = new Map<string, string>();
    const bdmTerritoryById = new Map<string, string>();
    const bdmList: { id: string; code: string; name: string; territory: string }[] = [];
    for (const r of bdmRows) {
      const code = r['BDM Code']?.trim().toUpperCase();
      if (!code) continue;
      const id = `bdm_${code}`;
      const territory = normTown(r['Territory'] ?? '');
      const name = r['Name']?.trim() || code;
      await q.query(
        'INSERT INTO bdms (id, code, name, territory, pin_hash) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (code) DO NOTHING',
        [id, code, name, territory, pin],
      );
      bdmByTerritory.set(territory, id);
      bdmTerritoryById.set(id, territory);
      bdmList.push({ id, code, name, territory });
      stats.bdms++;
    }

    // 2. Outlets. The first row of a shop is kept, and later rows for the same shop point to it.
    const keptFor = new Map<string, string>(), alsoListed = new Map<string, { code: string; name: string }[]>(), firstOf = new Map<string, string>(), credit = new Map<string, number | null>();
    for (const r of outletRows) {
      const code = r['Outlet Code'].trim().toUpperCase(), key = sameShop(r), first = key && firstOf.get(key);
      if (first) {
        keptFor.set(code, first);
        alsoListed.set(first, [...(alsoListed.get(first) ?? []), { code, name: r['Outlet Name'].trim() }]);
      } else if (key) firstOf.set(key, code);
      credit.set(first ?? code, credit.get(first ?? code) ?? creditDays(r['Credit Days']));
    }
    const kept = (raw?: string) => { const c = raw?.trim().toUpperCase(); return c && (keptFor.get(c) ?? c); };
    const latestMonth = asOfDate.slice(0, 7);
    const billingNow = new Set(billingRows.filter((r) => r['Month'].trim() === latestMonth && Number(r['Value']) > 0).map((r) => kept(r['Outlet Code'])));

    const placedByTerritory = new Map<string, { id: string; lat: number; lng: number }[]>();
    const outletTerritory = new Map<string, string>();
    for (const r of outletRows) {
      const code = r['Outlet Code']?.trim().toUpperCase();
      if (!code) continue;
      if (keptFor.has(code)) { stats.outletsMerged++; continue; }
      const id = `out_${code}`;
      const rawName = (r['Outlet Name'] ?? '').trim();
      const name = rawName || `Outlet ${code}`;
      if (!rawName) stats.outletsMissingName++;

      const territory = normTown(r['Town'] ?? '');
      const type = normType(r['Type'] ?? '');
      // A shop that is billing this month is open, whatever the status column says.
      const overruled = normStatus(r['Status'] ?? '') === 'closed' && billingNow.has(code) ? r['Status'].trim() : null;
      const status = overruled ? 'active' : normStatus(r['Status'] ?? '');
      if (overruled) stats.statusOverruled++;
      if (status === 'closed') stats.outletsClosed++;

      const latRaw = r['Latitude'] ? Number(r['Latitude']) : NaN;
      const lngRaw = r['Longitude'] ? Number(r['Longitude']) : NaN;
      const lat = Number.isFinite(latRaw) ? latRaw : null;
      const lng = Number.isFinite(lngRaw) ? lngRaw : null;
      if (lat === null || lng === null) stats.outletsMissingGps++;

      const assignedBdmId = bdmByTerritory.get(territory) ?? null;
      await q.query(
        `INSERT INTO outlets (id, code, name, type, town, territory, lat, lng, assigned_bdm_id, status, also_listed_as, overruled_status, credit_days)
         VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (code) DO NOTHING`,
        [id, code, name, type, territory, lat, lng, assignedBdmId, status, JSON.stringify(alsoListed.get(code) ?? []), overruled, credit.get(code) ?? null],
      );
      await q.query(
        'INSERT INTO outlet_qr_tokens (id, outlet_id, token_hash, issued_at) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING',
        [newId('qrt'), id, sha256(demoToken(code)), '2026-05-01T04:00:00Z'],
      );
      outletTerritory.set(id, territory);
      if (lat !== null && lng !== null) {
        const arr = placedByTerritory.get(territory) ?? [];
        arr.push({ id, lat, lng });
        placedByTerritory.set(territory, arr);
      }
      stats.outlets++;
    }

    // A town with more than one BDM is split between them.
    for (const t of new Set(bdmList.map((b) => b.territory))) if (bdmList.filter((b) => b.territory === t).length > 1) await shareOutlets(q, t);

    // Flag outlets sharing location (<= 15m) within the same territory
    for (const placed of placedByTerritory.values()) {
      for (const o of placed) {
        const n = placed.filter((p) => p.id !== o.id && metres(o, p) <= 15).length;
        if (n) await q.query('UPDATE outlets SET shares_location_with = $2 WHERE id = $1', [o.id, n]);
      }
    }

    // 3. Billing (rupees -> paise)
    for (const r of billingRows) {
      const code = kept(r['Outlet Code']);
      const month = r['Month']?.trim();
      if (!code || !month || !/^\d{4}-\d{2}$/.test(month)) continue;
      const outletId = `out_${code}`;
      if (!outletTerritory.has(outletId)) continue;
      const valueRupees = Math.max(0, Math.round(Number(r['Value'] || 0)));
      if (!Number.isFinite(valueRupees)) continue;
      await q.query(
        `INSERT INTO billing_monthly (outlet_id, month, amount_paise) VALUES ($1,$2,$3)
         ON CONFLICT (outlet_id, month) DO UPDATE SET amount_paise = billing_monthly.amount_paise + EXCLUDED.amount_paise`,
        [outletId, month, valueRupees * 100],
      );
      stats.billing++;
    }

    // 4. Legacy Visits
    const visitBatchSize = 250;
    for (let i = 0; i < visitRows.length; i += visitBatchSize) {
      const batch = visitRows.slice(i, i + visitBatchSize);
      const values: any[] = [];
      const placeholders: string[] = [];
      let p = 1;
      for (const r of batch) {
        const vid = r['Visit ID']?.trim() || newId('leg');
        const bdmCode = r['BDM Code']?.trim().toUpperCase();
        const bdmId = bdmCode ? `bdm_${bdmCode}` : null;
        const outCode = kept(r['Outlet Code']);
        const outletId = outCode ? `out_${outCode}` : null;
        const d = parseDate(r['Visit Date'] ?? '');
        const checkIn = (r['Check In'] ?? '').trim();
        const durRaw = (r['Duration (mins)'] ?? '').trim();
        const dur = durRaw ? Number(durRaw) : NaN;
        const purpose = (r['Purpose'] ?? '').trim();
        const remarks = (r['Remarks'] ?? '').trim();

        let visitedAt: string | null = null;
        if (d) {
          const hm = /^\d{1,2}:\d{2}$/.test(checkIn) ? checkIn : '10:00';
          visitedAt = iso(istInstant(d, hm));
        }

        const flags: string[] = [];
        if (!d || !checkIn || !Number.isFinite(dur) || !(r['Outlet Name'] ?? '').trim()) flags.push('incomplete_record');
        if (bdmId && outletId && bdmTerritoryById.get(bdmId) && outletTerritory.get(outletId) && bdmTerritoryById.get(bdmId) !== outletTerritory.get(outletId)) {
          flags.push('territory_mismatch');
        }
        if (/^\d{1,2}:\d{2}$/.test(checkIn)) {
          const hr = Number(checkIn.split(':')[0]);
          if (hr < 8 || hr >= 21) flags.push('odd_hours');
        }
        if (Number.isFinite(dur) && dur < 10) flags.push('short_visit');
        if (flags.length) stats.visitsFlagged++;

        const notes = [purpose, remarks].filter(Boolean).join(' — ') || null;
        values.push(vid, outletId, bdmId, visitedAt, notes, flags);
        placeholders.push(`($${p},$${p + 1},$${p + 2},$${p + 3},$${p + 4},$${p + 5})`);
        p += 6;
        stats.visits++;
      }
      if (placeholders.length) {
        await q.query(
          `INSERT INTO legacy_visits (id, outlet_id, bdm_id, visited_at, notes, anomaly_flags) VALUES ${placeholders.join(',')}
           ON CONFLICT (id) DO NOTHING`,
          values,
        );
      }
    }

    // Every row must land. A file read as the wrong kind shows up here instead of passing quietly.
    for (const [table, rows] of [['bdms', bdmRows.length], ['outlets', outletRows.length - keptFor.size], ['legacy_visits', visitRows.length]] as const) {
      const [{ n }] = await q.query(`SELECT count(*) AS n FROM ${table}`);
      if (Number(n) !== rows) throw new Error(`${table}: the file has ${rows} but ${n} were loaded`);
    }
    // Merged shops add up into fewer billing rows, so billing is checked by its total.
    const billed = billingRows.reduce((s, r) => s + Math.max(0, Math.round(Number(r['Value'] || 0))), 0);
    const [{ total }] = await q.query('SELECT COALESCE(sum(amount_paise), 0) / 100 AS total FROM billing_monthly');
    if (Number(total) !== billed) throw new Error(`billing: the file adds up to ₹${billed} but ₹${total} was loaded`);

    // 5. Generate plans for all BDMs as of asOfDate
    for (const b of bdmList) {
      await makePlan(q, { id: b.id, name: b.name, territory: b.territory }, asOfDate);
    }
  });

  return stats;
}
