import { say } from '../../lib/say';
import { items, q, tagFilter } from '../../api/gql';
import type { Performer, Scene } from '../../api/types';
import { CategoryTile, GalleryCard, PerformerCard, SceneCard } from '../../components/cards';
import { DataRow, Row, RowPlaceholder } from '../../components/rows';
import { PerformerStage } from '../../components/stage';
import { never, useData } from '../../data/useData';
import { Because, becauseRows, continueScenes, LIMIT, MoreWith, moreWithRows, rediscoverScenes, spotlight } from './data';
import { daySeed, sceneTitle } from '../../lib/format';
import { Link, ROUTES } from '../../lib/nav';
import { React } from '../../react';
import { useShell } from '../../shell/context';
import type { SectionId } from '../../settings/schema';
import { useSettings, useStore } from '../../settings/store';

const renderScene = (s: Scene, i: number) => <SceneCard key={s.id} scene={s} lead={i === 0} />;
const renderPerformer = (p: Performer) => <PerformerCard key={p.id} p={p} />;

function ContinueSection() {
  return <DataRow dataKey="continue" title="Continue watching" render={renderScene} fetcher={continueScenes} />;
}

function RecentSection() {
  return <DataRow dataKey="recent" title="Recently added" seeAll="/scenes?sortby=created_at&sortdir=desc" render={renderScene}
    fetcher={() => items(q.scenes({ per_page: LIMIT, sort: 'created_at', direction: 'DESC' }))} />;
}

function RediscoverSection() {
  return <DataRow dataKey="rediscover" title="Rediscover" note={say('Scenes you haven’t played yet, shuffled every visit.')} render={renderScene}
    fetcher={rediscoverScenes} />;
}

// What's been watched lately, newest first (shared by the two sections below).
const useHistory = () => useData<Scene[]>('history', () =>
  items(q.scenes({ per_page: 60, sort: 'last_played_at', direction: 'DESC' }, { play_count: { value: 0, modifier: 'GREATER_THAN' } })));

function BecauseSection() {
  const editorial = useSettings().layout === 'editorial';
  const history = useHistory();
  const { data } = useData<Because[]>(history.data ? 'because' : 'because-later', history.data ? () => becauseRows(history.data!) : never);
  return (
    <>
      {(data || []).map(b => (
        <Row key={b.seed.id} title={'Because you watched ' + sceneTitle(b.seed)} note={b.why}>
          {(editorial ? b.row.slice(0, 9) : b.row).map(renderScene)}
        </Row>
      ))}
    </>
  );
}

function MoreWithSection() {
  const editorial = useSettings().layout === 'editorial';
  const history = useHistory();
  const { data } = useData<MoreWith[]>(history.data ? 'morewith' : 'morewith-later', history.data ? () => moreWithRows(history.data!) : never);
  return (
    <>
      {(data || []).map(r => (
        <Row key={r.p.id} title={'More with ' + r.p.name} seeAll={'/performers/' + r.p.id}>
          {(editorial ? r.row.slice(0, 9) : r.row).map(renderScene)}
        </Row>
      ))}
    </>
  );
}

function TopRatedSection() {
  return <DataRow dataKey="toprated" title="Top rated" seeAll="/scenes?sortby=rating&sortdir=desc" render={renderScene}
    fetcher={() => items(q.scenes({ per_page: LIMIT, sort: 'rating', direction: 'DESC' }, { rating100: { value: 0, modifier: 'GREATER_THAN' } }))} />;
}

function PerformersSection() {
  return <DataRow dataKey="performers" title={say('Performers')} kind="performers" seeAll={ROUTES.performers} render={renderPerformer}
    fetcher={() => items(q.performers({ per_page: 30, sort: 'scenes_count', direction: 'DESC' }, { scene_count: { value: 0, modifier: 'GREATER_THAN' } }))} />;
}

function FavouritesSection() {
  return <DataRow dataKey="favourites" title={say('Favourite performers')} kind="performers" render={renderPerformer}
    fetcher={() => items(q.performers({ per_page: 30, sort: 'name', direction: 'ASC' }, { filter_favorites: true }))} />;
}

function GalleriesSection() {
  return <DataRow dataKey="galleries" title="Galleries" kind="galleries" seeAll="/galleries?sortby=created_at&sortdir=desc"
    render={g => <GalleryCard key={g.id} g={g} />}
    fetcher={() => items(q.galleries({ per_page: LIMIT, sort: 'created_at', direction: 'DESC' }))} />;
}

function CategoriesSection() {
  const st = useStore();
  const editorial = useSettings().layout === 'editorial';
  const shell = useShell();
  if (!st.ready) return <RowPlaceholder title="Categories" kind="categories" />;
  const cats = st.data.categories;
  if (!cats.length) {
    return (
      <section className="lg-row lg-invite">
        <h2 className="lg-row-title">Categories</h2>
        <p>{say('Choose the tags you browse most and they’ll appear here as quick links, each with its own row of scenes.')}</p>
        <div className="lg-actions">
          <Link to={ROUTES.categories} className="lg-btn lg-btn-primary" data-nav="">Browse all categories</Link>
          <button type="button" className="lg-btn" data-nav="" onClick={() => shell.openSettings('categories')}>Choose in settings</button>
        </div>
      </section>
    );
  }
  return (
    <Row title="Categories" kind="categories" seeAll={ROUTES.categories}>
      {(editorial ? cats.slice(0, 12) : cats).map(c => <CategoryTile key={c.tagId} cat={c} />)}
    </Row>
  );
}

function CategoryRowsSection() {
  const st = useStore();
  if (!st.ready) return null;
  return (
    <>
      {st.data.categories.map(c => (
        <DataRow key={c.tagId} dataKey={'cat-' + c.tagId} title={c.name} seeAll={'/tags/' + c.tagId} render={renderScene}
          fetcher={() => items(q.scenes({ per_page: LIMIT, sort: 'random_' + daySeed() }, tagFilter(c.tagId)))} />
      ))}
    </>
  );
}

function SpotlightSection() {
  const { data: p, loading } = useData('spot-performer', spotlight);
  if (loading) return <RowPlaceholder title={say('Performer of the day')} />;
  if (!p) return null;
  return (
    <section className="lg-row lg-spotlight">
      <header className="lg-row-head">
        <div className="lg-row-heading"><h2 className="lg-row-title">{say('Performer of the day')}</h2></div>
        <div className="lg-row-tools"><Link to={ROUTES.performers} className="lg-see-all" data-nav="">{say('All performers')}</Link></div>
      </header>
      <PerformerStage p={p} withStrip />
    </section>
  );
}

export const SECTION_COMPONENTS: Record<SectionId, React.ComponentType> = {
  continue: ContinueSection,
  because: BecauseSection,
  recent: RecentSection,
  spotlight: SpotlightSection,
  morewith: MoreWithSection,
  categories: CategoriesSection,
  performers: PerformersSection,
  rediscover: RediscoverSection,
  categoryRows: CategoryRowsSection,
  toprated: TopRatedSection,
  favourites: FavouritesSection,
  galleries: GalleriesSection,
};
