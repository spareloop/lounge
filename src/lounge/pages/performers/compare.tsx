// Compare: two or three performers side by side. Picking them on the Performers page
// (CompareProvider + the selection bar), and the Compare page itself.
import { say } from '../../lib/say';
import { q } from '../../api/gql';
import type { Performer } from '../../api/types';
import { familyMode } from '../../settings/store';
import { SceneCard } from '../../components/cards';
import { mut } from '../../api/gql';
import { Stars, useSaved } from '../../components/controls';
import { cropBox, useFullBody } from '../../components/fullBody';
import { Icon } from '../../components/Icon';
import { useDebounced } from '../../components/lists';
import { useData } from '../../data/useData';
import { fmtDate, plural } from '../../lib/format';
import { go, Link, plainClick, ROUTES } from '../../lib/nav';
import { returnId } from '../../lib/perfReturn';
import { ageOn, best, hours, parseIds, perfStats, since } from '../../logic/perfList';
import { React, useContext, useEffect, useState } from '../../react';
import { GearButton } from '../../shell/Shell';
import { compareScenes, together } from './data';

export const COMPARE_PATH = ROUTES.performers + '/compare';
export const MAX_COMPARE = 3;
export const compareUrl = (ids: string[]) => COMPARE_PATH + '?ids=' + ids.join(',');

// ---------------------------------------------------------------- picking
export interface Picking { on: boolean; picked: string[]; toggle: (id: string) => void }
export const CompareCtx = React.createContext<Picking>({ on: false, picked: [], toggle: () => {} });
export const usePicking = () => useContext(CompareCtx);

export function CompareBar({ picked, names, onCancel, onGo }: { picked: string[]; names: string[]; onCancel: () => void; onGo: () => void }) {
  return (
    <div className="lg-cmp-bar" role="region" aria-label="Compare">
      <span>{picked.length ? names.join(', ') : say('Pick two or three performers')}</span>
      <button type="button" className="lg-btn" data-nav="" onClick={onCancel}>Cancel</button>
      <button type="button" className="lg-btn lg-btn-primary" data-nav="" disabled={picked.length < 2} onClick={onGo}>
        Compare{picked.length >= 2 ? ' ' + picked.length : ''}</button>
    </div>
  );
}

// ------------------------------------------------------------------- page
let countryNames: Intl.DisplayNames | null = null;
const countryName = (c?: string | null) => {
  if (!c) return null;
  try { countryNames = countryNames || new Intl.DisplayNames(['en'], { type: 'region' }); return countryNames.of(c.toUpperCase()) || c; } catch { return c; }
};

