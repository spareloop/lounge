// GraphQL access. Uses the browser's Stash session; every query asks only for
// the fields Lounge shows, and list queries are paged (never per_page -1 on
// anything that grows with the library).
import { isLeaving, note } from '../lib/diag';
import { signInAgain } from '../lib/tvApp';
import type { FindFilter, Gallery, Page, Performer, Scene, Tag } from './types';

const post = (query: string, variables?: Record<string, unknown>) => fetch('/graphql', {
  method: 'POST',
  credentials: 'same-origin',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ query, variables }),
});

export async function gql<T = any>(query: string, variables?: Record<string, unknown>): Promise<T> {
  const name = (query.replace(/^\s*(query|mutation)?\s*(\w+)?\s*(\([^{]*\))?/, '').match(/\w+/) || ['?'])[0]; // for the problem report: findScenes
  const started = Date.now();
  let res: Response;
  try {
    res = await post(query, variables);
    // The TV app can sign in again by itself; then ask once more.
    if (res.status === 401 && await signInAgain()) res = await post(query, variables);
  } catch (e: any) {
    if (!isLeaving()) note('request', `${name}: ${e.message}`);
    throw e;
  }
  const body = await res.json().catch(() => null);
  if (!body) {
    if (!isLeaving()) note('request', `${name}: http ${res.status}, not an answer Lounge can read`);
    throw new Error(res.status === 401 ? 'You’re signed out of Stash. Reload the page to sign in.' : `Stash gave no usable answer (${res.status}).`);
  }
  if (body.errors) {
    note('request', `${name}: ${body.errors[0].message}`);
    throw new Error(body.errors[0].message);
  }
  const took = Date.now() - started;
  if (took > 8000 && !/^(runPluginOperation|logs)$/.test(name)) note('slow request', `${name} took over ${Math.floor(took / 1000 / 5) * 5} s`);
  return body.data;
}

export const SCENE = `id title date created_at resume_time play_count last_played_at rating100 details
  files { duration width height basename video_codec format bit_rate }
  paths { screenshot preview }
  studio { id name }
  performers { id name image_path favorite }
  tags { id name }
  custom_fields`;
export const PERFORMER = 'id name image_path favorite scene_count country birthdate rating100 alias_list hair_color';
export const PERFORMER_FULL = PERFORMER + ' disambiguation ethnicity height_cm measurements eye_color career_start career_end tattoos piercings details';
export const TAG = 'id name image_path scene_count description aliases';
export const GALLERY = 'id title date image_count paths { cover } studio { name } performers { name } files { basename } folder { path }';

type Filter = Record<string, unknown> | null | undefined;

async function page<T>(field: string, type: string, fragment: string, filter: FindFilter, criteria?: Filter, criteriaArg?: string, ids?: string[]): Promise<Page<T>> {
  const listKey = { findScenes: 'scenes', findPerformers: 'performers', findTags: 'tags', findGalleries: 'galleries' }[field]!;
  const d = await gql(`query($f: FindFilterType, $c: ${type}, $ids: [ID!]) {
    ${field}(filter: $f, ${criteriaArg}: $c, ids: $ids) { count ${listKey} { ${fragment} } } }`,
  { f: filter, c: criteria || null, ids: ids || null });
  return { count: d[field].count, items: d[field][listKey] };
}

export const q = {
  scenes: (filter: FindFilter, criteria?: Filter, ids?: string[]) =>
    page<Scene>('findScenes', 'SceneFilterType', SCENE, filter, criteria, 'scene_filter', ids),
  performers: (filter: FindFilter, criteria?: Filter, ids?: string[]) =>
    page<Performer>('findPerformers', 'PerformerFilterType', PERFORMER, filter, criteria, 'performer_filter', ids),
  tags: (filter: FindFilter, criteria?: Filter, ids?: string[]) =>
    page<Tag>('findTags', 'TagFilterType', TAG, filter, criteria, 'tag_filter', ids),
  galleries: (filter: FindFilter, criteria?: Filter) =>
    page<Gallery>('findGalleries', 'GalleryFilterType', GALLERY, filter, criteria, 'gallery_filter'),
  performer: (id: string) =>
    gql<{ findPerformer: Performer | null }>(`query($id: ID!) { findPerformer(id: $id) { ${PERFORMER_FULL} } }`, { id })
      .then(d => d.findPerformer),
  scene: (id: string) =>
    gql<{ findScene: Scene | null }>(`query($id: ID!) { findScene(id: $id) { ${SCENE} } }`, { id }).then(d => d.findScene),
};

// Convenience: just the items of a page.
export const items = <T>(p: Promise<Page<T>>) => p.then(r => r.items);

export const mut = {
  performer: (id: string, input: Record<string, unknown>) =>
    gql('mutation($i: PerformerUpdateInput!) { performerUpdate(input: $i) { id } }', { i: { id, ...input } }),
  scene: (id: string, input: Record<string, unknown>) =>
    gql('mutation($i: SceneUpdateInput!) { sceneUpdate(input: $i) { id } }', { i: { id, ...input } }),
};

export const tagFilter = (id: string) => ({ tags: { value: [id], modifier: 'INCLUDES', depth: -1 } });
export const performerFilter = (id: string) => ({ performers: { value: [id], modifier: 'INCLUDES' } });
export const dedupe = <T extends { id: string }>(list: (T | null | undefined)[]): T[] => {
  const seen = new Set<string>();
  return list.filter((x): x is T => !!x && !seen.has(x.id) && !!seen.add(x.id));
};
