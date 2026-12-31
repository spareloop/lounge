// After dark: a hotter look, with each scene's hottest frame as its picture, explicit titles and
// descriptions, and performers' full-body frames. Only on devices where it's switched on (Shift+D).
// The frames and words come from the Lounge Tidy add-on's "After dark scan" and are read once a visit.
import { gql } from '../api/gql';
import type { Scene } from '../api/types';
import { setTitleHook } from './format';
import { effective, subscribe } from '../settings/store';

interface DarkData { scenes: Record<string, { v?: number; h?: number; t?: string; d?: string }>; performers: Record<string, number> }
const FRAMES = '/plugin/lounge-tidy/assets/frames/';
let data: DarkData | null = null;
let loading: Promise<void> | null = null;
let version = 0;
const subs = new Set<() => void>();
const bump = () => { version++; subs.forEach(f => f()); };

export const darkOn = () => !!effective().afterDark;
export const darkVersion = () => version;
export const onDarkChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

function load() {
  loading = loading || gql<{ runPluginOperation: DarkData }>('mutation { runPluginOperation(plugin_id: "lounge-tidy", args: { mode: "dark_data" }) }')
    .then(d => { data = d.runPluginOperation && d.runPluginOperation.scenes ? d.runPluginOperation : null; })
    .catch(() => { data = null; }) // no Lounge Tidy: just the look
    .then(() => { if (darkOn()) bump(); });
  return loading;
}

let was = false;
function sync() {
  const on = darkOn();
  if (on === was) return;
  was = on;
  if (on && !data) load();
  bump();
}
subscribe(sync);
setTimeout(sync, 0);

const entry = (s: Pick<Scene, 'id'>) => (darkOn() && data ? data.scenes[s.id] : undefined);

// The scene's picture: its hottest frame in After dark, if found.
export function stillOf(s: Scene): string | null {
  const e = entry(s);
  return e && e.v ? `${FRAMES}s${s.id}.jpg?v=${e.v}` : s.paths.screenshot || null;
}
export function detailsOf(s: Scene): string | null | undefined {
  const e = entry(s);
  return (e && e.d) || s.details;
}
export const heatOf = (s: Pick<Scene, 'id'>) => entry(s)?.h ?? null;
// A performer's After dark full-body picture (a portrait already), if found.
export function darkBody(id: string): string | null {
  const v = darkOn() && data ? data.performers[id] : 0;
  return v ? `${FRAMES}p${id}.jpg?v=${v}` : null;
}

setTitleHook(s => entry(s)?.t || null);
