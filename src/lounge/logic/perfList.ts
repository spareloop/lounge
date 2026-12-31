// The Performers page: filters, groups and the little phrases on cards. No browser, no Stash.
export interface PerfFilter {
  lately: boolean;   // not watched in the last LATELY_DAYS (never watched counts)
  unrated: boolean;
  fresh: boolean;    // a scene added in the last FRESH_DAYS
  noPhoto: boolean;
  country: string;   // ISO code, '' = any
  hair: string;      // '' = any
  age: '' | 'u25' | '25' | '30' | '35' | '40';
}
export const NO_FILTER: PerfFilter = { lately: false, unrated: false, fresh: false, noPhoto: false, country: '', hair: '', age: '' };
export const LATELY_DAYS = 60;
export const FRESH_DAYS = 30;
export const AGES: { value: PerfFilter['age']; label: string }[] = [
  { value: '', label: 'Any age' }, { value: 'u25', label: 'Under 25' }, { value: '25', label: '25 to 29' },
  { value: '30', label: '30 to 34' }, { value: '35', label: '35 to 39' }, { value: '40', label: '40 and over' },
];

export const daysAgo = (n: number, now = Date.now()) => new Date(now - n * 86400000).toISOString().replace(/\.\d+Z$/, 'Z');

export const activeFilters = (f: PerfFilter) =>
  [f.lately, f.unrated, f.fresh, f.noPhoto, !!f.country, !!f.hair, !!f.age].filter(Boolean).length;

// Stash's performer_filter for everything except "not watched lately", which is an id list.
export function perfCriteria(f: PerfFilter, fav: boolean, now = Date.now()): Record<string, unknown> | null {
  const c: Record<string, unknown> = {};
  if (fav) c.filter_favorites = true;
  if (f.unrated) c.rating100 = { value: 0, modifier: 'IS_NULL' };
  if (f.fresh) c.scenes_filter = { created_at: { value: daysAgo(FRESH_DAYS, now), modifier: 'GREATER_THAN' } };
  if (f.noPhoto) c.is_missing = 'image';
  if (f.country) c.country = { value: f.country, modifier: 'EQUALS' };
  if (f.hair) c.hair_color = { value: f.hair, modifier: 'EQUALS' };
  if (f.age === 'u25') c.age = { value: 25, modifier: 'LESS_THAN' };
  else if (f.age === '40') c.age = { value: 39, modifier: 'GREATER_THAN' };
  else if (f.age) c.age = { value: Number(f.age), value2: Number(f.age) + 4, modifier: 'BETWEEN' };
  return Object.keys(c).length ? c : null;
}

export function ageOn(birthdate: string | null | undefined, now = Date.now()): number | null {
  if (!birthdate || !/^\d{4}-\d{2}-\d{2}/.test(birthdate)) return null;
  const b = new Date(birthdate + 'T00:00:00Z'), d = new Date(now);
  let a = d.getUTCFullYear() - b.getUTCFullYear();
  if (d.getUTCMonth() < b.getUTCMonth() || (d.getUTCMonth() === b.getUTCMonth() && d.getUTCDate() < b.getUTCDate())) a--;
  return a >= 0 && a < 120 ? a : null;
}
export function ageBand(birthdate: string | null | undefined, now = Date.now()): string | null {
  const a = ageOn(birthdate, now);
  if (a == null) return null;
  return a < 25 ? 'Under 25' : a >= 40 ? '40 and over' : `${a - (a % 5)} to ${a - (a % 5) + 4}`;
}
const BAND_ORDER = ['Under 25', '25 to 29', '30 to 34', '35 to 39', '40 and over'];

export interface Group<T> { key: string; items: T[] }
// Keeps each group in the list's own order; groups by size (ages in age order), unknown last.
export function groupBy<T>(items: T[], keyOf: (t: T) => string | null | undefined, ordered = false, unknown = 'Unknown'): Group<T>[] {
  const map = new Map<string, T[]>();
  for (const it of items) {
    const k = (keyOf(it) || '').trim() || unknown;
    if (!map.has(k)) map.set(k, []);
    map.get(k)!.push(it);
  }
  const groups = [...map].map(([key, list]) => ({ key, items: list }));
  return groups.sort((a, b) => (a.key === unknown ? 1 : 0) - (b.key === unknown ? 1 : 0)
    || (ordered ? BAND_ORDER.indexOf(a.key) - BAND_ORDER.indexOf(b.key) : b.items.length - a.items.length || a.key.localeCompare(b.key)));
}

// The most frequent value per id, from (id, value) pairs (a performer's main studio).
export function mostOf(pairs: [string, string][]): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const [id, v] of pairs) {
    const m = counts.get(id) || new Map<string, number>();
    m.set(v, (m.get(v) || 0) + 1);
    counts.set(id, m);
  }
  const out = new Map<string, string>();
  for (const [id, m] of counts) out.set(id, [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0][0]);
  return out;
}

