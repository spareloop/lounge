// Recommendations from what's been watched. Pure, so it can be tested.
// Signals: shared performers, the same studio, and shared tags. Rare tags count
// for more; a tag on a large share of the library says nothing and counts zero.
import type { Scene } from '../api/types';

export interface TagStats { counts: Record<string, number>; total: number }

const DISLIKED = 40;       // rated two stars or lower
const COMMON_TAG = 0.3;    // tags on more than this share of the library are ignored
const MIN_SCORE = 2;

const disliked = (s: Scene) => s.rating100 != null && s.rating100 <= DISLIKED;

export function tagWeight(id: string, stats: TagStats): number {
  const n = stats.counts[id] || 0;
  if (!n || !stats.total || n / stats.total > COMMON_TAG) return 0;
  return Math.min(3, Math.log(stats.total / n)) * 0.6;
}

// Scenes to recommend from: the latest watched that carry signals and weren't
// disliked, each with a different cast so the rows don't repeat each other.
export function pickSeeds(history: Scene[], max: number): Scene[] {
  const out: Scene[] = [];
  const seen = new Set<string>();
  for (const s of history) {
    if (disliked(s) || !(s.performers.length || s.tags.length)) continue;
    if (s.performers.some(p => seen.has(p.id))) continue;
    s.performers.forEach(p => seen.add(p.id));
    out.push(s);
    if (out.length >= max) break;
  }
  return out;
}

export function score(seed: Scene, c: Scene, stats: TagStats): number {
  const cast = new Set(seed.performers.map(p => p.id));
  const tags = new Set(seed.tags.map(t => t.id));
  let n = Math.min(2, c.performers.filter(p => cast.has(p.id)).length) * 4;
  if (seed.studio && c.studio && seed.studio.id === c.studio.id) n += 2;
  for (const t of c.tags) if (tags.has(t.id)) n += tagWeight(t.id, stats);
  if (n === 0) return 0;
  if (c.rating100 != null) n += (c.rating100 - 60) / 40;
  if (c.play_count) n -= 1.5;
  return n;
}

export function rank(seed: Scene, candidates: Scene[], stats: TagStats, exclude: Set<string>, limit: number): Scene[] {
  const seen = new Set<string>([seed.id]);
  return candidates
    .filter(c => !exclude.has(c.id) && !disliked(c) && !seen.has(c.id) && !!seen.add(c.id))
    .map(c => ({ c, n: score(seed, c, stats) }))
    .filter(x => x.n >= MIN_SCORE)
    .sort((a, b) => b.n - a.n || a.c.id.localeCompare(b.c.id))
    .slice(0, limit)
    .map(x => x.c);
}

// What the row has in common with the scene it came from, in words.
export function reason(seed: Scene, row: Scene[], stats: TagStats): string {
  const names = seed.performers.filter(p => row.some(s => s.performers.some(x => x.id === p.id))).map(p => p.name);
  const studio = seed.studio && row.some(s => s.studio && s.studio.id === seed.studio!.id) ? seed.studio.name : '';
  const tags = seed.tags
    .map(t => ({ t, n: row.filter(s => s.tags.some(x => x.id === t.id)).length * tagWeight(t.id, stats) }))
    .filter(x => x.n > 0).sort((a, b) => b.n - a.n).slice(0, 2).map(x => x.t.name);
  const parts = [...names.slice(0, 2), ...(studio && !names.includes(studio) ? [studio] : []), ...tags].slice(0, 4);
  return parts.length ? 'In common: ' + parts.join(', ') : '';
}

// Performers watched most, recent plays and good ratings counting for more.
export function topPerformers(history: Scene[], max: number): { id: string; name: string }[] {
  const score_ = new Map<string, { id: string; name: string; n: number }>();
  history.forEach((s, i) => {
    if (disliked(s)) return;
    const w = (1 / (1 + i / 10)) * Math.min(3, s.play_count || 1) * (s.rating100 ? s.rating100 / 60 : 1);
    for (const p of s.performers) {
      const e = score_.get(p.id) || { id: p.id, name: p.name, n: 0 };
      e.n += w + (p.favorite ? 0.5 : 0);
      score_.set(p.id, e);
    }
  });
  return [...score_.values()].sort((a, b) => b.n - a.n || a.name.localeCompare(b.name)).slice(0, max).map(({ id, name }) => ({ id, name }));
}
