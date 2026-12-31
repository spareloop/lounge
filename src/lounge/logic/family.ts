// Family mode: one switch for the whole server that keeps Lounge clean. It turns the adult features off
// whatever a device has chosen; each device's own choices are kept, and return when it's switched off.
import type { Settings } from '../settings/schema.ts';

export const FAMILY_OFF: Partial<Settings> = { afterDark: false, companion: false, companionChatty: 'off', fullBody: 'off' };

// People aren't sorted, filtered or grouped by their looks or age either.
export const BY_LOOKS = { sorts: ['birthdate', 'birthdate_asc'], groups: ['hair', 'age'] };

export const forFamily = (s: Settings): Settings => ({
  ...s,
  ...FAMILY_OFF,
  perfSort: BY_LOOKS.sorts.includes(s.perfSort) ? 'scenes_count' : s.perfSort,
  perfGroup: BY_LOOKS.groups.includes(s.perfGroup) ? 'none' : s.perfGroup,
  perfFilter: { ...s.perfFilter, hair: '', age: '' },
});

// What to assume before Stash has answered: what this browser last knew, or on for one that never asked,
// so nothing shows for a moment that shouldn't.
export const assumeFamily = (remembered: string | null) => remembered !== '0';
