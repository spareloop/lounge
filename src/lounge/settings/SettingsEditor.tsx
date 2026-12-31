// The Lounge settings. Shown on the Settings page (/lounge/settings) and, in the TV layout, in a drawer.
import { say } from '../lib/say';
import { tvApp } from '../lib/tvApp';
import { gql, items, q, tagFilter } from '../api/gql';
import type { Tag } from '../api/types';
import { useCategoryCover } from '../components/cards';
import { Choice, Switch } from '../components/controls';
import { Icon } from '../components/Icon';
import { useDebounced } from '../components/lists';
import { useData } from '../data/useData';
import { visitSeed } from '../data/visit';
import { fmtDate, isDefaultImage, localPath, plural, sceneTitle } from '../lib/format';
import { React, useEffect, useRef, useState } from '../react';
import { extensionSettings, onExtensionsChange } from '../extension';
import { navGroups, resolve, settingsUrl } from '../logic/settingsNav';
import { disconnect, onVoiceChange, preview, sayHello, voiceSnapshot } from '../companion/client';
import { ACCENTS, SECTIONS, Settings } from './schema';
import { About } from './About';
import { Report } from './Report';
import { Features } from './Features';
import { plainClick, session } from '../lib/nav';
import {
  Category, applyToAllDevices, deviceChanges, lastAppliedToAll, resetDevice, setData, setFamily, setSetting, togglePin, useSettings, useStore,
} from './store';

const move = <T,>(arr: T[], from: number, to: number) => { const a = arr.slice(); const [x] = a.splice(from, 1); a.splice(to, 0, x); return a; };
const sectionLabel = (id: string) => say(SECTIONS.find(s => s.id === id)?.label || id);

const PART_KEY = 'lounge-settings-part';

