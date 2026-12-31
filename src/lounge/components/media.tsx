// Video and sound primitives.
import { stillOf } from '../lib/afterDark';
import type { Scene } from '../api/types';
import { introOf } from '../lib/nav';
import { CLIP_SECONDS, clipStart, isTall, streamUrl, wantsSharp } from '../logic/source';
import { React, useContext, useEffect, useRef, useState } from '../react';
import { reduceMotion, ShellContext } from '../shell/context';
import { setSound, useSettings, useStore } from '../settings/store';
import { Icon } from './Icon';

// Whether a preview should be heard: when preview sound is on and no scene is open in front of it.
// `own` is for the scene that is open, which has its own sound button.
function useHeard(audible?: boolean, own?: boolean) {
  const st = useStore();
  const shell = useContext(ShellContext);
  const heard = own ?? (!!audible && st.sound && !shell?.quiet);
  const now = useRef(heard); // for when playback starts, a moment later
  now.current = heard;
  return { heard, now, resting: !!shell?.covered };
}

// React doesn't reliably set the `muted` attribute, and browsers only autoplay
// muted video. `audible` makes it follow the preview-sound toggle (card hover
// previews stay silent).
export function MutedVideo({ src, className, onPlaying, audible }: {
  src: string; className?: string; onPlaying?: () => void; audible?: boolean;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const { heard, now } = useHeard(audible);
  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = true;
    v.play().then(() => { v.muted = !now.current; }).catch(() => {});
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ref.current) ref.current.muted = !heard; }, [heard]);
  return (
    <video ref={ref} src={src} className={className} muted loop playsInline preload="auto" aria-hidden="true" tabIndex={-1}
      onPlaying={onPlaying} onError={e => { e.currentTarget.style.display = 'none'; }} />
  );
}

// Plays only while on screen, while the tab is visible and while the player isn't on top, so an idle or
// scrolled-away page doesn't keep streaming.
function usePlayWhenVisible(ref: { current: HTMLVideoElement | null }, key: string, resting: boolean) {
  useEffect(() => {
    const v = ref.current;
    if (!v) return undefined;
    let onScreen = true;
    const sync = () => {
      if (onScreen && !document.hidden && !resting) v.play().catch(() => {});
      else v.pause();
    };
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; sync(); });
    io.observe(v);
    document.addEventListener('visibilitychange', sync);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', sync); };
  }, [key, resting]); // eslint-disable-line react-hooks/exhaustive-deps
}

// Stop a stream's download as soon as its element goes away.
export function releaseVideo(v: HTMLVideoElement | null) {
  if (!v) return;
  v.pause();
  v.removeAttribute('src');
  v.load();
}

const SLOW_MS = 6000;

