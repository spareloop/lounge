// A titled section of cards: a scrolling strip (cinematic) or a grid (editorial).
import { useData } from '../data/useData';
import { Link } from '../lib/nav';
import { React, useRef } from '../react';
import { reduceMotion } from '../shell/context';
import { useSettings } from '../settings/store';
import { Icon } from './Icon';

export type RowKind = 'scenes' | 'performers' | 'galleries' | 'categories';

// How many items an editorial grid shows (the first scene card leads at double size).
const EDITORIAL_COUNT: Record<RowKind, number> = { scenes: 9, performers: 12, galleries: 10, categories: 12 };

export function Row({ title, note, seeAll, seeAllLabel = 'See all', kind = 'scenes', children }: {
  title: string; note?: string; seeAll?: string; seeAllLabel?: string; kind?: RowKind; children: React.ReactNode;
}) {
  const editorial = useSettings().layout === 'editorial';
  const strip = useRef<HTMLDivElement>(null);
  const scroll = (dir: number) => {
    const el = strip.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.85, behavior: reduceMotion ? 'auto' : 'smooth' });
  };
  return (
    <section className={'lg-row lg-row-' + kind}>
      <header className="lg-row-head">
        <div className="lg-row-heading">
          <h2 className="lg-row-title">{title}</h2>
          {note ? <p className="lg-row-note">{note}</p> : null}
        </div>
        <div className="lg-row-tools">
          {seeAll ? <Link to={seeAll} className="lg-see-all" data-nav="">{seeAllLabel}</Link> : null}
          {editorial ? null : (
            <>
              <button type="button" className="lg-arrow" tabIndex={-1} aria-label="Scroll left" onClick={() => scroll(-1)}><Icon name="left" /></button>
              <button type="button" className="lg-arrow" tabIndex={-1} aria-label="Scroll right" onClick={() => scroll(1)}><Icon name="right" /></button>
            </>
          )}
        </div>
      </header>
      <div className={editorial ? 'lg-grid' : 'lg-strip'} ref={strip}>{children}</div>
    </section>
  );
}

export function RowPlaceholder({ title, kind = 'scenes' }: { title: string; kind?: RowKind }) {
  return (
    <section className={'lg-row lg-row-' + kind} aria-busy="true">
      <header className="lg-row-head"><div className="lg-row-heading"><h2 className="lg-row-title">{title}</h2></div></header>
      <div className="lg-strip lg-placeholder">{Array.from({ length: 6 }, (_, i) => <div key={i} className="lg-ghost" />)}</div>
    </section>
  );
}

export function RowError({ title, error }: { title: string; error: Error }) {
  return (
    <section className="lg-row">
      <header className="lg-row-head"><div className="lg-row-heading"><h2 className="lg-row-title">{title}</h2></div></header>
      <p className="lg-error">This row didn’t load: {error.message}</p>
    </section>
  );
}

export function DataRow<T>({ dataKey, fetcher, title, note, seeAll, kind = 'scenes', min = 1, render }: {
  dataKey: string; fetcher: () => Promise<T[]>; title: string; note?: string; seeAll?: string; kind?: RowKind; min?: number;
  render: (item: T, index: number) => React.ReactNode;
}) {
  const editorial = useSettings().layout === 'editorial';
  const { data, loading, error } = useData(dataKey, fetcher);
  if (loading) return <RowPlaceholder title={title} kind={kind} />;
  if (error) return <RowError title={title} error={error} />;
  if (!data || data.length < min) return null;
  const shown = editorial ? data.slice(0, EDITORIAL_COUNT[kind]) : data;
  return <Row title={title} note={note} seeAll={seeAll} kind={kind}>{shown.map(render)}</Row>;
}
