// Fills demo/media with work-safe sample scenes cut from the Blender Foundation's
// open movies (CC-BY; see demo/README.md), plus image galleries.
//
// Some scenes get a short generated studio intro, some get messy file names and
// some get meaningless ones, so Tidy up has realistic work to do.
//
//   npm run demo:media            ~60 scenes
//   npm run demo:media -- --small ~12 scenes, quick
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { BUMPER, FILMS, STUDIOS, rng, sceneFileName } from './catalog.mjs';

const HERE = import.meta.dirname;
const SOURCES = path.join(HERE, 'state', 'sources');
const MEDIA = path.join(HERE, 'media');
const small = process.argv.includes('--small');
const run = (cmd, args) => execFileSync(cmd, args, { stdio: ['ignore', 'ignore', 'inherit'] });

await mkdir(SOURCES, { recursive: true });
await mkdir(path.join(MEDIA, 'scenes'), { recursive: true });
await mkdir(path.join(MEDIA, 'galleries'), { recursive: true });

for (const film of FILMS) {
  const src = path.join(SOURCES, film.file);
  if (!existsSync(src)) {
    console.log(`downloading ${film.title} (${film.url})`);
    run('curl', ['-fL', '--retry', '3', '-o', src + '.part', film.url]);
    if (film.url.endsWith('.zip')) {
      // Some films are only offered zipped: unpack the single video inside.
      execFileSync('sh', ['-c', 'unzip -p "$1" > "$2" && rm "$1"', 'sh', src + '.part', src], { stdio: 'inherit' });
    } else {
      run('mv', [src + '.part', src]);
    }
  }
}

// Studio intros: 4–7 s title cards, generated once per studio.
const introDir = path.join(SOURCES, 'intros');
await mkdir(introDir, { recursive: true });
for (const studio of [...STUDIOS.filter(s => s.intro), BUMPER]) {
  const out = path.join(introDir, studio.id + '.mp4');
  if (existsSync(out)) continue;
  run('ffmpeg', ['-v', 'error', '-y',
    '-f', 'lavfi', '-i', `color=c=${studio.color}:s=1280x720:d=${studio.intro}:r=25`,
    '-f', 'lavfi', '-i', `anullsrc=r=48000:cl=stereo`,
    '-vf', `drawtext=fontfile=/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf:text='${studio.name}':fontcolor=white:fontsize=72:x=(w-text_w)/2:y=(h-text_h)/2:alpha='if(lt(t,0.8),t/0.8,if(gt(t,${studio.intro}-0.8),(${studio.intro}-t)/0.8,1))'`,
    '-t', String(studio.intro), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '24', '-pix_fmt', 'yuv420p',
    '-c:a', 'aac', '-shortest', out]);
}

const random = rng(7);
const manifest = [];
let n = 0;
for (const film of FILMS) {
  const count = small ? 3 : film.scenes;
  for (let k = 0; k < count; k++) {
    n++;
    const len = Math.round(45 + random() * 150);
    const start = Math.max(5, Math.floor((film.duration - len - 10) * (k + random() * 0.8) / count));
    const studio = STUDIOS[(n + film.studioShift) % STUDIOS.length];
    const name = sceneFileName(film, k, n, random);
    const out = path.join(MEDIA, 'scenes', name);
    // Most of a studio's scenes carry its intro; studios without one sometimes
    // carry the shared site bumper instead (like a site's logo on every upload).
    const introOf = studio.intro && k % 4 !== 3 ? studio : !studio.intro && n % 2 === 0 ? BUMPER : null;
    manifest.push({ file: name, film: film.id, chapter: film.chapters[k % film.chapters.length], k, n,
      studio: studio.id, intro: introOf ? { by: introOf.id, seconds: introOf.intro } : null, start, len });
    if (existsSync(out)) continue;
    const intro = introOf ? path.join(introDir, introOf.id + '.mp4') : null;
    const scale = 'scale=1280:720:force_original_aspect_ratio=decrease,pad=1280:720:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=25';
    const args = ['-v', 'error', '-y'];
    if (intro) args.push('-i', intro);
    args.push('-ss', String(start), '-t', String(len), '-i', path.join(SOURCES, film.file));
    const filter = intro
      ? `[0:v]${scale}[a];[1:v]${scale}[b];[0:a]aresample=48000[x];[1:a]aresample=48000[y];[a][x][b][y]concat=n=2:v=1:a=1[v][au]`
      : `[0:v]${scale}[v];[0:a]aresample=48000[au]`;
    args.push('-filter_complex', filter, '-map', '[v]', '-map', '[au]',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '26', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k',
      '-movflags', '+faststart', out);
    console.log(`scene ${n}: ${name}${introOf ? ` (with ${introOf.name} intro)` : ''}`);
    run('ffmpeg', args);
  }
  // A gallery of stills per film, zipped (Stash treats a zip as a gallery).
  const zip = path.join(MEDIA, 'galleries', film.title + ' stills.zip');
  if (!existsSync(zip)) {
    const tmp = path.join(SOURCES, 'stills-' + film.id);
    await rm(tmp, { recursive: true, force: true });
    await mkdir(tmp, { recursive: true });
    run('ffmpeg', ['-v', 'error', '-y', '-i', path.join(SOURCES, film.file),
      '-vf', `fps=1/${Math.max(10, Math.floor(film.duration / 24))},scale=1280:-2`, '-frames:v', '24',
      '-q:v', '3', path.join(tmp, 'still-%02d.jpg')]);
    run('zip', ['-qj', zip, ...Array.from({ length: 24 }, (_, i) => path.join(tmp, `still-${String(i + 1).padStart(2, '0')}.jpg`)).filter(existsSync)]);
    await rm(tmp, { recursive: true, force: true });
  }
}
await writeFile(path.join(HERE, 'state', 'manifest.json'), JSON.stringify(manifest, null, 1));
console.log(`done: ${n} scenes in demo/media/scenes (manifest in demo/state/manifest.json)`);
