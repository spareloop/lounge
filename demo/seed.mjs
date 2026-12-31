// Scans demo/media into the demo Stash, generates previews, then fills in
// metadata from catalog.mjs: studios, performers (portraits cropped from their
// scenes), tags, titles (clean, messy or missing), dates, ratings, galleries and
// some watch history. Safe to re-run: it only adds what's missing.
//
//   npm run demo:seed
import { execFileSync } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { EXTRA_TAGS, FILMS, PERFORMERS, STUDIOS, pick, rng } from './catalog.mjs';

const HERE = import.meta.dirname;
const URL_ = process.env.STASH_URL || 'http://lounge-stash-1:9999/graphql';
const random = rng(42);

async function gql(query, variables) {
  const res = await fetch(URL_, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ query, variables }),
  });
  const body = await res.json();
  if (body.errors) throw new Error(body.errors.map(e => e.message).join('; '));
  return body.data;
}

async function waitForJobs(label) {
  process.stdout.write(label);
  for (;;) {
    const q = (await gql('{ jobQueue { id progress } }')).jobQueue || [];
    if (!q.length) break;
    process.stdout.write('.');
    await new Promise(r => setTimeout(r, 3000));
  }
  console.log(' done');
}

const manifest = JSON.parse(await readFile(path.join(HERE, 'state', 'manifest.json'), 'utf8'));
const filmById = Object.fromEntries(FILMS.map(f => [f.id, f]));

await gql(`mutation { metadataScan(input: { scanGenerateCovers: true, scanGeneratePreviews: true,
  scanGenerateSprites: true, scanGeneratePhashes: true, scanGenerateThumbnails: true }) }`);
await waitForJobs('scanning and generating');

const scenes = (await gql('{ findScenes(filter: { per_page: -1 }) { scenes { id title files { basename duration } performers { id } } } }')).findScenes.scenes;
const byFile = Object.fromEntries(scenes.map(s => [s.files[0].basename, s]));

async function ensure(kind, name, create) {
  const find = { tag: 'findTags', studio: 'findStudios', performer: 'findPerformers' }[kind];
  const list = kind === 'tag' ? 'tags' : kind === 'studio' ? 'studios' : 'performers';
  const hit = (await gql(`query($n: String!) { ${find}(filter: { q: $n, per_page: 5 }) { ${list} { id name } } }`, { n: name }))[find][list]
    .find(x => x.name === name);
  if (hit) return hit.id;
  return create();
}

const tagIds = {};
for (const name of [...new Set([...FILMS.flatMap(f => f.tags), ...EXTRA_TAGS])]) {
  tagIds[name] = await ensure('tag', name, async () => (await gql('mutation($i: TagCreateInput!) { tagCreate(input: $i) { id } }', { i: { name } })).tagCreate.id);
}
const studioIds = {};
for (const s of STUDIOS) {
  studioIds[s.id] = await ensure('studio', s.name, async () => (await gql('mutation($i: StudioCreateInput!) { studioCreate(input: $i) { id } }', { i: { name: s.name } })).studioCreate.id);
}

// Portrait: a 2:3 crop of a frame from one of the performer's films, as a data URL.
function portrait(perf, idx) {
  const film = filmById[perf.films[0]];
  const t = Math.floor(film.duration * (0.15 + (idx * 0.067) % 0.7));
  const src = path.join(HERE, 'state', 'sources', film.file);
  const jpg = execFileSync('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', src, '-frames:v', '1',
    '-vf', 'crop=ih*2/3:ih,scale=480:720', '-f', 'image2', '-c:v', 'mjpeg', '-q:v', '3', '-']);
  return 'data:image/jpeg;base64,' + jpg.toString('base64');
}
const perfIds = {};
for (const [i, p] of PERFORMERS.entries()) {
  perfIds[p.name] = await ensure('performer', p.name, async () => (await gql('mutation($i: PerformerCreateInput!) { performerCreate(input: $i) { id } }', {
    i: { name: p.name, country: p.country, birthdate: p.birthdate, hair_color: p.hair, gender: 'FEMALE',
      favorite: i % 4 === 0, rating100: i % 3 === 0 ? 80 : null, image: portrait(p, i),
      details: `${p.name} is a fictional performer in the Lounge demo library.` },
  })).performerCreate.id);
}

