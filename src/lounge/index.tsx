// Lounge: a cinematic browsing experience for Stash.
// Entry point: routes, the parts of Stash it can take over, the navbar button,
// the site-wide look and intro skipping.
import { gql } from './api/gql';
import { tvApp } from './lib/tvApp';
import './styles/index.css';
import { iconPath } from './components/Icon';
import { extensionPages, extensionSettings, installExtensionApi, onExtensionsChange } from './extension';
import { checkIntroSkip } from './introSkip';
import { go, Link, ROUTES, session } from './lib/nav';
import { CategoriesPage } from './pages/Categories';
import { Home } from './pages/Home';
import { PerformersPage, STASH_PERF_FLAG } from './pages/Performers';
import { COMPARE_PATH, ComparePage } from './pages/performers/compare';
import { Profile, STASH_PROFILE_FLAG } from './pages/Profile';
import { PluginApi, React, RR, useEffect, useState } from './react';
import { SettingsPage } from './pages/Settings';
import { SETTINGS_PATH, settingsUrl } from './logic/settingsNav';
import { effective, familyMode, loadConfig, setSound, subscribe, useStore } from './settings/store';
import './lib/afterDark';
import './lib/diag';
import { Shell } from './shell/Shell';
import { tagCardImage } from './siteCards';
import { setSetting, useSettings } from './settings/store';
import { applyTheme } from './theme/accent';
import { TvApp } from './tv/TvApp';

const PLUGIN = 'lounge';

installExtensionApi();

// ------------------------------------------------------------------ routes

function useExtensionPages() {
  const [, force] = useState(0);
  useEffect(() => onExtensionsChange(() => force(n => n + 1)), []);
  return extensionPages();
}

// Stash adds plugin routes without exact matching, so one route serves every
// Lounge page. (Not under /plugin/: Stash's server owns that path and a page
// refresh there returns 404.)
function LoungeRoute() {
  const { pathname } = RR.useLocation();
  const pages = useExtensionPages();
  const { tv } = useSettings();
  const ext = pages.find(p => pathname.startsWith(p.path));
  // Before the TV layout, so its switch can be reached from any browser.
  if (pathname.startsWith(SETTINGS_PATH)) return <Shell key="settings" steady><SettingsPage /></Shell>;
  if (tv && !ext) return <Shell key="tv" remote><TvApp /></Shell>;
  if (pathname.startsWith(ROUTES.performers)) return <PerformersRoute />;
  if (pathname.startsWith(ROUTES.categories)) return <Shell key="cats"><CategoriesPage /></Shell>;
  if (ext) return <Shell key={ext.path}><ext.Component /></Shell>;
  return <Shell key="home"><Home /></Shell>;
}

function PerformersRoute() {
  const { pathname } = RR.useLocation();
  useEffect(() => { session.del(STASH_PERF_FLAG); }, []);
  if (pathname.startsWith(COMPARE_PATH)) return <Shell key="compare"><ComparePage /></Shell>;
  return <Shell key="perf"><PerformersPage /></Shell>;
}

PluginApi.register.route(ROUTES.home, LoungeRoute);
// Loading /lounge directly renders before plugin routes exist; nudge the router.
if (window.location.pathname.startsWith(ROUTES.home)) setTimeout(() => window.dispatchEvent(new PopStateEvent('popstate')), 0);

// ------------------------------------------------------ taking over Stash
// Each replaced component keeps the original's render function, rendered
// through its own component so React never mixes the two sets of hooks.

function takeOver(component: string, want: (props: any) => React.ReactNode | null) {
  let next: ((props: any) => any) | null = null;
  const Original = (props: any) => (next ? next(props) : null);
  PluginApi.patch.instead(component, (...args: any[]) => {
    next = args.pop();
    const props = args[0] || {};
    return want(props) || <Original {...props} />;
  });
}

takeOver('FrontPage', () =>
  effective().home && !new URLSearchParams(window.location.search).has('stash-home') ? <LoungeHome /> : null);

takeOver('FilteredPerformerList', props =>
  props.view === 'performers' && effective().performersPage && session.get(STASH_PERF_FLAG) !== '1'
    ? <Shell key="perf"><PerformersPage /></Shell> : null);