// The settings: a menu of parts, one shown at a time. `where` is a part or a section inside one.
// Used by the Settings page (where = the address) and by the TV layout's drawer.
export function SettingsEditor({ where, onWhere }: { where: string; onWhere: (part: string) => void }) {
  const s = useSettings();
  const st = useStore();
  const put = <K extends keyof Settings>(k: K, v: Settings[K]) => setSetting(k, v);
  const family = st.family;
  const root = useRef<HTMLDivElement>(null);
  const [, force] = useState(0);
  useEffect(() => onExtensionsChange(() => force(n => n + 1)), []); // an add-on may load after this page
  const voiceFound = useVoiceFound();
  const exts = extensionSettings();
  const groups = navGroups([
    ...exts.map(x => ({ id: x.id, label: x.title })),
    ...(!family && (voiceFound || s.companion || where === 'companion') ? [{ id: 'companion', label: 'Voice companion' }] : []),
  ]);
  const { part, section } = resolve(where && where !== 'top' ? where : session.get(PART_KEY) || 'about', groups);
  const ext = exts.find(x => x.id === part);
  const title = groups.flatMap(g => g.items).find(i => i.id === part)!.label;
  useEffect(() => { session.set(PART_KEY, part); }, [part]);
  useEffect(() => {
    if (!section) return;
    const el = root.current?.querySelector<HTMLElement>('#lg-set-' + section);
    if (el instanceof HTMLDetailsElement) el.open = true;
    el?.scrollIntoView({ block: 'start' });
  }, [section, part]);

  return (
    <div className="lg-settings" ref={root}>
      <nav className="lg-set-nav" aria-label="Settings">
        {groups.map(g => (
          <div key={g.label} className="lg-set-nav-group" role={g.label ? 'group' : undefined} aria-label={g.label || undefined}>
            {g.label ? <span className="lg-set-nav-label" aria-hidden="true">{g.label}</span> : null}
            {g.items.map(i => (
              <a key={i.id} href={settingsUrl(i.id)} data-nav="" className={'lg-set-link' + (part === i.id ? ' is-on' : '')}
                aria-current={part === i.id ? 'page' : undefined}
                onClick={e => { if (plainClick(e)) { e.preventDefault(); onWhere(i.id); } }}>{say(i.label)}</a>
            ))}
          </div>
        ))}
      </nav>

      <div className="lg-set-part">
        <header className="lg-set-part-head">
          <h2>{say(title)}</h2>
          {ext || part === 'family' ? <p className="lg-hint">{part === 'family' ? 'Applies to every device.' : 'Shared by every device.'}</p>
            : ['about', 'report', 'features', 'device'].includes(part) ? null
              : <p className="lg-hint">Saved as you go, on this device. <button type="button" className="lg-link-btn" onClick={() => onWhere('device')}>Use on every device</button></p>}
        </header>
        {!st.ready ? <p className="lg-hint">Loading settings…</p> : null}
        {st.saveError ? <p className="lg-error" role="alert">{st.saveError}</p> : null}

        {part === 'about' ? <About onGo={onWhere} /> : null}
        {part === 'report' ? <Report /> : null}
        {part === 'look' ? (<>
      <section className="lg-set-group" id="lg-set-look">
        <Field k="accent" label="Accent colour" hint={presetOf(s.accent)?.name || 'Custom'}>
          <AccentPicker value={s.accent} onChange={v => put('accent', v)} />
        </Field>
        {family ? null : (
        <Field k="afterDark">
          <Toggle label="After dark" checked={s.afterDark} onChange={v => setSetting('afterDark', v)}
            hint="An adults-only view of your library with its own look, titles and pictures, once Lounge Tidy has scanned for them. This device only. Shift+D switches it from anywhere." />
        </Field>
        )}
        <Field k="siteTheme">
          <Toggle label="Use the Lounge look across all of Stash" checked={s.siteTheme} onChange={v => put('siteTheme', v)}
            hint="Restyles Stash’s own pages (scenes, performers, galleries, settings) to match Lounge." />
          {s.siteTheme ? <OtherThemes /> : null}
        </Field>
      </section>
        </>) : null}
        {part === 'home' ? (<>
      <section className="lg-set-group" id="lg-set-home">
        <Field k="layout">
          <Choice label="Layout" value={s.layout} onChange={v => put('layout', v)}
            options={[{ value: 'cinematic', label: 'Cinematic' }, { value: 'editorial', label: 'Editorial' }]}
            hint={s.layout === 'cinematic' ? 'A full-width rotating feature, then scrolling rows.' : 'A lead feature with side stories, then grids.'} />
        </Field>
        <Field k="heroSize">
          <Choice label="Header size" value={s.heroSize} onChange={v => put('heroSize', v)}
            options={[{ value: 'compact', label: 'Compact' }, { value: 'tall', label: 'Tall' }]}
            hint={s.heroSize === 'compact' ? 'Leaves the first row visible below the header.' : 'Fills most of the screen.'} />
        </Field>
        <Field k="heroMode">
          <Choice label="Featured scenes" value={s.heroMode} onChange={v => put('heroMode', v)}
            options={[{ value: 'mixed', label: 'Mix' }, { value: 'pinned', label: 'Pinned only' }]}
            hint={s.heroMode === 'mixed' ? 'Your pins, the newest scenes, something unwatched and your top rated.' : 'Only scenes you pin. Shows the newest scenes until you pin some.'} />
        </Field>
        <Field k="clickAction">
          <Choice label="Clicking a scene" value={s.clickAction} onChange={v => put('clickAction', v)}
            options={[{ value: 'overlay', label: 'Show details' }, { value: 'scene', label: 'Open scene page' }]} />
        </Field>
        <Field k="home">
          <Toggle label="Open Lounge as Stash’s home page" checked={s.home} onChange={v => put('home', v)}
            hint="Stash’s own front page stays one click away." />
        </Field>
      </section>
      <section className="lg-set-group" id="lg-set-sections">
        <h3>Sections</h3>
        <p className="lg-hint">Drag to reorder, switch off what you don’t want.</p>
        <Field k="sections">
          <ReorderList label="Home page sections" items={s.sections} keyOf={x => x.id}
            onMove={(a, b) => put('sections', move(s.sections, a, b))}
            render={x => (
              <div className="lg-mini">
                <span className={'lg-mini-title' + (x.on ? '' : ' is-off')}>{sectionLabel(x.id)}</span>
                <Switch label={'Show ' + sectionLabel(x.id)} checked={x.on}
                  onChange={v => put('sections', s.sections.map(y => (y.id === x.id ? { ...y, on: v } : y)))} />
              </div>
            )} />
        </Field>
      </section>
      <section className="lg-set-group" id="lg-set-pins">
        <h3>{say('Pinned scenes')}</h3>
        <p className="lg-hint">Shared by every device.</p>
        <PinnedEditor />
      </section>
        </>) : null}
        {part === 'pages' ? (<>
      <section className="lg-set-group" id="lg-set-pages">
        <h3>{say('Performers')}</h3>
        <Field k="performersPage">
          <Toggle label="Use Lounge for the Performers page" checked={s.performersPage} onChange={v => put('performersPage', v)}
            hint="Stash’s own link then opens the Lounge version. Stash’s list stays one click away." />
        </Field>
        <Field k="performerProfiles">
          <Toggle label="Use Lounge for performer profiles" checked={s.performerProfiles} onChange={v => put('performerProfiles', v)}
            hint="Their pages open as Lounge profiles. “Edit in Stash” on one opens Stash’s page." />
        </Field>
        <Field k="perfLayout">
          <Choice label="Performers page layout" value={s.perfLayout} onChange={v => put('perfLayout', v)}
            options={[{ value: 'stacked', label: 'Stacked' }, { value: 'grid', label: 'Grid' }, { value: 'shelves', label: 'Shelves' }]} />
        </Field>
        {family ? null : (
        <Field k="fullBody">
          <Choice label="Full-body pictures" value={s.fullBody} onChange={v => put('fullBody', v)}
            options={[{ value: 'hover', label: 'On hover' }, { value: 'cycle', label: 'Take turns' }, { value: 'off', label: 'Off' }]}
            hint={s.fullBody === 'hover' ? 'A performer’s full-body picture fades in when the pointer rests on them.'
              : s.fullBody === 'cycle' ? 'Performers fade to their full-body picture and back by themselves, a few at a time.'
                : 'Only the usual picture.'} />
        </Field>
        )}
        <Field k="perfOfWeek">
          <Toggle label="Performer of the week" checked={s.perfOfWeek} onChange={v => put('perfOfWeek', v)}
            hint="At the top of the Performers page: a favourite you haven’t watched in a while, a new one each Monday." />
        </Field>
        <Field k="perfHoverClip">
          <Toggle label="Play a clip when the pointer rests on a performer" checked={s.perfHoverClip} onChange={v => put('perfHoverClip', v)}
            hint={family ? 'On the Performers page: a short muted clip from one of their scenes.' : 'On the Performers page: after their full-body picture, a short muted clip from one of their scenes.'} />
        </Field>
      </section>
      <section className="lg-set-group" id="lg-set-categories">
        <h3>Categories</h3>
        <Field k="catLayout">
          <Choice label="Categories page layout" value={s.catLayout} onChange={v => put('catLayout', v)}
            options={[{ value: 'stacked', label: 'Stacked' }, { value: 'grid', label: 'Grid' }]} />
        </Field>
        <p className="lg-hint">Shared by every device. Each gets a tile and a row on the home page.</p>
        <CategoryEditor />
      </section>
        </>) : null}
        {part === 'playback' ? (<>
      <section className="lg-set-group" id="lg-set-video">
        <h3>Playing</h3>
        <Field k="playAction">
          <Choice label="Play opens" value={s.playAction} onChange={v => put('playAction', v)}
            options={[{ value: 'lounge', label: 'Lounge player' }, { value: 'stash', label: 'Stash’s scene page' }]} />
        </Field>
        <Field k="videoQuality">
          <Choice label="Moving pictures" value={s.videoQuality} onChange={v => put('videoQuality', v)}
            options={[{ value: 'auto', label: 'Automatic' }, { value: 'sharp', label: 'Sharp' }, { value: 'light', label: 'Light' }]}
            hint={s.videoQuality === 'auto' ? 'Plays the real video in the header, panels, details and ambient mode. Uses the small preview on slow or data-saving connections.'
              : s.videoQuality === 'sharp' ? 'Always plays the real video where this browser can.' : 'Always uses Stash’s small preview clips. Least data.'} />
        </Field>
      </section>
      <section className="lg-set-group" id="lg-set-ambient">
        <h3>Ambient</h3>
        <Field k="ambientSeconds">
          <Choice label="Each scene stays" value={String(s.ambientSeconds)} onChange={v => put('ambientSeconds', Number(v))}
            options={[{ value: '15', label: '15 seconds' }, { value: '30', label: '30 seconds' }, { value: '60', label: 'A minute' }]} />
        </Field>
        <Field k="ambientMood">
          <Toggle label="Soft atmosphere" checked={s.ambientMood} onChange={v => put('ambientMood', v)}
            hint="A slow, drifting glow and fine grain over the picture, so it sits in the background." />
        </Field>
        <Field k="ambientClock">
          <Toggle label="Show the time" checked={s.ambientClock} onChange={v => put('ambientClock', v)} />
        </Field>
        <div className="lg-set-field lg-set-hidden">
          <p>{st.data.ambientHidden.length ? plural(st.data.ambientHidden.length, 'scene') + ' hidden from Ambient.' : say('No scenes hidden from Ambient. Press Up or Down in Ambient to hide one.')}</p>
          {st.data.ambientHidden.length ? <button type="button" className="lg-btn" data-nav="" onClick={() => setData({ ambientHidden: [] })}>Show them again</button> : null}
        </div>
      </section>
        </>) : null}
        {ext ? <section className="lg-set-group" id={'lg-set-' + ext.id}><ext.Component /></section> : null}
        {part === 'companion' ? <CompanionSettings /> : null}
        {part === 'family' ? <FamilySettings /> : null}
        {part === 'features' ? <Features onGo={onWhere} /> : null}
        {part === 'device' ? (<>
      <section className="lg-set-group" id="lg-set-device">
        <h3>TV</h3>
        {tvApp ? <p>Lounge for TV always uses the TV layout.</p> : <Toggle label="TV mode" checked={s.tv} onChange={v => setSetting('tv', v)}
          hint="A layout made for a TV and remote control. Never copied to other devices." />}
      </section>
          <ApplyPanel />
        </>) : null}
      </div>
    </div>
  );
}