function titleFor(m) {
  const film = filmById[m.film];
  switch (m.n % 6) {
    case 1: return `${m.chapter}`;
    case 2: return `${m.chapter.toUpperCase()} ✨✨ ${film.title.toUpperCase()} FULL HD | ${STUDIOS.find(s => s.id === m.studio).name}`;
    case 4: return `${m.chapter} - ${film.title} (part ${(m.k % 3) + 1})`;
    default: return null; // untitled: FILE0123.MP4, CleverBlueOtter.mp4, VID_...
  }
}

let updated = 0;
for (const m of manifest) {
  const s = byFile[m.file];
  if (!s || s.performers.length) continue; // missing, or already seeded
  const film = filmById[m.film];
  const cast = PERFORMERS.filter(p => p.films.includes(m.film));
  const who = cast.slice().sort(() => random() - 0.5).slice(0, 1 + Math.floor(random() * Math.min(3, cast.length)));
  const tags = [...film.tags.slice().sort(() => random() - 0.5).slice(0, 2 + Math.floor(random() * 3)),
    who.length === 1 ? 'Solo' : who.length === 2 ? 'Duo' : 'Group', s.files[0].duration > 150 ? 'Long' : 'Short', pick(random, EXTRA_TAGS)];
  const year = 2019 + Math.floor(random() * 8);
  const input = {
    id: s.id,
    title: titleFor(m),
    date: `${year}-${String(1 + Math.floor(random() * 12)).padStart(2, '0')}-${String(1 + Math.floor(random() * 28)).padStart(2, '0')}`,
    studio_id: m.n % 7 === 0 ? null : studioIds[m.studio],
    performer_ids: who.map(p => perfIds[p.name]),
    tag_ids: [...new Set(tags)].map(t => tagIds[t]),
    rating100: random() < 0.3 ? 20 * (2 + Math.floor(random() * 4)) : null,
    details: random() < 0.5 ? `From ${film.title} (Blender Foundation, CC-BY). Scene ${m.k + 1}: ${m.chapter}.` : null,
  };
  await gql('mutation($i: SceneUpdateInput!) { sceneUpdate(input: $i) { id } }', { i: input });
  if (random() < 0.3) {
    const days = Math.floor(random() * 60);
    await gql('mutation($id: ID!, $t: [Timestamp!]) { sceneAddPlay(id: $id, times: $t) { count } }',
      { id: s.id, t: [new Date(Date.now() - days * 86400000).toISOString()] });
    if (random() < 0.5) await gql('mutation($id: ID!, $r: Float) { sceneSaveActivity(id: $id, resume_time: $r) }', { id: s.id, r: Math.floor(s.files[0].duration * (0.2 + random() * 0.6)) });
  }
  updated++;
}
console.log(`seeded ${updated} scenes`);

const galleries = (await gql('{ findGalleries(filter: { per_page: -1 }) { galleries { id title files { basename } } } }')).findGalleries.galleries;
for (const g of galleries) {
  const film = FILMS.find(f => g.files[0] && g.files[0].basename.startsWith(f.title));
  if (!film || g.title) continue;
  await gql('mutation($i: GalleryUpdateInput!) { galleryUpdate(input: $i) { id } }', { i: {
    id: g.id, title: `${film.title}: stills`,
    performer_ids: PERFORMERS.filter(p => p.films.includes(film.id)).map(p => perfIds[p.name]),
    tag_ids: film.tags.slice(0, 3).map(t => tagIds[t]),
  } });
}
console.log(`seeded ${galleries.length} galleries`);
