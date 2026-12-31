// Queries behind the Performers page: filters that Stash can't do in one go, card facts, shelves.
import { useEffect, useRef, useState } from '../../react';
import { gql, items, performerFilter, q } from '../../api/gql';
import type { Performer, Scene } from '../../api/types';
import { daysAgo, LATELY_DAYS, mostOf } from '../../logic/perfList';

type Ids = { performers: { id: string }[] }[];
const sceneRows = (filter: Record<string, unknown>, fields: string, perPage: number, sort = 'created_at') =>
  gql<{ findScenes: { scenes: any[] } }>(`query($f: SceneFilterType) {
    findScenes(scene_filter: $f, filter: { per_page: ${perPage}, sort: "${sort}", direction: DESC }) { scenes { ${fields} } } }`, { f: filter })
    .then(d => d.findScenes.scenes);

// Performers in a scene played in the last `days` days.
export async function watchedWithin(days = LATELY_DAYS): Promise<Set<string>> {
  const rows: Ids = await sceneRows({ last_played_at: { value: daysAgo(days), modifier: 'GREATER_THAN' } }, 'performers { id }', -1, 'last_played_at');
  return new Set(rows.flatMap(s => s.performers.map(p => p.id)));
}

export async function performerIds(criteria: Record<string, unknown> | null): Promise<string[]> {
  const d = await gql<{ findPerformers: { performers: { id: string }[] } }>(
    'query($c: PerformerFilterType) { findPerformers(performer_filter: $c, filter: { per_page: -1 }) { performers { id } } }', { c: criteria });
  return d.findPerformers.performers.map(p => p.id);
}

// "Not watched lately": everyone matching the other filters minus those watched recently.
// (Stash's NOT on a scene filter matches everyone, so it can't do this itself.)
export async function notWatchedLately(criteria: Record<string, unknown> | null): Promise<string[]> {
  const [all, recent] = await Promise.all([performerIds(criteria), watchedWithin()]);
  return all.filter(id => !recent.has(id));
}