// One switch for the whole server. The words here are for everyone, so they stay clean whichever way it's set.
const RELOAD = ['done', 'partly', 'undone'];
const MENU_NOTE: Record<string, string> = {
  done: 'Stash’s own menu now says People and Videos too.',
  partly: 'Stash’s own menu now uses the family names too, except where you’d already chosen your own.',
  undone: 'Stash’s own menu has its usual words back.',
  theirs: 'Stash’s own menu keeps the names you gave it under Settings, Interface.',
  language: 'Stash’s own menu stays as it is, because Stash isn’t set to English.',
  off: 'Stash’s own menu stays as it is: there’s custom wording saved under Settings, Interface that’s switched off, and this would switch it on.',
  unreadable: 'Stash’s own menu stays as it is: the custom wording under Settings, Interface couldn’t be read.',
  failed: 'Stash’s own menu couldn’t be changed. The rest is saved.',
};

function FamilySettings() {
  const st = useStore();
  const [menu, setMenu] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const flip = async (on: boolean) => {
    if (busy) return;
    if (on) disconnect();
    setBusy(true);
    setMenu(null);
    setMenu(await setFamily(on));
    setBusy(false);
  };
  return (
    <section className="lg-set-group" id="lg-set-family">
      <Field>
        <Toggle label="Family mode" checked={st.family} onChange={flip}
          hint="For a library the whole household uses. Keeps what Lounge offers and says suitable for everyone, and has Tidy up write clean titles." />
      </Field>
      {menu && MENU_NOTE[menu] ? (
        <p className="lg-override" role="status">{MENU_NOTE[menu]}{RELOAD.includes(menu)
          ? <> <button type="button" className="lg-link-btn" data-nav="" onClick={() => location.reload()}>Reload</button> to see it.</> : null}</p>
      ) : null}
      <p className="lg-hint">
        {say('It changes what Lounge offers and says, not what’s in the library: scenes, tags and pictures appear as they are in Stash.')}{' '}
        Stash’s own menu follows, except for any names you’ve chosen yourself under Settings, Interface.
        Anyone who can open these settings can switch it off. Each device’s own choices are kept, and come back if you do.
      </p>
    </section>
  );
}

