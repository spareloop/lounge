// What the companion can do in Lounge when you ask.
import { gql, items, performerFilter, q, tagFilter } from '../api/gql';
import type { Performer, Scene } from '../api/types';
import { sceneTitle } from '../lib/format';
import { go, ROUTES } from '../lib/nav';
import type { ShellApi } from '../shell/context';
import type { Action } from './client';
import { suggestion } from './proactive';
import { performerFocus, sceneFocus } from './screen';

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

async function findPerformer(name: string): Promise<Performer | null> {
  const list = (await q.performers({ q: name, per_page: 8, sort: 'scenes_count', direction: 'DESC' })).items;
  const want = norm(name);
  return list.find(p => norm(p.name) === want || (p.alias_list || []).some(a => norm(a) === want)) || list[0] || null;
}

async function findTag(name: string) {
  const list = (await q.tags({ q: name, per_page: 8, sort: 'scenes_count', direction: 'DESC' })).items;
  const want = norm(name);
  return list.find(t => norm(t.name) === want) || list[0] || null;
}

// "Jane Example", "outdoors", "office": a performer, else a tag, else words in titles.
async function scenesFor(query: string): Promise<{ list: Scene[]; title: string; filter: Record<string, unknown> | null }> {
  const seed = 'random_' + Math.floor(Math.random() * 1e8);
  if (!query) return { list: await items(q.scenes({ per_page: 30, sort: seed })), title: 'Anything', filter: null };
  const p = await findPerformer(query);
  if (p) return { list: await items(q.scenes({ per_page: 30, sort: seed }, performerFilter(p.id))), title: p.name, filter: performerFilter(p.id) };
  const t = await findTag(query);
  if (t) return { list: await items(q.scenes({ per_page: 30, sort: seed }, tagFilter(t.id))), title: t.name, filter: tagFilter(t.id) };
  return { list: await items(q.scenes({ q: query, per_page: 30, sort: seed })), title: query, filter: null };
}

// Does what she asked for sound like the scene she suggested?
function mentions(query: string, s: Scene) {
  const words = new Set(norm(query).split(' ').filter(w => w.length > 3));
  const about = norm([sceneTitle(s), ...s.performers.map(p => p.name), ...s.tags.map(t => t.name)].join(' ')).split(' ');
  return about.filter(w => words.has(w)).length >= 1 || /\b(that|it|this one|that one)\b/.test(query.toLowerCase());
}

const key = (k: string) => window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
const playerVideo = () => document.querySelector<HTMLVideoElement>('.lg-pl-video');

export async function runAction(a: Action, shell: ShellApi | null): Promise<string | null> {
  const query = (a.query || '').trim();
  switch (a.do) {
    case 'play': {
      const here = sceneFocus();
      if (!query && here) { shell?.play(here); return null; }
      // "Yeah, put that on" after she suggested something: the model doesn't always leave query empty.
      const offered = suggestion();
      if (offered && (!query || mentions(query, offered))) { shell?.play(offered); return null; }
      const { list } = await scenesFor(query);
      if (!list.length && offered) { shell?.play(offered); return null; }
      if (!list.length) return `Nothing found for “${query}”.`;
      shell?.play(list[0], { queue: list });
      return null;
    }
    case 'surprise': {
      const { list } = await scenesFor(query);
      if (!list.length) return `Nothing found for “${query}”.`;
      shell?.play(list[0], { queue: list });
      return null;
    }
    case 'open_performer': {
      const p = query ? await findPerformer(query) : (performerFocus() || (sceneFocus()?.performers[0] as Performer | undefined) || null);
      if (!p) return query ? `No performer called “${query}”.` : null;
      if (playerVideo()) key('Escape');
      go('/performers/' + p.id);
      return null;
    }
    case 'ambient': {
      if (!query) { shell?.startAmbient({}); return null; }
      const { filter, title } = await scenesFor(query);
      shell?.startAmbient({ filter, title });
      return null;
    }
    case 'pause': playerVideo()?.pause(); return null;
    case 'resume': playerVideo()?.play().catch(() => {}); return null;
    case 'next': key('MediaTrackNext'); return null;
    case 'close': key('Escape'); return null;
    case 'rate': {
      const s = sceneFocus();
      const r = Math.max(1, Math.min(5, Math.round(a.rating || 0)));
      if (!s || !a.rating) return null;
      await gql('mutation($i: SceneUpdateInput!) { sceneUpdate(input: $i) { id } }', { i: { id: s.id, rating100: r * 20 } });
      s.rating100 = r * 20;
      return null;
    }
    case 'home': go(ROUTES.home); return null;
    case 'performers': go(ROUTES.performers); return null;
    default: return null;
  }
}