takeOver('PerformerPage', props => {
  const id = props.performer && props.performer.id;
  if (!id || !effective().performerProfiles || session.get(STASH_PROFILE_FLAG) === id) return null;
  return <Shell key={'profile-' + id}><Profile id={id} /></Shell>;
});

// With the Lounge look on: tag cards without a picture show a scene still.
takeOver('TagCard.Image', tagCardImage);

function LoungeHome() {
  return useSettings().tv ? <Shell key="tv" remote><TvApp /></Shell> : <Shell key="home"><Home asHome /></Shell>;
}

// Under Stash's Settings, Plugins: a way to the Settings page in place of plain fields, for Lounge and
// for add-ons that register settings with it (Lounge Tidy).
takeOver('PluginSettings', props => {
  if (props.pluginID === PLUGIN) return <SettingsLink to={settingsUrl()} label="Open Lounge settings" />;
  const ext = extensionSettings().find(x => 'lounge-' + x.id === props.pluginID);
  return ext ? <SettingsLink to={settingsUrl(ext.id)} label={`Open ${ext.title} settings`} /> : null;
});

const SettingsLink = ({ to, label }: { to: string; label: string }) => (
  <div className="lounge lg-in-stash"><Link to={to} className="lg-btn">{label}</Link></div>
);

// ---------------------------------------------------------------------- TV
// ?tv=1 turns TV mode on for this device (how a TV app opens Lounge).
if (new URLSearchParams(window.location.search).get('tv') === '1' && window.location.pathname.startsWith(ROUTES.home)) {
  setSetting('tv', true);
  // Read once, so leaving TV mode survives a refresh.
  const url = new URL(window.location.href);
  url.searchParams.delete('tv');
  window.history.replaceState(window.history.state, '', url);
}

// The TV app stays open for hours: keep the Stash session alive, and renew it on return.
if (tvApp) {
  const beat = () => { if (!document.hidden) gql('{ version { version } }').catch(() => {}); };
  setInterval(beat, 5 * 60 * 1000);
  document.addEventListener('visibilitychange', beat);
}

// ----------------------------------------------------------------- navbar

const BUTTON_ID = 'lounge-nav-button';
function addButton() {
  if (document.getElementById(BUTTON_ID)) return;
  const bar = document.querySelector('.navbar-buttons');
  if (!bar) return;
  const b = document.createElement('button');
  b.id = BUTTON_ID;
  b.type = 'button';
  b.className = 'btn nav-link d-flex align-items-center gap-1';
  b.title = 'Lounge';
  b.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="${iconPath('sofa')}"/></svg><span>Lounge</span>`;
  b.addEventListener('click', e => { e.preventDefault(); go(ROUTES.home); });
  bar.insertBefore(b, bar.firstChild);
}

// Navigation changes the DOM; the observer keeps the button present and
// notices when a scene page opens.
new MutationObserver(() => { addButton(); checkIntroSkip(); }).observe(document.body, { childList: true, subtree: true });
addButton();
checkIntroSkip();

const navhub = (hub: any) => hub.register({ id: PLUGIN, label: 'Lounge', selector: '#' + BUTTON_ID });
if ((window as any).NavHub) navhub((window as any).NavHub);
else window.addEventListener('navhub:ready', (e: any) => navhub(e.detail), { once: true });

// ------------------------------------------------------------------ theme

let lastTheme = '';
function syncTheme() {
  const s = effective();
  const key = s.accent + '|' + s.siteTheme + '|' + s.afterDark;
  if (key === lastTheme) return;
  const darkNow = s.afterDark && !lastTheme.endsWith('|true');
  lastTheme = key;
  applyTheme(s);
  if (darkNow) setSound(true); // After dark: previews with sound (after the above: this calls back in)
}
applyTheme(effective()); // device settings and defaults, before Stash answers
if (effective().afterDark) setSound(true);
// Shift+D: After dark on or off, from anywhere in Stash (also the quick way out).
window.addEventListener('keydown', e => {
  if (!e.shiftKey || e.ctrlKey || e.metaKey || e.altKey || (e.key !== 'D' && e.key !== 'd')) return;
  const t = e.target as HTMLElement | null;
  if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
  if (familyMode()) return;
  e.preventDefault();
  setSetting('afterDark', !effective().afterDark);
  if (!effective().afterDark) setSound(false); // back to quiet previews
});
loadConfig().then(syncTheme);
subscribe(syncTheme);