// Lounge Voice answers on the Stash address when it's set up.
function useVoiceFound() {
  const [found, setFound] = useState(false);
  useEffect(() => {
    fetch('/lounge-voice/health', { credentials: 'same-origin' }).then(r => r.ok && r.json()).then(j => setFound(!!(j && j.ok))).catch(() => {});
  }, []);
  return found;
}

// One setting: label, control, hint.
function Field({ label, hint, children }: { k?: keyof Settings; label?: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className={'lg-set-field' + (label ? ' has-label' : '')}>
      {label ? <div className="lg-field-label">{label}</div> : null}
      {children}
      {hint ? <p className="lg-hint">{hint}</p> : null}
    </div>
  );
}

// Changes apply to this device; this copies them to every device, once.
function ApplyPanel() {
  const st = useStore();
  const [confirming, setConfirming] = useState(false);
  const [done, setDone] = useState(false);
  const changes = deviceChanges();
  const applied = lastAppliedToAll();
  useEffect(() => { if (done) { const t = setTimeout(() => setDone(false), 4000); return () => clearTimeout(t); } return undefined; }, [done]);
  return (
    <section className="lg-set-group" id="lg-set-all-devices">
      <h3>Use these settings everywhere</h3>
      <p className="lg-hint">
        Settings are saved on the device you change them on. This copies this device’s to all the others; each can still change them afterwards.
        {applied ? ` Last applied to all devices on ${fmtDate(new Date(applied).toISOString())}.` : ''}
      </p>
      {confirming ? (
        <div className="lg-confirm" role="alertdialog" aria-label="Apply to all devices">
          <p>Replace the settings on every device with this device’s? Other devices lose their own changes the next time they open Stash.</p>
          <div className="lg-actions">
            <button type="button" className="lg-btn lg-btn-primary" disabled={!st.ready}
              onClick={() => { applyToAllDevices(); setConfirming(false); setDone(true); }}>Apply to all devices</button>
            <button type="button" className="lg-btn" onClick={() => setConfirming(false)}>Cancel</button>
          </div>
        </div>
      ) : (
        <div className="lg-actions">
          <button type="button" className="lg-btn lg-btn-primary" disabled={!st.ready} onClick={() => setConfirming(true)}>Apply to all devices</button>
          {changes && applied ? (
            <button type="button" className="lg-link-btn" onClick={resetDevice}>Undo this device’s changes</button>
          ) : null}
        </div>
      )}
      {done ? <p className="lg-override" role="status">Applied. Other devices pick these up the next time they open Stash.</p> : null}
    </section>
  );
}

