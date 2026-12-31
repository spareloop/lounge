// The scenes featured at the top of the home page.
import { dedupe, items, q } from '../../api/gql';
import type { Scene } from '../../api/types';
import { never, useData } from '../../data/useData';
import { daySeed } from '../../lib/format';
import { useSettings, useStore } from '../../settings/store';

export function useHeroScenes() {
  const st = useStore();
  const { heroMode } = useSettings();
  const pins = st.data.pins;
  return useData<Scene[]>('hero-' + heroMode + '-' + (st.ready ? pins.join(',') : 'waiting'), !st.ready ? never : async () => {
    const recent = () => items(q.scenes({ per_page: 6, sort: 'created_at', direction: 'DESC' }));
    const found = pins.length ? await items(q.scenes({ per_page: pins.length }, null, pins)) : [];
    const pinned = pins.map(id => found.find(s => s.id === id)).filter(Boolean) as Scene[];
    if (heroMode === 'pinned') return pinned.length ? pinned : recent();
    const [rec, unwatched, top] = await Promise.all([
      recent(),
      items(q.scenes({ per_page: 2, sort: 'random_' + daySeed() }, { play_count: { value: 0, modifier: 'EQUALS' } })),
      items(q.scenes({ per_page: 1, sort: 'rating', direction: 'DESC' }, { rating100: { value: 0, modifier: 'GREATER_THAN' } })),
    ]);
    return dedupe([...pinned.slice(0, 3), rec[0], rec[1], ...unwatched, ...top, ...rec]).slice(0, 6);
  });
}
