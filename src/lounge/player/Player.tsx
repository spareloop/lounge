// The Lounge player: fills the window (F or the button for full screen), remote-, keyboard-, mouse- and touch-friendly.
// Skips intros, resumes, saves progress and plays to Stash (respecting its own
// activity settings), then asks for a rating and offers what's next.
import { say } from '../lib/say';
import { gql, items, q } from '../api/gql';
import type { Scene } from '../api/types';
import { SceneRating } from '../components/controls';
import { Icon } from '../components/Icon';
import { castLine, fmtDate, fmtDuration, sceneTitle } from '../lib/format';
import { introOf, Link, sceneUrl } from '../lib/nav';
import { note } from '../lib/diag';
import { keepAwake } from '../lib/tvApp';
import { detailsOf, stillOf } from '../lib/afterDark';
import { useLayer } from '../lib/useLayer';
import { clampTime, Cue, cueAt, parseThumbs, resumeToSave, seekStep, Source, sources, startTime, StreamInfo, watched, withStart } from '../logic/player';
import { React, useCallback, useEffect, useRef, useState } from '../react';
import { useFocus } from '../companion/screen';
import { useSettings } from '../settings/store';
import { useNoScroll } from '../shell/dialog';

const HIDE_MS = 3500;
const SAVE_MS = 10000;
const NEXT_SECONDS = 10;

interface Loaded { streams: StreamInfo[]; vtt: string | null; sprite: string | null; track: boolean; minPercent: number }

const localUrl = (u?: string | null) => (u ? u.replace(/^https?:\/\/[^/]+/, '') : null);

async function loadScene(id: string): Promise<Loaded> {
  const d = await gql(`query($id: ID!) { findScene(id: $id) { sceneStreams { url mime_type label } paths { vtt sprite } } configuration { ui } }`, { id });
  const ui = d.configuration.ui || {};
  return {
    streams: d.findScene.sceneStreams, vtt: localUrl(d.findScene.paths.vtt), sprite: localUrl(d.findScene.paths.sprite),
    track: ui.trackActivity !== false, minPercent: Number(ui.minimumPlayPercent) || 0,
  };
}

// Saving must survive the page going away, hence keepalive.
const send = (query: string, variables: Record<string, unknown>) =>
  fetch('/graphql', { method: 'POST', credentials: 'same-origin', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ query, variables }) }).catch(() => {});

export interface PlayOptions { queue?: Scene[]; restart?: boolean }

export function Player({ scene: first, queue = [], restart, onClose, onWatched }: PlayOptions & {
  scene: Scene; onClose: () => void; onWatched?: (s: Scene) => void;
}) {
  const [scene, setScene] = useState(first);
  const [fromStart, setFromStart] = useState(!!restart);
  const [run, setRun] = useState(0); // a fresh screen every time, so the same video can play again
  const at = queue.findIndex(s => s.id === scene.id);
  const upNext = at >= 0 ? queue.slice(at + 1) : queue.filter(s => s.id !== scene.id);
  useLayer(onClose);
  useNoScroll();
  useEffect(() => {
    const before = !!document.fullscreenElement; // full screen is up to the user; leave it as it was found
    const sleep = keepAwake();
    return () => {
      sleep();
      if (!before && document.fullscreenElement) document.exitFullscreen().catch(() => {});
    };
  }, []);
  return (
    <Screen key={run} scene={scene} restart={fromStart} upNext={upNext} onClose={onClose} onWatched={onWatched}
      onPlay={(s, fresh) => { setFromStart(!!fresh); setScene(s); setRun(n => n + 1); }} />
  );
}