// The voice companion: on per device (it needs a microphone and Lounge Voice running on the server).
function CompanionSettings() {
  const s = useSettings();
  const v = useVoiceState();
  const voices = v.voices.length ? v.voices : ['Whisper', 'Warm', 'Sweet', 'British', 'builtin'];
  return (
    <section className="lg-set-group" id="lg-set-companion">
      <Field k="companion">
        <Toggle label="Voice companion" checked={s.companion} onChange={x => { setSetting('companion', x); if (!x) disconnect(); }}
          hint="A flirty companion to talk to while you browse. Hold V (or hold the microphone button) and talk; she sees what’s on screen and can play, open, pause, skip and rate things for you. Runs on your server with Lounge Voice; nothing leaves it. This device only." />
      </Field>
      {s.companion ? (
        <>
          <Field k="companionName" label="Her name">
            <input className="lg-input" value={s.companionName} maxLength={30} onChange={e => { setSetting('companionName', e.target.value); }} onBlur={sayHello} />
          </Field>
          <Field k="companionChatty">
            <Choice label="Talks on her own" value={s.companionChatty} onChange={x => setSetting('companionChatty', x as Settings['companionChatty'])}
              options={[{ value: 'off', label: 'Only when you talk' }, { value: 'sometimes', label: 'Now and then' }, { value: 'often', label: 'Chatty' }]}
              hint="She speaks up when you open or start a scene, during Ambient, on profiles and while you watch (she sees the moment on screen), and suggests something when you’re browsing quietly. Shift+V switches it on and off; R makes her say something right now, whatever this is set to." />
          </Field>
          <Field k="companionVoice" label="Voice">
            <div className="lg-voice-pick">
              <select className="lg-input" value={s.companionVoice} onChange={e => { setSetting('companionVoice', e.target.value); setTimeout(sayHello, 0); }}>
                {voices.map(x => <option key={x} value={x}>{x === 'builtin' ? 'Plain' : x}</option>)}
              </select>
              <button type="button" className="lg-btn" onClick={() => preview(s.companionVoice).catch(() => {})}>Hear it</button>
            </div>
          </Field>
          {v.error ? <p className="lg-error">{v.error}</p> : null}
        </>
      ) : null}
    </section>
  );
}

