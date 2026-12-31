import { say } from '../lib/say';
import { gql, items, performerFilter, q } from '../api/gql';
import type { Performer, Scene } from '../api/types';
import { GalleryCard, PerformerCard, SceneCard } from '../components/cards';
import { Icon } from '../components/Icon';
import { Row } from '../components/rows';
import { ProfileHero } from '../components/profileHero';
import { useData, usePaged } from '../data/useData';
import { age, fmtDate, plural } from '../lib/format';
import { backToPerformers, Link, plainClick, ROUTES, session } from '../lib/nav';
import { returnId } from '../lib/perfReturn';
import { compareUrl } from './performers/compare';
import { openPhotoSearch, takePhotoFlag } from '../lib/photoSearch';
import { React, useEffect, useMemo } from '../react';
import { useStore } from '../settings/store';
import { useFocus } from '../companion/screen';
import { GearButton } from '../shell/Shell';

export const STASH_PROFILE_FLAG = 'lounge-stash-profile';
const PAGE = 24;

const openStashProfile = (id: string) => (e: React.MouseEvent) => {
  e.preventDefault();
  session.set(STASH_PROFILE_FLAG, id);
  window.location.href = '/performers/' + id;
};

// Who this performer appears with most, from a sample of their scenes.
function useTogether(id: string) {
  const { data } = useData<Scene[]>('together-' + id, () => items(q.scenes({ per_page: 200, sort: 'date', direction: 'DESC' }, performerFilter(id))));
  return useMemo(() => {
    const counts = new Map<string, { id: string; name: string; image_path?: string; together: number }>();
    for (const s of data || []) {
      for (const o of s.performers) {
        if (o.id === id) continue;
        const c = counts.get(o.id) || { ...o, together: 0 };
        c.together++;
        counts.set(o.id, c);
      }
    }
    return [...counts.values()].sort((a, b) => b.together - a.together || a.name.localeCompare(b.name));
  }, [data, id]);
}

// Performers Toolkit (a separate plugin) has a picture picker and a stash-box link review per performer.
function useToolkit(): boolean {
  const { data } = useData('ptk-enabled', () =>
    gql('{ plugins { id enabled } }').then(d => (d.plugins || []).some((x: any) => x.id === 'PerformersToolkit' && x.enabled)).catch(() => false));
  return !!data;
}

export function Profile({ id }: { id: string }) {
  const { family } = useStore();
  const { data: p, loading, error } = useData<Performer | null>('profile-' + id, () => q.performer(id));
  useEffect(() => { if (takePhotoFlag()) openPhotoSearch(); }, [id]);
  const toolkit = useToolkit();
  const scenes = usePaged<Scene>('profile-scenes-' + id,
    page => q.scenes({ page, per_page: PAGE, sort: 'date', direction: 'DESC' }, performerFilter(id)));
  const galleries = useData('profile-galleries-' + id, () => items(q.galleries({ per_page: 40, sort: 'date', direction: 'DESC' }, performerFilter(id))));
  const together = useTogether(id);
  useFocus(p ? { kind: 'performer', performer: p } : null, [p]);
  if (loading) return <div className="lg-pp-loading lg-profile-loading" aria-busy="true" />;
  if (error || !p) return <p className="lg-error lg-profile-missing">{error ? 'This profile didn’t load: ' + error.message : 'This profile no longer exists.'}</p>;
  const years = age(p.birthdate);
  const facts = ([
    ['Also known as', (p.alias_list || []).join(', ')],
    ['Born', p.birthdate ? fmtDate(p.birthdate) + (years ? ` (${years})` : '') : ''],
    ['Country', p.country],
    ['Ethnicity', family ? null : p.ethnicity],
    ['Height', !family && p.height_cm ? p.height_cm + ' cm' : ''],
    ['Measurements', family ? null : p.measurements],
    ['Hair', family ? null : p.hair_color],
    ['Eyes', family ? null : p.eye_color],
    ['Career', p.career_start || p.career_end ? `${p.career_start || '?'}–${p.career_end || 'now'}` : ''],
    ['Tattoos', family ? null : p.tattoos],
    ['Piercings', family ? null : p.piercings],
  ] as [string, string | null | undefined][]).filter(([, v]) => v);
  const remaining = scenes.count - scenes.items.length;
  return (
    <div className="lg-profile">
      <div className="lg-profile-bar">
        <Link to={ROUTES.performers} className="lg-tool-link lg-back" data-nav=""
          onClick={e => { if (returnId() === id && plainClick(e) && window.history.length > 1) { e.preventDefault(); backToPerformers(id); } }}>
          <Icon name="left" size={18} />{say('All performers')}</Link>
        <div className="lg-pp-controls">
          {/* Performer Image Search puts its "Search Images" button here. */}
          <span className="detail-header-buttons lg-pis-slot" />
          <span className="performer-name" hidden>{p.name}</span>
          {toolkit ? <>
            <Link to={`/performerstoolkit?pic=${id}&back=${encodeURIComponent('/performers/' + id)}`} className="lg-tool-link" data-nav=""
              title={family ? 'Performers Toolkit: change their picture' : 'Performers Toolkit: change their picture or full-body picture'}>Picture</Link>
            {family ? null : (
            <Link to={`/performerstoolkit?link=${id}`} className="lg-tool-link" data-nav=""
              title="Performers Toolkit: find or review their stash-box (StashDB) link">Stash-box link</Link>
            )}
          </> : null}
          <Link to={compareUrl([id])} className="lg-tool-link" data-nav="" title="Compare with up to two others">Compare</Link>
          <a className="lg-tool-link" href={'/performers/' + id} onClick={openStashProfile(id)}>Edit in Stash</a>
          <GearButton />
        </div>
      </div>
      <ProfileHero p={p} />
      {facts.length || p.details ? (
        <section className="lg-profile-about" aria-label={'About ' + p.name}>
          {facts.length ? <dl className="lg-bio-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : null}
          {p.details ? <p className="lg-bio">{p.details}</p> : null}
        </section>
      ) : null}
      <section className="lg-row">
        <header className="lg-row-head">
          <div className="lg-row-heading">
            <h2 className="lg-row-title">{say('Scenes')}</h2>
            {scenes.count ? <p className="lg-row-note">{plural(scenes.count, 'scene')}, newest first</p> : null}
          </div>
        </header>
        {scenes.loading && !scenes.items.length
          ? <div className="lg-strip lg-placeholder">{Array.from({ length: 4 }, (_, k) => <div key={k} className="lg-ghost" />)}</div>
          : <div className="lg-grid lg-grid-plain">{scenes.items.map(s => <SceneCard key={s.id} scene={s} />)}</div>}
        {remaining > 0 ? (
          <div className="lg-more">
            <button type="button" className="lg-btn" data-nav="" disabled={scenes.loading} onClick={scenes.more}>
              {scenes.loading ? 'Loading…' : `Show ${Math.min(PAGE, remaining)} more`}
            </button>
          </div>
        ) : null}
      </section>
      {(galleries.data || []).length ? <Row title="Galleries" kind="galleries">{galleries.data!.map(g => <GalleryCard key={g.id} g={g} />)}</Row> : null}
      {together.length ? (
        <Row title="Appears with" kind="performers">
          {together.map(o => <PerformerCard key={o.id} p={{ ...o, scene_count: 0 }} note={o.together === 1 ? say('One scene together') : say(`${o.together} scenes together`)} />)}
        </Row>
      ) : null}
    </div>
  );
}
