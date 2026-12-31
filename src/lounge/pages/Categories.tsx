import { items, q, tagFilter } from '../api/gql';
import type { Tag } from '../api/types';
import { Chip } from '../components/controls';
import { ExpandGrid, ListBar, SortOption, StageFeed, useDebounced, useStops } from '../components/lists';
import { TagStage } from '../components/stage';
import { useData, useNear, usePaged } from '../data/useData';
import { daySeed, hash, isDefaultImage, plural } from '../lib/format';
import { Link } from '../lib/nav';
import { React, useRef, useState } from '../react';
import { GearButton } from '../shell/Shell';
import { setSetting, useSettings, useStore } from '../settings/store';

const PAGE = 40;
const SMALL = 3; // tags with fewer scenes are hidden unless "Small ones" is on

const SORTS: SortOption[] = [
  { value: 'scenes_count', label: 'Most scenes', dir: 'DESC' },
  { value: 'name', label: 'Name', dir: 'ASC' },
  { value: 'created_at', label: 'Recently added', dir: 'DESC' },
  { value: 'random', label: 'Shuffled', dir: 'ASC' },
];
let shuffleSeed = Math.floor(Math.random() * 1e8);

export function CategoriesPage() {
  const s = useSettings();
  const mineIds = useStore().data.categories.map(c => c.tagId);
  const [seed, setSeed] = useState(shuffleSeed);
  const [text, setText] = useState('');
  const term = useDebounced(text.trim(), 250);
  const sort = SORTS.find(x => x.value === s.catSort) || SORTS[0];
  const sortKey = sort.value === 'random' ? 'random_' + seed : sort.value;
  const showSmall = s.catSmall || s.catMine || !!term;
  const criteria = { scene_count: { value: showSmall ? 0 : SMALL - 1, modifier: 'GREATER_THAN' } };
  const ids = s.catMine ? mineIds : undefined;
  const list = usePaged<Tag>(`tags|${sortKey}|${term}|${showSmall}|${s.catMine ? mineIds.join(',') : ''}`,
    page => (s.catMine && !mineIds.length ? Promise.resolve({ count: 0, items: [] })
      : q.tags({ q: term || undefined, page, per_page: PAGE, sort: sortKey, direction: sort.dir }, criteria, ids)));
  const end = useStops(list);
  const hidden = useData<number>('tags-small', () =>
    q.tags({ per_page: 0 }, { scene_count: { value: 1, value2: SMALL - 1, modifier: 'BETWEEN' } }).then(r => r.count));
  const reshuffle = () => {
    shuffleSeed = Math.floor(Math.random() * 1e8);
    setSeed(shuffleSeed);
    setSetting('catSort', 'random');
  };

  let body: React.ReactNode;
  if (list.loading && !list.items.length) body = <div className="lg-pp-loading" aria-busy="true" />;
  else if (list.error) body = <p className="lg-error">Categories didn’t load: {list.error.message}</p>;
  else if (!list.items.length) {
    body = (
      <div className="lg-pp-empty">
        <p>{term ? `No categories match “${text.trim()}”.` : s.catMine ? 'You haven’t added any categories yet. Use “Add to my categories” on any category.' : 'No categories to show.'}</p>
        <button type="button" className="lg-btn" data-nav="" onClick={() => { setText(''); setSetting('catMine', false); }}>Show all categories</button>
      </div>
    );
  } else if (s.catLayout === 'grid') {
    body = <ExpandGrid items={list.items} keyOf={t => t.id} className="lg-tgrid" onEnd={end.auto}
      renderCard={(t, open, toggle) => <TagCard tag={t} open={open} onToggle={toggle} mine={mineIds.includes(t.id)} />}
      renderPanel={(t, close) => <TagStage tag={t} withStrip onClose={close} />} />;
  } else {
    body = <StageFeed items={list.items} keyOf={t => t.id} labelOf={t => t.name} onEnd={end.auto}
      render={(t, near, active) => <TagStage tag={t} load={near} playing={active} />} />;
  }

  const countText = list.loading && !list.items.length ? null
    : plural(list.count, 'category', 'categories') + (!showSmall && hidden.data ? `, ${hidden.data} small ones hidden` : '');
  return (
    <div className="lg-pp">
      <header className="lg-pp-head">
        <h1 className="lg-pp-title">Categories</h1>
        {countText ? <p className="lg-pp-count">{countText}</p> : null}
      </header>
      <ListBar text={text} setText={setText} placeholder="Search categories" searchLabel="Search categories by name"
        sorts={SORTS} sort={sort.value} onSort={v => setSetting('catSort', v)}
        chips={<>
          <Chip label="My categories" on={s.catMine} onClick={() => setSetting('catMine', !s.catMine)} title="Only the categories on your Lounge home page" />
          <Chip label="Small ones" on={s.catSmall} onClick={() => setSetting('catSmall', !s.catSmall)} title={`Include tags with fewer than ${SMALL} scenes`} />
          <Chip label="Shuffle" onClick={reshuffle} title="Shuffle the order again" />
        </>}
        layout={s.catLayout} onLayout={v => setSetting('catLayout', v)} hint="J and K move between categories"
        extra={<Link to="/tags" className="lg-tool-link">Stash’s tags</Link>}
        gear={<GearButton />} />
      {body}
      {end.button}
      {list.loading && list.items.length ? <p className="lg-more-loading" aria-busy="true">Loading more…</p> : null}
    </div>
  );
}

function TagCard({ tag, open, onToggle, mine }: { tag: Tag; open: boolean; onToggle: () => void; mine: boolean }) {
  const ref = useRef<HTMLButtonElement>(null);
  const near = useNear(ref, '400px 0px');
  const own = isDefaultImage(tag.image_path) ? null : tag.image_path!;
  const auto = useData<string | null>(own || !near ? 'tcover-none' : 'tcover-' + tag.id, own || !near ? () => Promise.resolve(null)
    : () => items(q.scenes({ per_page: 1, sort: 'random_' + ((daySeed() + hash(tag.id)) % 100000000) }, tagFilter(tag.id))).then(x => (x[0] && x[0].paths.screenshot) || null));
  const cover = own || auto.data;
  return (
    <button type="button" ref={ref} className={'lg-cat lg-tagcard' + (open ? ' is-open' : '')} aria-expanded={open} data-nav="" onClick={onToggle}>
      {cover ? <img src={cover} alt="" loading="lazy" decoding="async" /> : null}
      <span className="lg-cat-name">
        {tag.name}
        <span className="lg-cat-count">{plural(tag.scene_count, 'scene') + (mine ? ', in my categories' : '')}</span>
      </span>
    </button>
  );
}