const toggleFull = () => {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  else document.documentElement.requestFullscreen?.().catch(() => {});
};
function FullButton() {
  const [full, setFull] = useState(!!document.fullscreenElement);
  useEffect(() => {
    const f = () => setFull(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', f);
    return () => document.removeEventListener('fullscreenchange', f);
  }, []);
  if (!document.fullscreenEnabled) return null; // iPhones
  const label = full ? 'Leave full screen (F)' : 'Full screen (F)';
  return <button type="button" className="lg-tool" aria-label={label} title={label} onClick={toggleFull}><Icon name={full ? 'shrink' : 'expand'} size={24} /></button>;
}

type Panel = null | 'info' | 'next' | 'end';

function Screen({ scene, restart, upNext, onClose, onPlay, onWatched }: {
  scene: Scene; restart: boolean; upNext: Scene[]; onClose: () => void; onPlay: (s: Scene, fresh?: boolean) => void; onWatched?: (s: Scene) => void;
}) {
  const { tv } = useSettings();
  useFocus({ kind: 'scene', scene, where: 'player' }, [scene]);
  const video = useRef<HTMLVideoElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const [data, setData] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState<Source[]>([]);
  const [pick, setPick] = useState(0);
  const [offset, setOffset] = useState(0);             // where a converted stream began
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [busy, setBusy] = useState(true);
  const [needTap, setNeedTap] = useState(false);
  const [show, setShow] = useState(true);
  const [panel, setPanel] = useState<Panel>(null);
  const [target, setTarget] = useState<number | null>(null); // where a seek in progress will land
  const [cues, setCues] = useState<Cue[]>([]);
  const [skipped, setSkipped] = useState(0);
  const duration = (scene.files[0] && scene.files[0].duration) || 0;
  const intro = introOf(scene);
  const source = list[pick];

  // Values the event handlers need without re-binding.
  const now = useRef({ time: 0, offset: 0, played: 0, total: 0, counted: false, last: 0, presses: 0, pressAt: 0, target: null as number | null, moved: false });
  const st = now.current;
  st.offset = offset;

  useEffect(() => {
    let live = true;
    loadScene(scene.id).then(d => {
      if (!live) return;
      const probe = document.createElement('video');
      const begin = startTime(scene.resume_time, intro, duration, restart);
      if (intro && begin === intro) setSkipped(intro);
      st.time = begin;
      setTime(begin);
      const s = sources(scene, d.streams, m => !!probe.canPlayType(m));
      setOffset(s[0].converted ? begin : 0);
      setList(s);
      setData(d);
      if (d.vtt) fetch(d.vtt, { credentials: 'same-origin' }).then(r => (r.ok ? r.text() : '')).then(t => { if (live) setCues(parseThumbs(t)); }).catch(() => {});
    }, e => { if (live) setError(e.message); });
    return () => { live = false; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const play = useCallback(() => {
    const v = video.current;
    if (!v) return;
    v.play().then(() => setNeedTap(false)).catch(e => { if (e.name === 'NotAllowedError') setNeedTap(true); });
  }, []);

  // (Re)load the video when the source, or a converted stream's start, changes.
  useEffect(() => {
    const v = video.current;
    if (!v || !source) return undefined;
    setBusy(true);
    v.src = withStart(source, st.time);
    if (!source.converted && st.time > 0) {
      const seek = () => { v.currentTime = st.time; };
      v.addEventListener('loadedmetadata', seek, { once: true });
    }
    play();
    return () => { v.pause(); };
  }, [source, offset]); // eslint-disable-line react-hooks/exhaustive-deps

  // ------------------------------------------------------------- saving
  const save = useCallback(() => {
    if (!data || !data.track || st.played < 1) return;
    const resume = resumeToSave(st.time, duration);
    scene.resume_time = resume;
    send('mutation($id: ID!, $r: Float, $p: Float) { sceneSaveActivity(id: $id, resume_time: $r, playDuration: $p) }', { id: scene.id, r: resume, p: st.played });
    st.played = 0;
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const t = setInterval(() => saveRef.current(), SAVE_MS);
    const hidden = () => { if (document.hidden) saveRef.current(); };
    document.addEventListener('visibilitychange', hidden);
    window.addEventListener('pagehide', hidden);
    return () => {
      clearInterval(t);
      document.removeEventListener('visibilitychange', hidden);
      window.removeEventListener('pagehide', hidden);
      saveRef.current();
      if (st.total > 5) onWatched?.(scene);
      const v = video.current;
      if (v) { v.pause(); v.removeAttribute('src'); v.load(); }
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onTime = () => {
    const v = video.current;
    if (!v || st.target != null) return;
    const t = (source && source.converted ? st.offset : 0) + v.currentTime;
    if (!v.paused) {
      const d = watched(st.last, v.currentTime);
      st.played += d;
      st.total += d;
    }
    st.last = v.currentTime;
    st.time = t;
    setTime(t);
    if (data && data.track && !st.counted && st.total > 1 && (!duration || (100 * st.total) / duration >= data.minPercent)) {
      st.counted = true;
      scene.play_count = (scene.play_count || 0) + 1;
      scene.last_played_at = new Date().toISOString();
      send('mutation($id: ID!) { sceneAddPlay(id: $id) { count } }', { id: scene.id });
    }
  };

  // ------------------------------------------------------------- control
  const seekTo = useCallback((t: number) => {
    const v = video.current;
    const to = clampTime(t, duration);
    st.time = to;
    st.last = 0;
    setTime(to);
    if (!v || !source) return;
    if (source.converted) { if (Math.floor(to) === offset) v.currentTime = 0; else setOffset(Math.floor(to)); }
    else v.currentTime = to;
    play();
  }, [source, offset, duration]); // eslint-disable-line react-hooks/exhaustive-deps

  // Arrow seeking shows where it will land, and jumps once the key is let go.
  const commit = useRef<ReturnType<typeof setTimeout>>();
  const nudge = (dir: number) => {
    const t = Date.now();
    st.presses = t - st.pressAt < 450 ? st.presses + 1 : 0;
    st.pressAt = t;
    const to = clampTime((st.target ?? st.time) + dir * seekStep(st.presses, duration), duration);
    st.target = to;
    setTarget(to);
    wake();
    clearTimeout(commit.current);
    commit.current = setTimeout(() => { st.target = null; setTarget(null); seekTo(to); }, 550);
  };
  const flush = () => {
    if (st.target == null) return false;
    clearTimeout(commit.current);
    const to = st.target;
    st.target = null;
    setTarget(null);
    seekTo(to);
    return true;
  };
  useEffect(() => () => clearTimeout(commit.current), []);
  const toggle = () => {
    const v = video.current;
    if (!v) return;
    if (v.paused) play(); else v.pause();
    wake();
  };

  const hide = useRef<ReturnType<typeof setTimeout>>();
  const wake = useCallback(() => {
    setShow(true);
    clearTimeout(hide.current);
    hide.current = setTimeout(() => setShow(false), HIDE_MS);
  }, []);
  useEffect(() => { wake(); return () => clearTimeout(hide.current); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const visible = show || !playing || target != null || needTap;

  const [held, setHeld] = useState(false);
  const openPanel = (p: Panel) => { setPanel(p); setShow(true); };
  const closePanel = () => { if (panel === 'end') onClose(); else setPanel(null); };

  const keys = useRef<(e: KeyboardEvent) => void>(() => {});
  keys.current = e => {
    if (e.ctrlKey || e.altKey || e.metaKey) return;
    const k = e.key;
    const used = () => { e.preventDefault(); e.stopImmediatePropagation(); };
    if (k === 'Escape' || k === 'GoBack' || k === 'BrowserBack') { used(); if (panel) closePanel(); else onClose(); return; }
    if (k === 'MediaPlayPause' || k === 'MediaPlay' || k === 'MediaPause') { used(); toggle(); return; }
    if (k === 'MediaStop') { used(); onClose(); return; }
    if (k === 'MediaTrackNext') { used(); if (upNext[0]) onPlay(upNext[0]); return; }
    if (k === 'MediaFastForward') { used(); nudge(1); return; }
    if (k === 'MediaRewind') { used(); nudge(-1); return; }
    if (panel) {
      if (/^Arrow/.test(k)) {
        used();
        if (panel === 'end') setHeld(true);
        const els = [...(root.current?.querySelectorAll<HTMLElement>('.lg-pl-panel [data-p], .lg-pl-panel .lg-star') || [])];
        rove(els, k);
        if (k === 'ArrowUp' && panel === 'next' && !els.some(x => x === document.activeElement)) closePanel();
      } else if (k !== 'Enter' && k !== ' ' && k !== 'Tab') e.stopImmediatePropagation();
      else e.stopImmediatePropagation(); // Enter, Space and Tab act on the focused control
      return;
    }
    // Keyboard users on a desktop can Tab to the buttons and press them.
    if ((k === 'Enter' || k === ' ') && document.activeElement && root.current?.contains(document.activeElement) && document.activeElement.tagName === 'BUTTON') { e.stopImmediatePropagation(); return; }
    if (k === 'Enter' || k === ' ' || k === 'k') { used(); if (!flush()) toggle(); return; }
    if (k === 'ArrowLeft' || k === 'ArrowRight') { used(); nudge(k === 'ArrowRight' ? 1 : -1); return; }
    if (k === 'ArrowUp') { used(); openPanel('info'); return; }
    if (k === 'ArrowDown') { used(); if (upNext.length) openPanel('next'); else wake(); return; }
    if (k === 'm') { used(); if (video.current) video.current.muted = !video.current.muted; wake(); return; }
    if (k === 'f' && !tv) { used(); toggleFull(); return; }
    if (k !== 'Tab') e.stopImmediatePropagation(); // keep Stash's own shortcuts out
  };
  useEffect(() => {
    const h = (e: KeyboardEvent) => keys.current(e);
    window.addEventListener('keydown', h, true);
    (document.activeElement as HTMLElement | null)?.blur?.();
    return () => window.removeEventListener('keydown', h, true);
  }, []);

  const fail = () => {
    const f = scene.files[0], err = video.current?.error;
    note('video', `${source ? `source ${pick + 1} of ${list.length}${source.converted ? ' (converted by Stash)' : ''}` : 'no source'}: ${f ? `${f.video_codec} in ${f.format}, ${f.width}x${f.height}` : 'no file'}; code ${err?.code ?? '?'} ${err?.message || ''}`);
    if (pick + 1 < list.length) {
      setOffset(Math.floor(st.time));
      setPick(pick + 1);
    } else if (source) setError('This video couldn’t be played here.');
  };

  // Touch: tap shows or hides the controls, double tap on a side seeks.
  const tap = useRef({ t: 0, x: 0 });
  const onTap = (e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') { if (e.button === 0) toggle(); return; }
    const t = Date.now(), w = window.innerWidth;
    const double = t - tap.current.t < 300 && Math.abs(e.clientX - tap.current.x) < w * 0.25;
    tap.current = { t: double ? 0 : t, x: e.clientX };
    if (double && (e.clientX < w * 0.35 || e.clientX > w * 0.65)) nudge(e.clientX > w / 2 ? 1 : -1);
    else if (visible && playing) setShow(false);
    else wake();
  };

  const shown = target ?? time;
  const cue = target != null ? cueAt(cues, target) : null;
  const title = sceneTitle(scene);
  return (
    <div ref={root} className={'lg-player' + (visible && !panel ? ' is-awake' : '') + (tv ? ' is-tv' : '')} role="dialog" aria-modal="true" aria-label={'Playing ' + title}
      onMouseMove={wake}>
      <video ref={video} className="lg-pl-video" playsInline onTimeUpdate={onTime}
        onPlaying={() => { setPlaying(true); setBusy(false); setNeedTap(false); }} onPause={() => { setPlaying(false); saveRef.current(); }}
        onWaiting={() => setBusy(true)} onCanPlay={() => setBusy(false)} onError={() => { if (video.current?.getAttribute('src')) fail(); }}
        onEnded={() => { st.time = duration || st.time; setPlaying(false); saveRef.current(); openPanel('end'); }} />
      <div className="lg-pl-tap" onPointerUp={onTap} />
      {busy && !error && !needTap ? <div className="lg-pl-busy" aria-label="Loading" /> : null}
      {needTap ? <button type="button" className="lg-pl-big" aria-label="Play" onClick={play}><Icon name="play" size={56} /></button> : null}
      {error ? <div className="lg-pl-error" role="alert"><p>{error}</p><Link to={sceneUrl(scene)} className="lg-btn">{say('Open Stash’s scene page')}</Link></div> : null}

      <div className="lg-pl-top">
        <button type="button" className="lg-tool" aria-label="Close player" onClick={onClose}><Icon name="left" size={24} /></button>
        <div className="lg-pl-title"><p>{title}</p><span>{[scene.studio?.name, castLine(scene, 3)].filter(Boolean).join(', ')}</span></div>
      </div>
      {skipped && visible && time < skipped + 8 && !panel ? (
        <button type="button" className="lg-btn lg-pl-intro" onClick={() => { setSkipped(0); seekTo(0); }}>Watch the intro</button>
      ) : null}
      <div className="lg-pl-bottom">
        <div className="lg-pl-bar" role="slider" aria-label="Position" aria-valuemin={0} aria-valuemax={Math.round(duration)} aria-valuenow={Math.round(shown)} aria-valuetext={fmtDuration(shown)}
          onPointerDown={e => { const r = e.currentTarget.getBoundingClientRect(); seekTo(((e.clientX - r.left) / r.width) * duration); wake(); }}>
          <span className="lg-pl-fill" style={{ width: (duration ? (shown / duration) * 100 : 0) + '%' }} />
          {target != null ? (
            <span className="lg-pl-thumb" style={{ left: `clamp(90px, ${(shown / (duration || 1)) * 100}%, calc(100% - 90px))` }}>
              {cue && data?.sprite ? <i style={{ width: cue.w, height: cue.h, backgroundImage: `url("${data.sprite}")`, backgroundPosition: `-${cue.x}px -${cue.y}px` }} /> : null}
              <b>{fmtDuration(target) || '0:00'}</b>
            </span>
          ) : null}
        </div>
        <div className="lg-pl-row">
          <button type="button" className="lg-tool" aria-label={playing ? 'Pause' : 'Play'} onClick={toggle}><Icon name={playing ? 'pause' : 'play'} size={26} /></button>
          <button type="button" className="lg-tool lg-pl-touch" aria-label="Back 10 seconds" onClick={() => nudge(-1)}>−10</button>
          <button type="button" className="lg-tool lg-pl-touch" aria-label="Forward 10 seconds" onClick={() => nudge(1)}>+10</button>
          <span className="lg-pl-time">{fmtDuration(shown) || '0:00'} <i>of {fmtDuration(duration)}</i></span>
          <span className="lg-pl-gap" />
          <button type="button" className="lg-btn lg-pl-small" onClick={() => openPanel('info')}><Icon name="info" />Details</button>
          {upNext.length ? <button type="button" className="lg-btn lg-pl-small" onClick={() => openPanel('next')}>Up next</button> : null}
          {tv ? null : <FullButton />}
        </div>
        {tv ? <p className="lg-pl-keys" aria-hidden="true"><span>OK pause</span><span>Left, right seek</span><span>Up details</span>{upNext.length ? <span>Down next</span> : null}</p> : null}
      </div>

      {panel === 'info' ? <InfoPanel scene={scene} onClose={closePanel} onRestart={() => { setPanel(null); seekTo(intro && duration > intro + 2 ? intro : 0); }} /> : null}
      {panel === 'next' ? <NextPanel list={upNext} onClose={closePanel} onPick={s => onPlay(s)} /> : null}
      {panel === 'end' ? <EndPanel scene={scene} held={held} next={upNext[0]} onPlay={s => onPlay(s)} onAgain={() => onPlay(scene, true)} onDone={onClose} /> : null}
    </div>
  );
}

// Arrow keys move between a panel's controls (nearest in that direction).
function rove(els: HTMLElement[], key: string) {
  if (!els.length) return;
  const cur = els.find(e => e === document.activeElement);
  if (!cur) { els[0].focus(); return; }
  const a = cur.getBoundingClientRect();
  const [dx, dy] = key === 'ArrowLeft' ? [-1, 0] : key === 'ArrowRight' ? [1, 0] : key === 'ArrowUp' ? [0, -1] : [0, 1];
  let best: HTMLElement | null = null, score = Infinity;
  for (const e of els) {
    if (e === cur) continue;
    const b = e.getBoundingClientRect();
    const x = b.left + b.width / 2 - (a.left + a.width / 2), y = b.top + b.height / 2 - (a.top + a.height / 2);
    const main = x * dx + y * dy;
    if (main <= 4) continue;
    const n = main + Math.abs(dx ? y : x) * 2.5;
    if (n < score) { score = n; best = e; }
  }
  if (!best) return;
  best.focus({ preventScroll: true });
  best.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function usePanel(onClose: () => void, layer = true) {
  const ref = useRef<HTMLDivElement>(null);
  useLayer(onClose, layer);
  useEffect(() => { ref.current?.querySelector<HTMLElement>('[data-p-first]')?.focus(); }, []);
  return ref;
}

function InfoPanel({ scene, onClose, onRestart }: { scene: Scene; onClose: () => void; onRestart: () => void }) {
  const ref = usePanel(onClose);
  return (
    <div className="lg-pl-panel lg-pl-info" ref={ref}>
      <h2>{sceneTitle(scene)}</h2>
      <p className="lg-meta">{[scene.studio?.name, scene.performers.map(p => p.name).join(', '), fmtDate(scene.date), fmtDuration(scene.files[0]?.duration)].filter(Boolean).map((x, i) => <span key={i}>{x}</span>)}</p>
      {detailsOf(scene) ? <p className="lg-pl-details">{detailsOf(scene)}</p> : null}
      <div className="lg-actions">
        <button type="button" className="lg-btn lg-btn-primary" data-p="" data-p-first="" onClick={onClose}><Icon name="play" />Back to the video</button>
        <button type="button" className="lg-btn" data-p="" onClick={onRestart}>Start over</button>
      </div>
      <SceneRating s={scene} />
      {scene.tags.length ? <p className="lg-pl-tags">{scene.tags.slice(0, 14).map(t => t.name).join(', ')}</p> : null}
    </div>
  );
}

function NextCard({ s, first, onPick }: { s: Scene; first?: boolean; onPick: (s: Scene) => void }) {
  return (
    <button type="button" className="lg-pl-card" data-p="" {...(first ? { 'data-p-first': '' } : {})} onClick={() => onPick(s)}>
      <span className="lg-pl-shot">{stillOf(s) ? <img src={stillOf(s)!} alt="" loading="lazy" decoding="async" /> : null}<i>{fmtDuration(s.files[0]?.duration)}</i></span>
      <span className="lg-pl-name">{sceneTitle(s)}</span>
    </button>
  );
}

function NextPanel({ list, onClose, onPick }: { list: Scene[]; onClose: () => void; onPick: (s: Scene) => void }) {
  const ref = usePanel(onClose);
  return (
    <div className="lg-pl-panel lg-pl-next" ref={ref}>
      <h2>Up next</h2>
      <div className="lg-pl-cards">{list.slice(0, 20).map((s, i) => <NextCard key={s.id} s={s} first={i === 0} onPick={onPick} />)}</div>
    </div>
  );
}

function EndPanel({ scene, next, held, onPlay, onAgain, onDone }: { scene: Scene; held: boolean; next?: Scene; onPlay: (s: Scene) => void; onAgain: () => void; onDone: () => void }) {
  const ref = usePanel(onDone, false); // Back here leaves the player
  const [left, setLeft] = useState<number | null>(next ? NEXT_SECONDS : null);
  useEffect(() => {
    if (left == null) return undefined;
    if (left <= 0) { onPlay(next!); return undefined; }
    const t = setTimeout(() => setLeft(left - 1), 1000);
    return () => clearTimeout(t);
  }, [left]); // eslint-disable-line react-hooks/exhaustive-deps
  // Rating or moving around stops the countdown.
  const stop = () => setLeft(null);
  useEffect(() => { if (held) stop(); }, [held]);
  return (
    <div className="lg-pl-panel lg-pl-end" ref={ref} onClickCapture={stop}>
      <div className="lg-pl-rate"><h2>How was it?</h2><SceneRating s={scene} /></div>
      <div className="lg-pl-cards">
        {next ? <NextCard s={next} first onPick={onPlay} /> : null}
        <div className="lg-pl-endbtns">
          {next ? <p>{left != null ? `Next in ${left}` : 'Up next'}</p> : null}
          <button type="button" className="lg-btn" data-p="" {...(next ? {} : { 'data-p-first': '' })} onClick={onDone}>Done</button>
          <button type="button" className="lg-btn" data-p="" onClick={onAgain}>Watch again</button>
          {next && left != null ? <button type="button" className="lg-btn lg-pl-stop" tabIndex={-1} onClick={stop}>Don’t autoplay</button> : null}
        </div>
      </div>
    </div>
  );
}

// More to watch after a scene opened on its own: same cast, then the newest.
export async function defaultQueue(scene: Scene): Promise<Scene[]> {
  const cast = scene.performers.map(p => p.id);
  const [same, recent] = await Promise.all([
    cast.length ? items(q.scenes({ per_page: 12, sort: 'random_' + Number(scene.id) }, { performers: { value: cast, modifier: 'INCLUDES' } })) : Promise.resolve([] as Scene[]),
    items(q.scenes({ per_page: 12, sort: 'created_at', direction: 'DESC' })),
  ]);
  const seen = new Set([scene.id]);
  return [...same, ...recent].filter(s => !seen.has(s.id) && !!seen.add(s.id)).slice(0, 15);
}