function useVoiceState() {
  const [, force] = useState(0);
  useEffect(() => onVoiceChange(() => force(n => n + 1)), []);
  return voiceSnapshot();
}

function Toggle({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <div className="lg-toggle">
      <div>
        <div className="lg-field-label">{say(label)}</div>
        {hint ? <p className="lg-hint">{say(hint)}</p> : null}
      </div>
      <Switch label={say(label)} checked={checked} onChange={onChange} />
    </div>
  );
}

const presetOf = (value: string) => ACCENTS.find(a => a.value.toLowerCase() === value.toLowerCase());

function AccentPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  const preset = presetOf(value);
  return (
    <div className="lg-accent">
      <div className="lg-swatches" role="radiogroup" aria-label="Accent colour">
        {ACCENTS.map(a => (
          <button key={a.value} type="button" role="radio" aria-checked={preset === a} title={a.name} aria-label={a.name}
            className={'lg-swatch' + (preset === a ? ' is-on' : '')} style={{ background: a.value }} onClick={() => onChange(a.value)} />
        ))}
        <label className={'lg-swatch lg-swatch-custom' + (preset ? '' : ' is-on')} title="Custom colour" style={preset ? undefined : { background: value }}>
          <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : '#c9a36a'} aria-label="Custom accent colour"
            onChange={e => onChange(e.target.value)} />
          <span aria-hidden="true">+</span>
        </label>
      </div>
      <input className="lg-input lg-accent-hex" value={text} aria-label="Accent colour as a hex code" spellCheck={false}
        onChange={e => { setText(e.target.value); if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value); }} />
    </div>
  );
}

