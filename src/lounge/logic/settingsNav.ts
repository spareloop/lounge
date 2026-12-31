// Which part of the settings a name leads to. Every part has its own address, /lounge/settings/<name>,
// and a section inside one ('categories', 'ambient') leads to the part it's in.
export interface NavItem { id: string; label: string }
export interface NavGroup { label: string; items: NavItem[] }

const LOUNGE: NavItem[] = [
  { id: 'look', label: 'Look' },
  { id: 'home', label: 'Home page' },
  { id: 'pages', label: 'Performers & categories' },
  { id: 'playback', label: 'Playback' },
];
const SETUP: NavItem[] = [
  { id: 'family', label: 'Family mode' },
  { id: 'features', label: 'Features & hardware' },
  { id: 'device', label: 'Devices' },
];
const INSIDE: Record<string, string> = {
  afterDark: 'look', sections: 'home', pins: 'home', categories: 'pages', video: 'playback', ambient: 'playback',
  hardware: 'features', support: 'about', keys: 'about', 'all-devices': 'device',
};

export function navGroups(addons: NavItem[]): NavGroup[] {
  return [
    { label: '', items: [{ id: 'about', label: 'About' }, { id: 'report', label: 'Report a problem' }] },
    { label: 'Lounge', items: LOUNGE },
    ...(addons.length ? [{ label: 'Add-ons', items: addons }] : []),
    { label: 'Setup', items: SETUP },
  ];
}

// The part to show for a name, and the section to scroll to when the name is a section's.
export function resolve(where: string, groups: NavGroup[]): { part: string; section: string | null } {
  const known = groups.flatMap(g => g.items).some(i => i.id === where);
  if (known) return { part: where, section: null };
  return INSIDE[where] ? { part: INSIDE[where], section: where } : { part: 'about', section: null };
}

export const SETTINGS_PATH = '/lounge/settings';
export const settingsUrl = (where?: string) => SETTINGS_PATH + (where && where !== 'top' ? '/' + where : '');
export const whereOf = (pathname: string) => pathname.slice(SETTINGS_PATH.length).split('/').filter(Boolean)[0] || '';
