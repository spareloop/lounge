// The performer profile's header: her reel (moments from her best scenes) plays full
// width behind a large picture of her (the full-body one when there is one), her name,
// facts and actions. The picture is where a performer card lands when it's clicked.
import { say } from '../lib/say';
import { items, performerFilter, q } from '../api/gql';
import type { Performer, Scene } from '../api/types';
import { useData } from '../data/useData';
import { age, daySeed, hash, isDefaultImage, isLongName, sceneTitle } from '../lib/format';
import { introOf, sceneUrl } from '../lib/nav';
import { hasPhotoSearch, openPhotoSearch } from '../lib/photoSearch';
import { stillOf } from '../lib/afterDark';
import { MOMENT_SECONDS, momentStart, reelOrder } from '../logic/reel';
import { streamUrl, wantsSharp } from '../logic/source';
import { React, useEffect, useRef, useState } from '../react';
import { reduceMotion, useShell } from '../shell/context';
import { PlayLink } from '../shell/SceneDetails';
import { useSettings, useStore } from '../settings/store';
import { PerformerControls } from './controls';
import { cropBox, useFullBody } from './fullBody';
import { Icon } from './Icon';
import { releaseVideo, SoundButton } from './media';

export const HERO_PICTURE = 'lg-perf-hero'; // view-transition-name shared with the card that was clicked
const MAX_MOMENTS = 10;

interface Moment { s: Scene; src: string; still: string | null }

function useReel(p: Performer): Moment[] | null {
  const { videoQuality } = useSettings();
  const { data } = useData<Scene[]>('reel-' + p.id, async () => {
    const mine = performerFilter(p.id);
    const [rated, watched, recent] = await Promise.all([
      items(q.scenes({ per_page: 12, sort: 'rating', direction: 'DESC' }, { ...mine, rating100: { value: 0, modifier: 'GREATER_THAN' } })),
      items(q.scenes({ per_page: 12, sort: 'play_count', direction: 'DESC' }, { ...mine, play_count: { value: 0, modifier: 'GREATER_THAN' } })),
      items(q.scenes({ per_page: 12, sort: 'random_' + daySeed() }, mine)),
    ]);
    return reelOrder([rated, watched, recent], MAX_MOMENTS * 2);
  });
  if (!data) return null;
  const conn = (navigator as any).connection;
  return data.map(s => {
    const f = s.files[0];
    const sharp = wantsSharp(f, videoQuality, conn);
    const start = sharp ? momentStart(f?.duration || 0, introOf(s), (Math.abs(hash(s.id + ':' + daySeed())) % 1000) / 1000) : 0;
    const src = sharp ? streamUrl(s, start) : s.paths.preview || '';
    return { s, src, still: stillOf(s) };
  }).filter(m => m.src).slice(0, MAX_MOMENTS);
}

function ReelMoment({ m, role, sound, resting, onFail }: { m: Moment; role: 'prev' | 'cur' | 'next'; sound: boolean; resting: boolean; onFail: () => void }) {
  const v = useRef<HTMLVideoElement>(null);
  const heard = useRef(sound); // for when playback starts, a moment later
  heard.current = sound;
  const [ready, setReady] = useState(false);
  useEffect(() => () => releaseVideo(v.current), []);
  useEffect(() => {
    const el = v.current;
    if (!el) return undefined;
    if (role === 'cur' && !resting) {
      el.muted = true; // starting muted always works; the sound follows
      el.play().then(() => { el.muted = !heard.current; }).catch(() => {});
      return undefined;
    }
    if (role === 'prev') {
      const t = setTimeout(() => el.pause(), 1400); // after the crossfade
      return () => clearTimeout(t);
    }
    el.pause();
    return undefined;
  }, [role, resting]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (role === 'cur' && v.current) v.current.muted = !sound; }, [sound, role]);
  return (
    <div className={'lg-reel-moment is-' + role + (ready ? ' is-ready' : '')} aria-hidden="true">
      {m.still ? <img src={m.still} alt="" decoding="async" /> : null}
      <video ref={v} src={m.src} muted playsInline loop preload={role === 'prev' ? 'none' : 'auto'}
        onPlaying={() => setReady(true)} onError={onFail} />
    </div>
  );
}

