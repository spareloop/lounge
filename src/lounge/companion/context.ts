// The facts the companion gets with each thing you say: the page, the scene and performers on screen.
import { q } from '../api/gql';
import type { Performer, Scene } from '../api/types';
import { detailsOf, darkOn, stillOf } from '../lib/afterDark';
import { age, fmtDuration, localPath, sceneTitle } from '../lib/format';
import { ROUTES } from '../lib/nav';
import { performerFocus, sceneFocus, topFocus } from './screen';

const stars = (r?: number | null) => (r ? Math.round(r / 20) + ' of 5 stars' : undefined);

function aboutPerformer(p: Performer, full = false) {
  return {
    name: p.name,
    hair: p.hair_color || undefined,
    country: p.country || undefined,
    age: age(p.birthdate),
    ethnicity: p.ethnicity || undefined,
    favourite: p.favorite || undefined,
    ...(full ? {
      measurements: p.measurements || undefined,
      height_cm: p.height_cm || undefined,
      tattoos: p.tattoos || undefined,
      piercings: p.piercings || undefined,
      scenes_in_library: p.scene_count,
      rating: stars(p.rating100),
      about: (p.details || '').slice(0, 400) || undefined,
    } : {}),
  };
}

// Scene cards only carry performer names; hair, age and the like come once per scene.
const castCache = new Map<string, Performer[]>();
async function castOf(s: Scene): Promise<Performer[]> {
  if (!s.performers.length) return [];
  const hit = castCache.get(s.id);
  if (hit) return hit;
  try {
    const list = (await q.performers({ per_page: 20 }, null, s.performers.map(p => p.id))).items;
    castCache.set(s.id, list);
    return list;
  } catch {
    return s.performers as unknown as Performer[];
  }
}

function page(): string {
  const f = topFocus();
  if (f && f.kind === 'scene') return f.where === 'player' ? 'watching a scene in the player' : f.where === 'ambient' ? 'ambient mode (previews one after another)' : 'looking at a scene';
  const path = window.location.pathname;
  if (/^\/performers\/\d+/.test(path)) return 'a performer’s profile';
  if (path.startsWith(ROUTES.performers)) return 'the Performers page';
  if (path.startsWith(ROUTES.categories)) return 'the Categories page';
  if (path.startsWith(ROUTES.home) || path === '/') return 'the Lounge home page';
  return 'Stash';
}

// A snapshot of the video playing on screen (the player, Ambient, the header), so she sees the actual moment.
// Videos come from Stash's own address, so the canvas isn't tainted.
export function grabFrame(): string | null {
  const vids = [...document.querySelectorAll<HTMLVideoElement>('video')].filter(v => {
    if (v.paused || v.readyState < 2 || !v.videoWidth) return false;
    const r = v.getBoundingClientRect();
    return r.width > 200 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(v).opacity !== '0';
  });
  const v = vids.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
  if (!v) return null;
  try {
    const w = 512, h = Math.round(w * v.videoHeight / v.videoWidth);
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')!.drawImage(v, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.75).split(',')[1] || null;
  } catch {
    return null;
  }
}

export async function screenContext() {
  const s = sceneFocus();
  const p = performerFocus();
  const top = topFocus();
  const ctx: Record<string, unknown> = { page: page(), afterDark: darkOn() };
  if (s && top?.kind === 'scene') {
    const video = document.querySelector<HTMLVideoElement>('.lg-pl-video');
    ctx.scene = {
      title: sceneTitle(s),
      description: (detailsOf(s) || '').slice(0, 500) || undefined,
      performers: (await castOf(s)).map(x => aboutPerformer(x)),
      tags: s.tags.map(t => t.name).slice(0, 25),
      studio: s.studio?.name,
      length: s.files[0]?.duration ? fmtDuration(s.files[0].duration) : undefined,
      at: top.where === 'player' && video ? fmtDuration(video.currentTime) : undefined,
      rating: stars(s.rating100),
      watched: s.play_count ? s.play_count + ' times' : 'never',
    };
    const still = stillOf(s);
    if (still) ctx.still = localPath(still);
  } else if (p) {
    ctx.performer = aboutPerformer(p, true);
  }
  const frame = grabFrame();
  if (frame) ctx.frame = frame;
  return ctx;
}
