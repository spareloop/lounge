import { FullBodyLayer } from './fullBody';
import { items, q, tagFilter } from '../api/gql';
import type { Gallery, Performer, Scene } from '../api/types';
import { useData } from '../data/useData';
import { castLine, daySeed, fmtDate, fmtDuration, galleryTitle, hash, plural, sceneTitle } from '../lib/format';
import { Link, sceneUrl } from '../lib/nav';
import { React } from '../react';
import { canHover, useShell } from '../shell/context';
import type { Category } from '../settings/store';
import { PinButton } from './controls';
import { MutedVideo, SceneMedia, usePreview } from './media';

export function SceneMeta({ scene, withDate }: { scene: Scene; withDate?: boolean }) {
  const cast = castLine(scene);
  if (!scene.studio && !cast && !(withDate && scene.date)) return null;
  return (
    <div className="lg-meta">
      {scene.studio ? <span className="lg-meta-studio">{scene.studio.name}</span> : null}
      {cast ? <span>{cast}</span> : null}
      {withDate && scene.date ? <span>{fmtDate(scene.date)}</span> : null}
    </div>
  );
}

export function SceneCard({ scene, lead }: { scene: Scene; lead?: boolean }) {
  const shell = useShell();
  const pv = usePreview(scene.paths.preview);
  const f = scene.files[0];
  const progress = scene.resume_time && f && f.duration ? Math.min(1, scene.resume_time / f.duration) : 0;
  return (
    <article className={'lg-scene' + (lead ? ' lg-lead' : '')} onMouseEnter={canHover ? pv.start : undefined} onMouseLeave={pv.stop}>
      <a className="lg-scene-link" href={sceneUrl(scene)} data-nav="" onClick={e => shell.clickScene(e, scene)} onFocus={pv.start} onBlur={pv.stop}>
        <div className="lg-thumb">
          <SceneMedia scene={scene}>
            {pv.on && scene.paths.preview ? <MutedVideo src={scene.paths.preview} className="lg-media-main lg-thumb-video" /> : null}
          </SceneMedia>
          {f && f.duration ? <span className="lg-duration">{fmtDuration(f.duration)}</span> : null}
          {progress > 0.02 ? (
            <span className="lg-progress" aria-label={`${Math.round(progress * 100)}% watched`}>
              <span style={{ width: progress * 100 + '%' }} />
            </span>
          ) : null}
        </div>
        <h3 className="lg-scene-title">{sceneTitle(scene)}</h3>
        <SceneMeta scene={scene} withDate={lead} />
      </a>
      <PinButton id={scene.id} compact />
    </article>
  );
}

export function PerformerCard({ p, note }: { p: Pick<Performer, 'id' | 'name' | 'image_path' | 'scene_count'>; note?: string }) {
  return (
    <Link to={'/performers/' + p.id} className="lg-performer" data-nav="">
      <div className="lg-portrait">{p.image_path ? <img src={p.image_path} alt="" loading="lazy" decoding="async" /> : null}<FullBodyLayer id={p.id} /></div>
      <h3 className="lg-performer-name">{p.name}</h3>
      <div className="lg-meta"><span>{note || plural(p.scene_count, 'scene')}</span></div>
    </Link>
  );
}

export function GalleryCard({ g }: { g: Gallery }) {
  return (
    <Link to={'/galleries/' + g.id} className="lg-gallery" data-nav="">
      <div className="lg-gallery-cover">
        {g.paths.cover ? <img src={g.paths.cover} alt="" loading="lazy" decoding="async" /> : null}
        <span className="lg-duration">{plural(g.image_count, 'image')}</span>
      </div>
      <h3 className="lg-scene-title">{galleryTitle(g)}</h3>
      {g.performers.length || g.studio ? (
        <div className="lg-meta">
          {g.studio ? <span className="lg-meta-studio">{g.studio.name}</span> : null}
          {g.performers.length ? <span>{g.performers.slice(0, 2).map(p => p.name).join(', ')}</span> : null}
        </div>
      ) : null}
    </Link>
  );
}

// A category's cover: the one chosen in settings, else a scene picture that changes daily.
export function useCategoryCover(cat: Category) {
  const auto = useData<string | null>(cat.cover ? 'cover-none' : 'cover-' + cat.tagId, cat.cover ? () => Promise.resolve(null)
    : () => items(q.scenes({ per_page: 1, sort: 'random_' + ((daySeed() + hash(cat.tagId)) % 100000000) }, tagFilter(cat.tagId))).then(s => (s[0] && s[0].paths.screenshot) || null));
  return cat.cover || auto.data || null;
}

export function CategoryTile({ cat }: { cat: Category }) {
  const cover = useCategoryCover(cat);
  return (
    <Link to={'/tags/' + cat.tagId} className="lg-cat" data-nav="">
      {cover ? <img src={cover} alt="" loading="lazy" decoding="async" /> : null}
      <span className="lg-cat-name">{cat.name}</span>
    </Link>
  );
}
