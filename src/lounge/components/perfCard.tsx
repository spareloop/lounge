// A performer card for the Performers page (grid, groups and shelves).
//   Hover (or keyboard focus): when you last watched them and how many scenes are new,
//   plus favourite, rating, Ambient and "play something of theirs".
//   Resting the pointer: the full-body picture, then a short muted clip from one of their scenes.
//   Click expands the card in the grid (onToggle) or opens the profile; Enter always opens it.
import { say } from '../lib/say';
import { mut, performerFilter } from '../api/gql';
import type { Performer } from '../api/types';
import { daySeed, plural } from '../lib/format';
import { navClick, plainClick } from '../lib/nav';
import { since } from '../logic/perfList';
import type { CardFacts } from '../pages/performers/data';
import { randomScenes } from '../pages/performers/data';
import { usePicking } from '../pages/performers/compare';
import { React, useEffect, useState } from '../react';
import { canHover, reduceMotion, useShell } from '../shell/context';
import { useSettings } from '../settings/store';
import { Stars, useSaved } from './controls';
import { FullBodyLayer, useFullBody } from './fullBody';
import { Icon } from './Icon';
import { releaseVideo } from './media';

export function PerfCard({ p, open, onToggle, facts }: { p: Performer; open?: boolean; onToggle?: () => void; facts?: CardFacts }) {
  const shell = useShell();
  const { perfHoverClip } = useSettings();
  const fb = useFullBody(p.id);
  const [hover, setHover] = useState(false);
  const [fav, setFav] = useSaved(!!p.favorite, v => mut.performer(p.id, { favorite: v }).then(() => { p.favorite = v; }), p.id);
  const [rating, setRating] = useSaved(p.rating100 ?? null, v => mut.performer(p.id, { rating100: v }).then(() => { p.rating100 = v; }), p.id);
  const href = '/performers/' + p.id;
  const play = async () => {
    const list = await randomScenes(p.id);
    if (list[0]) shell.play(list[0], { queue: list });
  };
  const watched = facts ? since(facts.watched) : null;
  const pick = usePicking();
  const picked = pick.on && pick.picked.includes(p.id);
  return (
    <div className={'lg-pcard-wrap' + (hover ? ' is-hover' : '') + (pick.on ? ' is-picking' : '') + (picked ? ' is-picked' : '')} data-pid={p.id}
      onMouseEnter={() => setHover(true)} onMouseLeave={() => setHover(false)}>
      <a href={href} className={'lg-performer lg-pcard' + (open ? ' is-open' : '')} aria-expanded={onToggle ? !!open : undefined} data-nav=""
        aria-pressed={pick.on ? picked : undefined}
        onClick={e => {
          if (pick.on && plainClick(e)) { e.preventDefault(); pick.toggle(p.id); return; } // choosing who to compare
          // A mouse click expands the card; Enter (detail 0) and cards outside the grid open the profile.
          if (onToggle && plainClick(e) && e.detail !== 0) { e.preventDefault(); onToggle(); return; }
          navClick(e, href);
        }}>
        <div className="lg-portrait">
          {p.image_path ? <img src={p.image_path} alt="" loading="lazy" decoding="async" /> : null}
          <FullBodyLayer id={p.id} />
          {pick.on ? <span className="lg-pick-mark" aria-hidden="true">{picked ? <Icon name="check" size={18} /> : null}</span> : null}
          {hover && !pick.on && perfHoverClip && canHover && !reduceMotion ? <HoverClip pid={p.id} delay={fb ? 1500 : 650} /> : null}
        </div>
        <span className="lg-performer-name">
          {p.name}
          {fav ? <span className="lg-fav-mark" aria-label=", favourite"><Icon name="heart" size={14} /></span> : null}
        </span>
        <span className="lg-meta"><span>{plural(p.scene_count, 'scene')}</span></span>
      </a>
      <div className="lg-pcard-over">
        <div className="lg-pcard-corner">
          <button type="button" tabIndex={-1} title={say('Ambient: their scenes, one after another')} aria-label={'Ambient with ' + p.name}
            onClick={() => shell.startAmbient({ filter: performerFilter(p.id), title: p.name })}><Icon name="ambient" size={16} /></button>
          <button type="button" tabIndex={-1} title={say('Play one of their scenes')} aria-label={say('Play a scene with ') + p.name}
            onClick={play}><Icon name="play" size={16} /></button>
        </div>
        {facts ? (
          <p className="lg-pcard-facts">
            <span>{watched ? 'Watched ' + watched : 'Not watched yet'}</span>
            {facts.fresh ? <span className="lg-pcard-new">{facts.fresh} new</span> : null}
          </p>
        ) : null}
        <div className="lg-pcard-acts">
          <button type="button" tabIndex={-1} className={'lg-pcard-fav' + (fav ? ' is-on' : '')} aria-pressed={fav}
            title={fav ? 'Remove from favourites (F)' : 'Add to favourites (F)'} aria-label={fav ? `Remove ${p.name} from favourites` : `Add ${p.name} to favourites`}
            onClick={() => setFav(!fav)}><Icon name={fav ? 'heart' : 'heartOutline'} size={16} /></button>
          <Stars value={rating} label={'Rate ' + p.name} onChange={setRating} />
        </div>
      </div>
    </div>
  );
}

// Short clips from a performer's scenes, a few candidates in case some have no preview generated
// (Stash gives the address either way). Fetched only when the pointer rests.
const clips = new Map<string, Promise<string[]>>();
function clipsFor(pid: string) {
  if (!clips.has(pid)) {
    clips.set(pid, randomScenes(pid, 8).then(l => {
      const urls = l.map(s => s.paths.preview).filter(Boolean) as string[];
      const k = urls.length ? daySeed() % urls.length : 0;
      return [...urls.slice(k), ...urls.slice(0, k)];
    }).catch(() => []));
  }
  return clips.get(pid)!;
}

function HoverClip({ pid, delay }: { pid: string; delay: number }) {
  const [urls, setUrls] = useState<string[]>([]);
  const [i, setI] = useState(0);
  const [on, setOn] = useState(false);
  const ref = React.useRef<HTMLVideoElement>(null);
  useEffect(() => {
    let live = true;
    const t = setTimeout(() => { clipsFor(pid).then(u => { if (live) setUrls(u); }); }, delay);
    return () => { live = false; clearTimeout(t); releaseVideo(ref.current); };
  }, [pid]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true; // React doesn't set the attribute; muted is what lets it start by itself
    v.play().catch(() => {});
  }, [urls, i]);
  const src = urls[i];
  return src ? <video ref={ref} className={'lg-pclip' + (on ? ' is-on' : '')} src={src} muted loop playsInline autoPlay aria-hidden="true"
    onPlaying={() => setOn(true)} onError={() => { setOn(false); setI(x => x + 1); }} /> : null;
}
