// Layouts for long lists of stages: a stacked feed and an expanding grid,
// plus the controls bar used by the Performers and Categories pages.
import { say } from '../lib/say';
import { React, useEffect, useRef, useState } from '../react';
import { canHover, reduceMotion } from '../shell/context';
import { Choice } from './controls';

const typing = (e: KeyboardEvent) => {
  const t = e.target as HTMLElement | null;
  return !!t && !!t.matches && t.matches('input, textarea, select');
};

// Stacked: one stage per item; only the one nearest the middle of the screen plays.
// J and K jump to the next and previous item. `onEnd` loads the next page.
export function StageFeed<T>({ items, keyOf, labelOf, render, onEnd }: {
  items: T[]; keyOf: (t: T) => string; labelOf: (t: T) => string;
  render: (t: T, near: boolean, active: boolean) => React.ReactNode; onEnd?: () => void;
}) {
  const [active, setActive] = useState<string | null>(null);
  const activeRef = useRef<string | null>(null);
  activeRef.current = active;
  const els = useRef(new Map<string, Element>());
  useEffect(() => {
    let raf = 0;
    const pick = () => {
      raf = 0;
      const mid = window.innerHeight / 2;
      let best: string | null = null, bestDist = Infinity;
      for (const [id, el] of els.current) {
        const r = el.getBoundingClientRect();
        if (r.bottom < 0 || r.top > window.innerHeight) continue;
        const d = Math.abs(r.top + r.height / 2 - mid);
        if (d < bestDist) { bestDist = d; best = id; }
      }
      setActive(best);
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(pick); };
    const onKey = (e: KeyboardEvent) => {
      const dir = e.key === 'j' || e.key === 'J' ? 1 : e.key === 'k' || e.key === 'K' ? -1 : 0;
      if (!dir || e.altKey || e.ctrlKey || e.metaKey || typing(e)) return;
      if (document.querySelector('.lg-sheet, .lg-drawer, .lg-ambient')) return;
      e.preventDefault();
      e.stopPropagation();
      const keys = items.map(keyOf);
      const at = keys.indexOf(activeRef.current || '');
      const next = keys[Math.max(0, Math.min(keys.length - 1, at + dir))];
      els.current.get(next)?.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', onScroll);
    document.addEventListener('keydown', onKey, true);
    onScroll();
    return () => {
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', onScroll);
      document.removeEventListener('keydown', onKey, true);
      cancelAnimationFrame(raf);
    };
  }, [items]); // eslint-disable-line react-hooks/exhaustive-deps
  const register = (id: string, el: Element | null) => { if (el) els.current.set(id, el); else els.current.delete(id); };
  return (
    <div className="lg-feed">
      {items.map(it => {
        const id = keyOf(it);
        return <FeedItem key={id} id={id} label={labelOf(it)} active={active === id} register={register} render={(near, on) => render(it, near, on)} />;
      })}
      {onEnd ? <EndSentinel onNear={onEnd} /> : null}
    </div>
  );
}

// Stages are heavy (pictures, a video, a strip): one far off screen is taken down to an empty box of the
// same height, and comes back when it's near again. So a long list costs no more than a short one.
let stageHeight = 560; // what a stage last measured, for ones not shown yet
function FeedItem({ id, label, active, register, render }: {
  id: string; label: string; active: boolean; register: (id: string, el: Element | null) => void;
  render: (near: boolean, active: boolean) => React.ReactNode;
}) {
  const ref = useRef<HTMLElement>(null);
  const [near, setNear] = useState(false);
  const [height, setHeight] = useState(0);
  useEffect(() => { register(id, ref.current); return () => register(id, null); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) { setNear(true); return; }
      if (el.contains(document.activeElement)) return; // the keyboard is in here
      const h = el.offsetHeight;
      if (h) { setHeight(h); if (el.childElementCount) stageHeight = h; }
      setNear(false);
    }, { rootMargin: '1600px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <section className={'lg-feed-item' + (active ? ' is-active' : '')} ref={ref} aria-label={label} data-pid={id}
      style={near ? undefined : { height: height || stageHeight }}>{near ? render(near, active) : null}</section>
  );
}

// Lists load by themselves as you scroll, up to a point; then a button, so a big library never becomes
// one endless page. `auto` is for onEnd, `button` goes under the list.
const STOP = 200;
export function useStops(list: { key: string; items: unknown[]; count: number; loading: boolean; more: () => void }) {
  const [at, setAt] = useState({ key: '', stop: STOP });
  const loaded = list.items.length;
  const first = useRef({ key: '', n: 0 }); // coming back to a list that was already longer
  if (first.current.key !== list.key && loaded) first.current = { key: list.key, n: loaded };
  const stop = Math.max(at.key === list.key ? at.stop : STOP, first.current.key === list.key ? first.current.n : 0);
  const waiting = loaded >= stop && loaded < list.count;
  return {
    auto: waiting ? undefined : list.more,
    button: waiting ? (
      <div className="lg-more">
        <button type="button" className="lg-btn" data-nav="" onClick={() => { setAt({ key: list.key, stop: loaded + STOP }); list.more(); }}>Show more</button>
        <span className="lg-hint">{loaded.toLocaleString()} of {list.count.toLocaleString()}</span>
      </div>
    ) : null,
  };
}

// Calls onNear while the end of the list is close to the viewport: when it comes near, and again after each
// render for as long as it stays there (a page that arrives may not push it away). onNear ignores calls while loading.
export function EndSentinel({ onNear }: { onNear: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const cb = useRef(onNear);
  const near = useRef(false);
  cb.current = onNear;
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => { near.current = e.isIntersecting; if (e.isIntersecting) cb.current(); }, { rootMargin: '1200px 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  useEffect(() => { if (near.current) cb.current(); });
  return <div ref={ref} className="lg-end" aria-hidden="true" />;
}

// Grid: cards; choosing one opens its stage across the full width below its row.
export function ExpandGrid<T>({ items, keyOf, className, renderCard, renderPanel, onEnd }: {
  items: T[]; keyOf: (t: T) => string; className?: string;
  renderCard: (t: T, open: boolean, toggle: () => void) => React.ReactNode;
  renderPanel: (t: T, close: () => void) => React.ReactNode; onEnd?: () => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [cols, setCols] = useState(6);
  const grid = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = grid.current;
    if (!el) return undefined;
    const measure = () => setCols(Math.max(1, getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const idx = items.findIndex(it => keyOf(it) === open);
  const after = idx < 0 ? -1 : Math.min(items.length - 1, Math.floor(idx / cols) * cols + cols - 1);
  const out: React.ReactNode[] = [];
  items.forEach((it, k) => {
    const id = keyOf(it);
    out.push(<React.Fragment key={id}>{renderCard(it, id === open, () => setOpen(open === id ? null : id))}</React.Fragment>);
    if (k === after) out.push(<ExpandPanel key={'panel-' + open} id={open!}>{renderPanel(items[idx], () => setOpen(null))}</ExpandPanel>);
  });
  return (
    <>
      <div className={'lg-pgrid ' + (className || '')} ref={grid}>{out}</div>
      {onEnd ? <EndSentinel onNear={onEnd} /> : null}
    </>
  );
}

function ExpandPanel({ id, children }: { id: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => { ref.current?.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' }); }, [id]);
  return <div className="lg-pgrid-panel" ref={ref}>{children}</div>;
}

export interface SortOption { value: string; label: string; dir: 'ASC' | 'DESC' }

const TWO_LAYOUTS = [{ value: 'stacked', label: 'Stacked' }, { value: 'grid', label: 'Grid' }];
export function ListBar<L extends string>({ text, setText, placeholder, searchLabel, sorts, sort, onSort, chips, layout, layouts, onLayout, extra, hint, gear }: {
  text: string; setText: (v: string) => void; placeholder: string; searchLabel: string;
  sorts: SortOption[]; sort: string; onSort: (v: string) => void; chips?: React.ReactNode;
  layout: L; layouts?: { value: string; label: string }[]; onLayout: (v: L) => void; extra?: React.ReactNode; hint?: string; gear?: React.ReactNode;
}) {
  return (
    <div className="lg-pp-bar">
      <input className="lg-input lg-pp-search" type="search" placeholder={placeholder} value={text} data-nav=""
        aria-label={searchLabel} onChange={e => setText(e.target.value)} />
      <div className="lg-pp-scroll">
        <div className="lg-pp-controls">
          <label className="lg-select">
            <span className="lg-visually-hidden">Sort</span>
            <select value={sort} data-nav="" onChange={e => onSort(e.target.value)}>
              {sorts.map(o => <option key={o.value} value={o.value}>{say(o.label)}</option>)}
            </select>
          </label>
          {chips}
        </div>
        <div className="lg-pp-controls">
          {hint && canHover && (layouts || layout === 'stacked') ? <span className="lg-pp-hint">{hint}</span> : null}
          <Choice small name="Layout" value={layout as string} onChange={v => onLayout(v as L)} options={layouts || TWO_LAYOUTS} />
          {extra}
          {gear}
        </div>
      </div>
    </div>
  );
}

// Debounced value, for search boxes that query the server.
export function useDebounced<T>(value: T, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}
