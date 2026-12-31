// Development: build now, rebuild on every change under src/ and plugins/,
// and serve the plugin source like production does.
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { build, ROOT, WATCH } from './build.mjs';
import { serve } from './serve-source.mjs';

await build().catch(e => console.error(e.message || e));
serve();

let running = false;
let again = false;

async function rebuild() {
  if (running) { again = true; return; }
  running = true;
  try { await build(); } catch (e) { console.error(e.message || e); }
  running = false;
  if (again) { again = false; rebuild(); }
}

// Compare modification times rather than use fs.watch: on Linux it loses track of
// files that are replaced (tar, editors that write a new file), and then a stale
// build stays in place without a word.
async function stamp(dir) {
  let out = '';
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out += await stamp(p);
    else out += p + (await stat(p).catch(() => ({ mtimeMs: 0 }))).mtimeMs + ';';
  }
  return out;
}
const snapshot = async () => (await Promise.all(WATCH.map(d => stamp(path.join(ROOT, d))))).join('|');
let last = await snapshot();
console.log(`watching ${WATCH.map(d => d + '/').join(' ')}`);
for (;;) {
  await new Promise(r => setTimeout(r, 700));
  const now = await snapshot();
  if (now !== last) { last = now; await rebuild(); }
}
