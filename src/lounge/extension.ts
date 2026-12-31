// window.Lounge: how add-on plugins (like Lounge Tidy) plug into Lounge.
//
//   Lounge.registerPage({ path: '/lounge/tidy', title: 'Tidy up', toolbar: true, Component })
//   Lounge.registerSettings({ id: 'tidy', title: 'Tidy up', Component })
//
// Add-ons should list `lounge` under `ui.requires` in their .yml so Lounge
// loads first, or wait for the `lounge:ready` event.
import * as gqlApi from './api/gql';
import { CategoryTile, GalleryCard, PerformerCard, SceneCard, SceneMeta } from './components/cards';
import { Chip, Choice, Stars, Switch } from './components/controls';
import { Icon } from './components/Icon';
import * as format from './lib/format';
import { say } from './lib/say';
import { go, Link, sceneUrl } from './lib/nav';
import { React } from './react';
import * as store from './settings/store';
import { useShell } from './shell/context';

export interface PageExtension { path: string; title: string; toolbar?: boolean; Component: React.ComponentType }
export interface SettingsExtension { id: string; title: string; Component: React.ComponentType }

const pages: PageExtension[] = [];
const settings: SettingsExtension[] = [];
const subs = new Set<() => void>();

export const extensionPages = () => pages;
export const extensionSettings = () => settings;
export const onExtensionsChange = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };

export const VERSION = '1.0.3';

export function installExtensionApi() {
  const api = {
    version: VERSION,
    registerPage(p: PageExtension) {
      if (!p.path.startsWith('/lounge/')) throw new Error('Lounge pages must live under /lounge/');
      pages.push(p);
      subs.forEach(f => f());
    },
    registerSettings(s: SettingsExtension) {
      settings.push(s);
      subs.forEach(f => f());
    },
    React,
    api: gqlApi,
    store,
    format,
    say, // Lounge's words, adjusted for family mode
    nav: { go, Link, sceneUrl },
    useShell,
    components: { Icon, Stars, Choice, Switch, Chip, SceneCard, SceneMeta, PerformerCard, GalleryCard, CategoryTile },
  };
  window.Lounge = api;
  window.dispatchEvent(new CustomEvent('lounge:ready', { detail: api }));
}
