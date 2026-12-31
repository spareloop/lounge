// A stage plays previews from a set of scenes with text over it, like the header.
//   load:    fetch the scenes (false until near the viewport)
//   playing: run video and rotation (only one stage plays in a feed)
import { say } from '../lib/say';
import { items, performerFilter, q, tagFilter } from '../api/gql';
import type { Performer, Scene, Tag } from '../api/types';
import { never, useData } from '../data/useData';
import { age, daySeed, isDefaultImage, isLongName, sceneTitle } from '../lib/format';
import { Link, sceneUrl } from '../lib/nav';
import { hasPhotoSearch, openPhotoSearch, PHOTO_PARAM } from '../lib/photoSearch';
import { React, useEffect, useState } from '../react';
import { reduceMotion, useShell } from '../shell/context';
import { PlayLink } from '../shell/SceneDetails';
import { setData, useStore } from '../settings/store';
import { SceneCard } from './cards';
import { PerformerControls } from './controls';
import { FullBodyLayer } from './fullBody';
import { Icon } from './Icon';
import { canPlay, SceneMedia, SoundButton } from './media';

export const SLIDE_MS = 9000;

export function Dots({ count, index, paused, onPick, labelOf }: {
  count: number; index: number; paused: boolean; onPick: (i: number) => void; labelOf: (i: number) => string;
}) {
  return (
    <div className="lg-dots">
      {Array.from({ length: count }, (_, k) => (
        <button key={k} type="button" className={'lg-dot' + (k === index ? ' is-on' : '')}
          aria-label={'Show ' + labelOf(k)} aria-current={k === index ? 'true' : undefined} onClick={() => onPick(k)}>
          <span key={k === index ? 'on' + index : 'off'} className={'lg-dot-fill' + (paused || reduceMotion ? ' is-paused' : '')}
            style={{ animationDuration: SLIDE_MS + 'ms' }} />
        </button>
      ))}
    </div>
  );
}

// Cycles through n slides every SLIDE_MS unless paused.
export function useRotation(n: number, paused: boolean) {
  const [i, setI] = useState(0);
  useEffect(() => { if (i >= n && n) setI(0); }, [n, i]);
  useEffect(() => {
    if (n < 2 || paused || reduceMotion) return undefined;
    const t = setTimeout(() => setI(x => (x + 1) % n), SLIDE_MS);
    return () => clearTimeout(t);
  }, [i, n, paused]);
  return [n ? Math.min(i, n - 1) : 0, setI] as const;
}

export interface AmbientSpec { filter: Record<string, unknown>; title: string }

export function Stage({ dataKey, fetchScenes, load = true, playing = true, side, fallbackImage, title, children, actions, onClose, withStrip, ambient }: {
  dataKey: string; fetchScenes: () => Promise<Scene[]>; load?: boolean; playing?: boolean; side?: React.ReactNode;
  fallbackImage?: string | null; title: string; children?: React.ReactNode; actions?: React.ReactNode;
  onClose?: () => void; withStrip?: boolean; ambient?: AmbientSpec | null;
}) {
  const shell = useShell();
  const scenes = useData<Scene[]>(dataKey + (load ? '' : '-later'), load ? fetchScenes : never);
  const list = scenes.data || [];
  const withMedia = list.filter(x => x.paths.preview || x.paths.screenshot);
  const [hover, setHover] = useState(false);
  const still = hover || !playing || reduceMotion;
  const [i, setI] = useRotation(withMedia.length, still);
  const s = withMedia[i];
  const video = playing && canPlay(s);
  return (
    <>
      <div className={'lg-spot-body' + (side ? '' : ' no-side')}>
        {side}
        <div className="lg-spot-stage" onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}
          onFocus={() => setHover(true)} onBlur={() => setHover(false)}>
          {s ? (
            <div className="lg-spot-media" key={s.id}><SceneMedia scene={s} play={video} audible /></div>
          ) : !scenes.loading && fallbackImage ? (
            <div className="lg-spot-media is-portrait"><img src={fallbackImage} alt="" loading="lazy" /></div>
          ) : null}
          <div className="lg-spot-scrim" />
          <div className="lg-stage-tools">
            {video ? <SoundButton /> : null}
            {onClose ? <button type="button" className="lg-close" aria-label={'Close ' + title} data-nav="" onClick={onClose}><Icon name="close" /></button> : null}
          </div>
          <div className="lg-spot-text">
            <p className={'lg-spot-name' + (isLongName(title) ? ' is-long' : '')}>{title}</p>
            {children}
            {s ? (
              <p className="lg-spot-now">{playing ? 'Playing: ' : 'From: '}
                <a href={sceneUrl(s)} data-nav="" onClick={e => shell.clickScene(e, s)}>{sceneTitle(s)}</a>
              </p>
            ) : null}
            <div className="lg-actions">
              {s ? <PlayLink s={s} queue={[...withMedia.slice(i), ...withMedia.slice(0, i)]}>{say('Play this scene')}</PlayLink> : null}
              {actions}
              {ambient && withMedia.length ? (
                <button type="button" className="lg-btn" data-nav="" title="Full-screen previews, one after another"
                  onClick={() => shell.startAmbient(ambient)}><Icon name="ambient" />Ambient</button>
              ) : null}
            </div>
          </div>
          {withMedia.length > 1 ? (
            <div className="lg-hero-nav lg-spot-nav">
              <Dots count={withMedia.length} index={i} paused={still} onPick={setI} labelOf={k => sceneTitle(withMedia[k])} />
            </div>
          ) : null}
        </div>
      </div>
      {withStrip && list.length > 1 ? (
        <div className="lg-strip lg-spot-strip">{list.map(x => <SceneCard key={x.id} scene={x} />)}</div>
      ) : null}
    </>
  );
}

