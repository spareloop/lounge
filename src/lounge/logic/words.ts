// Wording for family mode: performers are people, scenes are videos. Only for Lounge's own words,
// never for titles, names or tags.
const KEEP = /Performers Toolkit|Performer Image Search/g; // names of other plugins

// Where swapping the word alone would read badly.
const PHRASES: [string, string][] = [
  ['All performers', 'Everyone'],
  ['all performers', 'everyone'],
  ['No performers with scenes yet.', 'Nobody with videos yet.'],
  ['No performers match', 'Nobody matches'],
  ['No performers yet.', 'Nobody yet.'],
  ['performer profiles', 'profiles'],
  ['Find performer photos', 'Find photos of people'],
  ['Skip studio intros', 'Skip intros'],
  ['Finds the intro each studio puts at the start of its scenes', 'Finds the opening that videos from the same place share'],
  ['finds studio intros', 'finds repeated intros'],
  ['a longer studio intro', 'a longer intro'],
];

export function familyWords(text: string): string {
  const kept: string[] = [];
  let t = text.replace(KEEP, m => { kept.push(m); return '\u0000'; });
  for (const [a, b] of PHRASES) t = t.split(a).join(b);
  return t
    .replace(/\bPerformers/g, 'People').replace(/\bperformers/g, 'people')
    .replace(/\bPerformer/g, 'Person').replace(/\bperformer/g, 'person')
    .replace(/\bScene/g, 'Video').replace(/\bscene/g, 'video')
    .replace(/\u0000/g, () => kept.shift()!);
}
