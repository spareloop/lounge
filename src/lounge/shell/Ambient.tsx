// Ambient mode: scenes one after another, full screen, quietly.
// Each scene shows its still at once and fades its video in over it; two slots
// crossfade. Left and right skip, OK (Enter) plays the scene, Up or Down opens a
// small bar (Play, Sound, Hide from Ambient), Back leaves. Stray keys do nothing.
import { say } from '../lib/say';
import { items, q } from '../api/gql';
import type { Scene } from '../api/types';
import { SceneMeta } from '../components/cards';
import { Icon, IconName } from '../components/Icon';
import { releaseVideo } from '../components/media';
import { useData } from '../data/useData';
import { isDefaultImage, sceneTitle, titleSize } from '../lib/format';
import { introOf } from '../lib/nav';
import { keepAwake } from '../lib/tvApp';
import { stillOf } from '../lib/afterDark';
import { useLayer } from '../lib/useLayer';
import { ambientKey, slotScenes, withoutHidden } from '../logic/ambient';
import { clipStart, isTall, streamUrl, wantsSharp } from '../logic/source';
import { React, useEffect, useMemo, useRef, useState } from '../react';
import { useFocus } from '../companion/screen';
import { getState, hideFromAmbient, setSound, useSettings, useStore } from '../settings/store';
import { useShell } from './context';
import { useNoScroll } from './dialog';

const FADE_MS = 2600;   // crossfade between scenes (matches the CSS)
const SLOW_MS = 6000;   // a file not playing by then falls back to its preview
const BAR_MS = 8000;    // the options bar closes itself after this long untouched

interface BarButton { key: string; label: string; icon: IconName }

