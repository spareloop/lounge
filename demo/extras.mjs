// Extra demo scenes for awkward formats: portrait, square, and an old WMV that
// browsers can't play. Run after demo:media, then rescan (demo:seed does).
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { FILMS } from './catalog.mjs';

const HERE = import.meta.dirname;
const src = id => path.join(HERE, 'state', 'sources', FILMS.find(f => f.id === id).file);
const out = n => path.join(HERE, 'media', 'scenes', n);
const jobs = [
  ['Portrait - Tears of Steel.mp4', 'tos', 300, 'crop=ih*9/16:ih,scale=720:1280', ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac']],
  ['Portrait - Big Buck Bunny.mp4', 'bbb', 120, 'crop=ih*9/16:ih,scale=720:1280', ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac']],
  ['Square - Sintel.mp4', 'sintel', 400, 'crop=ih:ih,scale=720:720', ['-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac']],
  ['Old format - Elephants Dream.wmv', 'ed', 200, 'scale=640:-2', ['-c:v', 'wmv2', '-b:v', '1500k', '-c:a', 'wmav2', '-ac', '2']],
];
for (const [name, film, at, vf, codec] of jobs) {
  if (existsSync(out(name))) continue;
  console.log(name);
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(at), '-t', '50', '-i', src(film), '-vf', vf, ...codec, out(name)], { stdio: 'inherit' });
}
