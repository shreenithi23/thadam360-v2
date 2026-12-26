// Imports the 4 FieldIQ CSV files (BDMs, Outlets, Billing, Visits) into the database.
// Cleans common data quality issues (casing, town aliases, mixed date formats, blank names, etc.)
// Usage: npm run import -- <folder-with-csvs>
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { iso, istInstant, offsetFor, setOffsetDays } from './clock.ts';
import { openDb } from './db.ts';
import { makePlan } from './plans.ts';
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

function normTown(raw: string): string {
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

const inputDir = process.argv[2] ?? 'data/csv';
if (!existsSync(inputDir)) {
  console.error(`Directory not found: ${inputDir}`);
  console.error('Usage: npm run import -- <folder-with-csvs>');
  process.exit(1);
}

const csvFiles = readdirSync(inputDir).filter((f) => f.toLowerCase().endsWith('.csv')).map((f) => join(inputDir, f));
let bdmRows: Record<string, string>[] = [];
let outletRows: Record<string, string>[] = [];
let billingRows: Record<string, string>[] = [];
let visitRows: Record<string, string>[] = [];

for (const file of csvFiles) {
  const rows = parseCsv(readFileSync(file, 'utf8'));
  if (!rows.length) continue;
  const cols = new Set(Object.keys(rows[0]));
  if (cols.has('BDM Code') && cols.has('Territory')) { bdmRows = rows; console.log(`BDMs:    ${file} (${rows.length} rows)`); }
  else if (cols.has('Outlet Code') && cols.has('Outlet Name')) { outletRows = rows; console.log(`Outlets: ${file} (${rows.length} rows)`); }
  else if (cols.has('Outlet Code') && cols.has('Month')) { billingRows = rows; console.log(`Billing: ${file} (${rows.length} rows)`); }
  else if (cols.has('Visit ID')) { visitRows = rows; console.log(`Visits:  ${file} (${rows.length} rows)`); }
}

if (!bdmRows.length || !outletRows.length) {
  console.error('Could not find BDM and Outlet CSV files in', inputDir);
  process.exit(1);
}

const asOfDate = process.env.AS_OF_DATE ?? '2026-07-31';
const url = process.env.DATABASE_URL;
const dir = process.env.DATA_DIR ?? 'data/pg';

if (!url && existsSync(dir)) {
  rmSync(dir, { recursive: true });
}
const db = await openDb({ url, dir });
if (url) {
  const tables = await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`);
  await db.query(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
}

setOffsetDays(offsetFor(asOfDate));

const stats = {
  bdms: 0,
  outlets: 0,
  outletsMissingName: 0,
  outletsMissingGps: 0,
  outletsClosed: 0,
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

  // 2. Outlets
  const placedByTerritory = new Map<string, { id: string; lat: number; lng: number }[]>();
  const outletTerritory = new Map<string, string>();
  for (const r of outletRows) {
    const code = r['Outlet Code']?.trim().toUpperCase();
    if (!code) continue;
    const id = `out_${code}`;
    const rawName = (r['Outlet Name'] ?? '').trim();
    const name = rawName || `Outlet ${code}`;
    if (!rawName) stats.outletsMissingName++;

    const territory = normTown(r['Town'] ?? '');
    const type = normType(r['Type'] ?? '');
    const status = normStatus(r['Status'] ?? '');
    if (status === 'closed') stats.outletsClosed++;

    const latRaw = r['Latitude'] ? Number(r['Latitude']) : NaN;
    const lngRaw = r['Longitude'] ? Number(r['Longitude']) : NaN;
    const lat = Number.isFinite(latRaw) ? latRaw : null;
    const lng = Number.isFinite(lngRaw) ? lngRaw : null;
    if (lat === null || lng === null) stats.outletsMissingGps++;

    const assignedBdmId = bdmByTerritory.get(territory) ?? null;
    await q.query(
      `INSERT INTO outlets (id, code, name, type, town, territory, lat, lng, assigned_bdm_id, status)
       VALUES ($1,$2,$3,$4,$5,$5,$6,$7,$8,$9) ON CONFLICT (code) DO NOTHING`,
      [id, code, name, type, territory, lat, lng, assignedBdmId, status],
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

  // Flag outlets sharing location (<= 15m) within the same territory
  for (const placed of placedByTerritory.values()) {
    for (const o of placed) {
      const n = placed.filter((p) => p.id !== o.id && metres(o, p) <= 15).length;
      if (n) await q.query('UPDATE outlets SET shares_location_with = $2 WHERE id = $1', [o.id, n]);
    }
  }

  // 3. Billing (rupees -> paise)
  for (const r of billingRows) {
    const code = r['Outlet Code']?.trim().toUpperCase();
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
      const outCode = r['Outlet Code']?.trim().toUpperCase();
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

  // 5. Generate plans for all BDMs as of asOfDate
  for (const b of bdmList) {
    await makePlan(q, { id: b.id, name: b.name, territory: b.territory }, asOfDate);
  }
});

await db.close();
console.log('\nImport complete:', stats);
console.log(`All BDMs can sign in with PIN 1234 (as of ${asOfDate}).`);