export function PerformerStage({ p, load, playing, withStrip, onClose, profile }: {
  p: Performer; load?: boolean; playing?: boolean; withStrip?: boolean; onClose?: () => void; profile?: boolean;
}) {
  const href = '/performers/' + p.id;
  const years = age(p.birthdate);
  // No photo yet, and the Performer Image Search plugin is installed: one click to its search.
  const photo = isDefaultImage(p.image_path) && hasPhotoSearch()
    ? (profile
      ? <button type="button" className="lg-btn" data-nav="" onClick={() => openPhotoSearch()}><Icon name="person" />Find a photo</button>
      : <Link to={href + '?' + PHOTO_PARAM + '=1'} className="lg-btn" data-nav=""><Icon name="person" />Find a photo</Link>)
    : null;
  return (
    <Stage dataKey={'pscenes-' + p.id} load={load} playing={playing} withStrip={withStrip} onClose={onClose}
      fetchScenes={() => items(q.scenes({ per_page: 12, sort: 'random_' + daySeed() }, performerFilter(p.id)))}
      side={<Link to={href} className="lg-spot-portrait" data-nav="" aria-label={p.name + ', view profile'}>
        {p.image_path ? <img src={p.image_path} alt="" loading="lazy" decoding="async" /> : null}<FullBodyLayer id={p.id} /></Link>}
      fallbackImage={p.image_path} title={p.name}
      actions={profile ? photo : <><Link to={href} className="lg-btn" data-nav="">View profile</Link>{photo}</>}
      ambient={profile ? { filter: performerFilter(p.id), title: p.name } : null}>
      <dl className="lg-facts">
        <div><dt>{say('Scenes')}</dt><dd>{p.scene_count}</dd></div>
        {years ? <div><dt>Age</dt><dd>{years}</dd></div> : null}
        {p.country ? <div><dt>Country</dt><dd>{p.country}</dd></div> : null}
      </dl>
      <PerformerControls p={p} />
    </Stage>
  );
}

export function TagStage({ tag, load, playing, withStrip, onClose }: {
  tag: Tag; load?: boolean; playing?: boolean; withStrip?: boolean; onClose?: () => void;
}) {
  const cats = useStore().data.categories;
  const mine = cats.some(c => c.tagId === tag.id);
  const toggleMine = () => setData({
    categories: mine ? cats.filter(c => c.tagId !== tag.id) : [...cats, { tagId: tag.id, name: tag.name, cover: null }],
  });
  return (
    <Stage dataKey={'tscenes-' + tag.id} load={load} playing={playing} withStrip={withStrip} onClose={onClose}
      fetchScenes={() => items(q.scenes({ per_page: 12, sort: 'random_' + daySeed() }, tagFilter(tag.id)))}
      fallbackImage={isDefaultImage(tag.image_path) ? null : tag.image_path} title={tag.name}
      ambient={{ filter: tagFilter(tag.id), title: tag.name }}
      actions={<>
        <Link to={'/tags/' + tag.id} className="lg-btn" data-nav="">{say('Browse scenes')}</Link>
        <button type="button" className={'lg-btn' + (mine ? ' is-on' : '')} aria-pressed={mine} data-nav="" onClick={toggleMine}
          title={mine ? 'Remove from the categories on the Lounge home page' : 'Show on the Lounge home page'}>
          {mine ? 'In my categories' : 'Add to my categories'}
        </button>
      </>}>
      <dl className="lg-facts">
        <div><dt>{say('Scenes')}</dt><dd>{tag.scene_count}</dd></div>
        {tag.aliases && tag.aliases.length ? <div><dt>Also called</dt><dd>{tag.aliases.slice(0, 3).join(', ')}</dd></div> : null}
      </dl>
      {tag.description ? <p className="lg-stage-desc">{tag.description}</p> : null}
    </Stage>
  );
}
