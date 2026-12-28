// Replaces everything in a sample-data database with the CSV files.
//   npm run reset                      the supplied files in seed/
//   npm run import -- <folder>         the same four files from another folder
// It refuses to touch a database that is not sample data.
import { openDb, stopIfInUse } from './db.ts';
import { exampleVisits } from './examples.ts';
import { importCsv, readFiles, SUPPLIED_AS_OF, SUPPLIED_DIR } from './import-csv.ts';

const own = process.argv[2], dir = own ?? SUPPLIED_DIR, asOf = process.env.AS_OF_DATE ?? SUPPLIED_AS_OF;
readFiles(dir); // Stop on a bad folder before anything is deleted.

const db = await openDb({ url: process.env.DATABASE_URL, dir: process.env.DATA_DIR ?? 'data/pg' }).catch(stopIfInUse);
const [m] = await db.query(`SELECT value FROM config WHERE key = 'demo'`);
const [{ n }] = await db.query('SELECT count(*) AS n FROM outlets');
if (!m?.value.on && n > 0) { console.error('This database is not sample data, so nothing was changed.'); await db.close(); process.exit(1); }
const tables = await db.query(`SELECT tablename FROM pg_tables WHERE schemaname = 'public'`);
await db.query(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(', ')} CASCADE`);
console.log('Loaded', await importCsv(db, dir, asOf));
if (!own) await exampleVisits(db);
await db.close();
console.log(`Every BDM signs in with PIN 1234. The business date starts at ${asOf}.`);