// Other theme plugins fight the Lounge look; offer to switch them off.
const THEME_PLUGINS = /theme|sticky|onyx|plex|aurora/i;
export function OtherThemes() {
  const [list, setList] = useState<{ id: string; name: string }[]>([]);
  const [done, setDone] = useState(false);
  useEffect(() => {
    gql('{ plugins { id name enabled description } }').then(d => setList(
      d.plugins.filter((p: any) => p.enabled && p.id !== 'lounge' && (THEME_PLUGINS.test(p.name) || THEME_PLUGINS.test(p.description || ''))),
    )).catch(() => {});
  }, []);
  if (done) {
    return <p className="lg-override">Switched off. <button type="button" className="lg-link-btn" onClick={() => location.reload()}>Reload Stash</button> to finish.</p>;
  }
  if (!list.length) return null;
  const off = async () => {
    await gql('mutation($m: BoolMap!) { setPluginsEnabled(enabledMap: $m) }', { m: Object.fromEntries(list.map(p => [p.id, false])) });
    setDone(true);
  };
  return (
    <p className="lg-override">
      {list.map(p => p.name).join(' and ')} also {list.length === 1 ? 'restyles' : 'restyle'} Stash and will clash.{' '}
      <button type="button" className="lg-link-btn" onClick={off}>Switch {list.length === 1 ? 'it' : 'them'} off</button>
    </p>
  );
}

