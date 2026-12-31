// Everything fictional about the demo library, shared by media.mjs and seed.mjs.
// Films are the Blender Foundation open movies (CC-BY); studios, performers and
// titles are invented. Deterministic: the same seed gives the same library.

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = (random, list) => list[Math.floor(random() * list.length)];

export const FILMS = [
  {
    id: 'bbb', title: 'Big Buck Bunny', file: 'big_buck_bunny_720p.mov', duration: 596, scenes: 14, studioShift: 0,
    url: 'https://download.blender.org/peach/bigbuckbunny_movies/big_buck_bunny_720p_h264.mov.zip',
    chapters: ['Morning in the Meadow', 'The Butterfly', 'Three Troublemakers', 'Apple Thieves', 'The Long Nap',
      'Into the Woods', 'The Trap Is Set', 'A Rolling Start', 'Payback', 'Spring Afternoon', 'The Flying Squirrel',
      'Bramble Path', 'The Big Swing', 'Sunset Over the Hill'],
    tags: ['Animation', 'Comedy', 'Forest', 'Daylight', 'Animals'],
  },
  {
    id: 'sintel', title: 'Sintel', file: 'sintel_720p.mkv', duration: 888, scenes: 16, studioShift: 1,
    url: 'https://download.blender.org/durian/movies/Sintel.2010.720p.mkv.zip',
    chapters: ['Snowbound', 'The Old Shaman', 'A Small Dragon', 'Lessons in Flight', 'Market Day', 'Taken',
      'The Long Search', 'Across the Desert', 'City of Bells', 'Bamboo Forest', 'The Cave', 'Fire and Ice',
      'The Last Climb', 'Reunion', 'Embers', 'Homecoming'],
    tags: ['Animation', 'Fantasy', 'Adventure', 'Snow', 'Dragon'],
  },
  {
    id: 'tos', title: 'Tears of Steel', file: 'tears_of_steel_720p.mov', duration: 734, scenes: 15, studioShift: 2,
    url: 'https://download.blender.org/demo/movies/ToS/tears_of_steel_720p.mov',
    chapters: ['The Bridge', 'An Old Argument', 'Robots in the Square', 'The Dome', 'Memory Lab', 'Last Stand',
      'Night Shift', 'Signal Lost', 'Rooftops', 'The Plan', 'Glass Walls', 'Under Fire', 'Second Chance',
      'Rewind', 'Morning After'],
    tags: ['Live Action', 'Sci-Fi', 'City', 'Night', 'Robots'],
  },
  {
    id: 'ed', title: 'Elephants Dream', file: 'elephants_dream_1024.avi', duration: 653, scenes: 13, studioShift: 3,
    url: 'https://download.blender.org/ED/ED_1024.avi',
    chapters: ['The Machine', 'Wires', 'Proog Explains', 'The Telephone', 'Birds of Brass', 'The Long Hall',
      'Emo Wanders', 'Gears', 'The Bridge of Light', 'A Quarrel', 'Falling', 'Silence', 'Awake'],
    tags: ['Animation', 'Surreal', 'Machines', 'Indoor', 'Mystery'],
  },
];

// intro: seconds of generated title card prepended to most of the studio's scenes.
export const STUDIOS = [
  { id: 'opencinema', name: 'Open Cinema', color: '0x1d3557', intro: 5 },
  { id: 'lantern', name: 'Lantern Films', color: '0x6a040f', intro: 7 },
  { id: 'northlight', name: 'Northlight', color: '0x283618', intro: 4 },
  { id: 'papermoon', name: 'Paper Moon', color: '0x3c096c', intro: 0 },
  { id: 'harbour', name: 'Harbour Street', color: '0x14213d', intro: 0 },
];

// A site bumper shared across studios, for testing Tidy up's shared-intro pass.
export const BUMPER = { id: 'clipstream', name: 'Clipstream', color: '0x111111', intro: 3 };

export const PERFORMERS = [
  { name: 'Ivy Marlowe', country: 'GB', birthdate: '1994-03-12', hair: 'Red', films: ['sintel', 'ed'] },
  { name: 'Celia Hart', country: 'US', birthdate: '1991-07-28', hair: 'Brown', films: ['tos', 'bbb'] },
  { name: 'Noor Adebayo', country: 'NG', birthdate: '1996-11-02', hair: 'Black', films: ['tos'] },
  { name: 'Mara Lindqvist', country: 'SE', birthdate: '1989-01-19', hair: 'Blonde', films: ['sintel', 'tos'] },
  { name: 'Juniper Vale', country: 'CA', birthdate: '1998-05-06', hair: 'Auburn', films: ['bbb', 'ed'] },
  { name: 'Rosa Quintero', country: 'MX', birthdate: '1993-09-23', hair: 'Black', films: ['sintel'] },
  { name: 'Hana Okada', country: 'JP', birthdate: '1995-12-14', hair: 'Black', films: ['ed', 'tos'] },
  { name: 'Elise Moreau', country: 'FR', birthdate: '1990-04-30', hair: 'Brown', films: ['bbb'] },
  { name: 'Talia Brooks', country: 'AU', birthdate: '1997-08-08', hair: 'Blonde', films: ['tos', 'sintel'] },
  { name: 'Wren Calloway', country: 'NZ', birthdate: '1992-02-17', hair: 'Brown', films: ['ed'] },
  { name: 'Priya Raman', country: 'IN', birthdate: '1994-06-21', hair: 'Black', films: ['bbb', 'sintel'] },
  { name: 'Sofia Varga', country: 'HU', birthdate: '1988-10-10', hair: 'Red', films: ['tos', 'ed'] },
];

export const EXTRA_TAGS = ['Solo', 'Duo', 'Group', 'Outdoor', 'Slow Burn', 'Short', 'Long', 'Close-up', 'Wide Shot', 'Music'];

const WORDS = ['Clever', 'Blue', 'Silent', 'Brave', 'Lucky', 'Amber', 'Quiet', 'Swift', 'Golden', 'Misty',
  'Otter', 'Heron', 'Lynx', 'Falcon', 'Badger', 'Marten', 'Wren', 'Pike', 'Moth', 'Fox'];

// File names: some clean, some messy (for title tidying), some meaningless (untitled).
export function sceneFileName(film, k, n, random) {
  const chapter = film.chapters[k % film.chapters.length];
  const hex = Math.floor(random() * 0xffffffff).toString(16).padStart(8, '0');
  switch (n % 6) {
    case 0: return `FILE${String(100 + n).padStart(4, '0')}.MP4`;
    case 1: return `${film.title} - ${chapter}.mp4`;
    case 2: return `${chapter.toUpperCase()} ✨ ${film.title} FULL HD 1080p [${hex}].mp4`;
    case 3: return `${pick(random, WORDS)}${pick(random, WORDS)}${pick(random, WORDS)}.mp4`;
    case 4: return `${chapter} - ${film.title} (part ${(k % 3) + 1}).mp4`;
    default: return `VID_2019${String(1 + (n % 12)).padStart(2, '0')}${String(1 + (n % 28)).padStart(2, '0')}_${hex.slice(0, 6)}.mp4`;
  }
}
