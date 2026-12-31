// What the home page shows, as data: shared by the normal and TV layouts.
import { dedupe, items, performerFilter, q } from '../../api/gql';
import type { Performer, Scene } from '../../api/types';
import { visitSeed } from '../../data/visit';
import { daySeed, hash, today } from '../../lib/format';
import { pickSeeds, rank, reason, TagStats, tagWeight, topPerformers } from '../../logic/recommend';
export { useHeroScenes } from './heroScenes';

export const LIMIT = 24;

export async function continueScenes(): Promise<Scene[]> {
  const sort = { per_page: LIMIT, sort: 'last_played_at', direction: 'DESC' as const };
  const [resumed, played] = await Promise.all([
    items(q.scenes(sort, { resume_time: { value: 0, modifier: 'GREATER_THAN' } })),
    items(q.scenes(sort, { play_count: { value: 0, modifier: 'GREATER_THAN' } })),
  ]);
  return dedupe([...resumed, ...played])
    .sort((a, b) => (b.last_played_at || '').localeCompare(a.last_played_at || ''))
    .slice(0, LIMIT);
}

export async function rediscoverScenes(): Promise<Scene[]> {
  const sort = { per_page: LIMIT, sort: 'random_' + visitSeed() };
  const unwatched = await items(q.scenes(sort, { play_count: { value: 0, modifier: 'EQUALS' } }));
  return unwatched.length >= 12 ? unwatched : dedupe([...unwatched, ...await items(q.scenes(sort))]).slice(0, LIMIT);
}

export interface Because { seed: Scene; row: Scene[]; why: string }

// Candidates come from three small queries per seed (same performers, same
// studio, same tags), so this stays quick on any size of library.
// `alsoExclude` leaves out more scenes by id.
export async function becauseRows(history: Scene[], alsoExclude: string[] = []): Promise<Because[]> {
  const seeds = pickSeeds(history, 4);
  if (!seeds.length) return [];
  const tagIds = [...new Set(seeds.flatMap(s => s.tags.map(t => t.id)))];
  const [library, tags] = await Promise.all([
    q.scenes({ per_page: 0 }),
    tagIds.length ? items(q.tags({ per_page: tagIds.length }, null, tagIds)) : Promise.resolve([]),
  ]);
  const stats: TagStats = { total: library.count, counts: Object.fromEntries(tags.map(t => [t.id, t.scene_count])) };
  const find = { per_page: 60, sort: 'random_' + daySeed() };
  const pools = await Promise.all(seeds.map(async s => {
    const useful = s.tags.filter(t => tagWeight(t.id, stats) > 0).map(t => t.id);
    const parts = await Promise.all([
      s.performers.length ? items(q.scenes(find, { performers: { value: s.performers.map(p => p.id), modifier: 'INCLUDES' } })) : [],
      s.studio ? items(q.scenes(find, { studios: { value: [s.studio.id], modifier: 'INCLUDES', depth: 0 } })) : [],
      useful.length ? items(q.scenes(find, { tags: { value: useful, modifier: 'INCLUDES', depth: 0 } })) : [],
    ]);
    return parts.flat();
  }));
  // Don't recommend what was just watched, or the same scene in two rows.
  const exclude = new Set([...history.slice(0, 5).map(s => s.id), ...alsoExclude]);
  const rows: Because[] = [];
  seeds.forEach((seed, i) => {
    if (rows.length >= 2) return;
    const row = rank(seed, pools[i], stats, exclude, LIMIT);
    if (row.length < 4) return;
    row.forEach(s => exclude.add(s.id));
    rows.push({ seed, row, why: reason(seed, row, stats) });
  });
  return rows;
}


export interface MoreWith { p: { id: string; name: string }; row: Scene[] }

// The most-watched performers: their scenes you haven't seen come first.
export async function moreWithRows(history: Scene[]): Promise<MoreWith[]> {
  const rows = await Promise.all(topPerformers(history, 4).map(async p => {
    const all = await items(q.scenes({ per_page: 60, sort: 'random_' + daySeed() }, performerFilter(p.id)));
    return { p, row: [...all.filter(s => !s.play_count), ...all.filter(s => s.play_count)].slice(0, LIMIT) };
  }));
  return rows.filter(r => r.row.length >= 3).slice(0, 2);
}

// Same performer all day, weighted towards favourites, rated and prolific
// performers. Picks from a daily random sample so it scales to any library.
function pickSpotlight(list: Performer[]) {
  if (!list.length) return null;
  const weight = (p: Performer) => 1 + p.scene_count + (p.favorite ? 8 : 0) + (p.rating100 ? p.rating100 / 20 : 0);
  const total = list.reduce((t, p) => t + weight(p), 0);
  let r = (hash('lounge' + today()) / 4294967296) * total;
  for (const p of list) { r -= weight(p); if (r <= 0) return p; }
  return list[list.length - 1];
}


export const spotlight = () =>
  items(q.performers({ per_page: 200, sort: 'random_' + daySeed() }, { scene_count: { value: 0, modifier: 'GREATER_THAN' } })).then(pickSpotlight);