// Drag by the grip (so text fields inside stay usable), or use the arrow buttons.
function ReorderList<T>({ items, keyOf, render, onMove, label }: {
  items: T[]; keyOf: (t: T) => string; render: (t: T, i: number) => React.ReactNode; onMove: (from: number, to: number) => void; label: string;
}) {
  const from = useRef<number | null>(null);
  const [armed, setArmed] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const reset = () => { from.current = null; setArmed(null); setOver(null); };
  return (
    <ul className="lg-list" aria-label={label}>
      {items.map((it, i) => (
        <li key={keyOf(it)} className={'lg-list-item' + (over === i ? ' is-over' : '')} draggable={armed === i}
          onDragStart={e => { from.current = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', String(i)); }}
          onDragOver={e => { if (from.current == null) return; e.preventDefault(); setOver(i); }}
          onDrop={e => { e.preventDefault(); if (from.current != null && from.current !== i) onMove(from.current, i); reset(); }}
          onDragEnd={reset}>
          <span className="lg-grip" aria-hidden="true" onMouseDown={() => setArmed(i)} onMouseUp={() => setArmed(null)}><Icon name="grip" size={18} /></span>
          <div className="lg-list-main">{render(it, i)}</div>
          <div className="lg-list-btns">
            <button type="button" className="lg-icon-btn" disabled={i === 0} aria-label="Move up" onClick={() => onMove(i, i - 1)}><Icon name="up" size={18} /></button>
            <button type="button" className="lg-icon-btn" disabled={i === items.length - 1} aria-label="Move down" onClick={() => onMove(i, i + 1)}><Icon name="down" size={18} /></button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function PinnedEditor() {
  const pins = useStore().data.pins;
  const { data } = useData('pins-' + pins.join(','), pins.length ? () => items(q.scenes({ per_page: pins.length }, null, pins)) : () => Promise.resolve([]));
  if (!pins.length) return <p className="lg-hint">{say('Nothing pinned yet. Use the pin button on any scene to feature it at the top of Lounge.')}</p>;
  const byId = Object.fromEntries((data || []).map(s => [s.id, s]));
  return (
    <ReorderList label={say('Pinned scenes')} items={pins} keyOf={id => id} onMove={(a, b) => setData({ pins: move(pins, a, b) })}
      render={id => {
        const s = byId[id];
        return (
          <div className="lg-mini">
            <span className="lg-mini-thumb">{s && s.paths.screenshot ? <img src={s.paths.screenshot} alt="" /> : null}</span>
            <span className="lg-mini-title">{s ? sceneTitle(s) : 'Scene ' + id}</span>
            <button type="button" className="lg-icon-btn" aria-label="Unpin" onClick={() => togglePin(id)}><Icon name="close" size={18} /></button>
          </div>
        );
      }} />
  );
}

function CategoryThumb({ cat }: { cat: Category }) {
  const cover = useCategoryCover(cat);
  return <span className="lg-mini-thumb">{cover ? <img src={cover} alt="" /> : null}</span>;
}

function CoverPicker({ cat, onPick }: { cat: Category; onPick: (url: string | null) => void }) {
  const { data, loading } = useData('coverpick-' + cat.tagId, async () => {
    const [tags, scenes] = await Promise.all([
      items(q.tags({ per_page: 1 }, null, [cat.tagId])),
      items(q.scenes({ per_page: 11, sort: 'random_' + visitSeed() }, tagFilter(cat.tagId))),
    ]);
    const urls = scenes.map(x => x.paths.screenshot).filter(Boolean) as string[];
    if (tags[0] && !isDefaultImage(tags[0].image_path)) urls.unshift(tags[0].image_path!);
    return urls;
  });
  if (loading) return <p className="lg-hint">Loading pictures…</p>;
  if (!data || !data.length) return <p className="lg-hint">{say('No scenes with this tag have pictures yet.')}</p>;
  return (
    <div className="lg-cover-grid" role="group" aria-label={'Choose a cover for ' + cat.name}>
      <button type="button" className={'lg-cover-auto' + (!cat.cover ? ' is-on' : '')} onClick={() => onPick(null)}>Change daily</button>
      {data.map(u => (
        <button key={u} type="button" className={'lg-cover-opt' + (cat.cover === localPath(u) ? ' is-on' : '')} aria-label="Use this picture"
          onClick={() => onPick(localPath(u))}><img src={u} alt="" loading="lazy" /></button>
      ))}
    </div>
  );
}

function CategoryEditor() {
  const cats = useStore().data.categories;
  const [text, setText] = useState('');
  const term = useDebounced(text.trim(), 200);
  const [coverFor, setCoverFor] = useState<string | null>(null);
  const { data: results } = useData<Tag[]>('tagsearch-' + term, term
    ? () => items(q.tags({ q: term, per_page: 10, sort: 'scenes_count', direction: 'DESC' }))
    : () => Promise.resolve([]));
  const add = (t: Tag) => {
    if (!cats.some(c => c.tagId === t.id)) setData({ categories: [...cats, { tagId: t.id, name: t.name, cover: null }] });
    setText('');
  };
  const update = (i: number, patch: Partial<Category>) => setData({ categories: cats.map((c, k) => (k === i ? { ...c, ...patch } : c)) });
  return (
    <div>
      {cats.length ? (
        <ReorderList label="Categories" items={cats} keyOf={c => c.tagId} onMove={(a, b) => setData({ categories: move(cats, a, b) })}
          render={(c, i) => (
            <div className="lg-cat-edit">
              <div className="lg-mini">
                <CategoryThumb cat={c} />
                <input className="lg-input" value={c.name} aria-label="Name shown for this category" onChange={e => update(i, { name: e.target.value })} />
                <button type="button" className="lg-icon-btn" aria-label={'Remove ' + c.name}
                  onClick={() => setData({ categories: cats.filter((_, k) => k !== i) })}><Icon name="close" size={18} /></button>
              </div>
              <button type="button" className="lg-link-btn lg-cover-btn" aria-expanded={coverFor === c.tagId}
                onClick={() => setCoverFor(coverFor === c.tagId ? null : c.tagId)}>{coverFor === c.tagId ? 'Done choosing cover' : 'Change cover'}</button>
              {coverFor === c.tagId ? <CoverPicker cat={c} onPick={url => update(i, { cover: url })} /> : null}
            </div>
          )} />
      ) : null}
      <label className="lg-field-label lg-add-label" htmlFor="lg-tag-search">Add a category</label>
      <input id="lg-tag-search" className="lg-input" type="search" placeholder="Search your tags" value={text} autoComplete="off"
        onChange={e => setText(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && results && results[0]) { e.preventDefault(); add(results[0]); } }} />
      {term && results && results.length ? (
        <ul className="lg-results">
          {results.map(t => {
            const added = cats.some(c => c.tagId === t.id);
            return (
              <li key={t.id}>
                <button type="button" disabled={added} onClick={() => add(t)}>
                  <span>{t.name}</span>
                  <span className="lg-hint">{added ? 'Added' : plural(t.scene_count, 'scene')}</span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
