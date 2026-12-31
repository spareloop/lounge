import { BY_LOOKS } from '../logic/family';
import { say } from '../lib/say';
import { q } from '../api/gql';
import type { Performer } from '../api/types';
import { Chip, Choice } from '../components/controls';
import { ExpandGrid, ListBar, SortOption, StageFeed, useDebounced, useStops } from '../components/lists';
import { PerfCard } from '../components/perfCard';
import { PerformerStage } from '../components/stage';
import { never, useData, usePaged } from '../data/useData';
import { hash, plural } from '../lib/format';
import { useCardKeys } from '../lib/cardKeys';
import { go, session } from '../lib/nav';
import { clearReturn, restorePending, returnFor, saveReturn } from '../lib/perfReturn';
import { activeFilters, ageBand, AGES, groupBy, letterOf, LETTERS, NO_FILTER, PerfFilter, perfCriteria } from '../logic/perfList';
import { React, useEffect, useMemo, useRef, useState } from '../react';
import { reduceMotion } from '../shell/context';
import { GearButton } from '../shell/Shell';
import type { Settings } from '../settings/schema';
import { setSetting, useSettings, useStore } from '../settings/store';
import { countBefore, facets, mainStudios, notWatchedLately, surprisePerformer, useCardFacts, visitSince } from './performers/data';
import { PerformerShelves } from './performers/Shelves';
import { CompareBar, CompareCtx, compareUrl, MAX_COMPARE } from './performers/compare';
import { PerformerOfWeek } from './performers/OfWeek';

export const STASH_PERF_FLAG = 'lounge-stash-performers';
const PAGE = 40;
const SCROLL_MAX = 200; // up to here a letter jump just loads on; beyond, it starts at that letter
let lastFrom: { base: string; page: number } | null = null; // for coming back from a profile

const SORTS: SortOption[] = [
  { value: 'scenes_count', label: 'Most scenes', dir: 'DESC' },
  { value: 'name', label: 'Name', dir: 'ASC' },
  { value: 'created_at', label: 'Recently added', dir: 'DESC' },
  { value: 'play_count', label: 'Most watched', dir: 'DESC' },
  { value: 'last_played_at', label: 'Last watched', dir: 'DESC' },
  { value: 'latest_scene', label: 'Newest scene', dir: 'DESC' },
  { value: 'rating', label: 'Top rated', dir: 'DESC' },
  { value: 'birthdate_asc', label: 'Oldest', dir: 'ASC' },
  { value: 'random', label: 'Shuffled', dir: 'ASC' },
];
const LAYOUTS = [{ value: 'stacked', label: 'Stacked' }, { value: 'grid', label: 'Grid' }, { value: 'shelves', label: 'Shelves' }];
const GROUPS: { value: Settings['perfGroup']; label: string }[] = [
  { value: 'none', label: 'No groups' }, { value: 'country', label: 'By country' }, { value: 'hair', label: 'By hair colour' },
  { value: 'age', label: 'By age' }, { value: 'studio', label: 'By main studio' },
];
let shuffleSeed = Math.floor(Math.random() * 1e8);

function openStashPerformers(e: React.MouseEvent) {
  e.preventDefault();
  session.set(STASH_PERF_FLAG, '1');
  window.location.href = '/performers';
}

let regionNames: Intl.DisplayNames | null = null;
const countryName = (code: string) => {
  try { regionNames = regionNames || new Intl.DisplayNames(['en'], { type: 'region' }); return regionNames.of(code.toUpperCase()) || code; } catch { return code; }
};

