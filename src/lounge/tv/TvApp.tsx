// Lounge on a TV: one focused thing at a time, driven by a remote. The focused
// item fills the background; rows slide so the focused card keeps its place.
// Kept light for streaming sticks: transforms only, few cards drawn, small
// pictures, no blur, and video only after the focus rests.
import { say } from '../lib/say';
import { items, performerFilter, q, tagFilter } from '../api/gql';
import type { Performer, Scene, Tag } from '../api/types';
import { Icon, IconName } from '../components/Icon';
import { SceneVideo } from '../components/media';
import { useData, usePaged } from '../data/useData';
import { age, castLine, daySeed, fmtDate, fmtDuration, plural, resLabel, sceneTitle } from '../lib/format';
import { tvApp } from '../lib/tvApp';
import { detailsOf, stillOf } from '../lib/afterDark';
import { layers } from '../lib/useLayer';
import { isTall } from '../logic/source';
import { activeCol, activeRow, Dir, moveGrid, moveNav, Nav, start, stripShift } from '../logic/tvNav';
import { becauseRows, continueScenes, moreWithRows, rediscoverScenes, spotlight, useHeroScenes } from '../pages/home/data';
import { React, useCallback, useEffect, useMemo, useRef, useState } from '../react';
import { getState, setSetting, togglePin, useSettings, useStore } from '../settings/store';
import { mut } from '../api/gql';
import { reduceMotion, useShell } from '../shell/context';
import { useThumb } from './thumb';

type Item =
  | { type: 'button'; key: string; label: string; icon?: IconName; on?: boolean; run: () => void; about?: Item }
  | { type: 'scene'; key: string; scene: Scene }
  | { type: 'performer'; key: string; performer: Performer; note?: string }
  | { type: 'category'; key: string; id: string; name: string; note?: string };
type Kind = 'buttons' | 'scene' | 'performer' | 'category';
interface TvRow { id: string; title?: string; note?: string; kind: Kind; items: Item[] }

type View =
  | { type: 'home' } | { type: 'performers' } | { type: 'categories' }
  | { type: 'performer'; performer: Performer }
  | { type: 'category'; id: string; name: string }
  | { type: 'scene'; scene: Scene; queue: Scene[] };

// Sizes in vw/vh, so the layout is the same on every TV.
const CARD: Record<Kind, { w: number; step: number; visible: number; height: number }> = {
  buttons: { w: 16, step: 17.2, visible: 5, height: 13 },
  scene: { w: 20, step: 21.4, visible: 4, height: 37 },
  performer: { w: 11.5, step: 13, visible: 6, height: 46 },
  category: { w: 20, step: 21.4, visible: 4, height: 29 },
};
const sceneItem = (s: Scene): Item => ({ type: 'scene', key: 's' + s.id, scene: s });
const performerItem = (p: Performer, note?: string): Item => ({ type: 'performer', key: 'p' + p.id, performer: p, note });
const sceneRow = (id: string, title: string, list: Scene[] | undefined, note?: string): TvRow | null =>
  (list && list.length ? { id, title, note, kind: 'scene', items: list.map(sceneItem) } : null);
const queueFrom = (row: TvRow, key: string) => {
  const list = row.items.filter(i => i.type === 'scene') as { key: string; scene: Scene }[];
  return list.slice(Math.max(0, list.findIndex(i => i.key === key))).map(i => i.scene);
};

const OVERLAYS = '.lg-player, .lg-drawer, .lg-ambient, .lg-sheet';
const MENU: { key: string; label: string; icon: IconName }[] = [
  { key: 'home', label: 'Home', icon: 'home' },
  { key: 'performers', label: 'Performers', icon: 'person' },
  { key: 'categories', label: 'Categories', icon: 'grid' },
  { key: 'ambient', label: 'Ambient', icon: 'ambient' },
  { key: 'settings', label: 'Settings', icon: 'gear' },
  ...(tvApp ? [
    { key: 'connection', label: 'Connection', icon: 'link' as IconName },
    { key: 'exit', label: 'Close Lounge', icon: 'exit' as IconName },
  ] : [{ key: 'exit', label: 'Leave TV mode', icon: 'exit' as IconName }]),
];

