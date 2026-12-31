// The top of the home page: a rotating header (cinematic) or a lead feature (editorial).
import { say } from '../../lib/say';
import type { Scene } from '../../api/types';
import { SceneMeta } from '../../components/cards';
import { Icon } from '../../components/Icon';
import { canPlay, SceneMedia, SoundButton } from '../../components/media';
import { Dots, useRotation } from '../../components/stage';
import { useHeroScenes } from './heroScenes';
import { castLine, fmtDate, fmtDuration, resLabel, sceneTitle, titleSize } from '../../lib/format';
import { sceneUrl } from '../../lib/nav';
import { React, useState } from '../../react';
import { useShell } from '../../shell/context';
import { SceneActions } from '../../shell/SceneDetails';

function HeroMeta({ s }: { s: Scene }) {
  const f = s.files[0];
  return (
    <div className="lg-meta lg-hero-meta">
      {s.studio ? <span className="lg-meta-studio">{s.studio.name}</span> : null}
      {s.date ? <span>{fmtDate(s.date)}</span> : null}
      {f && f.duration ? <span>{fmtDuration(f.duration)}</span> : null}
      {resLabel(f) ? <span>{resLabel(f)}</span> : null}
    </div>
  );
}

// A library with no scenes: say so, rather than leave a gap under the menu.
const NothingYet = () => (
  <div className="lg-hero is-empty">
    <div>
      <h1 className="lg-row-title">Nothing here yet</h1>
      <p className="lg-row-note">{say('Add a folder and scan it in Stash (Settings, Library, then Tasks, Scan). Your scenes appear here.')}</p>
    </div>
  </div>
);

export function Hero() {
  const { data: slides, loading, error } = useHeroScenes();
  const [paused, setPaused] = useState(false);
  const n = slides ? slides.length : 0;
  const [i, setI] = useRotation(n, paused);
  if (loading) return <div className="lg-hero is-loading" aria-busy="true" />;
  if (error) return <div className="lg-hero is-empty"><p className="lg-error">{say('Featured scenes didn’t load: ')}{error.message}</p></div>;
  if (!n) return <NothingYet />;
  const s = slides![i];
  const title = sceneTitle(s);
  const cast = castLine(s, 99);
  return (
    <section className="lg-hero" aria-roledescription="carousel" aria-label={say('Featured scenes')}
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <div className="lg-hero-media" key={s.id}><SceneMedia scene={s} play audible lazy={false} /></div>
      <div className="lg-hero-scrim" />
      <div className="lg-hero-body" key={'b' + s.id}>
        <h1 className={'lg-hero-title ' + titleSize(title)}>{title}</h1>
        <HeroMeta s={s} />
        {cast ? <p className="lg-hero-cast">{cast}</p> : null}
        <SceneActions s={s} queue={slides!} />
      </div>
      <div className="lg-hero-nav">
        {canPlay(s) ? <SoundButton /> : null}
        {n > 1 ? (
          <>
            <button type="button" className="lg-arrow" aria-label={say('Previous featured scene')} data-nav="" onClick={() => setI((i - 1 + n) % n)}><Icon name="left" /></button>
            <Dots count={n} index={i} paused={paused} onPick={setI} labelOf={k => sceneTitle(slides![k])} />
            <button type="button" className="lg-arrow" aria-label={say('Next featured scene')} data-nav="" onClick={() => setI((i + 1) % n)}><Icon name="right" /></button>
          </>
        ) : null}
      </div>
    </section>
  );
}

// Editorial layout: a lead story with secondary features beside it, magazine style.
export function Feature() {
  const { data: slides, loading, error } = useHeroScenes();
  const shell = useShell();
  if (loading) return <div className="lg-feature is-loading" aria-busy="true" />;
  if (error) return <p className="lg-error lg-pad">{say('Featured scenes didn’t load: ')}{error.message}</p>;
  if (!slides || !slides.length) return <NothingYet />;
  const [lead, ...rest] = slides;
  const title = sceneTitle(lead);
  const cast = castLine(lead, 99);
  return (
    <section className="lg-feature" aria-label={say('Featured scenes')}>
      <div className="lg-feature-lead">
        <a className="lg-feature-media" href={sceneUrl(lead)} data-nav="" aria-label={title} onClick={e => shell.clickScene(e, lead)}>
          <SceneMedia scene={lead} play audible lazy={false} />
        </a>
        {canPlay(lead) ? <SoundButton className="lg-sound-float" /> : null}
        <div className="lg-feature-text">
          <h1 className={'lg-feature-title ' + titleSize(title)}>{title}</h1>
          <HeroMeta s={lead} />
          {cast ? <p className="lg-hero-cast">{cast}</p> : null}
          <SceneActions s={lead} queue={slides} />
        </div>
      </div>
      <div className="lg-feature-side">
        {rest.slice(0, 3).map(s => (
          <a key={s.id} className="lg-feature-item" href={sceneUrl(s)} data-nav="" onClick={e => shell.clickScene(e, s)}>
            <div className="lg-thumb"><SceneMedia scene={s} /></div>
            <div>
              <h2 className="lg-feature-item-title">{sceneTitle(s)}</h2>
              <SceneMeta scene={s} />
            </div>
          </a>
        ))}
      </div>
    </section>
  );
}
