// The Performers page as shelves: rows of favourites, newcomers, who you watch, who you've
// neglected, top rated and who still needs a photo. Cards open the profile.
import { q } from '../../api/gql';
import type { Performer } from '../../api/types';
import { PerfCard } from '../../components/perfCard';
import { Row, RowPlaceholder } from '../../components/rows';
import { useData } from '../../data/useData';
import { daySeed, hash } from '../../lib/format';
import { React, useMemo } from '../../react';
import { cardFacts, performerIds, visitSince, watchedThisMonth, watchedWithin } from './data';

interface Shelf { id: string; title: string; note?: string; load: () => Promise<Performer[]> }
const N = 24;
const byIds = async (ids: string[], sort?: { sort: string; direction: 'ASC' | 'DESC' }) => {
  if (!ids.length) return [];
  const r = await q.performers({ per_page: N, ...(sort || {}) }, null, ids.slice(0, sort ? 1000 : N));
  return sort ? r.items : ids.slice(0, N).map(id => r.items.find(p => p.id === id)).filter(Boolean) as Performer[];
};

const SHELVES: Shelf[] = [
  { id: 'fav', title: 'Favourites', load: () => q.performers({ per_page: N, sort: 'random_' + daySeed() }, { filter_favorites: true }).then(r => r.items) },
  { id: 'new', title: 'Recently added', load: () => q.performers({ per_page: N, sort: 'created_at', direction: 'DESC' }).then(r => r.items) },
  { id: 'month', title: 'Most watched this month', load: async () => byIds(await watchedThisMonth()) },
  {
    id: 'lately', title: 'Not watched in a while', note: 'Longest since you last watched, first',
    load: async () => {
      const [played, recent] = await Promise.all([performerIds({ play_count: { value: 0, modifier: 'GREATER_THAN' } }), watchedWithin()]);
      return byIds(played.filter(id => !recent.has(id)), { sort: 'last_played_at', direction: 'ASC' });
    },
  },
  { id: 'rated', title: 'Top rated', load: () => q.performers({ per_page: N, sort: 'rating', direction: 'DESC' }, { rating100: { value: 0, modifier: 'GREATER_THAN' } }).then(r => r.items) },
  { id: 'photo', title: 'Needs a photo', note: 'Use “Find a photo” on their profile', load: () => q.performers({ per_page: N, sort: 'scenes_count', direction: 'DESC' }, { is_missing: 'image' }).then(r => r.items) },
];

export function PerformerShelves() {
  const rows = SHELVES.map(s => ({ s, d: useData<Performer[]>('pshelf-' + s.id, s.load) })); // eslint-disable-line react-hooks/rules-of-hooks
  const ids = useMemo(() => [...new Set(rows.flatMap(r => (r.d.data || []).map(p => p.id)))], [rows.map(r => r.d.data?.length).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const since = visitSince();
  const facts = useData('pshelf-facts-' + hash(since + ids.join(',')), () => cardFacts(ids, since)).data;
  return (
    <div className="lg-pshelves">
      {rows.map(({ s, d }) => {
        if (d.loading && !d.data) return <RowPlaceholder key={s.id} title={s.title} kind="performers" />;
        if (!d.data || !d.data.length) return null;
        return (
          <Row key={s.id} title={s.title} note={s.note} kind="performers">
            {d.data.map(p => <PerfCard key={p.id} p={p} facts={facts?.get(p.id)} />)}
          </Row>
        );
      })}
    </div>
  );
}
