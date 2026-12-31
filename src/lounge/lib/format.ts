import { say } from './say';
import type { Gallery, Scene } from '../api/types';

export const today = () => new Date().toISOString().slice(0, 10);

export function hash(str: string) {
  let x = 2166136261;
  for (let i = 0; i < str.length; i++) { x ^= str.charCodeAt(i); x = Math.imul(x, 16777619); }
  return x >>> 0;
}
// Same shuffle all day; changes at midnight.
export const daySeed = () => hash(today()) % 100000000;

export function fmtDuration(sec?: number | null) {
  if (!sec) return '';
  const s = Math.round(sec);
  const hr = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return (hr ? hr + ':' + String(m).padStart(2, '0') : m) + ':' + String(r).padStart(2, '0');
}

export function fmtDate(d?: string | null) {
  if (!d) return '';
  const dt = new Date(d.length === 10 ? d + 'T00:00:00' : d);
  return isNaN(+dt) ? '' : dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function resLabel(f?: { width: number; height: number } | null) {
  if (!f || !f.height) return '';
  const p = Math.min(f.width || f.height, f.height);
  if (p >= 2100) return '4K';
  if (p >= 1400) return '1440p';
  if (p >= 1000) return '1080p';
  if (p >= 700) return '720p';
  return p + 'p';
}

export function age(birthdate?: string | null) {
  if (!birthdate) return null;
  const b = new Date(birthdate + 'T00:00:00');
  if (isNaN(+b)) return null;
  const n = new Date();
  return n.getFullYear() - b.getFullYear() - (n < new Date(n.getFullYear(), b.getMonth(), b.getDate()) ? 1 : 0);
}

export const agoText = (unixSeconds: number) => {
  const m = Math.round((Date.now() / 1000 - unixSeconds) / 60);
  return m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.round(m / 60) + ' h ago' : Math.round(m / 1440) + ' d ago';
};

const stripExt = (s: string) => s.replace(/\.[a-z0-9]{2,4}$/i, '');
// After dark swaps in its own titles (lib/afterDark sets this).
let titleHook: ((s: Scene) => string | null) | null = null;
export const setTitleHook = (f: (s: Scene) => string | null) => { titleHook = f; };
export const sceneTitle = (s: Scene) => (titleHook && titleHook(s)) || s.title || (s.files[0] ? stripExt(s.files[0].basename) : say('Untitled scene'));
export const galleryTitle = (g: Gallery) => g.title || (g.files[0] ? stripExt(g.files[0].basename)
  : g.folder ? g.folder.path.split('/').pop() || 'Untitled gallery' : 'Untitled gallery');

// Performer names, skipping one named like the studio (solo creators' own channels).
export function castLine(s: Scene, max = 2) {
  const names = s.performers.map(p => p.name).filter(n => !s.studio || n !== s.studio.name);
  return names.length > max ? names.slice(0, max).join(', ') + ' +' + (names.length - max) : names.join(', ');
}

// Stash returns absolute URLs built from the request host; keep only the path
// so a stored URL works from every device.
export const localPath = (u: string) => {
  try { const x = new URL(u, location.origin); return x.pathname + x.search; } catch { return u; }
};
export const isDefaultImage = (u?: string | null) => !u || /[?&]default=true/.test(u);

export const titleSize = (t: string) => (t.length > 70 ? 'is-long' : t.length > 38 ? 'is-medium' : 'is-short');
export const isLongName = (t: string) => t.length > 22 || Math.max(...t.split(/\s+/).map(w => w.length)) > 9;
export const plural = (n: number, one: string, many = one + 's') => `${n} ${say(n === 1 ? one : many)}`;
