// The one place Lounge state lives.
//
// Settings work per device, with a one-off "Apply to all devices":
//   - Every change is saved on this device (localStorage).
//   - "Apply to all devices" copies this device's settings into Stash, stamped
//     with the time. Every device that loads afterwards drops its own older
//     changes and starts from those settings; it can then change them again.
//   - A device that has never changed anything simply uses Stash's copy.
//
//   Stash plugin config (shared):
//     settings  JSON  { values, appliedAt }   the last "Apply to all devices"
//     data      JSON  pins, categories, intro lengths by studio, scenes hidden from Ambient (always shared)
//     ...       any other keys are preserved
//   localStorage:
//     lounge.device.v2  JSON  { values, since }   this device's own changes
import { assumeFamily, forFamily } from '../logic/family';
import { type Added, addWords, type Locale, type Outcome, removeWords } from '../logic/stashWords';
import { gql } from '../api/gql';
import { tvApp } from '../lib/tvApp';
import { useEffect, useState } from '../react';
import { DEFAULTS, DEVICE_ONLY, Settings, normaliseSections } from './schema';

const PLUGIN = 'lounge';
const DEVICE_KEY = 'lounge.device.v2';
const OLD_KEYS = ['lounge.device.v1', 'lounge-settings'];

export interface Category { tagId: string; name: string; cover: string | null }
export interface SharedData { pins: string[]; categories: Category[]; introByStudio: Record<string, number>; ambientHidden: string[]; welcomed?: boolean }
interface Layer { values: Partial<Settings>; stamp: number }

interface State {
  shared: Layer;            // stamp = appliedAt
  device: Layer;            // stamp = since (last change on this device)
  data: SharedData;
  family: boolean;          // for the whole server (logic/family.ts)
  ready: boolean;
  saveError: string | null;
  sound: boolean;
}

function readDevice(): Layer {
  try {
    const v = JSON.parse(localStorage.getItem(DEVICE_KEY) || 'null');
    if (v && v.values) return { values: v.values, stamp: v.since || 0 };
  } catch { /* fresh */ }
  // Older versions: per-browser settings, all treated as this device's own changes.
  for (const key of OLD_KEYS) {
    try {
      const old = JSON.parse(localStorage.getItem(key) || 'null');
      if (old && typeof old === 'object') {
        const values: Partial<Settings> = {};
        for (const [k, val] of Object.entries(old)) if (k in DEFAULTS) (values as any)[k] = val;
        return { values, stamp: Date.now() };
      }
    } catch { /* ignore */ }
  }
  return { values: {}, stamp: 0 };
}

const FAMILY_KEY = 'lounge.family';
const rememberedFamily = () => { try { return localStorage.getItem(FAMILY_KEY); } catch { return null; } };

const state: State = {
  family: assumeFamily(rememberedFamily()),
  shared: { values: {}, stamp: 0 },
  device: readDevice(),
  data: { pins: [], categories: [], introByStudio: {}, ambientHidden: [] },
  ready: false,
  saveError: null,
  sound: false,
};

const subs = new Set<() => void>();
let version = 0;
const emit = () => { version++; subs.forEach(f => f()); };