export function since(iso: string | null | undefined, now = Date.now()): string | null {
  if (!iso) return null;
  const days = Math.floor((now - Date.parse(iso)) / 86400000);
  if (!(days >= 0)) return null;
  if (days === 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.round(days / 7)} weeks ago`;
  if (days < 365 * 2) return `${Math.round(days / 30)} months ago`;
  return `${Math.round(days / 365)} years ago`;
}

// The A to Z rail: the letter a name files under ('#' for anything else).
export const letterOf = (name: string) => {
  const c = (name || '').trim().normalize('NFD').charAt(0).toUpperCase();
  return /[A-Z]/.test(c) ? c : '#';
};
export const LETTERS = ['#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];

// Which way a key moves focus among card rectangles: the nearest in that direction.
export interface Box { left: number; top: number; width: number; height: number }
export function nearest(from: Box, boxes: Box[], dir: 'left' | 'right' | 'up' | 'down'): number {
  const [dx, dy] = dir === 'left' ? [-1, 0] : dir === 'right' ? [1, 0] : dir === 'up' ? [0, -1] : [0, 1];
  const cx = from.left + from.width / 2, cy = from.top + from.height / 2;
  let best = -1, score = Infinity;
  boxes.forEach((b, i) => {
    const x = b.left + b.width / 2 - cx, y = b.top + b.height / 2 - cy;
    const main = x * dx + y * dy;
    if (main <= 4) return;
    const s = main + Math.abs(dx ? y : x) * 2.5;
    if (s < score) { score = s; best = i; }
  });
  return best;
}

// ---------------------------------------------------------- performer of the week
// Monday-based week, as "2026-W50": the same all week, wherever you are in it.
export function weekKey(now = Date.now()): string {
  const d = new Date(now);
  const day = (d.getUTCDay() + 6) % 7; // Monday 0
  const thursday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day + 3));
  const jan4 = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 4));
  const week = 1 + Math.round(((thursday.getTime() - jan4.getTime()) / 86400000 - 3 + ((jan4.getUTCDay() + 6) % 7)) / 7);
  return `${thursday.getUTCFullYear()}-W${String(week).padStart(2, '0')}`;
}
// The first non-empty pool wins (unwatched favourites, then favourites, then anyone); stable all week.
export function pickWeekly(pools: string[][], week: string): string | null {
  const pool = pools.find(p => p.length);
  if (!pool) return null;
  const sorted = [...pool].sort((a, b) => Number(a) - Number(b) || a.localeCompare(b));
  let n = 0x811c9dc5;
  for (const ch of week) n = Math.imul(n ^ ch.charCodeAt(0), 0x01000193);
  return sorted[(n >>> 0) % sorted.length];
}

// ---------------------------------------------------------------------- compare
export interface PerfStats { scenes: number; length: number; plays: number; watched: number; last: string | null; newest: string | null; studio: string | null }
interface StatScene { date?: string | null; created_at?: string | null; play_count?: number | null; play_duration?: number | null; last_played_at?: string | null; files?: { duration?: number | null }[]; studio?: { name: string } | null }
export function perfStats(scenes: StatScene[]): PerfStats {
  const max = (a: string | null, b?: string | null) => (b && (!a || b > a) ? b : a);
  const studios = new Map<string, number>();
  let length = 0, plays = 0, watched = 0, last: string | null = null, newest: string | null = null;
  for (const s of scenes) {
    length += (s.files && s.files[0] && s.files[0].duration) || 0;
    plays += s.play_count || 0;
    watched += s.play_duration || 0;
    last = max(last, s.last_played_at);
    newest = max(newest, s.date || (s.created_at || '').slice(0, 10) || null);
    if (s.studio) studios.set(s.studio.name, (studios.get(s.studio.name) || 0) + 1);
  }
  const studio = [...studios].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0];
  return { scenes: scenes.length, length, plays, watched, last, newest, studio: studio ? studio[0] : null };
}
// Which columns hold the highest value (none when all equal or nothing to compare).
export function best(values: (number | string | null | undefined)[]): Set<number> {
  const known = values.map((v, i) => [v, i] as const).filter(([v]) => v != null && v !== '' && v !== 0);
  if (known.length < 2 && values.length > 1 && known.length === values.length) return new Set();
  if (!known.length) return new Set();
  const top = known.reduce((a, b) => (b[0]! > a[0]! ? b : a))[0];
  const winners = known.filter(([v]) => v === top).map(([, i]) => i);
  return winners.length === values.length ? new Set() : new Set(winners);
}
export const hours = (s: number) => (s < 60 ? '—' : s < 3600 ? `${Math.round(s / 60)} min` : `${(s / 3600).toFixed(s < 36000 ? 1 : 0)} h`);
export const parseIds = (q: string | null) => [...new Set((q || '').split(',').filter(x => /^\d+$/.test(x)))].slice(0, 3);
