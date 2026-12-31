// Builds the plugins.
//   dist/plugins/<id>/   what Stash loads (the demo Stash mounts dist/plugins)
//   dist/source/         an installable Stash plugin source: index.yml + <id>.zip, and the project's page (site/)
//
// Each plugin has a folder in plugins/ (its .yml, assets, any Python) and,
// optionally, a TypeScript entry in src/ that is bundled to <id>.js + <id>.css.
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import * as esbuild from 'esbuild';

export const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const production = process.env.NODE_ENV === 'production' || process.argv.includes('--production');

export const PLUGINS = [
  { id: 'lounge', name: 'Lounge', dir: 'plugins/lounge', entry: 'src/lounge/index.tsx' },
  { id: 'lounge-tidy', name: 'Lounge Tidy', dir: 'plugins/lounge-tidy', entry: 'src/tidy/index.tsx', requires: ['lounge'] },
];
export const WATCH = ['src', 'plugins', 'site'];

function gitVersion() {
  try {
    return execFileSync('git', ['describe', '--always', '--dirty'], { cwd: ROOT }).toString().trim();
  } catch {
    return 'dev';
  }
}

const pluginVersion = yml => (yml.match(/^version:\s*(.+)$/m) || [, '0.0.0'])[1].trim();

// How a plugin's TypeScript is bundled. scripts/where.mjs uses it too, to find places in a released build.
export const loungeBuild = async (p, dir, minify) => ({
  entryPoints: { [p.id]: path.join(ROOT, p.entry) },
  bundle: true,
  format: 'iife',
  target: ['chrome100', 'firefox100', 'safari15'],
  jsx: 'transform',
  jsxFactory: 'React.createElement',
  jsxFragment: 'React.Fragment',
  minify,
  sourcemap: minify ? false : 'inline',
  legalComments: 'none',
  // Fonts and other assets are served by Stash at /plugin/<id>/assets/.
  external: ['/plugin/*'],
  logLevel: 'warning',
  banner: { js: `/* ${p.name} ${pluginVersion(await readFile(path.join(dir, p.id + '.yml'), 'utf8'))} */` },
});

async function buildPlugin(p) {
  const out = path.join(DIST, 'plugins', p.id);
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await cp(path.join(ROOT, p.dir), out, { recursive: true, filter: src => !/__pycache__|\.pyc$/.test(src) });
  // Lounge Tidy's frames live in plugin-data; Stash serves them through this link (the demo mounts plugins read-only).
  if (p.id === 'lounge-tidy') {
    await mkdir(path.join(out, 'assets'), { recursive: true });
    await symlink('../../../plugin-data/lounge-tidy/frames', path.join(out, 'assets', 'frames'));
  }
  if (p.entry) {
    await esbuild.build({ ...(await loungeBuild(p, out, production)), outdir: out });
  }
  return out;
}

async function packageSource(built) {
  const dir = path.join(DIST, 'source');
  await rm(dir, { recursive: true, force: true });
  // The project's page sits at the same address as the plugin list.
  await cp(path.join(ROOT, 'site'), dir, { recursive: true });
  await cp(path.join(ROOT, 'plugins/lounge/assets/fonts'), path.join(dir, 'fonts'), { recursive: true });
  const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19);
  const git = gitVersion();
  const entries = [];
  for (const { plugin, out } of built) {
    const zip = path.join(dir, plugin.id + '.zip');
    // Without Lounge Tidy's frames link: installers don't all keep links, so Tidy makes it itself when it first runs.
    execFileSync('zip', ['-qr', zip, '.', '-x', 'assets/frames'], { cwd: out });
    const sha256 = createHash('sha256').update(await readFile(zip)).digest('hex');
    const yml = await readFile(path.join(out, plugin.id + '.yml'), 'utf8');
    const lines = [
      `- id: ${plugin.id}`,
      `  name: ${plugin.name}`,
      `  version: ${pluginVersion(yml)}-${git}`,
      `  date: "${stamp}"`,
      `  path: ${plugin.id}.zip`,
      `  sha256: ${sha256}`,
    ];
    if (plugin.requires) lines.push('  requires:', ...plugin.requires.map(r => `    - ${r}`));
    entries.push(lines.join('\n'));
  }
  await writeFile(path.join(dir, 'index.yml'), entries.join('\n') + '\n');
}

export async function build(only) {
  const started = Date.now();
  // A plugin whose folder doesn't exist yet is skipped.
  const list = PLUGINS.filter(p => (!only || only.includes(p.id)) && existsSync(path.join(ROOT, p.dir)));
  const built = [];
  for (const plugin of list) built.push({ plugin, out: await buildPlugin(plugin) });
  await packageSource(built);
  console.log(`built ${list.map(p => p.id).join(', ')} in ${Date.now() - started} ms${production ? ' (production)' : ''}`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  build().catch(e => { console.error(e.message || e); process.exit(1); });
}
