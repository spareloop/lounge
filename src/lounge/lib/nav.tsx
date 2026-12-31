import { restorePending } from './perfReturn';
import type { Scene } from '../api/types';
import { React } from '../react';
import { getState } from '../settings/store';

export const ROUTES = {
  home: '/lounge',
  performers: '/lounge/performers',
  categories: '/lounge/categories',
};

export function go(path: string) {
  window.history.pushState({}, '', path);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export const plainClick = (e: React.MouseEvent) =>
  !(e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey);

export function navClick(e: React.MouseEvent, path: string) {
  if (!plainClick(e)) return;
  e.preventDefault();
  if (/^\/performers\/\d+$/.test(path)) goToPerformer(path, e.currentTarget as Element);
  else go(path);
}

// Opening a performer: the picture that was clicked grows into the profile's header
// picture (a view transition), where the browser can and motion isn't reduced.
const HERO = 'lg-perf-hero';
const PICTURE = '.lg-portrait, .lg-spot-portrait, .lg-ambient-face';
function goToPerformer(path: string, from: Element) {
  const start = (document as any).startViewTransition;
  const pic = (from.matches(PICTURE) ? from : from.querySelector(PICTURE)
    || from.closest('.lg-performer, .lg-spot-body, article, li')?.querySelector(PICTURE)) as HTMLElement | null;
  if (!start || !pic || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { go(path); return; }
  pic.style.setProperty('view-transition-name', HERO);
  const t = start.call(document, () => {
    pic.style.removeProperty('view-transition-name'); // the old picture is captured; the profile's takes the name
    go(path);
    return heroReady(600);
  });
  t.finished?.finally?.(() => pic.style.removeProperty('view-transition-name'));
}
// From a profile back to the Performers page (a history step back): the header picture
// shrinks into the performer's card once the page has found its old place.
export function backToPerformers(id: string) {
  const start = (document as any).startViewTransition;
  if (!start || window.matchMedia('(prefers-reduced-motion: reduce)').matches) { window.history.back(); return; }
  const until = Date.now() + 1500;
  const card = () => document.querySelector<HTMLElement>(`[data-pid="${id}"] .lg-portrait`);
  const t = start.call(document, () => {
    window.history.back();
    return new Promise<void>(resolve => {
      const look = () => {
        const el = card();
        if ((el && !restorePending()) || Date.now() > until) {
          if (el) el.style.setProperty('view-transition-name', HERO);
          resolve();
        } else setTimeout(look, 30);
      };
      setTimeout(look, 30);
    });
  });
  t.finished?.finally?.(() => {
    card()?.style.removeProperty('view-transition-name');
    document.querySelector<HTMLElement>(`[data-pid="${id}"] .lg-pcard`)?.focus({ preventScroll: true }); // arrows carry on from here
  });
}

// Resolves once the profile's header picture is on the page (and loaded), or after ms.
function heroReady(ms: number): Promise<void> {
  const until = Date.now() + ms;
  return new Promise(resolve => {
    const look = () => {
      const img = document.querySelector<HTMLImageElement>('.lg-phero-figure img');
      const fig = document.querySelector('.lg-phero-figure');
      if ((img && img.complete) || (fig && !img) || Date.now() > until) resolve();
      else setTimeout(look, 30); // a timer, not animation frames: those stop in a background tab and the page would stay frozen
    };
    look();
  });
}

// An in-app link that still works with middle-click and "open in new tab".
export function Link({ to, children, onClick, ...rest }: { to: string; children?: React.ReactNode } & React.AnchorHTMLAttributes<HTMLAnchorElement>) {
  return <a href={to} {...rest} onClick={e => { onClick?.(e); navClick(e, to); }}>{children}</a>;
}

// Intro length: set per scene by Lounge Tidy, else the studio's (for scenes added later).
export const introOf = (s: Pick<Scene, 'custom_fields' | 'studio'>) =>
  Number((s.custom_fields || {}).intro_seconds) || (s.studio && getState().data.introByStudio[s.studio.id]) || 0;

const startAt = (s: Scene) => (s.resume_time && s.resume_time > 5 ? Math.floor(s.resume_time) : introOf(s));

export const sceneUrl = (s: Scene, play = false) => {
  if (!play) return '/scenes/' + s.id;
  const t = startAt(s);
  return '/scenes/' + s.id + '?autoplay=true' + (t ? '&t=' + t : '');
};

export const session = {
  get: (k: string) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k: string, v: string) => { try { sessionStorage.setItem(k, v); } catch { /* ignore */ } },
  del: (k: string) => { try { sessionStorage.removeItem(k); } catch { /* ignore */ } },
};