export function TvApp() {
  const [stack, setStack] = useState<View[]>([{ type: 'home' }]);
  const shell = useShell();
  const top = stack[stack.length - 1];
  useEffect(() => {
    document.body.classList.add('lg-tv-on');
    return () => document.body.classList.remove('lg-tv-on');
  }, []);
  // Each view opened adds a history entry, so Back returns to the one before.
  const open = useCallback((v: View) => {
    setStack(s => [...s, v]);
    layers.push(() => setStack(s => (s.length > 1 ? s.slice(0, -1) : s)));
  }, []);
  const choose = (key: string) => {
    if (key === 'ambient') shell.startAmbient({});
    else if (key === 'settings') shell.openSettings('top');
    else if (key === 'connection') tvApp?.connection();
    else if (key === 'exit') { if (tvApp) tvApp.exit(); else setSetting('tv', false); }
    else if (key === 'home') setStack([{ type: 'home' }]);
    else if (top.type !== key) open({ type: key } as View);
  };
  // Every open view stays mounted, so going back finds it as it was left.
  return (
    <div className="lg-tvapp">
      {stack.map((v, i) => (
        <div key={i + v.type} className="lg-tv-view" hidden={i !== stack.length - 1}>
          <ViewFor view={v} on={i === stack.length - 1} root={i === 0} open={open} choose={choose} />
        </div>
      ))}
    </div>
  );
}

interface ViewProps { on: boolean; root: boolean; open: (v: View) => void; choose: (key: string) => void }

function ViewFor({ view, ...p }: ViewProps & { view: View }) {
  if (view.type === 'home') return <HomeView {...p} />;
  if (view.type === 'performers') return <PerformersView {...p} />;
  if (view.type === 'categories') return <CategoriesView {...p} />;
  if (view.type === 'performer') return <PerformerView {...p} performer={view.performer} />;
  if (view.type === 'category') return <CategoryView {...p} id={view.id} name={view.name} />;
  return <SceneView {...p} scene={view.scene} queue={view.queue} />;
}

// ------------------------------------------------------------------- views