export function ProfileHero({ p }: { p: Performer }) {
  const shell = useShell();
  const st = useStore();
  const fb = useFullBody(p.id);
  const moments = useReel(p) || [];
  const n = moments.length;
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  const [inView, setInView] = useState(true);
  const [hidden, setHidden] = useState(document.hidden);
  const box = useRef<HTMLElement>(null);
  const moving = n > 0 && !reduceMotion && !paused && inView && !hidden && !shell.covered;

  useEffect(() => {
    const el = box.current;
    if (!el || !('IntersectionObserver' in window)) return undefined;
    const io = new IntersectionObserver(([e]) => setInView(e.isIntersecting), { threshold: 0.25 });
    io.observe(el);
    const vis = () => setHidden(document.hidden);
    document.addEventListener('visibilitychange', vis);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', vis); };
  }, []);
  useEffect(() => {
    if (!moving || n < 2) return undefined;
    const t = setTimeout(() => setI(x => (x + 1) % n), MOMENT_SECONDS * 1000);
    return () => clearTimeout(t);
  }, [moving, i, n]);
  // Pause the moment on screen when the reel stops (player on top, scrolled away, tab hidden).
  useEffect(() => {
    const v = box.current?.querySelector<HTMLVideoElement>('.lg-reel-moment.is-cur video');
    if (!v) return;
    if (moving) v.play().catch(() => {}); else v.pause();
  }, [moving, i]);

  const step = (d: number) => n && setI(x => (x + d + n) % n);
  const cur = n ? moments[i % n] : null;
  const roles: [number, 'prev' | 'cur' | 'next'][] = n === 0 ? [] : n === 1 ? [[0, 'cur']] : [[i - 1, 'prev'], [i, 'cur'], [i + 1, 'next']];
  const years = age(p.birthdate);
  const main = !isDefaultImage(p.image_path) ? p.image_path : null;
  const picture = fb ? fb.src : main;
  const other = fb && main ? main : null; // hovering the picture shows the other one
  const queue = n ? [...moments.slice(i % n), ...moments.slice(0, i % n)].map(m => m.s) : [];

  return (
    <section ref={box} className={'lg-phero' + (n ? '' : ' is-empty')} aria-label={p.name}>
      <div className="lg-phero-reel">
        {reduceMotion && cur?.still ? <div className="lg-reel-moment is-cur is-ready"><img src={cur.still} alt="" /></div>
          : roles.map(([k, role]) => {
            const idx = ((k % n) + n) % n;
            return <ReelMoment key={k} m={moments[idx]} role={role} sound={st.sound && !shell.quiet} resting={shell.covered} onFail={() => role === 'cur' && step(1)} />;
          })}
      </div>
      <div className="lg-phero-scrim" />
      <div className="lg-phero-inner">
        <figure className={'lg-phero-figure' + (other ? ' has-other' : '')} style={{ viewTransitionName: HERO_PICTURE } as React.CSSProperties}>
          {picture ? <img src={picture} alt="" decoding="async" style={{ objectViewBox: fb ? cropBox(fb.crop) : undefined } as React.CSSProperties} />
            : <Icon name="person" size={64} />}
          {other ? <img className="lg-phero-other" src={other} alt="" aria-hidden="true" loading="lazy" decoding="async" /> : null}
        </figure>
        <div className="lg-phero-text">
          <h1 className={'lg-phero-name' + (isLongName(p.name) ? ' is-long' : '')}>{p.name}</h1>
          <dl className="lg-facts">
            <div><dt>{say('Scenes')}</dt><dd>{p.scene_count}</dd></div>
            {years ? <div><dt>Age</dt><dd>{years}</dd></div> : null}
            {p.country ? <div><dt>Country</dt><dd>{p.country}</dd></div> : null}
          </dl>
          <PerformerControls p={p} />
          {cur ? (
            <p className="lg-spot-now">{moving ? 'Now: ' : 'From: '}
              <a href={sceneUrl(cur.s)} data-nav="" onClick={e => shell.clickScene(e, cur.s)}>{sceneTitle(cur.s)}</a>
            </p>
          ) : null}
          <div className="lg-actions">
            {cur ? <PlayLink s={cur.s} queue={queue}>{say('Play this scene')}</PlayLink> : null}
            {n ? (
              <button type="button" className="lg-btn" data-nav="" title="Full-screen previews, one after another"
                onClick={() => shell.startAmbient({ filter: performerFilter(p.id), title: p.name })}><Icon name="ambient" />Ambient</button>
            ) : null}
            {isDefaultImage(p.image_path) && hasPhotoSearch()
              ? <button type="button" className="lg-btn" data-nav="" onClick={() => openPhotoSearch()}><Icon name="person" />Find a photo</button> : null}
          </div>
        </div>
      </div>
      {n > 1 && !reduceMotion ? (
        <div className="lg-phero-tools">
          <SoundButton />
          <button type="button" className="lg-sound" aria-label="Previous moment" title="Previous moment" data-nav="" onClick={() => step(-1)}><Icon name="left" /></button>
          <button type="button" className="lg-sound" aria-label={paused ? 'Play the reel' : 'Pause the reel'} title={paused ? 'Play' : 'Pause'} data-nav=""
            onClick={() => setPaused(x => !x)}><Icon name={paused ? 'play' : 'pause'} /></button>
          <button type="button" className="lg-sound" aria-label="Next moment" title="Next moment" data-nav="" onClick={() => step(1)}><Icon name="right" /></button>
        </div>
      ) : null}
      {n > 1 && !reduceMotion ? (
        <div className="lg-phero-progress" aria-hidden="true">
          {moments.map((m, k) => (
            <span key={m.s.id} className={k < i % n ? 'is-done' : k === i % n ? 'is-on' : ''}>
              {k === i % n ? <i key={'p' + i} style={{ animationDuration: MOMENT_SECONDS + 's', animationPlayState: moving ? 'running' : 'paused' }} /> : null}
            </span>
          ))}
        </div>
      ) : null}
    </section>
  );
}
