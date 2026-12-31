// Wraps every Lounge page: fresh data per visit, scene details, the settings
// drawer, ambient mode, TV navigation, and the Lounge look.
import { darkVersion, onDarkChange } from '../lib/afterDark';
import type { Scene } from '../api/types';
import { Icon } from '../components/Icon';
import { clearCache } from '../data/useData';
import { newVisit } from '../data/visit';
import { go, Link, plainClick, sceneUrl } from '../lib/nav';
import { settingsUrl } from '../logic/settingsNav';
import { React, useEffect, useMemo, useRef, useState } from '../react';
import { SettingsEditor } from '../settings/SettingsEditor';
import { effective, loadConfig, useSettings, useStore } from '../settings/store';
import { useLayer } from '../lib/useLayer';
import { defaultQueue, Player } from '../player/Player';
import { Ambient } from './Ambient';
import { Boundary } from './Boundary';
import { AmbientOptions, PlayOptions, ShellApi, ShellContext } from './context';
import { useDialog } from './dialog';
import { SceneDetails } from './SceneDetails';
import { Companion } from '../companion/Companion';
import { useSpatialNav } from './spatialNav';

// steady: stay mounted when After dark switches (the settings, where the switch itself is).
export function Shell({ children, remote, steady }: { children: React.ReactNode; remote?: boolean; steady?: boolean }) {
  useMemo(() => { clearCache(); newVisit(); }, []);
  const st = useStore();
  const s = useSettings();
  const [dark, setDark] = useState(darkVersion());
  useEffect(() => onDarkChange(() => setDark(darkVersion())), []);
  const [details, setDetails] = useState<Scene | null>(null);
  const [settings, setSettings] = useState<string | null>(null);
  const [ambient, setAmbient] = useState<AmbientOptions | null>(null);
  const [player, setPlayer] = useState<{ scene: Scene; opts: PlayOptions } | null>(null);
  useEffect(() => { loadConfig(); }, []);
  useEffect(() => {
    document.body.classList.add('lg-active');
    const nav = document.querySelector('.navbar.fixed-top, nav.navbar');
    document.documentElement.style.setProperty('--lg-nav-h', (nav ? nav.getBoundingClientRect().height : 0) + 'px');
    return () => document.body.classList.remove('lg-active');
  }, []);
  // The TV layout (remote) does its own moving about, except in the settings drawer.
  useSpatialNav(s.tv && !ambient && !player && (!remote || !!settings));
  const covered = !!player || !!ambient;
  const quiet = covered || !!details;
  const api = useMemo<ShellApi>(() => ({
    covered,
    quiet,
    play: (scene, opts = {}) => {
      if (effective().playAction === 'stash' && !remote) { go(sceneUrl(scene, true)); return; }
      setPlayer({ scene, opts });
      if (!opts.queue || opts.queue.length < 2) {
        defaultQueue(scene).then(queue => setPlayer(p => (p && p.scene === scene ? { scene, opts: { ...opts, queue: [scene, ...queue] } } : p)), () => {});
      }
    },
    openScene: scene => setDetails(scene),
    clickScene: (e, scene) => {
      if (!plainClick(e)) return;
      e.preventDefault();
      if (effective().clickAction === 'overlay') setDetails(scene);
      else go(sceneUrl(scene));
    },
    openSettings: where => (remote ? setSettings(where || 'top') : go(settingsUrl(where))),
    startAmbient: opts => setAmbient(opts || {}),
  }), [covered, quiet, remote]);
  return (
    <ShellContext.Provider value={api}>
      <div className={'lounge lg-layout-' + s.layout + (s.heroSize === 'tall' ? ' lg-hero-tall' : '') + (s.tv && !remote ? ' lg-tv' : '')}>
        <Boundary path={window.location.pathname}>
        <React.Fragment key={steady ? 0 : dark + (st.family ? '-family' : '')}>{children}</React.Fragment>
        {st.saveError && !settings ? <p className="lg-toast" role="alert">{st.saveError}</p> : null}
        {details ? <SceneDetails scene={details} onClose={() => setDetails(null)} /> : null}
        {settings ? <SettingsDrawer focus={settings} onClose={() => setSettings(null)} /> : null}
        {ambient ? <Ambient filter={ambient.filter} title={ambient.title} covered={!!player} onExit={() => setAmbient(null)} /> : null}
        {player ? <Player scene={player.scene} queue={player.opts.queue} restart={player.opts.restart} onClose={() => setPlayer(null)} /> : null}
        {s.companion && !s.tv ? <Companion /> : null}
        </Boundary>
      </div>
    </ShellContext.Provider>
  );
}

// The TV layout keeps its settings in a drawer over the page: it's made for a remote, and has no other pages.
function SettingsDrawer({ focus, onClose }: { focus: string; onClose: () => void }) {
  const ref = useRef<HTMLElement>(null);
  const [where, setWhere] = useState(focus);
  useEffect(() => setWhere(focus), [focus]);
  useDialog(ref, onClose);
  useLayer(onClose);
  return (
    <div className="lg-drawer-wrap" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <aside className="lg-drawer" role="dialog" aria-modal="true" aria-labelledby="lg-drawer-title" ref={ref}>
        <header className="lg-drawer-head">
          <h2 id="lg-drawer-title">Settings</h2>
          <button type="button" className="lg-icon-btn" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
        </header>
        <div className="lg-drawer-body">
          <SettingsEditor where={where} onWhere={setWhere} />
        </div>
      </aside>
    </div>
  );
}

export function GearButton() {
  return <Link to={settingsUrl()} className="lg-tool" aria-label="Lounge settings" title="Lounge settings" data-nav=""><Icon name="gear" /></Link>;
}

export function AmbientButton({ filter, title }: AmbientOptions) {
  const shell = React.useContext(ShellContext);
  return (
    <button type="button" className="lg-tool" aria-label="Ambient mode" title="Ambient mode: full-screen previews, one after another" data-nav=""
      onClick={() => shell?.startAmbient({ filter, title })}>
      <Icon name="ambient" />
    </button>
  );
}