function HomeView(p: ViewProps) {
  const shell = useShell();
  const st = useStore();
  const s = useSettings();
  const hero = useHeroScenes();
  const [h, setH] = useState(0);
  const history = useData<Scene[]>('tv-history', () =>
    items(q.scenes({ per_page: 60, sort: 'last_played_at', direction: 'DESC' }, { play_count: { value: 0, modifier: 'GREATER_THAN' } })));
  const recents = useData('tv-recent', () => items(q.scenes({ per_page: 24, sort: 'created_at', direction: 'DESC' })));
  const cont = useData('tv-continue', continueScenes);
  const because = useData('tv-because' + (history.data ? '' : '-wait'), history.data ? () => becauseRows(history.data!) : () => new Promise<never>(() => {}));
  const more = useData('tv-more' + (history.data ? '' : '-wait'), history.data ? () => moreWithRows(history.data!) : () => new Promise<never>(() => {}));
  const spot = useData('tv-spot', async () => {
    const perf = await spotlight();
    return perf ? { perf, list: await items(q.scenes({ per_page: 24, sort: 'random_' + daySeed() }, performerFilter(perf.id))) } : null;
  });
  const perfs = useData('tv-perfs', () => items(q.performers({ per_page: 24, sort: 'scenes_count', direction: 'DESC' }, { scene_count: { value: 0, modifier: 'GREATER_THAN' } })));
  const favs = useData('tv-favs', () => items(q.performers({ per_page: 24, sort: 'name' }, { filter_favorites: true })));
  const redis = useData('tv-rediscover', rediscoverScenes);
  const rated = useData('tv-rated', () => items(q.scenes({ per_page: 24, sort: 'rating', direction: 'DESC' }, { rating100: { value: 0, modifier: 'GREATER_THAN' } })));
  const cats = st.data.categories;
  const catRows = useData('tv-cats-' + cats.map(c => c.tagId).join(','), () =>
    Promise.all(cats.map(c => items(q.scenes({ per_page: 24, sort: 'random_' + daySeed() }, tagFilter(c.tagId))))));

  const slides = hero.data || [];
  const lead = slides.length ? slides[h % slides.length] : null;
  const rows = useMemo(() => {
    const bySection: Record<string, (TvRow | null)[]> = {
      continue: [sceneRow('continue', 'Continue watching', cont.data)],
      because: (because.data || []).map(b => sceneRow('b' + b.seed.id, 'Because you watched ' + sceneTitle(b.seed), b.row, b.why)),
      recent: [sceneRow('recent', 'Recently added', recents.data)],
      spotlight: [spot.data ? sceneRow('spot', say('Performer of the day: ') + spot.data.perf.name, spot.data.list) : null],
      morewith: (more.data || []).map(m => sceneRow('m' + m.p.id, 'More with ' + m.p.name, m.row)),
      categories: [cats.length ? { id: 'cats', title: 'Categories', kind: 'category', items: cats.map(c => ({ type: 'category', key: 'c' + c.tagId, id: c.tagId, name: c.name } as Item)) } : null],
      performers: [perfs.data?.length ? { id: 'perfs', title: say('Performers'), kind: 'performer', items: perfs.data.map(x => performerItem(x)) } : null],
      rediscover: [sceneRow('rediscover', 'Rediscover', redis.data)],
      categoryRows: cats.map((c, i) => sceneRow('cr' + c.tagId, c.name, catRows.data?.[i])),
      toprated: [sceneRow('rated', 'Top rated', rated.data)],
      favourites: [favs.data?.length ? { id: 'favs', title: say('Favourite performers'), kind: 'performer', items: favs.data.map(x => performerItem(x)) } : null],
    };
    const buttons: TvRow | null = lead ? {
      id: 'lead', kind: 'buttons', items: ([
        { type: 'button', key: 'play', label: lead.resume_time && lead.resume_time > 5 ? 'Resume' : 'Play', icon: 'play', run: () => shell.play(lead, { queue: slides }) },
        { type: 'button', key: 'details', label: 'Details', icon: 'info', run: () => p.open({ type: 'scene', scene: lead, queue: slides }) },
        ...(slides.length > 1 ? [{ type: 'button', key: 'next', label: 'Next pick', icon: 'right', run: () => setH(x => (x + 1) % slides.length) }] : []),
      ] as Item[]).map(b => ({ ...b, about: sceneItem(lead) } as Item)),
    } : null;
    return [buttons, ...s.sections.filter(x => x.on).flatMap(x => bySection[x.id] || [])].filter(Boolean) as TvRow[];
  }, [lead, slides.length, cont.data, because.data, recents.data, spot.data, more.data, perfs.data, favs.data, redis.data, rated.data, catRows.data, st.data.categories, s.sections.map(x => x.id + x.on).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  return <Rows {...p} rows={rows} menuKey="home" loading={hero.loading} />;
}

const chunk = <T,>(list: T[], n: number) => Array.from({ length: Math.ceil(list.length / n) }, (_, i) => list.slice(i * n, i * n + n));

function PerformersView(p: ViewProps) {
  const list = usePaged<Performer>('tv-perf-all', page => q.performers({ page, per_page: 48, sort: 'scenes_count', direction: 'DESC' }, { scene_count: { value: 0, modifier: 'GREATER_THAN' } }));
  const rows = useMemo(() => chunk(list.items, 6).map((c, i): TvRow => ({ id: 'r' + i, title: i ? undefined : say('Performers'), kind: 'performer', items: c.map(x => performerItem(x)) })), [list.items]);
  return <Rows {...p} rows={rows} grid menuKey="performers" loading={list.loading && !list.items.length} onNearEnd={list.more} empty={say('No performers with scenes yet.')} />;
}

function CategoriesView(p: ViewProps) {
  const list = usePaged<Tag>('tv-cat-all', page => q.tags({ page, per_page: 48, sort: 'scenes_count', direction: 'DESC' }, { scene_count: { value: 2, modifier: 'GREATER_THAN' } }));
  const rows = useMemo(() => chunk(list.items, 4).map((c, i): TvRow => ({
    id: 'r' + i, title: i ? undefined : 'Categories', kind: 'category',
    items: c.map(t => ({ type: 'category', key: 'c' + t.id, id: t.id, name: t.name, note: plural(t.scene_count, 'scene') })),
  })), [list.items]);
  return <Rows {...p} rows={rows} grid menuKey="categories" loading={list.loading && !list.items.length} onNearEnd={list.more} empty={say('No categories with three or more scenes yet.')} />;
}

// Scenes in pages, as a grid under a row of buttons.
function useSceneGrid(key: string, filter: Record<string, unknown>, sort: { sort: string; direction?: 'ASC' | 'DESC' }) {
  const list = usePaged<Scene>(key, page => q.scenes({ page, per_page: 40, ...sort }, filter));
  const rows = useMemo(() => chunk(list.items, 4).map((c, i): TvRow => ({ id: 'g' + i, title: i ? undefined : plural(list.count, 'scene'), kind: 'scene', items: c.map(sceneItem) })), [list.items]);
  return { list, rows };
}

function PerformerView({ performer, ...p }: ViewProps & { performer: Performer }) {
  const shell = useShell();
  const [fav, setFav] = useState(!!performer.favorite);
  const filter = performerFilter(performer.id);
  const { list, rows } = useSceneGrid('tv-p' + performer.id, filter, { sort: 'date', direction: 'DESC' });
  const about = performerItem(performer);
  const all = useMemo(() => [{
    id: 'buttons', kind: 'buttons' as Kind, items: ([
      { type: 'button', key: 'play', label: 'Play all', icon: 'play', run: () => list.items[0] && shell.play(list.items[0], { queue: list.items }) },
      { type: 'button', key: 'ambient', label: 'Ambient', icon: 'ambient', run: () => shell.startAmbient({ filter, title: performer.name }) },
      {
        type: 'button', key: 'fav', label: fav ? 'Favourite' : 'Add favourite', icon: fav ? 'heart' : 'heartOutline', on: fav,
        run: () => { const v = !fav; setFav(v); mut.performer(performer.id, { favorite: v }).then(() => { performer.favorite = v; }, () => setFav(!v)); },
      },
    ] as Item[]).map(b => ({ ...b, about } as Item)),
  }, ...rows], [rows, fav, list.items]);
  return <Rows {...p} rows={all} grid queue={list.items} onNearEnd={list.more} loading={false} />;
}

function CategoryView({ id, name, ...p }: ViewProps & { id: string; name: string }) {
  const shell = useShell();
  const filter = tagFilter(id);
  const { list, rows } = useSceneGrid('tv-c' + id, filter, { sort: 'random_' + daySeed() });
  const about: Item = { type: 'category', key: 'c' + id, id, name, note: list.count ? plural(list.count, 'scene') : '' };
  const all = useMemo(() => [{
    id: 'buttons', kind: 'buttons' as Kind, items: ([
      { type: 'button', key: 'play', label: 'Play all', icon: 'play', run: () => list.items[0] && shell.play(list.items[0], { queue: list.items }) },
      { type: 'button', key: 'ambient', label: 'Ambient', icon: 'ambient', run: () => shell.startAmbient({ filter, title: name }) },
    ] as Item[]).map(b => ({ ...b, about } as Item)),
  }, ...rows], [rows, list.items]);
  return <Rows {...p} rows={all} grid queue={list.items} onNearEnd={list.more} loading={false} />;
}

function SceneView({ scene, queue, ...p }: ViewProps & { scene: Scene; queue: Scene[] }) {
  const shell = useShell();
  const pins = useStore().data.pins;
  const [rating, setRating] = useState(scene.rating100 ?? null);
  const pinned = pins.includes(scene.id);
  const perfs = useData('tv-cast-' + scene.id, () => (scene.performers.length
    ? items(q.performers({ per_page: scene.performers.length }, null, scene.performers.map(x => x.id))) : Promise.resolve([] as Performer[])));
  const like = useData('tv-like-' + scene.id, () => becauseRows([{ ...scene, rating100: null }], [scene.id]).then(r => (r[0] ? r[0].row : [])));
  const resume = scene.resume_time && scene.resume_time > 5;
  const rows = useMemo(() => {
    const rate = (n: number | null) => { const was = rating; setRating(n); mut.scene(scene.id, { rating100: n }).then(() => { scene.rating100 = n; }, () => setRating(was)); };
    const stars = Math.round((rating || 0) / 20);
    const buttons = ([
      { type: 'button', key: 'play', label: resume ? 'Resume' : 'Play', icon: 'play', run: () => shell.play(scene, { queue }) },
      ...(resume ? [{ type: 'button', key: 'restart', label: 'Start over', run: () => shell.play(scene, { queue, restart: true }) }] : []),
      { type: 'button', key: 'rate', label: stars ? plural(stars, 'star') : 'Rate', icon: 'star', on: !!stars, run: () => rate(stars >= 5 ? null : (stars + 1) * 20) },
      { type: 'button', key: 'pin', label: pinned ? 'Pinned' : 'Pin', icon: 'pin', on: pinned, run: () => togglePin(scene.id) },
    ] as Item[]).map(b => ({ ...b, about: sceneItem(scene) } as Item));
    return [
      { id: 'buttons', kind: 'buttons', items: buttons },
      perfs.data?.length ? { id: 'cast', title: 'Cast', kind: 'performer', items: perfs.data.map(x => performerItem(x)) } : null,
      sceneRow('like', 'More like this', like.data || undefined),
    ].filter(Boolean) as TvRow[];
  }, [scene, rating, pinned, perfs.data, like.data, resume]);
  return <Rows {...p} rows={rows} details loading={false} />;
}

// -------------------------------------------------------------------- rows

function Rows({ rows, on, root, open, choose, grid, menuKey, loading, onNearEnd, empty, queue, details }: ViewProps & {
  rows: TvRow[]; grid?: boolean; menuKey?: string; loading?: boolean; onNearEnd?: () => void; empty?: string; queue?: Scene[]; details?: boolean;
}) {
  const shell = useShell();
  const [nav, setNav] = useState<Nav>(() => start());
  const here = Math.max(0, MENU.findIndex(m => m.key === menuKey));
  const lens = useMemo(() => rows.map(r => ({ id: r.id, length: r.items.length })), [rows]);
  const r = activeRow(nav, lens);
  const row = rows[r] as TvRow | undefined;
  const col = row ? activeCol(nav, lens[r]) : 0;
  const item = row?.items[col];
  // Until a key is pressed nav.row is empty, which means the first row, whatever loads above.
  useEffect(() => { if (onNearEnd && r >= rows.length - 3) onNearEnd(); }, [r, rows.length]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { if (rows.length) tvApp?.ready(); }, [rows.length > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = (it: Item, inRow: TvRow) => {
    if (it.type === 'button') it.run();
    else if (it.type === 'scene') open({ type: 'scene', scene: it.scene, queue: queue ? queue.slice(Math.max(0, queue.findIndex(s => s.id === it.scene.id))) : queueFrom(inRow, it.key) });
    else if (it.type === 'performer') open({ type: 'performer', performer: it.performer });
    else open({ type: 'category', id: it.id, name: it.name });
  };
  // Back inside a view: from a lower row to the top first, then out.
  const back = (): boolean => {
    // Back on the open menu closes the app, or the menu in a browser.
    if (nav.zone === 'menu') { if (tvApp && root) return false; setNav(n => ({ ...n, zone: 'rows' })); return true; }
    if (root && r > 0) { setNav(n => ({ ...n, row: rows[0].id })); return true; }
    if (!root) { window.history.back(); return true; }
    setNav(n => ({ ...n, zone: 'menu', menu: here }));
    return true;
  };

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  const last = useRef(0);
  keys.current = e => {
    if (document.querySelector(OVERLAYS)) return;
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const dir = ({ ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' } as Record<string, Dir>)[e.key];
    if (dir) {
      e.preventDefault();
      e.stopImmediatePropagation();
      const t = performance.now();
      if (e.repeat && t - last.current < 110) return; // a held key, at a pace you can follow
      last.current = t;
      setNav(n => {
        const next = (grid ? moveGrid : moveNav)(n, dir, lens, MENU.length);
        return next.zone === 'menu' && n.zone !== 'menu' ? { ...next, menu: here } : next; // the menu opens on this page
      });
      return;
    }
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      if (nav.zone === 'menu') { choose(MENU[nav.menu].key); setNav(n => ({ ...n, zone: 'rows' })); } else if (item && row) act(item, row);
      return;
    }
    if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack' || e.key === 'BrowserBack') { e.preventDefault(); e.stopImmediatePropagation(); back(); return; }
    if ((e.key === 'MediaPlayPause' || e.key === 'MediaPlay') && item) {
      const s = item.type === 'scene' ? item.scene : item.type === 'button' && item.about?.type === 'scene' ? item.about.scene : null;
      if (s) { e.preventDefault(); e.stopImmediatePropagation(); shell.play(s, { queue: queue || (row ? queueFrom(row, 's' + s.id) : []) }); }
    }
  };
  useEffect(() => {
    if (!on) return undefined;
    const h = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', h, true);
    // For a TV app's Back button: true when Lounge dealt with it.
    (window as any).__loungeTvBack = () => {
      if (document.querySelector(OVERLAYS)) { window.history.back(); return true; }
      return back();
    };
    return () => { window.removeEventListener('keydown', h, true); delete (window as any).__loungeTvBack; };
  });

  const tops: number[] = [];
  rows.reduce((y, x, i) => { tops[i] = y; return y + CARD[x.kind].height + (x.kind === 'buttons' ? 0 : x.title ? 6.5 : 1); }, 0);
  const about = item?.type === 'button' ? item.about : item;
  return (
    <div className={'lg-tv-screen' + (details && r === 0 ? ' is-details' : '')}>
      <Backdrop item={about} on={on} />
      <Header item={about} full={!!details && r === 0} />
      <div className="lg-tv-rows">
        {loading && !rows.length ? <p className="lg-tv-wait">Loading…</p> : null}
        {!loading && !rows.length && empty ? <p className="lg-tv-wait">{empty}</p> : null}
        <div className="lg-tv-track" style={{ transform: `translate3d(0, ${-(tops[r] || 0)}vh, 0)` }}>
          {rows.map((x, i) => (i < r - 1 || i > r + 2 ? null : (
            <Strip key={x.id} row={x} top={tops[i]} col={activeCol(nav, lens[i])} active={i === r && nav.zone === 'rows'} past={i < r}
              onPick={(it, c) => { setNav(n => ({ ...n, zone: 'rows', row: x.id, cols: { ...n.cols, [x.id]: c } })); act(it, x); }} />
          )))}
        </div>
      </div>
      <Menu open={nav.zone === 'menu'} index={nav.menu} current={menuKey} onPick={choose} />
    </div>
  );
}

function Strip({ row, top, col, active, past, onPick }: { row: TvRow; top: number; col: number; active: boolean; past: boolean; onPick: (it: Item, col: number) => void }) {
  const c = CARD[row.kind];
  const shift = stripShift(col, row.items.length, c.visible);
  return (
    <section className={'lg-tv-row is-' + row.kind + (active ? ' is-active' : '') + (past ? ' is-past' : '')} style={{ top: top + 'vh' }}>
      {row.title ? <h2>{row.title}{row.note && active ? <i>{row.note}</i> : null}</h2> : null}
      <div className="lg-tv-strip" style={{ transform: `translate3d(${-shift * c.step}vw, 0, 0)` }}>
        {row.items.map((it, i) => (i < shift - 1 || i > shift + c.visible + 1 ? null : (
          <div key={it.key} className={'lg-tv-item' + (active && i === col ? ' is-focus' : '')} style={{ left: i * c.step + 'vw', width: c.w + 'vw' }}
            role="button" aria-selected={active && i === col} onClick={() => onPick(it, i)}>
            <Card item={it} />
          </div>
        )))}
      </div>
    </section>
  );
}

const Card = React.memo(function Card({ item }: { item: Item }) {
  if (item.type === 'button') return <span className={'lg-tv-btn' + (item.on ? ' is-on' : '')}>{item.icon ? <Icon name={item.icon} size={22} /> : null}{item.label}</span>;
  if (item.type === 'scene') return <SceneTile s={item.scene} />;
  if (item.type === 'performer') return <PerformerTile p={item.performer} />;
  return <CategoryTile id={item.id} name={item.name} note={item.note} />;
});

function SceneTile({ s }: { s: Scene }) {
  const src = useThumb(stillOf(s), 420);
  const f = s.files[0];
  const done = s.resume_time && f?.duration ? Math.min(1, s.resume_time / f.duration) : 0;
  return (
    <>
      <span className={'lg-tv-pic' + (isTall(f) ? ' is-tall' : '')}>
        {src ? <img src={src} alt="" /> : null}
        {f?.duration ? <i>{fmtDuration(f.duration)}</i> : null}
        {done > 0.02 ? <b><em style={{ width: done * 100 + '%' }} /></b> : null}
      </span>
      <span className="lg-tv-name">{sceneTitle(s)}</span>
    </>
  );
}
function PerformerTile({ p }: { p: Performer }) {
  const src = useThumb(p.image_path, 280);
  return (
    <>
      <span className="lg-tv-pic is-portrait">{src ? <img src={src} alt="" /> : null}</span>
      <span className="lg-tv-name">{p.name}</span>
      <span className="lg-tv-sub">{plural(p.scene_count, 'scene')}</span>
    </>
  );
}
function CategoryTile({ id, name, note }: { id: string; name: string; note?: string }) {
  const cover = useCover(id);
  const src = useThumb(cover, 420);
  return <span className="lg-tv-pic is-cat">{src ? <img src={src} alt="" /> : null}<span className="lg-tv-cat">{name}{note ? <i>{note}</i> : null}</span></span>;
}
function useCover(id: string): string | null {
  const own = getState().data.categories.find(c => c.tagId === id)?.cover || null;
  const auto = useData<string | null>(own ? 'tv-cover-none' : 'tv-cover-' + id, own ? () => Promise.resolve(null)
    : () => items(q.scenes({ per_page: 1, sort: 'random_' + ((daySeed() + Number(id)) % 100000000) }, tagFilter(id))).then(s => s[0]?.paths.screenshot || null));
  return own || auto.data || null;
}

// -------------------------------------------------------- backdrop and text

function useSettled<T>(value: T, ms: number): T | null {
  const [v, setV] = useState<T | null>(null);
  useEffect(() => { setV(null); const t = setTimeout(() => setV(() => value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

function Backdrop({ item, on }: { item?: Item; on: boolean }) {
  const scene = item?.type === 'scene' ? item.scene : null;
  const shell = useShell();
  const cover = useCoverFor(item);
  const url = scene ? stillOf(scene) : cover;
  const src = useThumb(url, 1100);
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => { if (src) { const t = setTimeout(() => setShown(src), 120); return () => clearTimeout(t); } return undefined; }, [src]);
  const settled = useSettled(scene, 1300);
  const tall = scene ? isTall(scene.files[0]) : item?.type === 'performer';
  return (
    <div className={'lg-tv-back' + (tall ? ' is-tall' : '')} aria-hidden="true">
      {shown ? <img key={shown} src={shown} alt="" /> : null}
      {on && !shell.covered && settled && !reduceMotion ? <SceneVideo key={settled.id} scene={settled} /> : null}
      <span className="lg-tv-shade" />
    </div>
  );
}
function useCoverFor(item?: Item): string | null {
  const id = item?.type === 'category' ? item.id : '';
  const own = id ? getState().data.categories.find(c => c.tagId === id)?.cover || null : null;
  const auto = useData<string | null>(!id || own ? 'tv-cover-none' : 'tv-cover-' + id, !id || own ? () => Promise.resolve(null)
    : () => items(q.scenes({ per_page: 1, sort: 'random_' + ((daySeed() + Number(id)) % 100000000) }, tagFilter(id))).then(s => s[0]?.paths.screenshot || null));
  if (item?.type === 'performer') return item.performer.image_path || null;
  return own || auto.data || null;
}

function Header({ item, full }: { item?: Item; full: boolean }) {
  if (!item) return <header className="lg-tv-head" />;
  if (item.type === 'scene') {
    const s = item.scene, f = s.files[0];
    const meta = [s.studio?.name, fmtDate(s.date), fmtDuration(f?.duration), resLabel(f), s.rating100 ? plural(Math.round(s.rating100 / 20), 'star') : ''].filter(Boolean);
    return (
      <header className="lg-tv-head">
        <h1>{sceneTitle(s)}</h1>
        <p className="lg-tv-meta">{meta.map((m, i) => <span key={i}>{m}</span>)}</p>
        <p className="lg-tv-cast">{castLine(s, 4)}</p>
        {full ? <p className="lg-tv-text">{detailsOf(s) || s.tags.slice(0, 10).map(t => t.name).join(', ')}</p> : null}
      </header>
    );
  }
  if (item.type === 'performer') {
    const p = item.performer, years = age(p.birthdate);
    return (
      <header className="lg-tv-head">
        <h1>{p.name}</h1>
        <p className="lg-tv-meta">{[plural(p.scene_count, 'scene'), years ? `Age ${years}` : '', p.country, p.favorite ? 'Favourite' : ''].filter(Boolean).map((m, i) => <span key={i}>{m}</span>)}</p>
      </header>
    );
  }
  if (item.type === 'category') return <header className="lg-tv-head"><h1>{item.name}</h1><p className="lg-tv-meta"><span>{item.note}</span></p></header>;
  return <header className="lg-tv-head" />;
}

function Menu({ open, index, current, onPick }: { open: boolean; index: number; current?: string; onPick: (key: string) => void }) {
  return (
    <nav className={'lg-tv-menu' + (open ? ' is-open' : '')} aria-label="Lounge">
      {MENU.map((m, i) => (
        <button key={m.key} type="button" tabIndex={-1} className={(open && i === index ? 'is-focus' : '') + (m.key === current ? ' is-current' : '')} onClick={() => onPick(m.key)}>
          <Icon name={m.icon} size={22} /><span>{say(m.label)}</span>
        </button>
      ))}
    </nav>
  );
}