export function PerformersPage() {
  const st = useStore();
  const s = useSettings();
  const f: PerfFilter = { ...NO_FILTER, ...(s.perfFilter || {}) };
  const setF = (patch: Partial<PerfFilter>) => setSetting('perfFilter', { ...f, ...patch });
  const nFilters = activeFilters(f);
  const [seed, setSeed] = useState(shuffleSeed);
  const [text, setText] = useState('');
  const [showFilters, setShowFilters] = useState(nFilters > 0);
  const term = useDebounced(text.trim(), 250);
  const sort = SORTS.find(x => x.value === s.perfSort) || SORTS[0];
  const sortKey = sort.value === 'random' ? 'random_' + seed : sort.value === 'birthdate_asc' ? 'birthdate' : sort.value;
  const criteria = perfCriteria(f, s.perfFav);
  const [pickingLayout, setPickingLayout] = useState(false); // picking needs cards: the stacked layout shows a grid meanwhile
  const shelves = s.perfLayout === 'shelves' && !term && !nFilters && !s.perfFav;
  const grid = s.perfLayout === 'grid' || (s.perfLayout === 'shelves' && !shelves) || (s.perfLayout === 'stacked' && pickingLayout);
  const grouped = grid && s.perfGroup !== 'none';
  const baseKey = shelves ? 'perf-shelves' : `perf|${sortKey}|${sort.dir}|${term}|${hash(JSON.stringify(criteria))}|${f.lately}|${grouped ? 'all' : PAGE}`;
  // A jump to a letter in a long list starts the list at the page that letter is on.
  const [start, setStart] = useState(() => (restorePending() ? lastFrom : null));
  const from = start && start.base === baseKey ? start.page : 1;
  lastFrom = from > 1 ? start : null;
  const listKey = from > 1 ? `${baseKey}|from${from}` : baseKey;
  const skipped = (from - 1) * PAGE;

  // "Not watched lately" is an id list worked out once per list.
  const latelyIds = useRef<{ key: string; p: Promise<string[]> } | null>(null);
  const idsFor = () => {
    if (!f.lately) return Promise.resolve(null);
    if (!latelyIds.current || latelyIds.current.key !== baseKey) latelyIds.current = { key: baseKey, p: notWatchedLately(criteria) };
    return latelyIds.current.p;
  };
  const back = useRef(returnFor(listKey));
  const list = usePaged<Performer>(listKey, async page => {
    if (shelves) return { count: 0, items: [] };
    const ids = await idsFor();
    if (ids && !ids.length) return { count: 0, items: [] };
    // Grouping needs everyone at once (only some of each group are drawn, see GroupGrid).
    const r = await q.performers({ q: term || undefined, page: page + from - 1, per_page: grouped ? -1 : PAGE, sort: sortKey, direction: sort.dir }, criteria, ids || undefined);
    return { ...r, count: r.count - skipped };
  }, back.current as any);
  const end = useStops(list);

  // Back from a profile: same place, that card in focus.
  useEffect(() => {
    const r = back.current;
    if (!r || (!shelves && !list.items.length)) return undefined;
    back.current = null;
    const t = setTimeout(() => {
      window.scrollTo(0, r.y);
      document.querySelector<HTMLElement>(`[data-pid="${r.id}"] .lg-pcard`)?.focus({ preventScroll: true });
      clearReturn();
    }, shelves ? 120 : 0);
    return () => clearTimeout(t);
  }, [list.items.length, shelves]); // eslint-disable-line react-hooks/exhaustive-deps
  const remember = (e: React.MouseEvent) => {
    const a = (e.target as Element).closest('a[href^="/performers/"]');
    const id = a && (a.getAttribute('href') || '').match(/^\/performers\/(\d+)/)?.[1];
    if (id) saveReturn({ key: listKey, items: list.items, count: list.count, page: list.page, y: window.scrollY, id });
  };

  const fc = useData('perf-facets', () => facets(letterOf)).data;
  const since = visitSince();
  const factIds = useMemo(() => list.items.map(p => p.id), [list.items]);
  const [drawn, setDrawn] = useState<string[]>([]); // grouped: only the cards on show
  const facts = useCardFacts(grouped ? drawn : factIds, since);
  const studios = useData<Map<string, string>>(grouped && s.perfGroup === 'studio' ? 'perf-studios' : 'perf-studios-off', grouped && s.perfGroup === 'studio' ? mainStudios : never).data;

  // The A to Z rail (sorted by name): loads pages until that letter is in, then goes there.
  const [jump, setJump] = useState<string | null>(null);
  useEffect(() => {
    if (!jump || list.key !== listKey) return undefined; // the list for this place isn't in yet
    const at = LETTERS.indexOf(jump);
    const hit = list.items.find(p => LETTERS.indexOf(letterOf(p.name)) >= at);
    // The first one loaded may already be past the letter: then it's further up.
    if (hit && (from === 1 || hit !== list.items[0] || letterOf(hit.name) === jump)) {
      setJump(null);
      requestAnimationFrame(() => {
        const el = document.querySelector<HTMLElement>(`[data-pid="${hit.id}"]`);
        el?.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
        el?.querySelector<HTMLElement>('.lg-pcard')?.focus({ preventScroll: true });
      });
    } else if (list.loading) return;
    else if (list.count + skipped > SCROLL_MAX) {
      // Far away, or before where this list starts.
      let live = true;
      idsFor().then(ids => countBefore(jump, term, criteria, ids)).then(n => {
        if (!live) return;
        const page = Math.floor(n / PAGE) + 1;
        if (page === from) setJump(null); // nobody from that letter on
        else setStart({ base: baseKey, page });
      }, () => { if (live) setJump(null); });
      return () => { live = false; };
    } else if (list.done) setJump(null);
    else list.more();
    return undefined;
  }, [jump, list.items.length, list.loading, listKey, list.key]); // eslint-disable-line react-hooks/exhaustive-deps

  const root = useRef<HTMLDivElement>(null);
  useCardKeys(root, (grid || shelves) && !s.tv);
  useSizeKeys(grid, s.perfSize);

  const reshuffle = () => {
    shuffleSeed = Math.floor(Math.random() * 1e8);
    setSeed(shuffleSeed);
    setSetting('perfSort', 'random');
  };
  const [surprising, setSurprising] = useState(false);
  const surprise = async () => {
    setSurprising(true);
    const id = await surprisePerformer().catch(() => null);
    setSurprising(false);
    if (id) { saveReturn({ key: listKey, items: list.items, count: list.count, page: list.page, y: window.scrollY, id }); go('/performers/' + id); }
  };
  // Choosing who to compare
  const [picking, setPicking] = useState(false);
  const [picked, setPicked] = useState<string[]>([]);
  const names = useRef(new Map<string, string>());
  for (const p of list.items) names.current.set(p.id, p.name);
  const toggle = (id: string) => setPicked(x => (x.includes(id) ? x.filter(y => y !== id) : x.length >= MAX_COMPARE ? x : [...x, id]));
  const pickCtx = useMemo(() => ({ on: picking, picked, toggle }), [picking, picked]); // eslint-disable-line react-hooks/exhaustive-deps
  const stopPicking = () => { setPicking(false); setPicked([]); setPickingLayout(false); };
  const compareNow = () => {
    saveReturn({ key: listKey, items: list.items, count: list.count, page: list.page, y: window.scrollY, id: picked[0] });
    stopPicking();
    go(compareUrl(picked));
  };
  useEffect(() => {
    if (!picking) return undefined;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('a.lg-pcard.is-open')) stopPicking(); };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [picking]);
  const clearAll = () => { setText(''); setSetting('perfFav', false); setSetting('perfFilter', NO_FILTER); };

  const card = (p: Performer, open: boolean, toggle: () => void) => <PerfCard p={p} open={open} onToggle={toggle} facts={facts.get(p.id)} />;
  const panel = (p: Performer, close: () => void) => <PerformerStage p={p} withStrip onClose={close} />;
  const sizeClass = 'lg-size-' + s.perfSize;

  let body: React.ReactNode;
  if (shelves) body = <PerformerShelves />;
  else if (list.loading && !list.items.length) body = <div className="lg-pp-loading" aria-busy="true" />;
  else if (list.error) body = <p className="lg-error">{say('Performers')} didn’t load: {list.error.message}</p>;
  else if (!list.items.length) {
    body = (
      <div className="lg-pp-empty">
        <p>{term ? say('No performers match ') + `“${text.trim()}”.` : say(nFilters || s.perfFav ? 'No performers match these filters.' : 'No performers yet.')}</p>
        <button type="button" className="lg-btn" data-nav="" onClick={clearAll}>{say('Show all performers')}</button>
      </div>
    );
  } else if (grouped) {
    const keyOf = (p: Performer) => s.perfGroup === 'country' ? (p.country ? countryName(p.country) : null)
      : s.perfGroup === 'hair' ? p.hair_color : s.perfGroup === 'age' ? ageBand(p.birthdate) : studios?.get(p.id);
    const groups = s.perfGroup === 'studio' && !studios ? null : groupBy(list.items, keyOf, s.perfGroup === 'age');
    body = !groups ? <div className="lg-pp-loading" aria-busy="true" /> : (
      <div className="lg-pgroups">
        {groups.map((g, k) => (
          <section key={g.key} className="lg-pgroup" aria-label={g.key}>
            <h2 className="lg-pgroup-title">{g.key}<span>{g.items.length}</span></h2>
            <GroupGrid items={g.items} keyOf={p => p.id} className={sizeClass}
              renderCard={card} renderPanel={panel} onShown={ids => setDrawn(d => (ids.every(i => d.includes(i)) ? d : [...new Set([...d, ...ids])]))} />
          </section>
        ))}
      </div>
    );
  } else if (grid) {
    body = <ExpandGrid items={list.items} keyOf={p => p.id} onEnd={end.auto} className={sizeClass} renderCard={card} renderPanel={panel} />;
  } else {
    body = <StageFeed items={list.items} keyOf={p => p.id} labelOf={p => p.name} onEnd={end.auto}
      render={(p, near, active) => <PerformerStage p={p} load={near} playing={active} />} />;
  }

  const rail = !shelves && !grouped && sort.value === 'name' && list.items.length > 0;
  const count = shelves ? fc?.total : list.count + skipped;
  return (
    <div className={'lg-pp' + (rail ? ' has-rail' : '')} ref={root} onClickCapture={remember}>
      <header className="lg-pp-head">
        <h1 className="lg-pp-title">{say('Performers')}</h1>
        {count != null && (!list.loading || list.items.length || shelves) ? <p className="lg-pp-count">{plural(count, 'performer')}</p> : null}
      </header>
      <ListBar text={text} setText={setText} placeholder="Search by name" searchLabel={say('Search performers by name')}
        sorts={st.family ? SORTS.filter(o => !BY_LOOKS.sorts.includes(o.value)) : SORTS} sort={sort.value} onSort={v => setSetting('perfSort', v)}
        chips={<>
          <Chip label="Favourites" on={s.perfFav} onClick={() => setSetting('perfFav', !s.perfFav)} />
          <Chip label={nFilters ? `Filters · ${nFilters}` : 'Filters'} on={showFilters || nFilters > 0} onClick={() => setShowFilters(x => !x)} />
          <Chip label="Compare" on={picking} onClick={() => (picking ? stopPicking() : (setPicking(true), setPickingLayout(true)))} title={say('Pick two or three performers to compare (C picks the selected card)')} />
          <Chip label={surprising ? 'Finding someone…' : 'Surprise me'} onClick={surprise} title="Open someone you haven’t watched lately" />
          <Chip label="Shuffle" onClick={reshuffle} title="Shuffle the order again" />
          {grid ? (
            <label className="lg-select">
              <span className="lg-visually-hidden">Group</span>
              <select value={s.perfGroup} data-nav="" onChange={e => setSetting('perfGroup', e.target.value as Settings['perfGroup'])}>
                {GROUPS.filter(o => !st.family || !BY_LOOKS.groups.includes(o.value)).map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </label>
          ) : null}
        </>}
        layout={s.perfLayout} layouts={LAYOUTS} onLayout={v => setSetting('perfLayout', v as Settings['perfLayout'])}
        hint={s.perfLayout === 'stacked' ? say('J and K move between performers') : 'Arrows move · Enter opens · F favourites'}
        extra={<>
          {grid ? <Choice small name="Picture size" value={s.perfSize} onChange={v => setSetting('perfSize', v)} options={SIZES} /> : null}
          <a className="lg-tool-link" href="/performers" onClick={openStashPerformers}>Stash’s list</a>
        </>}
        gear={<GearButton />} />
      {showFilters ? (
        <div className="lg-pp-filters" role="group" aria-label="Filters">
          <Chip label="Not watched lately" on={f.lately} onClick={() => setF({ lately: !f.lately })} title="Nothing of theirs played in the last 60 days" />
          <Chip label="Unrated" on={f.unrated} onClick={() => setF({ unrated: !f.unrated })} />
          <Chip label={say('New scenes')} on={f.fresh} onClick={() => setF({ fresh: !f.fresh })} title={say('A scene of theirs added in the last 30 days')} />
          <Chip label="Needs a photo" on={f.noPhoto} onClick={() => setF({ noPhoto: !f.noPhoto })} />
          <label className="lg-select">
            <span className="lg-visually-hidden">Country</span>
            <select value={f.country} data-nav="" onChange={e => setF({ country: e.target.value })}>
              <option value="">Any country</option>
              {(fc?.countries || []).map(([c, n]) => <option key={c} value={c}>{countryName(c)} ({n})</option>)}
            </select>
          </label>
          {st.family ? null : (<>
          <label className="lg-select">
            <span className="lg-visually-hidden">Hair colour</span>
            <select value={f.hair} data-nav="" onChange={e => setF({ hair: e.target.value })}>
              <option value="">Any hair colour</option>
              {(fc?.hairs || []).map(([h, n]) => <option key={h} value={h}>{h} ({n})</option>)}
            </select>
          </label>
          <label className="lg-select">
            <span className="lg-visually-hidden">Age</span>
            <select value={f.age} data-nav="" onChange={e => setF({ age: e.target.value as PerfFilter['age'] })}>
              {AGES.map(a => <option key={a.value} value={a.value}>{a.label}</option>)}
            </select>
          </label>
          </>)}
          {nFilters ? <button type="button" className="lg-tool-link" data-nav="" onClick={() => setSetting('perfFilter', NO_FILTER)}>Clear filters</button> : null}
          {s.perfLayout === 'shelves' && nFilters ? <span className="lg-hint">Showing a grid while filters are on.</span> : null}
        </div>
      ) : null}
      {s.perfOfWeek && !term && !nFilters && !s.perfFav && !picking ? <PerformerOfWeek /> : null}
      {from > 1 && list.items.length ? <div className="lg-more lg-more-top"><button type="button" className="lg-btn" data-nav="" onClick={() => setStart(null)}>Show from the start</button></div> : null}
      <CompareCtx.Provider value={pickCtx}>{body}</CompareCtx.Provider>
      {!shelves && !grouped ? end.button : null}
      {picking ? <CompareBar picked={picked} names={picked.map(id => names.current.get(id) || '…')} onCancel={stopPicking} onGo={compareNow} /> : null}
      {!shelves && list.loading && list.items.length ? <p className="lg-more-loading" aria-busy="true">Loading more…</p> : null}
      {rail ? (
        <nav className="lg-az" aria-label="Jump to a letter">
          {LETTERS.map(l => (
            <button key={l} type="button" tabIndex={-1} disabled={fc ? !fc.letters.has(l) : false} onClick={() => setJump(l)}>{l}</button>
          ))}
        </nav>
      ) : null}
    </div>
  );
}