// A scene's moving picture: a stretch of the real file where that's possible,
// otherwise (or if it's slow or fails) Stash's preview clip. Fades in when playing.
export function SceneVideo({ scene, audible, own }: { scene: Scene; audible?: boolean; own?: boolean }) {
  const { heard, now, resting } = useHeard(audible, own);
  const { videoQuality } = useSettings();
  const file = scene.files[0];
  const [failed, setFailed] = useState(false);
  const [ready, setReady] = useState(false);
  const ref = useRef<HTMLVideoElement>(null);
  const sharp = !failed && wantsSharp(file, videoQuality, (navigator as any).connection);
  const start = sharp ? clipStart(file.duration, introOf(scene)) : 0;
  const src = sharp ? streamUrl(scene, start) : scene.paths.preview || '';

  useEffect(() => { setFailed(false); }, [scene.id, videoQuality]);
  useEffect(() => {
    setReady(false);
    const v = ref.current;
    if (!v || !src) return undefined;
    v.muted = true;
    v.src = src;
    v.play().then(() => { v.muted = !now.current; }).catch(() => {});
    if (!sharp) return () => releaseVideo(v);
    // Not playing after a while: the preview will do.
    let slow = setTimeout(() => setFailed(true), SLOW_MS);
    const onPlaying = () => clearTimeout(slow);
    const onWaiting = () => { clearTimeout(slow); slow = setTimeout(() => setFailed(true), SLOW_MS); };
    const onPause = () => clearTimeout(slow); // scrolled away or tab hidden
    const onTime = () => { if (v.currentTime > start + CLIP_SECONDS) v.currentTime = start; };
    const onEnded = () => { v.currentTime = start; v.play().catch(() => {}); };
    v.addEventListener('playing', onPlaying);
    v.addEventListener('waiting', onWaiting);
    v.addEventListener('pause', onPause);
    v.addEventListener('timeupdate', onTime);
    v.addEventListener('ended', onEnded);
    return () => {
      clearTimeout(slow);
      v.removeEventListener('playing', onPlaying);
      v.removeEventListener('waiting', onWaiting);
      v.removeEventListener('pause', onPause);
      v.removeEventListener('timeupdate', onTime);
      v.removeEventListener('ended', onEnded);
      releaseVideo(v);
    };
  }, [src]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (ref.current) ref.current.muted = !heard; }, [heard]);
  usePlayWhenVisible(ref, src, resting);
  if (!src) return null;
  return (
    <video ref={ref} className={'lg-media-main lg-hero-video' + (ready ? ' is-ready' : '')} data-source={sharp ? 'file' : 'preview'}
      muted loop={!sharp} playsInline preload="auto" aria-hidden="true" tabIndex={-1}
      onPlaying={() => setReady(true)} onError={() => { if (sharp) setFailed(true); else setReady(false); }} />
  );
}

// A scene's picture filling its container. Portrait and square scenes are shown
// whole, over a blurred copy of themselves, instead of being cropped.
export function SceneMedia({ scene, play, audible, own, lazy = true, children }: {
  scene: Scene; play?: boolean; audible?: boolean; own?: boolean; lazy?: boolean; children?: React.ReactNode;
}) {
  const shot = stillOf(scene);
  const tall = isTall(scene.files[0]);
  const loading = lazy ? 'lazy' : undefined;
  return (
    <div className={'lg-media' + (tall ? ' is-tall' : '')}>
      {tall && shot ? <img className="lg-media-back" src={shot} alt="" loading={loading} decoding="async" /> : null}
      {shot ? <img className="lg-media-main" src={shot} alt="" loading={loading} decoding="async" /> : null}
      {play && !reduceMotion ? <SceneVideo scene={scene} audible={audible} own={own} /> : null}
      {children}
    </div>
  );
}

// Whether there's anything moving to show (and so a point in a sound button).
export const canPlay = (s?: Scene | null): boolean => !!s && !reduceMotion && (!!s.paths.preview || wantsSharp(s.files[0], 'auto'));

// The switch for all previews or, given `on` and `onChange`, for one scene's own picture.
export function SoundButton({ className, on, onChange }: { className?: string; on?: boolean; onChange?: (v: boolean) => void }) {
  const st = useStore();
  const sound = on ?? st.sound;
  const label = onChange ? (sound ? 'Mute' : 'Play sound') : sound ? 'Mute previews' : 'Play preview sound';
  return (
    <button type="button" className={'lg-sound' + (sound ? ' is-on' : '') + (className ? ' ' + className : '')}
      aria-pressed={sound} aria-label={label} title={label} data-nav=""
      onClick={e => { e.preventDefault(); e.stopPropagation(); (onChange || setSound)(!sound); }}>
      <Icon name={sound ? 'volume' : 'mute'} />
    </button>
  );
}

// Starts a hover preview after a short delay (so sweeping across cards doesn't load them all).
export function usePreview(src?: string | null) {
  const [on, setOn] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);
  return {
    on,
    start: () => {
      if (!src || reduceMotion) return;
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setOn(true), 300);
    },
    stop: () => { clearTimeout(timer.current); setOn(false); },
  };
}
