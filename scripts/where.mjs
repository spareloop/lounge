// Turns a position from a problem report into a place in the source:
//   node scripts/where.mjs 12:3456 [more positions] [--tidy]
// for a report line like "at Xe (<address>/plugin/lounge/javascript:12:3456)". Check out the version in the
// report first (git checkout v1.0.1): the positions only fit the code they came from.
import { SourceMap } from 'node:module';
import * as esbuild from 'esbuild';
import { loungeBuild, PLUGINS, ROOT } from './build.mjs';
import path from 'node:path';

const tidy = process.argv.includes('--tidy');
const plugin = PLUGINS.find(p => p.id === (tidy ? 'lounge-tidy' : 'lounge'));
const out = await esbuild.build({ ...(await loungeBuild(plugin, path.join(ROOT, plugin.dir), true)), outdir: '/nowhere', write: false, sourcemap: 'external' });
const map = new SourceMap(JSON.parse(out.outputFiles.find(f => f.path.endsWith('.js.map')).text));
for (const at of process.argv.slice(2).filter(a => /^\d+:\d+$/.test(a))) {
  const [line, col] = at.split(':').map(Number);
  const e = map.findEntry(line - 1, col - 1);
  console.log(at, '→', e.originalSource ? `${e.originalSource.replace(/^(\.\.\/)+/, '')}:${e.originalLine + 1}:${e.originalColumn + 1}${e.name ? ` (${e.name})` : ''}` : 'not found');
}
