// Every Lounge setting, its default, and where it may live.
//   shared: saved in Stash for all devices; a device may override it.
//   device: only ever per device (TV mode, list sorting and filters).

import { NO_FILTER, type PerfFilter } from '../logic/perfList.ts';

export const SECTIONS = [
  { id: 'continue', label: 'Continue watching' },
  { id: 'because', label: 'Because you watched' },
  { id: 'recent', label: 'Recently added' },
  { id: 'spotlight', label: 'Performer of the day' },
  { id: 'morewith', label: 'More with performers you watch' },
  { id: 'categories', label: 'Categories' },
  { id: 'performers', label: 'Performers' },
  { id: 'rediscover', label: 'Rediscover' },
  { id: 'categoryRows', label: 'A row for each category' },
  { id: 'toprated', label: 'Top rated' },
  { id: 'favourites', label: 'Favourite performers' },
  { id: 'galleries', label: 'Galleries' },
] as const;
export type SectionId = typeof SECTIONS[number]['id'];
export interface SectionSetting { id: SectionId; on: boolean }

export interface Settings {
  accent: string;
  siteTheme: boolean;
  layout: 'cinematic' | 'editorial';
  heroSize: 'compact' | 'tall';
  heroMode: 'mixed' | 'pinned';
  clickAction: 'overlay' | 'scene';
  playAction: 'lounge' | 'stash';
  videoQuality: 'auto' | 'sharp' | 'light';
  sections: SectionSetting[];
  home: boolean;
  performersPage: boolean;
  performerProfiles: boolean;
  perfLayout: 'stacked' | 'grid' | 'shelves';
  perfHoverClip: boolean;
  perfOfWeek: boolean;
  catLayout: 'stacked' | 'grid';
  ambientSeconds: number;
  ambientMood: boolean;
  ambientClock: boolean;
  afterDark: boolean;
  fullBody: 'hover' | 'cycle' | 'off';
  companionName: string;
  companionVoice: string;
  // device only
  tv: boolean;
  companion: boolean;
  companionChatty: 'off' | 'sometimes' | 'often';
  perfSort: string;
  perfSize: 'small' | 'medium' | 'large' | 'xl';
  perfFilter: PerfFilter;
  perfGroup: 'none' | 'country' | 'hair' | 'age' | 'studio';
  perfFav: boolean;
  catSort: string;
  catMine: boolean;
  catSmall: boolean;
}

export const DEFAULTS: Settings = {
  accent: '#c9a36a',
  siteTheme: false,
  layout: 'cinematic',
  heroSize: 'compact',
  heroMode: 'mixed',
  clickAction: 'overlay',
  playAction: 'lounge',
  videoQuality: 'auto',
  sections: SECTIONS.map(s => ({ id: s.id, on: true })),
  home: false,
  performersPage: true,
  performerProfiles: true,
  perfLayout: 'stacked',
  perfHoverClip: true,
  perfOfWeek: true,
  catLayout: 'stacked',
  ambientSeconds: 30,
  ambientMood: true,
  ambientClock: false,
  afterDark: false,
  fullBody: 'hover',
  companionName: 'Roxy',
  companionVoice: 'Whisper',
  tv: false,
  companion: false,
  companionChatty: 'off',
  perfSort: 'scenes_count',
  perfSize: 'medium',
  perfFilter: NO_FILTER,
  perfGroup: 'none',
  perfFav: false,
  catSort: 'scenes_count',
  catMine: false,
  catSmall: false,
};

export const DEVICE_ONLY: ReadonlySet<keyof Settings> = new Set(['tv', 'afterDark', 'companion', 'companionChatty', 'perfSort', 'perfSize', 'perfFilter', 'perfGroup', 'perfFav', 'catSort', 'catMine', 'catSmall']);

export const ACCENTS = [
  { name: 'Brass', value: '#c9a36a' },
  { name: 'Rose', value: '#d98a9b' },
  { name: 'Ember', value: '#e07a4f' },
  { name: 'Crimson', value: '#d1495b' },
  { name: 'Jade', value: '#4fb08c' },
  { name: 'Ice', value: '#7fb3d5' },
  { name: 'Violet', value: '#a68be0' },
  { name: 'Ivory', value: '#e8e2d6' },
];

// Keep the section list valid as sections are added or removed between versions.
export function normaliseSections(list: unknown): SectionSetting[] {
  const known = new Set<string>(SECTIONS.map(s => s.id));
  const out = (Array.isArray(list) ? list : []).filter((s: any) => s && known.has(s.id)) as SectionSetting[];
  // A section added in a newer version goes after the one it follows by default.
  SECTIONS.forEach((s, i) => {
    if (out.some(x => x.id === s.id)) return;
    const before = i ? out.findIndex(x => x.id === SECTIONS[i - 1].id) : -1;
    out.splice(before + 1, 0, { id: s.id, on: true });
  });
  return out;
}