export interface Facets { total: number; countries: [string, number][]; hairs: [string, number][]; letters: Set<string> }
export async function facets(letterOf: (n: string) => string): Promise<Facets> {
  const d = await gql<{ findPerformers: { count: number; performers: Pick<Performer, 'name' | 'country' | 'hair_color'>[] } }>(
    '{ findPerformers(filter: { per_page: -1 }) { count performers { name country hair_color } } }');
  const tally = (vals: (string | null | undefined)[]) => {
    const m = new Map<string, number>();
    for (const v of vals) if (v && v.trim()) m.set(v.trim(), (m.get(v.trim()) || 0) + 1);
    return [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  };
  const list = d.findPerformers.performers;
  return { total: d.findPerformers.count, countries: tally(list.map(p => p.country)), hairs: tally(list.map(p => p.hair_color)),
    letters: new Set(list.map(p => letterOf(p.name))) };
}

// Since when "new" counts on cards: the visit before this browsing session.
const VISIT = 'lounge.perfVisit';
export function visitSince(): string {
  try {
    let s = sessionStorage.getItem(VISIT);
    if (!s) {
      s = localStorage.getItem(VISIT) || daysAgo(14);
      sessionStorage.setItem(VISIT, s);
      localStorage.setItem(VISIT, new Date().toISOString());
    }
    return s;
  } catch {
    return daysAgo(14);
  }
}

export interface CardFacts { watched: string | null; fresh: number }
export async function cardFacts(ids: string[], since: string): Promise<Map<string, CardFacts>> {
  const out = new Map<string, CardFacts>(ids.map(id => [id, { watched: null, fresh: 0 }]));
  if (!ids.length) return out;
  const mine = { performers: { value: ids, modifier: 'INCLUDES' } };
  const [played, fresh] = await Promise.all([
    sceneRows({ ...mine, last_played_at: { value: '1970-01-01T00:00:00Z', modifier: 'GREATER_THAN' } }, 'last_played_at performers { id }', 3000, 'last_played_at'),
    sceneRows({ ...mine, created_at: { value: since, modifier: 'GREATER_THAN' } }, 'performers { id }', 3000),
  ]);
  for (const s of played) for (const p of s.performers) { const f = out.get(p.id); if (f && !f.watched) f.watched = s.last_played_at; }
  for (const s of fresh) for (const p of s.performers) { const f = out.get(p.id); if (f) f.fresh++; }
  return out;
}

// Facts for a list that grows: each performer is asked about once, in small batches.
export function useCardFacts(ids: string[], since: string): Map<string, CardFacts> {
  const known = useRef({ since, asked: new Set<string>(), facts: new Map<string, CardFacts>() });
  const [, force] = useState(0);
  useEffect(() => {
    if (known.current.since !== since) known.current = { since, asked: new Set(), facts: new Map() };
    const k = known.current;
    const fresh = ids.filter(id => !k.asked.has(id));
    for (let i = 0; i < fresh.length; i += 100) {
      const batch = fresh.slice(i, i + 100);
      batch.forEach(id => k.asked.add(id));
      cardFacts(batch, since).then(m => { m.forEach((v, id) => k.facts.set(id, v)); force(n => n + 1); }, () => batch.forEach(id => k.asked.delete(id)));
    }
  }, [ids, since]);
  return known.current.facts;
}

// How many come before a letter when sorted by name (so a jump can start there).
export async function countBefore(letter: string, term: string, criteria: Record<string, unknown> | null, ids: string[] | null): Promise<number> {
  if (letter === '#') return 0;
  const l = letter.toLowerCase();
  const name = { value: `^[^${letter}-Z${l}-z\\x{80}-\\x{10ffff}]`, modifier: 'MATCHES_REGEX' };
  return (await q.performers({ q: term || undefined, per_page: 1 }, { ...(criteria || {}), name }, ids || undefined)).count;
}

// Each performer's main studio: where most of their scenes are from.
export async function mainStudios(): Promise<Map<string, string>> {
  const rows: { studio: { name: string } | null; performers: { id: string }[] }[] = await sceneRows({}, 'studio { name } performers { id }', -1);
  return mostOf(rows.flatMap(s => (s.studio ? s.performers.map(p => [p.id, s.studio!.name] as [string, string]) : [])));
}

// Most watched in the last 30 days: performers by how many of their scenes were played.
export async function watchedThisMonth(): Promise<string[]> {
  const rows: Ids = await sceneRows({ last_played_at: { value: daysAgo(30), modifier: 'GREATER_THAN' } }, 'performers { id }', 3000, 'last_played_at');
  const n = new Map<string, number>();
  for (const s of rows) for (const p of s.performers) n.set(p.id, (n.get(p.id) || 0) + 1);
  return [...n].sort((a, b) => b[1] - a[1]).map(([id]) => id);
}

export const randomScenes = (pid: string, n = 20): Promise<Scene[]> =>
  items(q.scenes({ per_page: n, sort: 'random_' + Math.floor(Math.random() * 1e8) }, performerFilter(pid)));

// A performer for "Surprise me": one with scenes you haven't watched lately, if there is one.
export async function surprisePerformer(): Promise<string | null> {
  const [pool, recent] = await Promise.all([
    items(q.performers({ per_page: 40, sort: 'random_' + Math.floor(Math.random() * 1e8) }, { scene_count: { value: 0, modifier: 'GREATER_THAN' } })),
    watchedWithin().catch(() => new Set<string>()),
  ]);
  const pick = pool.find(p => !recent.has(p.id)) || pool[0];
  return pick ? pick.id : null;
}

// Performer of the week: a favourite you haven't watched in 30 days, else any favourite, else anyone with scenes.
export async function performerOfWeek(week: string, pick: (pools: string[][], w: string) => string | null): Promise<Performer | null> {
  const [favs, recent, anyone] = await Promise.all([
    performerIds({ filter_favorites: true }), watchedWithin(30), performerIds({ scene_count: { value: 0, modifier: 'GREATER_THAN' } }),
  ]);
  const id = pick([favs.filter(x => !recent.has(x)), favs, anyone], week);
  return id ? q.performer(id) : null;
}

// Everything the Compare page shows about one performer.
export const COMPARE_SCENE = 'id date created_at play_count play_duration last_played_at files { duration } studio { name }';
export function compareScenes(id: string): Promise<any[]> {
  return sceneRows({ performers: { value: [id], modifier: 'INCLUDES' } }, COMPARE_SCENE, 5000, 'date');
}
// Scenes every one of them is in.
export const together = (ids: string[]): Promise<Scene[]> =>
  items(q.scenes({ per_page: 40, sort: 'date', direction: 'DESC' }, { performers: { value: ids, modifier: 'INCLUDES_ALL' } }));
