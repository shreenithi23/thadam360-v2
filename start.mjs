// One command for a clean machine: installs what is missing, builds the web app,
// then serves the app and the API together on http://localhost:4000.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const at = (p) => fileURLToPath(new URL(p, import.meta.url));
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 9)) {
  console.error(`This needs Node.js 22.9 or newer. You have ${process.versions.node}. Get it at https://nodejs.org`);
  process.exit(1);
}
function run(step, cwd, args, env = {}) {
  console.log(`\n> ${step}`);
  const r = spawnSync('npm', args, { cwd: at(cwd), stdio: 'inherit', shell: process.platform === 'win32', env: { ...process.env, ...env } });
  if (r.status !== 0) { console.error(`\nStopped: "${step}" failed.`); process.exit(r.status ?? 1); }
}

for (const part of ['server', 'app']) {
  if (!existsSync(at(`${part}/node_modules`))) run(`Installing the ${part} (first run only)`, part, ['ci', '--no-audit', '--no-fund']);
}
run('Building the web app', 'app', ['exec', '--', 'expo', 'export', '--platform', 'web', '--output-dir', '../.web'],
  { EXPO_PUBLIC_API_URL: 'same-origin', EXPO_NO_TELEMETRY: '1', CI: '1' });
run('Starting the server', 'server', ['start']);