export function useStore(): State {
  const [, force] = useState(0);
  const drawn = version;
  useEffect(() => {
    const f = () => force(n => n + 1);
    subs.add(f);
    if (version !== drawn) f(); // it changed after this was drawn, before it could listen (seen in Safari)
    return () => { subs.delete(f); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}
export const getState = () => state;
// For code outside React (theme, intro skip): called after every change.
export const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

// What the settings say, before family mode has its say.
function chosen(): Settings {
  const merged = { ...DEFAULTS, ...state.shared.values, ...state.device.values } as Settings;
  merged.sections = normaliseSections(merged.sections);
  if (tvApp) merged.tv = true;
  return merged;
}
export const effective = (): Settings => (state.family ? forFamily(chosen()) : chosen());
export const familyMode = () => state.family;
export function useSettings(): Settings {
  useStore();
  return effective();
}

function writeDevice() {
  try {
    localStorage.setItem(DEVICE_KEY, JSON.stringify({ values: state.device.values, since: state.device.stamp }));
    for (const key of OLD_KEYS) localStorage.removeItem(key);
  } catch { /* private mode */ }
}

// ------------------------------------------------------------ plugin config

let pluginConfig: Record<string, unknown> = {};
let loading: Promise<void> | null = null;

async function fetchConfig() {
  const d = await gql(`{ configuration { plugins(include: ["${PLUGIN}"]) } }`);
  pluginConfig = (d.configuration.plugins && d.configuration.plugins[PLUGIN]) || {};
}

const parse = (raw: unknown) => {
  if (typeof raw !== 'string' || !raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
};

// Device-only settings (TV mode, list sorting) are never shared.
const shareable = (values: Partial<Settings>) =>
  Object.fromEntries(Object.entries(values).filter(([k]) => !DEVICE_ONLY.has(k as keyof Settings))) as Partial<Settings>;
const deviceOnly = (values: Partial<Settings>) =>
  Object.fromEntries(Object.entries(values).filter(([k]) => DEVICE_ONLY.has(k as keyof Settings))) as Partial<Settings>;

export function loadConfig(): Promise<void> {
  loading = loading || fetchConfig()
    .then(() => {
      rememberFamily(!!pluginConfig.family);
      const data = parse(pluginConfig.data);
      if (data) state.data = { pins: data.pins || [], categories: data.categories || [], introByStudio: data.introByStudio || {}, ambientHidden: data.ambientHidden || [], welcomed: !!data.welcomed };
      const shared = parse(pluginConfig.settings);
      // 0.3.0 stored a flat object; treat it as applied long ago.
      if (shared) state.shared = shared.values ? { values: shared.values, stamp: shared.appliedAt || 0 } : { values: shared, stamp: 0 };
      // "Apply to all devices" happened after this device's last change: start from it.
      if (state.shared.stamp > state.device.stamp && Object.keys(shareable(state.device.values)).length) {
        state.device = { values: deviceOnly(state.device.values), stamp: state.shared.stamp };
        writeDevice();
      }
    })
    .catch(e => { state.saveError = 'Couldn’t load Lounge settings from Stash: ' + e.message; })
    .finally(() => { state.ready = true; emit(); });
  return loading;
}

function rememberFamily(on: boolean) {
  state.family = on;
  try { localStorage.setItem(FAMILY_KEY, on ? '1' : '0'); } catch { /* private mode */ }
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function scheduleSave() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      // Stash replaces the plugin's whole map on save: re-read it so keys written
      // elsewhere (Stash's plain plugin settings, another device) survive.
      await fetchConfig();
      await gql(`mutation($i: Map!) { configurePlugin(plugin_id: "${PLUGIN}", input: $i) }`, {
        i: {
          ...pluginConfig,
          settings: JSON.stringify({ values: state.shared.values, appliedAt: state.shared.stamp }),
          data: JSON.stringify(state.data),
        },
      });
      state.saveError = null;
    } catch (e: any) {
      state.saveError = 'Couldn’t save to Stash: ' + e.message;
    }
    emit();
  }, 400);
}

// --------------------------------------------------------------- changing

// Every change applies to this device.
export function setSetting<K extends keyof Settings>(key: K, value: Settings[K]) {
  state.device = { values: { ...state.device.values, [key]: value }, stamp: Date.now() };
  writeDevice();
  emit();
}

// Copy this device's settings to every device (one time; devices can change them afterwards).
export function applyToAllDevices() {
  const now = Date.now();
  state.shared = { values: shareable(chosen()), stamp: now };
  state.device = { values: deviceOnly(state.device.values), stamp: now };
  writeDevice();
  scheduleSave();
  emit();
}

// Set a few things for every device, leaving the rest alone: devices that chose for themselves keep their choice.
export function setForAll(patch: Partial<Settings>) {
  state.shared = { ...state.shared, values: { ...state.shared.values, ...patch } };
  const own = Object.fromEntries(Object.entries(patch).filter(([k]) => k in state.device.values));
  if (Object.keys(own).length) {
    state.device = { ...state.device, values: { ...state.device.values, ...own } };
    writeDevice();
  }
  emit();
  scheduleSave();
}

// Drop this device's own changes and use the settings last applied to all devices.
export function resetDevice() {
  state.device = { values: deviceOnly(state.device.values), stamp: Date.now() };
  writeDevice();
  emit();
}

export const deviceChanges = () => Object.keys(shareable(state.device.values)).length;
export const lastAppliedToAll = () => state.shared.stamp;

// Stash's own wording (Settings, Interface, custom localisation); see logic/stashWords.ts.
const readLocale = async (): Promise<Locale> => {
  const i = (await gql('{ configuration { interface { language customLocales customLocalesEnabled } } }')).configuration.interface;
  return { text: i.customLocales || '', enabled: !!i.customLocalesEnabled, language: i.language };
};
const writeLocale = (l: Locale) => gql('mutation($i: ConfigInterfaceInput!) { configureInterface(input: $i) { customLocalesEnabled } }',
  { i: { customLocales: l.text, customLocalesEnabled: l.enabled } });

// For every device, saved at once. Kept beside the settings in the plugin's config, where Lounge Tidy reads it too.
// Resolves to what happened to the words in Stash's own menu ('failed': family mode itself is saved all the same).
export async function setFamily(on: boolean): Promise<Outcome | 'undone' | 'failed' | null> {
  const was = state.family;
  rememberFamily(on);
  if (on) state.sound = false;
  emit();
  const save = async (patch: Record<string, unknown>) => {
    await fetchConfig();
    pluginConfig = { ...pluginConfig, ...patch };
    await gql(`mutation($i: Map!) { configurePlugin(plugin_id: "${PLUGIN}", input: $i) }`, { i: pluginConfig });
  };
  try {
    await save({ family: on });
    state.saveError = null;
  } catch (e: any) {
    rememberFamily(was);
    state.saveError = 'Couldn’t save to Stash: ' + e.message;
    emit();
    return null;
  }
  emit();
  try {
    let locale = await readLocale();
    const added: Added | null = parse(pluginConfig.familyWords);
    const back = added && removeWords(locale, added);
    if (back) { await writeLocale(back); locale = { ...locale, ...back }; }
    if (added) await save({ familyWords: '' });
    if (!on) return back ? 'undone' : null;
    const r = addWords(locale);
    if (r.next) {
      await save({ familyWords: JSON.stringify(r.added) }); // first, so it can always be undone
      await writeLocale(r.next);
    }
    return r.outcome;
  } catch {
    return 'failed';
  }
}

export function setData(patch: Partial<SharedData>) {
  state.data = { ...state.data, ...patch };
  emit();
  scheduleSave();
}

export function togglePin(id: string) {
  const pins = state.data.pins;
  setData({ pins: pins.includes(id) ? pins.filter(p => p !== id) : [id, ...pins] });
}

export function hideFromAmbient(id: string, hide = true) {
  const list = state.data.ambientHidden.filter(x => x !== id);
  setData({ ambientHidden: hide ? [id, ...list] : list });
}

export function setSound(on: boolean) { state.sound = on; emit(); }
