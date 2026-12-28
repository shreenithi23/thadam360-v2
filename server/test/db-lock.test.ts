import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { DbInUse, openDb } from '../src/db.ts';

let root: string;
beforeEach(() => { root = mkdtempSync(join(tmpdir(), 'lock-')); });
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('a database folder opens once at a time, and again after it is closed', async () => {
  const dir = join(root, 'pg');
  const first = await openDb({ dir });
  await first.query(`INSERT INTO config (key, value) VALUES ('kept', '1')`);
  await expect(openDb({ dir })).rejects.toBeInstanceOf(DbInUse);
  const other = await openDb({ dir: join(root, 'other') });
  await other.close();
  await first.close();
  const again = await openDb({ dir });
  expect(await again.query(`SELECT key FROM config`)).toEqual([{ key: 'kept' }]);
  await again.close();
}, 30_000);

test('a crashed app does not leave the folder locked', async () => {
  const dir = join(root, 'pg');
  const code = `import(${JSON.stringify(new URL('../src/db.ts', import.meta.url).href)}).then(async (m) => { await m.openDb({ dir: ${JSON.stringify(dir)} }); console.log('open'); setInterval(() => {}, 1000); })`;
  const child = spawn(process.execPath, ['--import', 'tsx', '-e', code], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => child.stdout.once('data', r));
  await expect(openDb({ dir })).rejects.toBeInstanceOf(DbInUse);
  const gone = new Promise((r) => child.once('exit', r));
  child.kill('SIGKILL');
  await gone;
  await (await openDb({ dir })).close();
}, 30_000);