export function ComparePage() {
  const [ids, setIds] = useState(() => parseIds(new URLSearchParams(window.location.search).get('ids')));
  useEffect(() => {
    window.history.replaceState(window.history.state, '', compareUrl(ids)); // commas, not %2C
  }, [ids.join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const people = useData<(Performer | null)[]>('cmp-p-' + ids.join(), () => Promise.all(ids.map(id => q.performer(id))));
  const scenes = useData<any[][]>('cmp-s-' + ids.join(), () => Promise.all(ids.map(compareScenes)));
  const shared = useData('cmp-t-' + ids.join(), () => (ids.length > 1 ? together(ids) : Promise.resolve([])));
  const ps = (people.data || []).filter(Boolean) as Performer[];
  const stats = (scenes.data || []).map(perfStats);
  const remove = (id: string) => setIds(x => x.filter(y => y !== id));
  const add = (id: string) => setIds(x => (x.includes(id) || x.length >= MAX_COMPARE ? x : [...x, id]));

  type Row = { label: string; show: (p: Performer, k: number) => React.ReactNode; value?: (p: Performer, k: number) => number | string | null };
  const s = (k: number) => stats[k];
  const groups: { title: string; rows: Row[] }[] = [
    {
      title: 'Your viewing',
      rows: [
        { label: 'Plays', show: (_p, k) => s(k)?.plays ?? '…', value: (_p, k) => s(k)?.plays ?? null },
        { label: 'Watch time', show: (_p, k) => (s(k) ? hours(s(k).watched) : '…'), value: (_p, k) => (s(k) && s(k).watched >= 60 ? s(k).watched : null) },
        { label: 'Last watched', show: (_p, k) => (s(k) ? since(s(k).last) || 'Never' : '…'), value: (_p, k) => s(k)?.last ?? null },
        { label: 'Your rating', show: p => <RatingCell p={p} />, value: p => p.rating100 ?? null },
        { label: 'Favourite', show: p => (p.favorite ? <span className="lg-cmp-fav"><Icon name="heart" size={16} />Yes</span> : 'No') },
      ],
    },
    {
      title: 'In your library',
      rows: [
        { label: say('Scenes'), show: (p, k) => s(k)?.scenes ?? p.scene_count, value: (p, k) => s(k)?.scenes ?? p.scene_count },
        { label: 'Total length', show: (_p, k) => (s(k) ? hours(s(k).length) : '…'), value: (_p, k) => s(k)?.length ?? null },
        { label: say('Newest scene'), show: (_p, k) => (s(k)?.newest ? fmtDate(s(k).newest!) : '—'), value: (_p, k) => s(k)?.newest ?? null },
        { label: 'Main studio', show: (_p, k) => s(k)?.studio || '—' },
      ],
    },
    {
      title: 'About',
      rows: [
        { label: 'Age', show: p => ageOn(p.birthdate) ?? '—' },
        { label: 'Country', show: p => countryName(p.country) || '—' },
        ...(familyMode() ? [] : [
          { label: 'Ethnicity', show: (p: Performer) => p.ethnicity || '—' },
          { label: 'Height', show: (p: Performer) => (p.height_cm ? p.height_cm + ' cm' : '—') },
          { label: 'Measurements', show: (p: Performer) => p.measurements || '—' },
          { label: 'Hair', show: (p: Performer) => p.hair_color || '—' },
          { label: 'Eyes', show: (p: Performer) => p.eye_color || '—' },
        ]),
        { label: 'Career', show: p => (p.career_start || p.career_end ? `${p.career_start || '?'}–${p.career_end || 'now'}` : '—') },
        { label: 'Also known as', show: p => (p.alias_list || []).slice(0, 4).join(', ') || '—' },
      ],
    },
  ];

  const back = (e: React.MouseEvent) => { if (returnId() && plainClick(e) && window.history.length > 1) { e.preventDefault(); window.history.back(); } };
  return (
    <div className="lg-cmp">
      <div className="lg-profile-bar lg-cmp-top">
        <Link to={ROUTES.performers} className="lg-tool-link lg-back" data-nav="" onClick={back}><Icon name="left" size={18} />{say('All performers')}</Link>
        <div className="lg-pp-controls"><GearButton /></div>
      </div>
      <header className="lg-pp-head"><h1 className="lg-pp-title">Compare</h1></header>
      {people.loading && !ps.length && ids.length ? <div className="lg-pp-loading" aria-busy="true" /> : null}
      <div className="lg-cmp-scroll">
        <table className="lg-cmp-table" style={{ '--lg-cmp-cols': Math.max(ps.length, 1) } as React.CSSProperties}>
          <thead>
            <tr>
              <th scope="col"><span className="lg-visually-hidden">{say('Performer')}</span></th>
              {ps.map(p => <th key={p.id} scope="col"><Head p={p} onRemove={() => remove(p.id)} /></th>)}
              {ps.length < MAX_COMPARE ? <th scope="col" className="lg-cmp-addcol"><AddPerformer exclude={ids} onAdd={add} first={!ps.length} /></th> : null}
            </tr>
          </thead>
          {ps.length ? groups.map(g => (
            <tbody key={g.title}>
              <tr className="lg-cmp-group"><th colSpan={ps.length + 1 + (ps.length < MAX_COMPARE ? 1 : 0)} scope="colgroup">{g.title}</th></tr>
              {g.rows.map(r => {
                const wins = r.value && ps.length > 1 ? best(ps.map((p, k) => r.value!(p, k))) : new Set<number>();
                return (
                  <tr key={r.label}>
                    <th scope="row">{r.label}</th>
                    {ps.map((p, k) => <td key={p.id} className={wins.has(k) ? 'is-best' : ''}>{r.show(p, k)}</td>)}
                    {ps.length < MAX_COMPARE ? <td /> : null}
                  </tr>
                );
              })}
            </tbody>
          )) : null}
        </table>
      </div>
      {ps.length > 1 ? (
        <section className="lg-row">
          <header className="lg-row-head"><div className="lg-row-heading">
            <h2 className="lg-row-title">Together</h2>
            <p className="lg-row-note">{shared.data ? (shared.data.length ? plural(shared.data.length, 'scene') + ' with all of them' : say('No scenes with all of them yet')) : 'Looking…'}</p>
          </div></header>
          {shared.data && shared.data.length ? <div className="lg-grid lg-grid-plain">{shared.data.map(sc => <SceneCard key={sc.id} scene={sc} />)}</div> : null}
        </section>
      ) : null}
    </div>
  );
}

function RatingCell({ p }: { p: Performer }) {
  const [rating, setRating] = useSaved(p.rating100 ?? null, v => mut.performer(p.id, { rating100: v }).then(() => { p.rating100 = v; }), p.id);
  return <Stars value={rating} label={'Rate ' + p.name} onChange={setRating} />;
}

function Head({ p, onRemove }: { p: Performer; onRemove: () => void }) {
  const fb = useFullBody(p.id);
  const pic = fb ? fb.src : p.image_path;
  const href = '/performers/' + p.id;
  return (
    <div className="lg-cmp-head">
      <Link to={href} className="lg-performer" data-nav="" aria-label={'Open ' + p.name}>
        <div className="lg-portrait">{pic ? <img src={pic} alt="" decoding="async" style={{ objectViewBox: fb ? cropBox(fb.crop) : undefined } as React.CSSProperties} /> : null}</div>
      </Link>
      <div className="lg-cmp-name">
        <Link to={href} data-nav="">{p.name}</Link>
        <button type="button" className="lg-icon-btn" data-nav="" aria-label={'Remove ' + p.name} title="Remove" onClick={onRemove}><Icon name="close" size={16} /></button>
      </div>
    </div>
  );
}

function AddPerformer({ exclude, onAdd, first }: { exclude: string[]; onAdd: (id: string) => void; first: boolean }) {
  const [text, setText] = useState('');
  const term = useDebounced(text.trim(), 250);
  const found = useData<Performer[]>('cmp-find-' + term, () =>
    (term ? q.performers({ q: term, per_page: 8, sort: 'scenes_count', direction: 'DESC' }) : Promise.resolve({ count: 0, items: [] as Performer[] })).then(r => r.items));
  return (
    <div className="lg-cmp-add">
      <p>{first ? 'Choose who to compare' : 'Add someone'}</p>
      <input className="lg-input" type="search" placeholder="Search by name" value={text} data-nav="" aria-label={'Find someone to add'}
        onChange={e => setText(e.target.value)} />
      {term ? (
        <ul>
          {(found.data || []).filter(p => !exclude.includes(p.id)).map(p => (
            <li key={p.id}><button type="button" data-nav="" onClick={() => { onAdd(p.id); setText(''); }}>
              <span className="lg-cast-img">{p.image_path ? <img src={p.image_path} alt="" loading="lazy" /> : null}</span>
              <span>{p.name}<small>{plural(p.scene_count, 'scene')}</small></span>
            </button></li>
          ))}
          {found.data && !found.data.length ? <li className="lg-hint">Nobody by that name.</li> : null}
        </ul>
      ) : null}
    </div>
  );
}

export const openCompare = (ids: string[]) => go(compareUrl(ids));
