// "Talks on her own": she speaks up when something new comes on screen, now and then while you watch,
// and suggests something when you've been browsing quietly. Never over you, never twice in a row.
import { items, q } from '../api/gql';
import type { Scene } from '../api/types';
import { sceneTitle } from '../lib/format';
import { effective } from '../settings/store';
import { busy, keepConnected, lastRemarkAt, lastUserAt, nudge } from './client';
import { onFocusChange, topFocus } from './screen';

export type Chatty = 'off' | 'sometimes' | 'often';

const PACE = {
  sometimes: { gap: 180, onNew: 0.45, watch: [240, 420], idle: 240 },
  often: { gap: 60, onNew: 0.85, watch: [90, 160], idle: 100 },
} as const;
const AFTER_YOU = 30;    // seconds of quiet after you've said something
const SETTLE = 5000;     // something new must stay on screen this long before she reacts

const level = (): Chatty => {
  const s = effective();
  return s.companion && !s.tv ? (s.companionChatty as Chatty) || 'off' : 'off';
};
const since = (t: number) => (Date.now() - t) / 1000;
const quiet = () => document.hidden || busy() || since(lastUserAt) < AFTER_YOU;
const rand = ([a, b]: readonly [number, number]) => a + Math.random() * (b - a);

let started = false;
let focusKey = '';
let focusSince = Date.now();
let reacted = '';
let nextWatch = 0;
let lastSuggested: Scene | null = null;
let suggestedAt = 0;
export const suggestion = () => (Date.now() - suggestedAt < 180000 ? lastSuggested : null); // "put it on" within 3 minutes

function keyOf() {
  const f = topFocus();
  if (!f) return 'page:' + location.pathname;
  return f.kind === 'scene' ? `${f.where}:${f.scene.id}` : 'performer:' + f.performer.id;
}

function reasonFor(): string | null {
  const f = topFocus();
  if (!f) return null;
  if (f.kind === 'performer') return 'performer';
  return f.where === 'player' ? 'playing' : f.where === 'ambient' ? 'ambient' : 'opened';
}

async function suggest() {
  // Something worth suggesting: a favourite's scene, a well-rated one, or one not watched in a while.
  const seed = 'random_' + Math.floor(Math.random() * 1e8);
  const pools = [
    () => items(q.scenes({ per_page: 1, sort: seed }, { performer_favorite: true })),
    () => items(q.scenes({ per_page: 1, sort: seed }, { rating100: { value: 60, modifier: 'GREATER_THAN' } })),
    () => items(q.scenes({ per_page: 1, sort: seed })),
  ];
  for (const pool of pools.sort(() => Math.random() - 0.5)) {
    try {
      const s = (await pool())[0];
      if (s) {
        lastSuggested = s;
        suggestedAt = Date.now();
        return {
          suggestion: {
            title: sceneTitle(s), performers: s.performers.map(p => p.name), tags: s.tags.map(t => t.name).slice(0, 12),
            studio: s.studio?.name, watched: s.play_count ? s.play_count + ' times' : 'never',
          },
        };
      }
    } catch { /* next pool */ }
  }
  return null;
}

function tick() {
  const lv = level();
  if (lv === 'off') return;
  const pace = PACE[lv];
  keepConnected();
  if (quiet() || since(lastRemarkAt) < pace.gap) return;
  const key = keyOf();
  const reason = reasonFor();
  const f = topFocus();
  // Something new on screen, settled for a moment.
  if (reason && key !== reacted && Date.now() - focusSince > SETTLE) {
    reacted = key;
    if (Math.random() < pace.onNew) { nextWatch = Date.now() + rand(pace.watch) * 1000; nudge(reason); }
    return;
  }
  // Watching: the odd remark about what's happening right now.
  const moving = [...document.querySelectorAll('video')].some(v => !v.paused);
  if (f && f.kind === 'scene' && f.where !== 'details' && moving && Date.now() > nextWatch) {
    nextWatch = Date.now() + rand(pace.watch) * 1000;
    nudge('moment');
    return;
  }
  // Browsing quietly: tease, or suggest something.
  if (!f && since(focusSince) > pace.idle && since(lastRemarkAt) > pace.idle) {
    suggest().then(extra => nudge('idle', extra || undefined));
  }
}

// R: say something now, whatever the setting. About what's on screen, or a suggestion when there's nothing.
export async function remarkNow() {
  if (busy()) return false;
  const f = topFocus();
  if (f) nudge('asked');
  else nudge('asked', (await suggest()) || undefined);
  return true;
}

export function startProactive() {
  if (started) return;
  started = true;
  onFocusChange(() => {
    const k = keyOf();
    if (k !== focusKey) { focusKey = k; focusSince = Date.now(); }
  });
  window.addEventListener('popstate', () => { const k = keyOf(); if (k !== focusKey) { focusKey = k; focusSince = Date.now(); } });
  nextWatch = Date.now() + 60000;
  setInterval(tick, 5000);
}
