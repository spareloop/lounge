import { say } from '../lib/say';
import { detailsOf } from '../lib/afterDark';
import { FullBodyLayer } from '../components/fullBody';
import type { Scene } from '../api/types';
import { PinButton, SceneRating } from '../components/controls';
import { Icon } from '../components/Icon';
import { canPlay, SceneMedia, SoundButton } from '../components/media';
import { fmtDate, fmtDuration, resLabel, sceneTitle, titleSize } from '../lib/format';
import { Link, sceneUrl } from '../lib/nav';
import { React, useRef, useState } from '../react';
import { useFocus } from '../companion/screen';
import { useSettings } from '../settings/store';
import { useShell } from './context';
import { useLayer } from '../lib/useLayer';
import { plainClick } from '../lib/nav';
import { useDialog, useNoScroll } from './dialog';

// Plays in Lounge; a middle-click or "open in new tab" still gets Stash's scene page.
export function PlayLink({ s, queue, children }: { s: Scene; queue?: Scene[]; children: React.ReactNode }) {
  const shell = useShell();
  return (
    <a href={sceneUrl(s, true)} className="lg-btn lg-btn-primary" data-nav=""
      onClick={e => { if (!plainClick(e)) return; e.preventDefault(); shell.play(s, { queue }); }}><Icon name="play" />{children}</a>
  );
}

// Play / Details (or Scene page) / Pin, as used by the header and feature.
export function SceneActions({ s, queue }: { s: Scene; queue?: Scene[] }) {
  const shell = useShell();
  const overlay = useSettings().clickAction === 'overlay';
  return (
    <div className="lg-actions">
      <PlayLink s={s} queue={queue}>{s.resume_time && s.resume_time > 5 ? 'Resume' : 'Play'}</PlayLink>
      {overlay
        ? <button type="button" className="lg-btn" data-nav="" onClick={() => shell.openScene(s)}><Icon name="info" />Details</button>
        : <Link to={sceneUrl(s)} className="lg-btn" data-nav=""><Icon name="info" />{say('Scene page')}</Link>}
      <PinButton id={s.id} />
    </div>
  );
}

export function SceneDetails({ scene: s, onClose }: { scene: Scene; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, onClose);
  useLayer(onClose);
  useNoScroll();
  useFocus({ kind: 'scene', scene: s, where: 'details' }, [s]);
  const f = s.files[0];
  const played = s.play_count
    ? `Watched ${s.play_count === 1 ? 'once' : s.play_count + ' times'}${s.last_played_at ? ', last on ' + fmtDate(s.last_played_at) : ''}`
    : 'Not watched yet';
  const title = sceneTitle(s);
  const [sound, setSound] = useState(false); // opens silent, whatever the previews behind were doing
  return (
    <div className="lg-overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="lg-sheet" role="dialog" aria-modal="true" aria-labelledby="lg-sheet-title" ref={ref}>
        <button type="button" className="lg-close" aria-label="Close details" data-nav="" onClick={onClose}><Icon name="close" /></button>
        <div className="lg-sheet-media">
          <SceneMedia scene={s} play own={sound} lazy={false} />
          {canPlay(s) ? <SoundButton className="lg-sound-float lg-sound-left" on={sound} onChange={setSound} /> : null}
        </div>
        <div className="lg-sheet-body">
          <h2 id="lg-sheet-title" className={'lg-sheet-title ' + titleSize(title)}>{title}</h2>
          <div className="lg-meta lg-hero-meta">
            {s.studio ? <Link to={'/studios/' + s.studio.id} className="lg-meta-studio">{s.studio.name}</Link> : null}
            {s.date ? <span>{fmtDate(s.date)}</span> : null}
            {f && f.duration ? <span>{fmtDuration(f.duration)}</span> : null}
            {resLabel(f) ? <span>{resLabel(f)}</span> : null}
            <span>{played}</span>
          </div>
          <SceneRating s={s} />
          <div className="lg-actions">
            <PlayLink s={s}>{s.resume_time && s.resume_time > 5 ? 'Resume' : 'Play'}</PlayLink>
            <Link to={sceneUrl(s)} className="lg-btn" data-nav="">{say('Scene page')}</Link>
            <PinButton id={s.id} />
          </div>
          {s.performers.length ? (
            <ul className="lg-cast" aria-label={say('Performers')}>
              {s.performers.map(p => (
                <li key={p.id}>
                  <Link to={'/performers/' + p.id} data-nav="">
                    <span className="lg-cast-img">{p.image_path ? <img src={p.image_path} alt="" loading="lazy" /> : null}<FullBodyLayer id={p.id} /></span>
                    <span>{p.name}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
          {detailsOf(s) ? <p className="lg-details">{detailsOf(s)}</p> : null}
          {s.tags.length ? (
            <ul className="lg-tags" aria-label="Tags">
              {s.tags.map(t => <li key={t.id}><Link to={'/tags/' + t.id} data-nav="">{t.name}</Link></li>)}
            </ul>
          ) : null}
        </div>
      </div>
    </div>
  );
}
