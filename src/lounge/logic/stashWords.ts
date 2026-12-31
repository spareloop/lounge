// Family mode also renames Performers and Scenes in Stash's own menu, through Stash's custom localisation
// (Settings, Interface). That setting belongs to the user: this only ever adds the words below, never over
// one they set, and takes back only what it added.

export const WORDS: Record<string, string> = { performer: 'Person', performers: 'People', scene: 'Video', scenes: 'Videos' };

export interface Locale { text: string; enabled: boolean; language?: string | null }
// What was added, kept in Lounge's own config so it can be undone from any device.
export interface Added { keys: string[]; before: string; after: string; turnedOn: boolean }
export type Outcome = 'done' | 'partly' | 'theirs' | 'language' | 'off' | 'unreadable';

function parse(text: string): Record<string, unknown> | null {
  if (!text.trim()) return {};
  try {
    const v = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}

export function addWords(now: Locale): { outcome: Outcome; next?: Locale; added?: Added } {
  if (now.language && !/^en\b/i.test(now.language)) return { outcome: 'language' };
  const mine = parse(now.text);
  if (!mine) return { outcome: 'unreadable' };
  // Saved but switched off: switching it on would bring all of theirs back as well.
  if (!now.enabled && Object.keys(mine).length) return { outcome: 'off' };
  const keys = Object.keys(WORDS).filter(k => !(k in mine));
  if (!keys.length) return { outcome: 'theirs' };
  const after = JSON.stringify({ ...mine, ...Object.fromEntries(keys.map(k => [k, WORDS[k]])) }, null, 2);
  return {
    outcome: keys.length === Object.keys(WORDS).length ? 'done' : 'partly',
    next: { text: after, enabled: true },
    added: { keys, before: now.text, after, turnedOn: !now.enabled },
  };
}

// null: nothing to change.
export function removeWords(now: Locale, added: Added): Locale | null {
  if (now.text.trim() === added.after.trim()) return { text: added.before, enabled: added.turnedOn ? false : now.enabled };
  // Edited since: take out only words that are still as they were added.
  const mine = parse(now.text);
  if (!mine) return null;
  const ours = added.keys.filter(k => mine[k] === WORDS[k]);
  if (!ours.length) return null;
  const rest = Object.fromEntries(Object.entries(mine).filter(([k]) => !ours.includes(k)));
  const empty = !Object.keys(rest).length;
  return { text: empty ? '' : JSON.stringify(rest, null, 2), enabled: empty && added.turnedOn ? false : now.enabled };
}
