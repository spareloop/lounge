// Lounge's own words, as family mode wants them said.
import { familyWords } from '../logic/words';
import { familyMode } from '../settings/store';

export const say = <T,>(text: T): T => (typeof text === 'string' && familyMode() ? familyWords(text) as unknown as T : text);