export function Ambient({ filter, title, covered, onExit }: { filter?: Record<string, unknown> | null; title?: string; covered?: boolean; onExit: () => void }) {
  const shell = useShell();
  const st = useStore();
  const s = useSettings();
  const seed = useMemo(() => Math.floor(Math.random() * 1e8), []);
  const { data } = useData<Scene[]>('ambient-' + seed, () =>
    items(q.scenes({ per_page: 80, sort: 'random_' + seed }, filter || null)).then(l => l.filter(x => x.paths.preview)));
  // Hiding a scene takes it out of this run too.
  const [gone, setGone] = useState<string[]>([]);
  const list = useMemo(() => withoutHidden(data || [], [...st.data.ambientHidden, ...gone]), [data, gone]); // eslint-disable-line react-hooks/exhaustive-deps
  const n = list.length;
  const [i, setI] = useState(0);
  const [slots, setSlots] = useState<[number, number]>([0, 1]);
  const [held, setHeld] = useState(false);
  const [bar, setBar] = useState(false);
  const [barAt, setBarAt] = useState(0);
  const [hint, setHint] = useState(true);
  const [note, setNote] = useState<string | null>(null);
  const [pointer, setPointer] = useState(false);
  const pointerTimer = useRef<ReturnType<typeof setTimeout>>();
  const [broken, setBroken] = useState(false);
  const [previewOnly, setPreviewOnly] = useState<Record<string, boolean>>({});
  const errors = useRef(0);
  const ready = useRef<Record<number, boolean>>({});
  const exitRef = useRef(onExit);
  exitRef.current = onExit;
  useNoScroll();
  useLayer(onExit);
  useLayer(() => setBar(false), bar);
  useEffect(() => keepAwake(), []);
  useEffect(() => () => clearTimeout(pointerTimer.current), []);

  const at = (k: number) => (n ? list[((k % n) + n) % n] : null);
  const current = at(i);
  useFocus(current ? { kind: 'scene', scene: current, where: 'ambient' } : null, [current]);
  const sharp = (x: Scene) => !previewOnly[x.id] && wantsSharp(x.files[0], s.videoQuality, (navigator as any).connection);
  const go = (d: number) => { setI(x => Math.max(0, x + d)); setHint(false); };

  // The slot on screen takes this scene now; the other one keeps its picture until faded out.
  useEffect(() => {
    setSlots(sl => slotScenes(sl, i, false));
    const t = setTimeout(() => setSlots(sl => slotScenes(sl, i, true)), FADE_MS);
    return () => clearTimeout(t);
  }, [i]);

  // Next scene after the chosen time, unless held, covered by the player, or the bar is open.
  useEffect(() => {
    if (!n || held || covered || bar) return undefined;
    const t = setTimeout(() => go(1), s.ambientSeconds * 1000);
    const slow = setTimeout(() => {
      if (current && sharp(current) && !ready.current[i]) setPreviewOnly(p => ({ ...p, [current.id]: true }));
    }, SLOW_MS);
    return () => { clearTimeout(t); clearTimeout(slow); };
  }, [i, n, held, covered, bar, s.ambientSeconds, current && previewOnly[current.id]]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { const t = setTimeout(() => setHint(false), 6000); return () => clearTimeout(t); }, []);
  useEffect(() => { if (!note) return undefined; const t = setTimeout(() => setNote(null), 3500); return () => clearTimeout(t); }, [note]);
  useEffect(() => {
    if (!bar) return undefined;
    const t = setTimeout(() => setBar(false), BAR_MS);
    return () => clearTimeout(t);
  }, [bar, barAt]);

  const buttons: BarButton[] = [
    { key: 'play', label: 'Play', icon: 'play' },
    { key: 'sound', label: st.sound ? 'Sound off' : 'Sound on', icon: st.sound ? 'mute' : 'volume' },
    { key: 'hold', label: held ? 'Carry on' : 'Stay here', icon: held ? 'play' : 'pause' },
    { key: 'hide', label: 'Hide from Ambient', icon: 'close' },
  ];
  const run = (key: string) => {
    if (!current) return;
    if (key === 'play') { setBar(false); shell.play(current, { queue: list.slice(i % n).concat(list.slice(0, i % n)) }); }
    else if (key === 'sound') setSound(!getState().sound);
    else if (key === 'hold') setHeld(h => !h);
    else if (key === 'hide') {
      hideFromAmbient(current.id);
      setGone(g => [...g, current.id]); // the next scene slides into this place
      setNote('Hidden from Ambient. Settings, Ambient brings it back.');
      setBar(false);
    }
  };
  const runRef = useRef(run);
  runRef.current = run;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (document.querySelector('.lg-player')) return;
      if (e.ctrlKey || e.altKey || e.metaKey || ['Shift', 'Control', 'Alt', 'Meta', 'Tab'].includes(e.key)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat && !e.key.startsWith('Arrow')) return;
      const a = ambientKey(e.key, bar);
      if (a !== 'ignore' && a !== 'exit') setHint(false);
      if (a === 'exit') exitRef.current();
      else if (a === 'closeBar') setBar(false);
      else if (a === 'openBar') { setBarAt(0); setBar(true); }
      else if (a === 'next') go(1);
      else if (a === 'prev') go(-1);
      else if (a === 'barLeft') setBarAt(x => Math.max(0, x - 1));
      else if (a === 'barRight') setBarAt(x => Math.min(buttons.length - 1, x + 1));
      else if (a === 'activate') runRef.current(buttons[barAt].key);
      else if (a === 'play') runRef.current('play');
      else if (a === 'hold') setHeld(h => !h);
      else if (a === 'sound') setSound(!getState().sound);
      else setHint(true); // a key that does nothing: show what does
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [bar, barAt, buttons.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const onEnded = (k: number) => () => { if (k === i) go(1); };
  const onFailed = (k: number) => () => {
    const x = at(k);
    if (x && sharp(x)) { setPreviewOnly(p => ({ ...p, [x.id]: true })); return; }
    if (k !== i) return;
    errors.current++;
    if (errors.current > 5) setBroken(true);
    else go(1);
  };

  const tv = s.tv;
  const hints = tv
    ? ['◀ ▶  Skip', 'OK  Play', '▲ ▼  Options', 'Back  Leave']
    : ['← →  Skip', 'Enter  Play', '↑ ↓  Options', 'S  Sound', 'Esc  Leave'];
  return (
    <div className={'lg-ambient' + (s.ambientMood ? ' is-mood' : '') + (bar ? ' has-bar' : '') + (pointer ? ' is-pointer' : '')} role="dialog" aria-modal="true"
      aria-label={'Ambient mode' + (title ? ': ' + title : '')}
      onClick={e => { if (e.target === e.currentTarget || (e.target as HTMLElement).closest('.lg-ambient-stage')) exitRef.current(); }}
      onMouseMove={() => {
        if (tv) return;
        setPointer(true);
        clearTimeout(pointerTimer.current);
        pointerTimer.current = setTimeout(() => setPointer(false), 2500);
      }}>
      <div className="lg-ambient-stage">
        {slots.map((idx, k) => {
          const x = at(idx);
          return x ? (
            <Slot key={k + ':' + idx + ':' + x.id} scene={x} on={idx === i}
              src={sharp(x) ? streamUrl(x, clipStart(x.files[0].duration, introOf(x))) : x.paths.preview!}
              start={sharp(x) ? clipStart(x.files[0].duration, introOf(x)) : 0}
              resting={!!covered || held} sound={st.sound} seconds={s.ambientSeconds}
              onReady={() => { ready.current[idx] = true; if (idx === i) errors.current = 0; }}
              onEnded={onEnded(idx)} onFailed={onFailed(idx)} />
          ) : null;
        })}
      </div>
      {s.ambientMood ? <div className="lg-ambient-mood" aria-hidden="true"><i /><b /></div> : null}
      <div className="lg-ambient-scrim" />
      {current && !broken ? (
        <div className="lg-ambient-info" key={'info' + i + current.id}>
          <Faces scene={current} />
          <div className="lg-ambient-words">
            {title ? <p className="lg-ambient-source">{title}</p> : null}
            <h2 className={'lg-ambient-title ' + titleSize(sceneTitle(current))}>{sceneTitle(current)}</h2>
            <SceneMeta scene={current} />
          </div>
        </div>
      ) : null}
      {s.ambientClock ? <Clock /> : null}
      {data && (!n || broken) ? (
        <div className="lg-ambient-empty">
          <p>{!n ? say('No scenes here have previews yet. Generate previews in Stash (Tasks, Generate) and try again.')
            : 'Previews aren’t loading. Check that Stash has generated them.'}</p>
          <p className="lg-hint">{tv ? 'Press Back to leave.' : 'Press Esc or click to leave.'}</p>
        </div>
      ) : null}
      <div className={'lg-ambient-bar' + (bar ? ' is-open' : '')} onClick={e => e.stopPropagation()}>
        {buttons.map((b, k) => (
          <button key={b.key} type="button" tabIndex={-1} className={'lg-btn' + (bar && k === barAt ? ' is-focus' : '')}
            onClick={() => { setBarAt(k); run(b.key); }}><Icon name={b.icon} />{b.label}</button>
        ))}
      </div>
      <div className={'lg-ambient-hint' + (hint || note || held ? ' is-shown' : '')} aria-live="polite">
        {note ? <span>{note}</span> : held ? <span>{tv ? say('Staying on this scene. ▲ for options') : say('Staying on this scene. ↑ for options')}</span> : hints.map(h => <span key={h}>{h}</span>)}
      </div>
    </div>
  );
}

// One scene: its still at once, the video faded in over it once it really plays.
function Slot({ scene, on, src, start, resting, sound, seconds, onReady, onEnded, onFailed }: {
  scene: Scene; on: boolean; src: string; start: number; resting: boolean; sound: boolean; seconds: number;
  onReady: () => void; onEnded: () => void; onFailed: () => void;
}) {
  const v = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const begun = useRef(false);
  useEffect(() => () => releaseVideo(v.current), []);
  useEffect(() => { setPlaying(false); begun.current = false; }, [src]);
  useEffect(() => {
    const el = v.current;
    if (!el) return;
    if (!on || resting) { el.pause(); return; }
    if (!begun.current && start && Math.abs(el.currentTime - start) > 2 && !src.includes('start=')) el.currentTime = start;
    begun.current = true;
    el.muted = true; // starting muted always works; the sound follows
    el.play().then(() => { el.muted = !sound; }).catch(() => {});
  }, [on, resting, src]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (on && v.current) v.current.muted = !sound; }, [sound, on]);
  const tall = isTall(scene.files[0]);
  const shot = stillOf(scene);
  return (
    <div className={'lg-ambient-slot' + (on ? ' is-on' : '') + (tall ? ' is-tall' : '')} style={{ '--lg-drift': seconds + 2.6 + 's' } as React.CSSProperties}>
      {tall && shot ? <div className="lg-ambient-back" style={{ backgroundImage: `url("${shot}")` }} /> : null}
      {shot ? <img className="lg-ambient-still" src={shot} alt="" decoding="async" /> : null}
      <video ref={v} src={src} muted playsInline preload="auto" className={'lg-ambient-video' + (playing ? ' is-playing' : '')}
        onPlaying={() => { setPlaying(true); onReady(); }} onEnded={onEnded} onError={onFailed} />
    </div>
  );
}

// The cast as small round pictures; they stay faintly after the title has gone.
const FACES = 5;
function Faces({ scene }: { scene: Scene }) {
  const cast = scene.performers;
  if (!cast.length) return null;
  const more = cast.length - FACES;
  return (
    <div className="lg-ambient-faces" aria-hidden="true">
      {cast.slice(0, FACES).map(p => (
        <span key={p.id} className="lg-ambient-face" title={p.name}>
          {isDefaultImage(p.image_path) ? <i>{p.name.trim().charAt(0)}</i> : <img src={p.image_path!} alt="" loading="lazy" decoding="async" />}
        </span>
      ))}
      {more > 0 ? <span className="lg-ambient-face is-more"><i>+{more}</i></span> : null}
    </div>
  );
}

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 15000); return () => clearInterval(t); }, []);
  return <p className="lg-ambient-clock">{now.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</p>;
}
