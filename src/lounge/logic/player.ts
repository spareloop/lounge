// Player rules. Pure, so they can be tested.
import type { Scene } from '../api/types';
import { playsDirectly } from './source.ts';

export interface StreamInfo { url: string; mime_type?: string | null; label?: string | null }
// converted: Stash is converting it live, so seeking means asking for a new start.
export interface Source { url: string; converted: boolean }
export interface Cue { start: number; end: number; x: number; y: number; w: number; h: number }

const path = (u: string) => u.replace(/^https?:\/\/[^/]+/, '');

export function sources(scene: Pick<Scene, 'id' | 'files'>, streams: StreamInfo[], canPlay: (mime: string) => boolean = () => false): Source[] {
  const out: Source[] = [];
  const f = scene.files[0];
  const hevc = !!f && /^(hevc|h265)$/i.test(f.video_codec || '') && canPlay('video/mp4; codecs="hvc1.1.6.L120.90"');
  if (playsDirectly(f) || hevc) out.push({ url: `/scene/${scene.id}/stream`, converted: false });
  for (const ext of ['mp4', 'webm']) {
    const s = streams.find(x => new RegExp(`/stream\\.${ext}(\\?|$)`).test(x.url) && /resolution=ORIGINAL|^[^?]*$/.test(x.url));
    if (s) out.push({ url: path(s.url), converted: true });
  }
  if (!out.length) out.push({ url: `/scene/${scene.id}/stream`, converted: false });
  return out;
}

export const withStart = (s: Source, at: number): string =>
  s.converted ? s.url + (s.url.includes('?') ? '&' : '?') + 'start=' + Math.floor(at) : s.url;

// Holding a seek key goes faster the longer it's held.
export function seekStep(presses: number, duration: number): number {
  const step = presses < 4 ? 10 : presses < 10 ? 30 : 60;
  return Math.min(step, Math.max(5, Math.round(duration / 20)));
}
export const clampTime = (t: number, duration: number) => Math.max(0, Math.min(t, Math.max(0, duration - 1)));

// Same rule as Stash: within 2% of the end counts as finished.
export const resumeToSave = (t: number, duration: number) => (duration > 0 && t / duration >= 0.98 ? 0 : Math.max(0, t));
export function startTime(resume: number | null | undefined, intro: number, duration: number, restart = false): number {
  if (!restart && resume && resume > 5 && (!duration || resume / duration < 0.98)) return Math.floor(resume);
  return duration && intro >= duration - 2 ? 0 : intro;
}
// Seconds watched between two updates; jumps (seeks) don't count.
export const watched = (prev: number, now: number) => (now > prev && now - prev < 2 ? now - prev : 0);

const secs = (t: string) => t.split(':').reduce((n, p) => n * 60 + Number(p.replace(',', '.')), 0);
export function parseThumbs(vtt: string): Cue[] {
  const out: Cue[] = [];
  const re = /([\d:.]+)\s+-->\s+([\d:.]+)[^\n]*\n[^\n#]*#xywh=(\d+),(\d+),(\d+),(\d+)/g;
  for (let m = re.exec(vtt); m; m = re.exec(vtt)) {
    out.push({ start: secs(m[1]), end: secs(m[2]), x: +m[3], y: +m[4], w: +m[5], h: +m[6] });
  }
  return out;
}
export function cueAt(cues: Cue[], t: number): Cue | null {
  if (!cues.length) return null;
  return cues.find(c => t >= c.start && t < c.end) || (t >= cues[cues.length - 1].end ? cues[cues.length - 1] : cues[0]);
}