// One group: the first few rows of cards, the rest on request.
const GROUP_FIRST = 24;
function GroupGrid({ items, className, renderCard, renderPanel, keyOf, onShown }: {
  items: Performer[]; className: string; keyOf: (p: Performer) => string; onShown: (ids: string[]) => void;
  renderCard: (p: Performer, open: boolean, toggle: () => void) => React.ReactNode; renderPanel: (p: Performer, close: () => void) => React.ReactNode;
}) {
  const [n, setN] = useState(GROUP_FIRST);
  const shown = useMemo(() => items.slice(0, n), [items, n]);
  useEffect(() => onShown(shown.map(p => p.id)), [shown]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <>
      <ExpandGrid items={shown} keyOf={keyOf} className={className} renderCard={renderCard} renderPanel={renderPanel} />
      {items.length > n ? (
        <div className="lg-more">
          <button type="button" className="lg-btn" data-nav="" onClick={() => setN(n + 96)}>Show more</button>
          <span className="lg-hint">{n} of {items.length.toLocaleString()}</span>
        </div>
      ) : null}
    </>
  );
}

const SIZES: { value: Settings['perfSize']; label: string; title: string }[] = [
  { value: 'small', label: 'S', title: 'Small pictures' }, { value: 'medium', label: 'M', title: 'Medium pictures' },
  { value: 'large', label: 'L', title: 'Large pictures' }, { value: 'xl', label: 'XL', title: 'Extra large pictures' },
];

// + and - change the picture size in the grid (like Stash's own lists).
function useSizeKeys(on: boolean, size: Settings['perfSize']) {
  useEffect(() => {
    if (!on) return undefined;
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (e.ctrlKey || e.metaKey || e.altKey || (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)))) return;
      const d = e.key === '+' || e.key === '=' ? 1 : e.key === '-' || e.key === '_' ? -1 : 0;
      if (!d) return;
      const k = SIZES.findIndex(x => x.value === size) + d;
      if (k >= 0 && k < SIZES.length) { e.preventDefault(); setSetting('perfSize', SIZES[k].value); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  }, [on, size]);
}

